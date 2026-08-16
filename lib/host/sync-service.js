/**
 * Policy-driven snapshot / reconciliation engine.
 * Fetch never touches live DSH files. Apply is journaled and reversible.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { SettingsConflictError } from '@deepseek-ai/dsh-settings';
import { DSH_COMPAT, profileFromRepoRel, } from "../shared/types.js";
import { SyncError, messageOf } from "../shared/errors.js";
import { shortId } from "../shared/hash.js";
import { changeKeys, lineDiff, reconstruct } from "../shared/line-diff.js";
import { isPlainObject } from "../shared/deep-equal.js";
import { decodeYaml, encodeYaml } from "../shared/yaml.js";
import { PRESET_ID, enumerateLogicalItems, isDeniedName, localOnlyPrefixes, payloadJoin, settingsItemId, settingsRepoRel, } from "./policy.js";
import { assertCleanScan, isPublicRemoteHint, rejectHttpsUserinfo, scanTargets } from "./secret-scan.js";
import { classifyTriple } from "./merge.js";
import { captureNamespaces, decodeSettingsDocument, diffToOps, encodeSettingsDocument, hashDocument, invertOps, mergeNamespace, stripProjection, toSeamOps, viewOf, descriptorsByNs, } from "./settings-projection.js";
import { DIR_MODE, deviceIdentity, ensureSidecar, joinHome, listUserPresetFiles, resolveHome, sidecarPaths, } from "./paths.js";
import { pidAlive, ProcessLock } from "./lock.js";
import { clearJournal, journalIncomplete, readJournal, writeJournal } from "./journal.js";
import { normalizeConfig, readConfig, writeConfig } from "./config.js";
import { readState, writeState } from "./state.js";
import { currentProfile, installProfilePlugins } from "./relaunch.js";
import * as git from "./git.js";
import { backupFile, backupJoin, hashLive, hashOptional, packageDepDelta, preserveSelfPackage, previewPair, readLiveText, removeLive, restoreBackup, writeLiveAtomic, } from "./files.js";
export class SyncService {
    paths;
    lock;
    dshVersion;
    device = deviceIdentity();
    listeners = new Set();
    phase = 'IDLE';
    lastError;
    cachedPlan;
    timer;
    ctx;
    /** Post-apply follow-up for this process only. Planning never sets these. */
    followUp = { installProfiles: [], restart: false };
    relaunchAfterReply = false;
    relaunchScheduled = false;
    constructor(options = {}) {
        this.paths = sidecarPaths(options.home ?? resolveHome());
        this.lock = new ProcessLock(this.paths.lock);
        this.dshVersion = options.dshVersion ?? detectDshVersion();
        this.ctx = options.ctx;
    }
    on(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    emit(event, payload) {
        for (const listener of this.listeners) {
            try {
                listener(event, payload);
            }
            catch { /* isolation */ }
        }
    }
    async start() {
        await ensureSidecar(this.paths);
        const journal = await readJournal(this.paths.journal);
        if (journalIncomplete(journal))
            this.phase = 'RECOVERY_REQUIRED';
        const config = await this.config();
        if (config.periodicFetchMinutes > 0) {
            const ms = config.periodicFetchMinutes * 60_000;
            this.timer = setInterval(() => {
                void this.check().catch(() => undefined);
            }, ms);
            this.timer.unref?.();
        }
        if (config.autoApplySafeSettings && this.phase === 'IDLE') {
            void this.autoApplySafe().catch(() => undefined);
        }
    }
    stop() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async config() {
        return readConfig(this.paths.config);
    }
    async state() {
        return readState(this.paths.state, this.device, this.dshVersion);
    }
    async lockStatus() {
        const lock = await this.lock.read();
        if (!lock)
            return { held: false, stale: false };
        return {
            held: true,
            stale: lock.host === hostname() && !pidAlive(lock.pid),
            host: lock.host,
            pid: lock.pid,
        };
    }
    async putConfig(patch) {
        return this.lock.withLock(async () => {
            this.assertIdleOrRecovery('configure');
            const current = await this.config();
            const next = normalizeConfig({ ...current, ...patch });
            if (next.remoteUrl)
                rejectHttpsUserinfo(next.remoteUrl);
            await writeConfig(this.paths.config, next);
            const repositoryChanged = current.remoteUrl !== next.remoteUrl
                || current.branch !== next.branch
                || current.payloadRoot !== next.payloadRoot;
            const projectionChanged = repositoryChanged
                || JSON.stringify(current.selectedNamespaces) !== JSON.stringify(next.selectedNamespaces)
                || JSON.stringify(current.selectedProfiles) !== JSON.stringify(next.selectedProfiles)
                || current.includeHomePatch !== next.includeHomePatch
                || JSON.stringify(current.selectedAgentPresets) !== JSON.stringify(next.selectedAgentPresets)
                || JSON.stringify(current.localOnlyPaths) !== JSON.stringify(next.localOnlyPaths)
                || JSON.stringify(current.localOnlyFiles) !== JSON.stringify(next.localOnlyFiles);
            if (projectionChanged) {
                const state = await this.state();
                state.itemBases = {};
                state.resolutions = [];
                if (repositoryChanged) {
                    state.baseCommit = null;
                    state.lastRemoteCommit = null;
                }
                await writeState(this.paths.state, state);
            }
            this.cachedPlan = undefined;
            this.emit('config', next);
            return next;
        });
    }
    async status() {
        const config = await this.config();
        const state = await this.state();
        const journal = await readJournal(this.paths.journal);
        const lock = await this.lockStatus();
        const plan = this.cachedPlan;
        const pendingSettings = plan?.items.filter((item) => item.kind === 'settings-namespace' && (item.relation === 'remote-only' || item.relation === 'mergeable')).length ?? 0;
        const pendingExecutable = plan?.items.filter((item) => item.fileClass !== 'safe-live' && (item.relation === 'remote-only' || item.relation === 'mergeable')).length ?? 0;
        const conflictCount = plan?.items.filter((item) => item.relation === 'conflict').length ?? 0;
        const restartRequired = this.followUp.restart;
        const installRequired = this.followUp.installProfiles.length > 0;
        const relation = deriveRelation(config, state, plan, journalIncomplete(journal) || this.phase === 'RECOVERY_REQUIRED', this.followUp);
        return {
            configured: config.remoteUrl !== '',
            writable: true,
            phase: this.phase,
            relation,
            remoteUrl: config.remoteUrl,
            branch: config.branch,
            payloadRoot: config.payloadRoot,
            baseCommit: state.baseCommit,
            remoteCommit: state.lastRemoteCommit,
            lastOperation: state.lastOperation,
            device: state.device,
            dshVersion: this.dshVersion,
            versionSkew: plan?.versionSkew ?? false,
            publicRemote: isPublicRemoteHint(config.remoteUrl),
            publicRemoteWarningAck: config.publicRemoteWarningAck,
            pendingExecutable,
            pendingSettings,
            conflictCount,
            restartRequired,
            installRequired,
            installProfiles: [...this.followUp.installProfiles],
            relaunching: this.relaunchAfterReply,
            recoveryRequired: journalIncomplete(journal) || this.phase === 'RECOVERY_REQUIRED',
            selectedNamespaces: config.selectedNamespaces,
            selectedProfiles: config.selectedProfiles,
            includeHomePatch: config.includeHomePatch,
            selectedAgentPresets: [...config.selectedAgentPresets],
            autoApplySafeSettings: config.autoApplySafeSettings,
            periodicFetchMinutes: config.periodicFetchMinutes,
            trustedHosts: [...config.trustedHosts],
            localOnlyPaths: Object.fromEntries(Object.entries(config.localOnlyPaths).map(([ns, paths]) => [ns, [...paths]])),
            localOnlyFiles: [...config.localOnlyFiles],
            lock,
            error: this.lastError,
        };
    }
    async plan() {
        return this.cachedPlan;
    }
    async check() {
        return this.lock.withLock(() => this.run('check', async () => this.buildPlan()));
    }
    async applySettings(selection) {
        return this.lock.withLock(() => this.run('apply-settings', async () => {
            const plan = this.cachedPlan ?? await this.buildPlan();
            if (plan.items.some((item) => item.relation === 'conflict')) {
                throw new SyncError('conflict', 'resolve conflicts before applying settings');
            }
            await this.assertPlanRemoteCurrent(plan);
            const selected = this.validateSelection(plan, selection, 'settings-namespace');
            const next = await this.settingsPlanForSelection(plan, selection, selected);
            const applied = await this.applySettingsPlan(next);
            await this.recordSettingsBases(plan, applied);
            return this.finishApply(plan);
        }));
    }
    async approveExecutable(selection) {
        return this.lock.withLock(() => this.run('approve-executable', async () => {
            const plan = this.cachedPlan ?? await this.buildPlan();
            if (plan.items.some((item) => item.relation === 'conflict')) {
                throw new SyncError('conflict', 'resolve conflicts before applying executable configuration');
            }
            await this.assertPlanRemoteCurrent(plan);
            const selected = this.validateSelection(plan, selection, 'raw-file');
            const applied = await this.applyRawPlan(plan, selected, selection?.excluded);
            await this.recordRawBases(plan, applied);
            if (this.ctx)
                await this.installAppliedProfiles(plan, applied);
            return this.finishApply(plan);
        }));
    }
    async restoreLocal(selection) {
        return this.lock.withLock(() => this.run('restore-local', async () => {
            const plan = this.cachedPlan ?? await this.buildPlan();
            if (selection.planId !== plan.id) {
                throw new SyncError('conflict', 'the compared plan changed; compare with Git again');
            }
            const [id] = selection.ids ?? [];
            if (!id || selection.ids?.length !== 1) {
                throw new SyncError('validation', 'restore local requires exactly one selected item');
            }
            const item = plan.items.find((entry) => entry.id === id);
            if (!item)
                throw new SyncError('not-found', `unknown plan item ${id}`);
            if (item.relation !== 'local-only') {
                throw new SyncError('validation', `item ${id} is not waiting to push`);
            }
            const excluded = selection.excluded?.[id] ?? [];
            for (const excludedId of Object.keys(selection.excluded ?? {})) {
                if (excludedId !== id)
                    throw new SyncError('validation', `excluded changes supplied for unselected item ${excludedId}`);
            }
            if (excluded.length > 0) {
                if (!item.preview)
                    throw new SyncError('validation', `no compared diff for ${id}`);
                const valid = new Set(changeKeys(lineDiff(item.preview.oldText, item.preview.newText)));
                if (excluded.some((key) => !valid.has(key))) {
                    throw new SyncError('conflict', `the compared diff for ${id} changed; compare with Git again`);
                }
            }
            await this.assertPlanRemoteCurrent(plan);
            if (item.kind === 'settings-namespace' && item.namespace) {
                if (excluded.length > 0) {
                    throw new SyncError('validation', 'settings can only be restored as a complete namespace');
                }
                const config = await this.config();
                const byNs = descriptorsByNs(this.describe());
                const view = viewOf(byNs.get(item.namespace), item.namespace);
                const remoteDoc = decodeSettingsDocument(await this.readRepoFile(config, plan.remoteCommit, settingsRepoRel()));
                const remoteUser = remoteDoc.namespaces[item.namespace]?.user;
                const next = { ...plan, settings: [] };
                this.patchCachedSettings(next, config, item.namespace, stripProjection(config, item.namespace, remoteUser, view.secrets), view);
                const applied = await this.applySettingsPlan(next);
                await this.recordSettingsBases(plan, applied);
                return this.finishApply(plan);
            }
            if (item.kind !== 'raw-file' || !item.liveAbs) {
                throw new SyncError('validation', `item ${id} cannot be restored from Git`);
            }
            const config = await this.config();
            const localText = await readLiveText(item.liveAbs);
            const remoteText = normalizeRawPayload(item.repoRel, await this.readRepoFile(config, plan.remoteCommit, item.repoRel), localText);
            const applied = await this.applyRawPlan(plan, new Set([id]), selection.excluded);
            if (applied.has(id)) {
                await this.recordRawBases(plan, new Map([[id, remoteText ?? null]]));
                if (this.ctx)
                    await this.installAppliedProfiles(plan, applied);
            }
            return this.finishApply(plan);
        }));
    }
    async push() {
        return this.lock.withLock(() => this.run('push', async () => {
            const config = await this.config();
            if (!config.remoteUrl)
                throw new SyncError('unconfigured', 'set a Git remote before pushing');
            const plan = await this.buildPlan();
            if (plan.items.some((item) => item.relation === 'conflict')) {
                throw new SyncError('conflict', 'resolve conflicts before pushing');
            }
            if (plan.items.some((item) => item.relation === 'remote-only' || item.relation === 'mergeable')) {
                throw new SyncError('refused', 'apply remote changes or keep local before pushing');
            }
            await this.commitAndPush(config, plan);
            return this.buildPlan();
        }));
    }
    async pull() {
        return this.lock.withLock(() => this.run('pull', async () => {
            const plan = await this.buildPlan();
            if (plan.items.some((item) => item.kind === 'settings-namespace' && (item.relation === 'remote-only' || item.relation === 'mergeable'))) {
                const applied = await this.applySettingsPlan(plan);
                await this.recordSettingsBases(plan, applied);
            }
            return this.finishApply(plan);
        }));
    }
    async resolve(id, decision, path, excluded) {
        return this.lock.withLock(() => this.run('resolve', async () => {
            const plan = this.cachedPlan ?? await this.buildPlan();
            const item = plan.items.find((entry) => entry.id === id);
            if (!item)
                throw new SyncError('not-found', `unknown plan item ${id}`);
            if (excluded) {
                if (item.kind !== 'raw-file') {
                    throw new SyncError('validation', 'line selection resolve is only supported for files');
                }
                if (item.relation !== 'conflict') {
                    throw new SyncError('validation', `item ${id} is not conflicted`);
                }
                return this.resolveRawSelection(plan, item, excluded);
            }
            item.decision = decision;
            if (item.kind === 'settings-namespace' && item.namespace) {
                // Recompute that namespace with the decision applied at the root or path.
                const config = await this.config();
                const descriptors = this.describe();
                const byNs = descriptorsByNs(descriptors);
                const view = viewOf(byNs.get(item.namespace), item.namespace);
                const remoteDoc = decodeSettingsDocument(await this.readRepoFile(config, plan.remoteCommit, settingsRepoRel()));
                const baseDoc = decodeSettingsDocument(await this.readRepoFile(config, plan.baseCommit, settingsRepoRel()));
                const remoteUser = remoteDoc.namespaces[item.namespace]?.user;
                const syncState = await this.state();
                const itemBase = syncState.itemBases[item.id];
                const baseUser = itemBase?.kind === 'settings-namespace'
                    ? (itemBase.value ?? undefined)
                    : baseDoc.namespaces[item.namespace]?.user;
                const localProjected = stripProjection(config, item.namespace, view.user, view.secrets);
                const remoteProjected = stripProjection(config, item.namespace, remoteUser, view.secrets);
                const chosen = decision === 'take-remote' ? remoteProjected : localProjected;
                if (path && path.length > 0) {
                    // path-level: merge then overwrite that path
                    const merged = mergeNamespace(config, item.namespace, baseUser, view.user, remoteUser, view.secrets);
                    const { setPath } = await import("./settings-projection.js");
                    const value = setPath(merged.value, path, decision === 'take-remote' ? getAt(remoteProjected, path) : getAt(localProjected, path));
                    item.relation = 'mergeable';
                    this.patchCachedSettings(plan, config, item.namespace, value, view);
                }
                else {
                    item.relation = decision === 'take-remote' ? 'remote-only' : 'local-only';
                    this.patchCachedSettings(plan, config, item.namespace, chosen, view);
                }
            }
            else {
                item.relation = decision === 'take-remote' ? 'remote-only' : 'local-only';
            }
            if (!path || path.length === 0) {
                const state = await this.state();
                state.resolutions = upsertResolution(state.resolutions, {
                    id: item.id,
                    decision,
                    hashBase: item.hashBase,
                    hashLocal: item.hashLocal,
                    hashRemote: item.hashRemote,
                });
                await writeState(this.paths.state, state);
            }
            this.cachedPlan = {
                ...plan,
                id: shortId(`${plan.remoteCommit ?? 'none'}:${Date.now()}:${Math.random()}`),
                createdAt: new Date().toISOString(),
                items: [...plan.items],
            };
            this.emit('plan', this.cachedPlan);
            return this.cachedPlan;
        }));
    }
    async resolveRawSelection(plan, item, excluded) {
        if (!item.preview)
            throw new SyncError('validation', `no preview for ${item.id}`);
        const valid = new Set(changeKeys(lineDiff(item.preview.oldText, item.preview.newText)));
        if (excluded.some((key) => !valid.has(key))) {
            throw new SyncError('conflict', `the reviewed diff for ${item.id} changed; review it again`);
        }
        const local = item.preview.oldText ?? '';
        const remote = item.preview.newText;
        const text = reconstruct(item.preview.oldText, remote, new Set(excluded));
        if (text === local) {
            item.decision = 'keep-local';
            item.relation = 'local-only';
            const state = await this.state();
            state.resolutions = upsertResolution(state.resolutions, {
                id: item.id,
                decision: 'keep-local',
                hashBase: item.hashBase,
                hashLocal: item.hashLocal,
                hashRemote: item.hashRemote,
            });
            await writeState(this.paths.state, state);
            this.cachedPlan = {
                ...plan,
                id: shortId(`${plan.remoteCommit ?? 'none'}:${Date.now()}:${Math.random()}`),
                createdAt: new Date().toISOString(),
                items: [...plan.items],
            };
            this.emit('plan', this.cachedPlan);
            return this.cachedPlan;
        }
        await this.applyRawPlan(plan, new Set([item.id]), { [item.id]: [...excluded] });
        await this.recordRawBases(plan, new Map([[item.id, remote]]));
        return this.finishApply(plan);
    }
    async doctor() {
        const issues = [];
        const config = await this.config();
        const journal = await readJournal(this.paths.journal);
        if (journalIncomplete(journal)) {
            issues.push({ code: 'journal', message: `incomplete journal ${journal?.operationId} in ${journal?.status}`, severity: 'error' });
        }
        const lock = await this.lock.read();
        if (lock) {
            const stale = lock.host === hostname() && !pidAlive(lock.pid);
            issues.push({
                code: 'lock',
                message: stale
                    ? `stale operation lock held by ${lock.host} pid ${lock.pid}; run /sync recover`
                    : `operation lock held by ${lock.host} pid ${lock.pid}`,
                severity: stale ? 'error' : 'warn',
            });
        }
        if (config.remoteUrl) {
            try {
                rejectHttpsUserinfo(config.remoteUrl);
            }
            catch (error) {
                issues.push({ code: 'remote-userinfo', message: messageOf(error), severity: 'error' });
            }
            if (isPublicRemoteHint(config.remoteUrl) && !config.publicRemoteWarningAck) {
                issues.push({ code: 'public-remote', message: 'remote looks public; history cannot un-publish a leaked secret', severity: 'warn' });
            }
        }
        else {
            issues.push({ code: 'unconfigured', message: 'no Git remote configured', severity: 'info' });
        }
        if (await git.repoExists(this.paths.repo)) {
            const ctx = await this.gitCtx();
            if (await git.hasMergeHead(ctx)) {
                issues.push({ code: 'merge-head', message: 'sidecar repo has MERGE_HEAD; doctor/recover must reset', severity: 'error' });
            }
            if (!(await git.isClean(ctx))) {
                issues.push({ code: 'dirty', message: 'sidecar worktree is dirty', severity: 'error' });
            }
        }
        if (this.cachedPlan?.versionSkew) {
            issues.push({ code: 'version-skew', message: `remote payload produced by ${this.cachedPlan.remoteDshVersion ?? 'unknown'} (local ${this.dshVersion})`, severity: 'warn' });
        }
        return { ok: !issues.some((issue) => issue.severity === 'error'), issues };
    }
    async recover() {
        await this.lock.withLock(async () => {
            this.phase = 'RESTORING';
            try {
                const journal = await readJournal(this.paths.journal);
                if (journal)
                    await this.restoreJournal(journal);
                if (await git.repoExists(this.paths.repo)) {
                    const ctx = await this.gitCtx();
                    if (await git.hasMergeHead(ctx) || !(await git.isClean(ctx))) {
                        const origin = await git.revParse(ctx, 'HEAD');
                        if (origin)
                            await git.resetClean(ctx, origin);
                    }
                }
                this.phase = 'IDLE';
                this.lastError = undefined;
                this.emit('status', await this.status());
            }
            catch (error) {
                this.phase = 'ERROR';
                this.lastError = messageOf(error);
                throw error;
            }
        }, { breakStale: true });
        return this.doctor();
    }
    async diffText() {
        const plan = this.cachedPlan ?? await this.check();
        const lines = [];
        for (const item of plan.items) {
            if (item.relation === 'converged')
                continue;
            lines.push(`## ${item.id} (${item.relation})`);
            if (item.preview) {
                lines.push(`--- ${item.preview.path}`);
                lines.push(item.preview.oldText ?? '(absent)');
                lines.push('+++');
                lines.push(item.preview.newText);
            }
            lines.push('');
        }
        return lines.join('\n');
    }
    async autoApplySafe() {
        const plan = await this.check();
        const onlySafe = plan.items.every((item) => item.relation === 'converged'
            || item.relation === 'local-only'
            || (item.kind === 'settings-namespace' && (item.relation === 'remote-only' || item.relation === 'mergeable')));
        if (!onlySafe || plan.items.every((item) => item.relation === 'converged' || item.relation === 'local-only'))
            return;
        await this.applySettings();
    }
    async run(name, fn) {
        this.assertIdleOrRecovery(name);
        const id = shortId(`${name}:${Date.now()}:${Math.random()}`);
        const startedAt = new Date().toISOString();
        this.phase = 'CAPTURING';
        this.lastError = undefined;
        this.emit('phase', this.phase);
        try {
            const result = await fn();
            this.phase = 'IDLE';
            const state = await this.state();
            state.lastOperation = { id, name, phase: 'IDLE', startedAt, finishedAt: new Date().toISOString() };
            await writeState(this.paths.state, state);
            this.emit('status', await this.status());
            return result;
        }
        catch (error) {
            this.phase = error instanceof SyncError && error.code === 'recovery' ? 'RECOVERY_REQUIRED' : 'ERROR';
            this.lastError = messageOf(error);
            const state = await this.state();
            state.lastOperation = {
                id,
                name,
                phase: this.phase,
                startedAt,
                finishedAt: new Date().toISOString(),
                error: this.lastError,
            };
            await writeState(this.paths.state, state);
            this.emit('status', await this.status());
            throw error;
        }
    }
    assertIdleOrRecovery(op) {
        if (this.phase === 'RECOVERY_REQUIRED' && op !== 'recover' && op !== 'doctor' && op !== 'configure') {
            throw new SyncError('recovery', 'an interrupted apply must be recovered before another sync operation');
        }
        if (this.phase !== 'IDLE' && this.phase !== 'RECOVERY_REQUIRED' && this.phase !== 'ERROR' && this.phase !== 'CONFLICT' && this.phase !== 'REFUSED') {
            throw new SyncError('refused', `cannot ${op} while phase is ${this.phase}`);
        }
    }
    describe() {
        const settings = this.ctx?.settings;
        if (!settings)
            return [];
        return settings.describe({ redactSecrets: true });
    }
    async items(config, remoteCommit) {
        for (const presetId of config.selectedAgentPresets) {
            if (!PRESET_ID.test(presetId)) {
                throw new SyncError('validation', `invalid agent preset id: ${presetId}`);
            }
        }
        const localPresetFiles = await listUserPresetFiles(this.paths.home, config.selectedAgentPresets);
        const remotePresetFiles = remoteCommit
            ? selectedPresetFilesFromTree(config, await git.listTree(await this.gitCtx(), remoteCommit))
            : [];
        const presetFiles = new Map();
        for (const file of [...localPresetFiles, ...remotePresetFiles]) {
            presetFiles.set(`${file.presetId}/${file.rel}`, file);
        }
        return enumerateLogicalItems({
            config,
            joinHome: (...parts) => joinHome(this.paths.home, ...parts),
            userPresetFiles: [...presetFiles.values()],
        });
    }
    async gitCtx() {
        return {
            repo: this.paths.repo,
            hooksEmpty: this.paths.hooksEmpty,
            identityName: `dsh-sync@${this.device.hostname}`,
            identityEmail: `dsh-sync@${this.device.hostname}.invalid`,
        };
    }
    async ensureRepo(config) {
        await ensureSidecar(this.paths);
        const ctx = await this.gitCtx();
        if (!(await git.repoExists(this.paths.repo))) {
            if (config.remoteUrl)
                await git.clone(ctx, config.remoteUrl, config.branch);
            else
                await git.configureRepo(ctx);
        }
        if (await git.hasMergeHead(ctx)) {
            throw new SyncError('refused', 'sidecar repo has MERGE_HEAD; run Recover in Git Sync');
        }
        if (!(await git.isClean(ctx))) {
            const head = await git.currentHead(ctx);
            if (!head)
                throw new SyncError('refused', 'sidecar repo is dirty with no HEAD; run Recover in Git Sync');
            await git.resetClean(ctx, head);
        }
        if (config.remoteUrl)
            await git.ensureOrigin(ctx, config.remoteUrl, config.branch);
        return ctx;
    }
    async buildPlan() {
        const journal = await readJournal(this.paths.journal);
        if (journalIncomplete(journal)) {
            this.phase = 'RECOVERY_REQUIRED';
            throw new SyncError('recovery', 'incomplete journal; run /sync recover');
        }
        this.phase = 'CAPTURING';
        const config = await this.config();
        const state = await this.state();
        const descriptors = this.describe();
        const capture = captureNamespaces(config, descriptors);
        const localSettingsText = encodeSettingsDocument(capture.document.namespaces, this.dshVersion);
        const settingsHash = hashDocument(capture.document);
        this.phase = 'FETCHING';
        let remoteCommit = null;
        const ctx = await this.ensureRepo(config);
        if (config.remoteUrl) {
            await git.fetchBranch(ctx, config.remoteUrl, config.branch);
            remoteCommit = await git.revParse(ctx, `refs/remotes/origin/${config.branch}`);
        }
        else {
            remoteCommit = await git.currentHead(ctx);
        }
        this.phase = 'SCANNING';
        const items = await this.items(config, remoteCommit);
        const scan = [{ path: settingsRepoRel(), text: localSettingsText }];
        const localFiles = new Map();
        for (const item of items) {
            if (item.kind !== 'raw-file' || !item.liveAbs)
                continue;
            const text = await readLiveText(item.liveAbs);
            localFiles.set(item.id, text);
            if (text !== undefined)
                scan.push({ path: item.repoRel, text });
        }
        assertCleanScan(scan);
        this.phase = 'PLANNING';
        const remoteSettings = decodeSettingsDocument(await this.readRepoFile(config, remoteCommit, settingsRepoRel()));
        const baseSettings = decodeSettingsDocument(await this.readRepoFile(config, state.baseCommit, settingsRepoRel()));
        const planItems = [];
        const settingsSpecs = [];
        const warnings = [...capture.pending.map((ns) => `namespace ${ns} is not registered on this DSH; kept pending`)];
        const versionSkew = Boolean(remoteSettings.dshVersion && remoteSettings.dshVersion !== this.dshVersion);
        if (versionSkew)
            warnings.push(`remote payload dshVersion ${remoteSettings.dshVersion} differs from local ${this.dshVersion}`);
        const byNs = descriptorsByNs(descriptors);
        const seenSettings = new Set();
        for (const item of items) {
            if (item.kind === 'settings-namespace' && item.namespace) {
                if (seenSettings.has(item.namespace))
                    continue;
                seenSettings.add(item.namespace);
                const view = viewOf(byNs.get(item.namespace), item.namespace);
                if (!view.registered) {
                    planItems.push({
                        id: item.id,
                        kind: item.kind,
                        fileClass: item.fileClass,
                        relation: 'converged',
                        repoRel: item.repoRel,
                        namespace: item.namespace,
                        applies: view.applies,
                    });
                    continue;
                }
                const localUser = stripProjection(config, item.namespace, view.user, view.secrets);
                const remoteUser = remoteSettings.namespaces[item.namespace]?.user;
                const itemBase = state.itemBases[item.id];
                const baseUser = itemBase?.kind === 'settings-namespace'
                    ? (itemBase.value ?? undefined)
                    : baseSettings.namespaces[item.namespace]?.user;
                const hashLocal = hashOptional(JSON.stringify(localUser ?? null));
                const hashRemote = hashOptional(JSON.stringify(remoteUser ?? null));
                const hashBase = hashOptional(JSON.stringify(baseUser ?? null));
                const merged = mergeNamespace(config, item.namespace, baseUser, view.user, remoteUser, view.secrets);
                const decided = applyStoredDecision(merged.relation, state.resolutions, item.id, hashLocal, hashRemote, hashBase);
                const desired = decided.relation === 'mergeable'
                    ? merged.value
                    : decided.relation === 'remote-only'
                        ? stripProjection(config, item.namespace, remoteUser, view.secrets)
                        : undefined;
                if (desired !== undefined) {
                    const ops = diffToOps(localUser, desired, protectedSettingsPaths(config, item.namespace, view.secrets));
                    if (ops.length > 0) {
                        settingsSpecs.push({
                            ns: item.namespace,
                            expectedRevision: view.revision,
                            applies: view.applies,
                            ops,
                        });
                    }
                }
                planItems.push({
                    id: item.id,
                    kind: item.kind,
                    fileClass: item.fileClass,
                    relation: decided.relation,
                    decision: decided.decision,
                    repoRel: item.repoRel,
                    namespace: item.namespace,
                    applies: view.applies,
                    hashLocal,
                    hashRemote,
                    hashBase,
                    conflicts: decided.relation === 'conflict'
                        ? merged.conflicts.map((conflict) => ({
                            path: [...conflict.path],
                            localText: conflictValueText(conflict.local),
                            remoteText: conflictValueText(conflict.remote),
                        }))
                        : undefined,
                    preview: previewPair(item.namespace, encodeYaml(localUser ?? null), encodeYaml((desired !== undefined ? desired : remoteUser) ?? null)),
                });
                continue;
            }
            const localText = item.liveAbs ? localFiles.get(item.id) : undefined;
            const remoteText = normalizeRawPayload(item.repoRel, await this.readRepoFile(config, remoteCommit, item.repoRel), localText);
            const itemBase = state.itemBases[item.id];
            const baseText = itemBase?.kind === 'raw-file'
                ? (itemBase.value ?? undefined)
                : normalizeRawPayload(item.repoRel, await this.readRepoFile(config, state.baseCommit, item.repoRel), localText);
            const hashLocal = hashOptional(localText);
            const hashRemote = hashOptional(remoteText);
            const hashBase = hashOptional(baseText);
            const decided = applyStoredDecision(classifyTriple(baseText, localText, remoteText), state.resolutions, item.id, hashLocal, hashRemote, hashBase);
            const relation = decided.relation;
            const delta = item.repoRel.endsWith('package.json')
                ? packageDepDelta(localText, remoteText)
                : { install: false, restart: item.fileClass === 'restart' && (relation === 'remote-only' || relation === 'mergeable') };
            planItems.push({
                id: item.id,
                kind: item.kind,
                fileClass: item.fileClass,
                relation,
                decision: decided.decision,
                repoRel: item.repoRel,
                liveAbs: item.liveAbs,
                hashLocal,
                hashRemote,
                hashBase,
                hashLiveAtPlan: item.liveAbs ? hashOptional(localText) : undefined,
                restartRequired: delta.restart && (relation === 'remote-only' || relation === 'mergeable'),
                installRequired: delta.install && (relation === 'remote-only' || relation === 'mergeable' || relation === 'conflict'),
                preview: previewPair(item.repoRel, localText, remoteText),
            });
        }
        const plan = {
            id: shortId(`${remoteCommit ?? 'none'}:${settingsHash}:${Date.now()}`),
            createdAt: new Date().toISOString(),
            baseCommit: state.baseCommit,
            remoteCommit,
            localCaptureHash: settingsHash,
            dshVersion: this.dshVersion,
            remoteDshVersion: remoteSettings.dshVersion,
            items: planItems,
            settings: settingsSpecs,
            warnings,
            versionSkew,
        };
        this.cachedPlan = plan;
        state.lastRemoteCommit = remoteCommit;
        state.lastLocalCaptureHash = settingsHash;
        state.pendingPlanId = plan.id;
        state.itemBases = Object.fromEntries(Object.entries(state.itemBases).filter(([id]) => planItems.some((item) => item.id === id)));
        state.resolutions = pruneResolutions(state.resolutions, planItems);
        await writeState(this.paths.state, state);
        await writePrivateJson(join(this.paths.staging, 'plan.json'), plan);
        this.emit('plan', plan);
        if (plan.items.some((item) => item.relation === 'conflict'))
            this.phase = 'CONFLICT';
        else if (plan.items.some((item) => item.fileClass === 'executable' && item.relation === 'remote-only'))
            this.phase = 'AWAITING_CONFIRMATION';
        else
            this.phase = 'IDLE';
        return plan;
    }
    async readRepoFile(config, rev, repoRel) {
        if (!rev)
            return undefined;
        const ctx = await this.gitCtx();
        return git.showFile(ctx, rev, payloadJoin(config.payloadRoot, repoRel));
    }
    patchCachedSettings(plan, config, ns, desired, view) {
        const ops = diffToOps(stripProjection(config, ns, view.user, view.secrets), desired, protectedSettingsPaths(config, ns, view.secrets));
        plan.settings = plan.settings.filter((spec) => spec.ns !== ns);
        if (ops.length > 0) {
            plan.settings.push({ ns, expectedRevision: view.revision, applies: view.applies, ops });
        }
    }
    async assertPlanRemoteCurrent(plan) {
        const config = await this.config();
        if (!config.remoteUrl)
            return;
        this.phase = 'FETCHING';
        const ctx = await this.ensureRepo(config);
        await git.fetchBranch(ctx, config.remoteUrl, config.branch);
        const current = await git.revParse(ctx, `refs/remotes/origin/${config.branch}`);
        if (current !== plan.remoteCommit) {
            throw new SyncError('conflict', 'the remote advanced after review; check and review the diff again');
        }
    }
    validateSelection(plan, selection, kind) {
        const eligible = plan.items.filter((item) => item.kind === kind
            && (item.relation === 'remote-only' || item.relation === 'mergeable')
            && (kind !== 'raw-file' || item.fileClass !== 'safe-live'));
        if (!selection)
            return new Set(eligible.map((item) => item.id));
        if (selection.planId !== plan.id)
            throw new SyncError('conflict', 'the reviewed plan changed; review the diff again');
        const byId = new Map(eligible.map((item) => [item.id, item]));
        const selected = new Set(selection.ids ?? eligible.map((item) => item.id));
        for (const id of selected) {
            if (!byId.has(id))
                throw new SyncError('validation', `item ${id} is not eligible for this apply`);
        }
        for (const [id, keys] of Object.entries(selection.excluded ?? {})) {
            if (!selected.has(id))
                throw new SyncError('validation', `excluded changes supplied for unselected item ${id}`);
            const item = byId.get(id);
            if (!item?.preview)
                throw new SyncError('validation', `no reviewed diff for ${id}`);
            const valid = new Set(changeKeys(lineDiff(item.preview.oldText, item.preview.newText)));
            if (keys.some((key) => !valid.has(key))) {
                throw new SyncError('conflict', `the reviewed diff for ${id} changed; review it again`);
            }
        }
        return selected;
    }
    async settingsPlanForSelection(plan, selection, selected) {
        if (!selection)
            return plan;
        const config = await this.config();
        const descriptors = this.describe();
        const byNs = descriptorsByNs(descriptors);
        const specs = [];
        for (const item of plan.items) {
            if (item.kind !== 'settings-namespace' || !item.namespace || !selected.has(item.id))
                continue;
            const namespace = item.namespace;
            const existing = plan.settings.find((spec) => spec.ns === namespace);
            if (!existing)
                throw new SyncError('validation', `no applicable settings change for ${namespace}`);
            const view = viewOf(byNs.get(namespace), namespace);
            if (view.revision !== existing.expectedRevision) {
                throw new SyncError('settings-conflict', `namespace ${namespace} changed after review`);
            }
            const excluded = selection.excluded?.[item.id] ?? [];
            if (excluded.length === 0) {
                specs.push(existing);
                continue;
            }
            if (!item.preview)
                throw new SyncError('validation', `no preview for ${item.id}`);
            const text = reconstruct(item.preview.oldText, item.preview.newText, new Set(excluded));
            let desired;
            try {
                desired = decodeYaml(text);
            }
            catch {
                throw new SyncError('validation', `selected lines for ${namespace} are not valid YAML`);
            }
            if (!isPlainObject(desired)) {
                throw new SyncError('validation', `selected lines for ${namespace} must produce a settings object`);
            }
            const localUser = stripProjection(config, namespace, view.user, view.secrets);
            const ops = diffToOps(localUser, desired, protectedSettingsPaths(config, namespace, view.secrets));
            if (ops.length > 0) {
                specs.push({ ns: namespace, expectedRevision: existing.expectedRevision, applies: existing.applies, ops });
            }
        }
        return { ...plan, settings: specs };
    }
    async applySettingsPlan(plan) {
        if (!this.ctx?.settings)
            throw new SyncError('refused', 'settings seam is not available in this process');
        this.phase = 'APPLYING_SETTINGS';
        const descriptors = this.describe();
        const byNs = descriptorsByNs(descriptors);
        const journal = {
            schemaVersion: 1,
            operationId: plan.id,
            op: 'apply-settings',
            startedAt: new Date().toISOString(),
            device: this.device.id,
            status: 'APPLYING',
            files: [],
            settings: [],
        };
        for (const spec of plan.settings) {
            const view = viewOf(byNs.get(spec.ns), spec.ns);
            if (!view.registered) {
                throw new SyncError('validation', `cannot apply unregistered namespace ${spec.ns}`);
            }
            if (view.revision !== spec.expectedRevision) {
                throw new SyncError('settings-conflict', `namespace ${spec.ns} moved (expected revision ${spec.expectedRevision}, actual ${view.revision})`);
            }
            journal.settings.push({
                ns: spec.ns,
                expectedRevision: spec.expectedRevision,
                ops: spec.ops,
                compensation: invertOps(view.user, spec.ops),
            });
        }
        await writeJournal(this.paths.journal, journal);
        const applied = [];
        try {
            for (const spec of journal.settings) {
                const live = this.describe().find((item) => String(item.ns) === spec.ns);
                if (!live)
                    throw new SyncError('validation', `namespace ${spec.ns} disappeared`);
                if (live.revision !== spec.expectedRevision) {
                    throw new SyncError('settings-conflict', `namespace ${spec.ns} changed before apply`);
                }
                try {
                    await this.ctx.settings.mutate(live.ns, toSeamOps(spec.ops), spec.expectedRevision);
                }
                catch (error) {
                    if (error instanceof SettingsConflictError) {
                        throw new SyncError('settings-conflict', `namespace ${spec.ns} conflict (expected ${error.expected}, actual ${error.actual}); partial apply stopped`);
                    }
                    throw error;
                }
                applied.push({ ns: spec.ns, compensation: spec.compensation, revision: spec.expectedRevision + 1 });
            }
            journal.status = 'VERIFYING';
            await writeJournal(this.paths.journal, journal);
            journal.status = 'DONE';
            await writeJournal(this.paths.journal, journal);
            await clearJournal(this.paths.journal);
            return new Set(applied.map((entry) => entry.ns));
        }
        catch (error) {
            journal.status = 'RESTORING';
            await writeJournal(this.paths.journal, journal);
            for (const entry of [...applied].reverse()) {
                const live = this.describe().find((item) => String(item.ns) === entry.ns);
                if (!live)
                    continue;
                try {
                    await this.ctx.settings.mutate(live.ns, toSeamOps(entry.compensation), live.revision);
                }
                catch (compensateError) {
                    throw new SyncError('recovery', `settings apply failed (${messageOf(error)}) and compensation for ${entry.ns} is unsafe: ${messageOf(compensateError)}`);
                }
            }
            await clearJournal(this.paths.journal);
            throw error;
        }
    }
    async recordSettingsBases(plan, namespaces) {
        if (namespaces.size === 0)
            return;
        const config = await this.config();
        const byNs = descriptorsByNs(this.describe());
        const state = await this.state();
        for (const namespace of namespaces) {
            const view = viewOf(byNs.get(namespace), namespace);
            const value = stripProjection(config, namespace, view.user, view.secrets);
            state.itemBases[settingsItemId(namespace)] = { kind: 'settings-namespace', value: value ?? null };
        }
        state.lastAppliedPlanId = plan.id;
        await writeState(this.paths.state, state);
    }
    async recordRawBases(plan, bases) {
        if (bases.size === 0)
            return;
        const state = await this.state();
        for (const [id, value] of bases)
            state.itemBases[id] = { kind: 'raw-file', value };
        state.lastAppliedPlanId = plan.id;
        await writeState(this.paths.state, state);
    }
    async finishApply(plan) {
        const next = await this.buildPlan();
        const pendingRemote = next.items.some((item) => item.relation === 'remote-only' || item.relation === 'mergeable' || item.relation === 'conflict');
        if (pendingRemote || !next.remoteCommit)
            return next;
        const state = await this.state();
        if (state.baseCommit === next.remoteCommit && Object.keys(state.itemBases).length === 0)
            return next;
        state.baseCommit = next.remoteCommit;
        state.itemBases = {};
        state.lastAppliedPlanId = plan.id;
        await writeState(this.paths.state, state);
        return this.buildPlan();
    }
    async applyRawPlan(plan, selected, excludedByItem) {
        this.phase = 'APPLYING_EXECUTABLE';
        const config = await this.config();
        const candidates = plan.items.filter((item) => item.kind === 'raw-file' && selected.has(item.id));
        const work = [];
        for (const item of candidates) {
            if (!item.liveAbs)
                continue;
            const localText = await readLiveText(item.liveAbs);
            const hashBefore = hashOptional(localText);
            if (hashBefore !== item.hashLiveAtPlan) {
                throw new SyncError('drift', `${item.id} changed on disk since the plan was made`);
            }
            const remoteText = normalizeRawPayload(item.repoRel, await this.readRepoFile(config, plan.remoteCommit, item.repoRel), localText);
            const excluded = new Set(excludedByItem?.[item.id] ?? []);
            let text;
            let baseText;
            if (excluded.size === 0) {
                text = remoteText;
                baseText = remoteText ?? null;
            }
            else {
                const next = reconstruct(localText ?? null, remoteText ?? '', excluded);
                if (next === localText)
                    continue;
                text = remoteText === undefined && next === '' ? undefined : next;
                baseText = text ?? null;
            }
            if (text !== undefined && item.repoRel.endsWith('package.json')) {
                assertPackageJson(text, item.id);
            }
            if (text === localText)
                continue;
            work.push({ item, text, baseText, hashBefore });
        }
        const journal = {
            schemaVersion: 1,
            operationId: `${plan.id}-exec`,
            op: 'apply-executable',
            startedAt: new Date().toISOString(),
            device: this.device.id,
            status: 'APPLYING',
            files: [],
            settings: [],
        };
        for (const entry of work) {
            const livePath = entry.item.liveAbs;
            if (!livePath)
                continue;
            const liveHash = await hashLive(livePath);
            if (liveHash !== entry.hashBefore) {
                throw new SyncError('drift', `${entry.item.id} changed while preparing the apply`);
            }
            const backupPath = backupJoin(this.paths.backups, journal.operationId, entry.item.id);
            const existed = await backupFile(livePath, backupPath);
            const backupHash = await hashLive(backupPath);
            if (backupHash !== entry.hashBefore) {
                throw new SyncError('drift', `${entry.item.id} changed while it was being backed up`);
            }
            journal.files.push({
                logicalId: entry.item.id,
                livePath,
                backupPath,
                hashBefore: entry.hashBefore ?? null,
                existed,
            });
        }
        await writeJournal(this.paths.journal, journal);
        const workById = new Map(work.map((entry) => [entry.item.id, entry]));
        const written = new Set();
        try {
            for (const file of journal.files) {
                const entry = workById.get(file.logicalId);
                if (!entry)
                    continue;
                const current = await hashLive(file.livePath);
                if (current !== entry.hashBefore) {
                    throw new SyncError('drift', `${file.logicalId} changed immediately before apply`);
                }
                if (entry.text === undefined)
                    await removeLive(file.livePath, this.paths.home);
                else
                    await writeLiveAtomic(file.livePath, entry.text, this.paths.home);
                written.add(file.logicalId);
            }
            journal.status = 'VERIFYING';
            await writeJournal(this.paths.journal, journal);
            for (const file of journal.files) {
                const entry = workById.get(file.logicalId);
                const expected = hashOptional(entry?.text);
                const actual = await hashLive(file.livePath);
                if (actual !== expected)
                    throw new SyncError('validation', `verify failed for ${file.logicalId}`);
                if (actual !== undefined)
                    file.hashAfter = actual;
            }
            journal.status = 'DONE';
            await writeJournal(this.paths.journal, journal);
            await clearJournal(this.paths.journal);
            return new Map(work.map((entry) => [entry.item.id, entry.baseText]));
        }
        catch (error) {
            journal.status = 'RESTORING';
            await writeJournal(this.paths.journal, journal);
            await this.restoreJournal({
                ...journal,
                files: journal.files.filter((file) => written.has(file.logicalId)),
            });
            throw error;
        }
    }
    takeRelaunch() {
        if (!this.relaunchAfterReply || this.relaunchScheduled)
            return false;
        this.relaunchScheduled = true;
        return true;
    }
    async installAppliedProfiles(plan, bases) {
        const applied = plan.items.filter((item) => bases.has(item.id) && item.kind === 'raw-file');
        const profiles = [...new Set(applied
                .filter((item) => item.repoRel.endsWith('package.json') && bases.get(item.id) !== null)
                .map((item) => profileFromRepoRel(item.repoRel))
                .filter((name) => Boolean(name)))];
        const running = currentProfile();
        for (const profile of profiles) {
            try {
                await installProfilePlugins(this.paths.home, profile);
                this.followUp.installProfiles = this.followUp.installProfiles.filter((name) => name !== profile);
            }
            catch (error) {
                if (!this.followUp.installProfiles.includes(profile))
                    this.followUp.installProfiles.push(profile);
                throw error;
            }
        }
        if (running && profiles.includes(running)) {
            this.relaunchAfterReply = true;
            this.followUp.restart = false;
        }
        else if (applied.some((item) => item.fileClass === 'restart' || item.fileClass === 'executable' || item.restartRequired)) {
            this.followUp.restart = true;
        }
    }
    async restoreJournal(journal) {
        for (const file of [...journal.files].reverse()) {
            await restoreBackup(file.backupPath, file.livePath, file.existed, this.paths.home);
        }
        journal.status = 'DONE';
        await writeJournal(this.paths.journal, journal);
        await clearJournal(this.paths.journal);
    }
    async commitAndPush(config, plan) {
        this.phase = 'COMMITTING';
        const ctx = await this.ensureRepo(config);
        let remoteHead = plan.remoteCommit;
        if (config.remoteUrl) {
            await git.fetchBranch(ctx, config.remoteUrl, config.branch);
            const origin = await git.revParse(ctx, `refs/remotes/origin/${config.branch}`);
            remoteHead = origin;
            if (origin && origin !== plan.remoteCommit) {
                throw new SyncError('conflict', 'remote advanced between plan and push; fetch and recompute');
            }
            if (origin) {
                await git.checkoutBranch(ctx, config.branch);
                await git.resetHard(ctx, origin);
            }
        }
        const before = await git.currentHead(ctx);
        try {
            await git.ensureHygieneFiles(ctx);
            const remoteDoc = decodeSettingsDocument(await this.readRepoFile(config, plan.remoteCommit, settingsRepoRel()));
            const capture = captureNamespaces(config, this.describe(), remoteDoc.namespaces);
            const settingsText = encodeSettingsDocument(capture.document.namespaces, this.dshVersion);
            const inventory = await this.items(config, remoteHead);
            const written = [];
            const scan = [{ path: settingsRepoRel(), text: settingsText }];
            const settingsPath = join(this.paths.repo, payloadJoin(config.payloadRoot, settingsRepoRel()));
            await mkdir(join(settingsPath, '..'), { recursive: true, mode: DIR_MODE });
            await writeFile(settingsPath, settingsText, { mode: 0o600 });
            written.push(payloadJoin(config.payloadRoot, settingsRepoRel()));
            for (const item of inventory) {
                if (item.kind !== 'raw-file' || !item.liveAbs)
                    continue;
                const text = await readLiveText(item.liveAbs);
                const dest = join(this.paths.repo, payloadJoin(config.payloadRoot, item.repoRel));
                const rel = payloadJoin(config.payloadRoot, item.repoRel);
                if (text === undefined) {
                    await rm(dest, { force: true });
                    written.push(rel);
                    continue;
                }
                await mkdir(join(dest, '..'), { recursive: true, mode: DIR_MODE });
                await writeFile(dest, text, { mode: 0o600 });
                written.push(rel);
                scan.push({ path: item.repoRel, text });
            }
            assertCleanScan(scan);
            const findings = scanTargets(scan);
            if (findings.length)
                throw new SyncError('secret', findings.map((f) => `${f.path} (${f.rule})`).join(', '));
            await writeManifest(this.paths.repo, config.payloadRoot);
            written.push('.dsh-sync-manifest.yml', '.gitattributes', '.gitignore');
            await git.addPaths(ctx, written);
            const message = [
                `dsh-sync: capture from ${this.device.hostname}`,
                '',
                `device: ${this.device.id}`,
                `dsh: ${this.dshVersion}`,
            ].join('\n');
            const head = await git.commit(ctx, message);
            if (config.remoteUrl) {
                this.phase = 'PUSHING';
                await git.pushFfOnly(ctx, config.remoteUrl, config.branch);
            }
            const state = await this.state();
            state.baseCommit = head;
            state.itemBases = {};
            state.lastRemoteCommit = head;
            state.resolutions = [];
            await writeState(this.paths.state, state);
        }
        catch (error) {
            if (before)
                await git.resetClean(ctx, before).catch(() => undefined);
            throw error;
        }
    }
}
function normalizeRawPayload(repoRel, text, localText) {
    if (text === undefined || !repoRel.endsWith('package.json'))
        return text;
    return preserveSelfPackage(text, localText);
}
function assertPackageJson(text, id) {
    try {
        JSON.parse(text);
    }
    catch {
        throw new SyncError('validation', `selected lines for ${id} are not valid package.json`);
    }
}
function protectedSettingsPaths(config, namespace, secrets) {
    const localOnly = localOnlyPrefixes(config, namespace)
        .map((prefix) => prefix.split('.').filter(Boolean))
        .filter((path) => path.length > 0);
    return [...secrets, ...localOnly];
}
function selectedPresetFilesFromTree(config, tree) {
    const selected = new Set(config.selectedAgentPresets);
    const prefix = `${payloadJoin(config.payloadRoot, 'agent-presets')}/`;
    const files = [];
    for (const path of tree) {
        if (!path.startsWith(prefix))
            continue;
        const [presetId, ...parts] = path.slice(prefix.length).split('/');
        if (!presetId || !selected.has(presetId) || !PRESET_ID.test(presetId) || parts.length === 0)
            continue;
        if (parts.some((part) => part === '' || part.startsWith('.') || isDeniedName(part)))
            continue;
        files.push({ presetId, rel: parts.join('/') });
    }
    return files;
}
function conflictValueText(value) {
    if (value === undefined)
        return undefined;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) {
        return String(value);
    }
    return encodeYaml(value).trimEnd();
}
function applyStoredDecision(relation, resolutions, id, hashLocal, hashRemote, hashBase) {
    if (relation !== 'conflict')
        return { relation };
    const stored = (resolutions ?? []).find((entry) => entry.id === id
        && entry.hashLocal === hashLocal
        && entry.hashRemote === hashRemote
        && entry.hashBase === hashBase);
    if (!stored)
        return { relation };
    return {
        decision: stored.decision,
        relation: stored.decision === 'take-remote' ? 'remote-only' : 'local-only',
    };
}
function upsertResolution(resolutions, next) {
    return [...resolutions.filter((entry) => entry.id !== next.id), next];
}
function pruneResolutions(resolutions, items) {
    return resolutions.filter((entry) => items.some((item) => item.id === entry.id
        && item.hashLocal === entry.hashLocal
        && item.hashRemote === entry.hashRemote
        && item.hashBase === entry.hashBase));
}
function deriveRelation(config, _state, plan, recovery, followUp) {
    if (recovery)
        return 'CONFLICTED';
    if (!config.remoteUrl)
        return 'UNCONFIGURED';
    if (!plan)
        return 'UNCONFIGURED';
    if (plan.items.some((item) => item.relation === 'conflict'))
        return 'CONFLICTED';
    if (followUp.installProfiles.length > 0)
        return 'INSTALL_REQUIRED';
    if (followUp.restart)
        return 'RESTART_REQUIRED';
    if (plan.items.some((item) => item.fileClass === 'executable' && (item.relation === 'remote-only' || item.relation === 'mergeable'))) {
        return 'PENDING_EXECUTABLE_APPROVAL';
    }
    const remote = plan.items.some((item) => item.relation === 'remote-only' || item.relation === 'mergeable');
    const local = plan.items.some((item) => item.relation === 'local-only');
    if (remote && local)
        return 'DIVERGED_MERGEABLE';
    if (remote)
        return 'REMOTE_AHEAD';
    if (local)
        return 'LOCAL_AHEAD';
    return 'UP_TO_DATE';
}
function detectDshVersion() {
    return process.env.DSH_VERSION ?? DSH_COMPAT;
}
function getAt(value, path) {
    let current = value;
    for (const key of path) {
        if (typeof current !== 'object' || current === null)
            return undefined;
        current = current[key];
    }
    return current;
}
async function writePrivateJson(path, value) {
    const { writeFileAtomic } = await import('@deepseek-ai/dsh-atomic-write');
    await writeFileAtomic(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 });
}
async function writeManifest(repo, payloadRoot) {
    const text = encodeYaml({
        schemaVersion: 1,
        kind: 'dsh-sync',
        payloadRoot,
        dshVersion: DSH_COMPAT,
    });
    await writeFile(join(repo, '.dsh-sync-manifest.yml'), text, { mode: 0o600 });
}
//# sourceMappingURL=sync-service.js.map