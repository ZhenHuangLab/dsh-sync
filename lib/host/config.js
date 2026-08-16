import { readFile } from 'node:fs/promises';
import { defaultConfig, SCHEMA_VERSION, } from "../shared/types.js";
import { SyncError } from "../shared/errors.js";
import { rejectHttpsUserinfo } from "./secret-scan.js";
import { writePrivate } from "./paths.js";
import { assertPosixRel } from "./policy.js";
import { assertTrustedAuthority } from "./trust.js";
export async function readConfig(path) {
    try {
        const raw = JSON.parse(await readFile(path, 'utf8'));
        return normalizeConfig(raw);
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return defaultConfig();
        throw error;
    }
}
export async function writeConfig(path, config) {
    const next = normalizeConfig(config);
    await writePrivate(path, `${JSON.stringify(next, null, 2)}\n`);
}
export function normalizeConfig(raw) {
    const base = defaultConfig();
    const next = {
        ...base,
        ...raw,
        schemaVersion: SCHEMA_VERSION,
        remoteUrl: typeof raw.remoteUrl === 'string' ? raw.remoteUrl.trim() : base.remoteUrl,
        branch: typeof raw.branch === 'string' && raw.branch.trim() !== '' ? raw.branch.trim() : base.branch,
        payloadRoot: raw.payloadRoot === '.' ? '.' : 'payload',
        selectedNamespaces: Array.isArray(raw.selectedNamespaces)
            ? unique(raw.selectedNamespaces.map(String))
            : base.selectedNamespaces,
        localOnlyPaths: isRecord(raw.localOnlyPaths)
            ? Object.fromEntries(Object.entries(raw.localOnlyPaths).map(([ns, paths]) => [
                ns,
                Array.isArray(paths) ? paths.map(String) : [],
            ]))
            : {},
        localOnlyFiles: Array.isArray(raw.localOnlyFiles)
            ? unique(raw.localOnlyFiles.map((value) => String(value).trim()).filter(Boolean))
            : base.localOnlyFiles,
        selectedProfiles: Array.isArray(raw.selectedProfiles)
            ? unique(raw.selectedProfiles.filter((name) => name === 'web' || name === 'headless'))
            : base.selectedProfiles,
        includeHomePatch: Boolean(raw.includeHomePatch),
        selectedAgentPresets: Array.isArray(raw.selectedAgentPresets)
            ? unique(raw.selectedAgentPresets.map((value) => String(value).trim()).filter(Boolean))
            : base.selectedAgentPresets,
        autoApplySafeSettings: Boolean(raw.autoApplySafeSettings),
        periodicFetchMinutes: clampInt(raw.periodicFetchMinutes, 0, 24 * 60, 0),
        trustedHosts: Array.isArray(raw.trustedHosts) ? unique(raw.trustedHosts.map(String)) : [],
        publicRemoteWarningAck: Boolean(raw.publicRemoteWarningAck),
    };
    if (!/^[A-Za-z0-9._/-]+$/.test(next.branch)) {
        throw new SyncError('validation', `invalid branch name: ${next.branch}`);
    }
    if (next.remoteUrl !== '')
        rejectHttpsUserinfo(next.remoteUrl);
    for (const path of next.localOnlyFiles)
        assertPosixRel(path, 'local-only file');
    for (const host of next.trustedHosts)
        assertTrustedAuthority(host);
    return next;
}
function unique(values) {
    return [...new Set(values)];
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n))
        return fallback;
    return Math.min(max, Math.max(min, Math.floor(n)));
}
//# sourceMappingURL=config.js.map