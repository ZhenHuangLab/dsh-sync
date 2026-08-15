# Critique: sidecar-Git DSH sync plugin (DSH 0.1.0-rc.6)

**Scope.** Review of the proposed architecture: sidecar Git clone under `$DSH_HOME/.dsh-sync`, allowlisted capture/apply of `settings.yaml`, `profiles/{web,headless}/{package.json,cordis.patch.yml}`, and agent presets; hard deny of credentials/sessions/storages/node_modules; Host slash commands `/sync status|diff|pull|push|doctor`; Web `settings.section` UI; three-way baseline; transaction backups; optional startup pull.

**Method.** Grounded in the actual 0.1.0-rc.6 sources (`dsh-settings-file`, `dsh-settings`, `dsh-atomic-write`, `dsh-app-boot`, `dsh-home-paths`, `dsh-credentials-local`, `dsh-agent-presets`, `dsh-client-modules`, `dsh-client-hmr`, `dsh-client-ui-settings*`, `dsh-cmdline`, `dsh-commands`) and the live `/var/lib/deepseek-harness` layout.

---

## 0. Verified grounding (what the proposal actually syncs)

- **`settings.yaml` is one raw document for every namespace**, at `$DSH_HOME/settings.yaml`. Writes are atomic-rename under a cross-process `<file>.lock` (`dsh-atomic-write`); a chokidar watcher hot-publishes external edits (`dsh-settings-file`). The seam keeps a **per-namespace base/user/revision** model with optimistic concurrency (`expectedRevision`); `publish()` keeps last-good per invalid namespace and bumps revisions. **Secret redaction (`role('secret')`) is wire-only — the raw YAML on disk is not redacted.**
- **Live `settings.yaml` here contains machine-local content**: `baseURL: http://100.71.26.121:8317/v1`, model lists, `apiKeyEnv` names. This is normal, and it is exactly what whole-file sync will fight over.
- **Profiles** are `$DSH_HOME/profiles/<name>/{package.json (bundles+deps), cordis.patch.yml, cordis.yml, pnpm-workspace.yaml, node_modules}`. `cordis.yml` is **rewritten on every boot** (`prepareProfile`). `cordis.patch.yml` is hot-reloaded live via `hmr.registerConfig → entry.update` = **whole-tree re-compose**. There is also a **home-level `$DSH_HOME/cordis.patch.yml`** applying to every profile — the proposal omits it.
- **User agent presets** live at `$DSH_HOME/.agent-presets/<id>/agent.cordis.yml` (+ metadata) — loader patch compositions; discovery re-reads per call (hot-apply safe). Shipped presets are installation-owned (`trust: system`) and must never sync.
- **Client-plugin additions require a restart**: `dsh-client-modules` caches package metadata "per name and never expires — plugin-set changes take effect on restart"; bundle content hot-applies only through the dev HMR chain. Web settings sections register via the `settings.section` slot; host slash commands via `ctx.commands.register`.

---

## 1. Correctness

1. **settings.yaml is not portable as a whole file.** Provider endpoints, model ids, `apiKeyEnv` names are device-local. Whole-file sync guarantees cross-device pollution and perpetual conflicts. Policy must be **namespace-level** (sync/ignore/local-override per namespace), not file-level.
2. **Literal secrets can live in settings.yaml and the seam will not save you.** `redactSecrets` strips `role('secret')` fields only on the wire; disk text holds whatever the user typed. A committed secret persists in git history and any remote forever. The `apiKeyEnv`-only discipline is convention, not enforcement. Capture must scan for secret-typed fields (via registered schemas) and warn/refuse.
3. **Git three-way merge ≠ YAML merge.** Line-based merge of YAML is not comment-preserving, structure-aware, or anchor/alias-aware; `cordis.patch.yml` and `agent.cordis.yml` allow `!!js` tags and are loader patch lists, so a text merge can silently produce a semantically wrong tree Git reports as clean. Merge base must be git `merge-base`, but per-file *apply policy* must be domain-aware (settings: namespace merge through the seam; patch lists: single-writer merge or last-writer-wins).
4. **Capture/apply of settings.yaml must not re-render** — the file is comment-preserving by design; capture raw text, and skip `.lock`/`.tmp` siblings. Reads are safe lock-free because writes are rename-atomic, but never hold the settings lock while git runs.
5. **Apply must validate before write.** A copied file with one bad namespace is "kept-last-good" by the seam, but the invalid raw section lingers in the in-memory document and the next UI write re-persists it. Dry-run resolve every registered namespace against its schema before writing; surface errors, don't absorb them.
6. **Do not sync `cordis.yml`** (regenerated each boot → churn); pin exactly `package.json` + `cordis.patch.yml` per profile, and decide `pnpm-workspace.yaml` explicitly (stable template, harmless — recommend ignore). **Missing from allowlist: `$DSH_HOME/cordis.patch.yml`** (home layer, applies to every profile) — arguably the most portable layer of all.
7. **Version skew**: schemas/keys drift between DSH releases (0.1.0-rc.6 → next). Commit metadata must record the producing DSH version; pull/apply warns on mismatch.

## 2. Concurrency

1. **Multiple live processes are real**: `dsh web` long-lived + one-shot headless invocations overlap; two headless runs can overlap. All sidecar mutations must serialize on **one dedicated cross-process lock** (reuse the `withFileLock` pattern; the default 2 s timeout is too short for git — use a longer dedicated lock).
2. **Git has its own lock** (`.git/index.lock`): treat contention as retryable; never blindly delete (ownership/PID check only).
3. **In-process queue needed too**: `/sync` handlers, startup pull, and auto-push share one async mutex in the host process.
4. **Apply vs. concurrent UI write**: a settings write between pull and apply is silently lost by file overwrite. Apply must be **compare-and-apply**: verify the live file still equals the baseline hash recorded at pull time; on mismatch, abort with a conflict instead of clobbering.

## 3. Git

1. **Never `git add -A` from `$DSH_HOME`.** Stage explicit allowlisted paths only; add deny names to the repo `.gitignore` as defense-in-depth (a deny list is *not* the enforcement mechanism — see Security).
2. **Repo hygiene**: pin `core.hooksPath` to an empty dir (disable hooks), `.gitattributes` `* text eol=lf` + `core.autocrlf false` (cross-device churn/conflicts), stable per-device `user.name/email` identity (or per-repo `-c` flags).
3. **Push policy**: fast-forward only; any force path requires `--force-with-lease` plus explicit confirmation.
4. **Crash/interrupt recovery**: an interrupted merge leaves `MERGE_HEAD`/dirty index; ops must refuse on dirty repo, and `doctor` must detect and reset. Git-side rollback (`git revert`) never restores *live* state — revert + re-apply are one logical operation.
5. **Remote placement**: v1 bare remote on operator-owned storage (NAS/private repo); credentials live outside `$DSH_HOME` (SSH agent / credential helper), `known_hosts` pinned; repo dirs `0700`, files `0600`. **History retention means a leaked secret is unrecoverable** — the allowlist is the real control, not scrubbing later.

## 4. Security (highest-severity item)

1. **Syncing `cordis.patch.yml` / `agent.cordis.yml` across devices is a remote-code-execution transport.** Patch files support `!!js` (arbitrary JS evaluated at boot) and can disable/enable anything. A compromised or hostile remote/peer owns every device that pulls. In-band mitigations are limited: pin the remote (operator-owned, SSH known_hosts, optional commit signing), **show the full diff and require explicit confirmation before applying patch files**, treat the remote as trusted. Document as an accepted, operator-scoped risk in v1.
2. **Enforce by allowlist, not deny list.** "Hard deny credentials/sessions/storages" as a deny list is fragile against future files (`.env`, `tokens/`, new stores) and against `$DSH_HOME/profiles/node_modules` (a real symlink farm). The invariant must be: *only enumerated absolute paths are ever read/staged/written*.
3. **Symlinks**: a hostile repo can materialize symlinks; after every apply, `realpath`-verify every written path stays inside the allowlist; refuse to capture symlinked files; never follow links during capture.
4. **Permissions**: the sidecar (`repo`, `state.json`, `backups/`) must be `0700`/`0600` like the rest of the home; git-init's default umask is too permissive.
5. **UI**: diff views must redact secret-typed settings fields (reuse `redactSecrets` via schemas); `/sync push` and apply need explicit confirmation.

## 5. Reload (what applying actually does at runtime)

| Applied file | Runtime effect | Notes |
|---|---|---|
| `settings.yaml` | chokidar hot-publish; per-namespace revision bump + UI invalidation | Safe; forms may show overrides the user never made |
| profile `cordis.patch.yml` | `hmr` whole-tree re-compose (`entry.update`) | **Tears down in-flight agent turns/subagents/goals**; gate on quiescence or confirmation |
| `package.json` deps change | **No effect until restart** (loader entries + client-modules plugin-set cache never expires) | Detect dependency-set delta → "restart required"; cannot hot-apply |
| `.agent-presets/**` | discovery re-reads per call | Hot-apply safe, no restart |
| Adding the sync plugin itself | `dsh plugin --profile web add <pkg>` + client bundle must ship pre-built | Plugin-set change → web restart; the plugin syncs the very package.json that installs it — exclude itself from the restart-gate until installed |

**Startup pull ordering**: the plugin runs *inside* the booted tree, so it cannot pull before compose. v1 must offer `dsh sync pull` as an explicit pre-boot step (or accept post-boot async pull + HMR reload); a true pre-compose pull needs a launcher-level hook (upstream feature — v2).

## 6. Rollback

1. **Two layers**: repo state (git) vs. live state (files). "Rollback" = revert repo *and* re-apply; never either alone.
2. **Journaled transactional apply**: `state.json` records `{op, ts, device, per-file {path, backup, hash-before, hash-after}, status}`. Sequence: validate everything → backup all → write all (each atomic) → verify → record. Any failure → restore all backups → re-validate → report.
3. **Backups must live outside the synced repo** (or they get captured/committed — recursion). Rotate N, keep last-known-good.
4. **Crash mid-apply**: next startup/`doctor` sees `status ∈ {APPLYING, RESTORING}` and completes the restore. Restore of settings triggers a watcher publish; restore of a patch triggers an HMR reload — document both.

## 7. Multi-device

1. **Per-file policy, not one policy**: settings.yaml → namespace-level (machine-local namespaces ignored/overridden locally); patch files → merge (usually single-writer); `package.json` → merge + restart gate; presets → merge.
2. **Non-fast-forward push**: auto-rebase the local capture onto remote then re-validate, or surface a conflict UI; never blind force.
3. **Per-device identity and ignore pins** ("this device never syncs settings.yaml").
4. **Profile-scoped sync**: a web-only device shouldn't be forced to keep the headless patch in lockstep.
5. **First-run bootstrap**: clone → `doctor` → pnpm install for new deps → restart gate.

---

# Concrete v1/v2 architecture

## Layout (v1)

```
$DSH_HOME/.dsh-sync/              0700
  repo/        git clone (hooks disabled, .gitattributes eol=lf, .gitignore deny names)
  lock         cross-process lock (withFileLock pattern, longer timeout)
  state.json   journal + device identity + per-file last-applied SHA (never committed)
  backups/<ts>/<file>   pre-apply snapshots, rotated
```

**Allowlist (v1, exact paths — positive list, enforced by construction):**
`settings.yaml`; `profiles/web/package.json`, `profiles/web/cordis.patch.yml`; `profiles/headless/package.json`, `profiles/headless/cordis.patch.yml`; `.agent-presets/**` (composition + metadata files only).
**Never:** `.credentials.yaml`, `sessions/**`, `storages/**`, `profiles/*/node_modules/**`, `profiles/node_modules/**`, `cordis.yml`, `pnpm-workspace.yaml`, `.dsh-sync/**`, `*.lock`, `*.tmp`, `.env`, home-level `cordis.patch.yml` (v2 adds it).

## Persisted state machine (in `state.json`)

```
IDLE ⇄ CAPTURING ⇄ COMMITTING ⇄ IDLE
IDLE ⇄ PULLING ⇄ VALIDATING ⇄ APPLYING ⇄ (VERIFYING ⇄ IDLE | RESTORING ⇄ IDLE)
REFUSED: any op attempted while repo dirty / MERGE_HEAD / journal non-terminal
Recovery: startup sees APPLYING/RESTORING → auto-restore from journal
```

**Ops** — `capture` (lock → rename-atomic reads → parse-check → explicit-path `git add` → commit w/ device identity + DSH version → push only on `/sync push`, fast-forward), `pull` (fetch + merge → refresh repo state → diff live-vs-repo per file), `apply` (per file: compare-and-apply vs pre-pull baseline → validate → backup → `writeFileAtomic` → verify → record; patch-file applies require diff confirmation), `doctor` (repo clean? lock ownership? version skew? missing deps vs package.json? stale index.lock? journal? live-vs-last-applied drift), `restore`.

## The 8 invariants

- **I1** Only allowlisted absolute paths are ever read/staged/written; verified by construction + `realpath` check after apply.
- **I2** Every sidecar mutation holds the cross-process lock; ops never interleave.
- **I3** Pull never touches live files; only apply (or explicit user edit) does.
- **I4** All validation precedes all writes; a failed op writes nothing; a failed apply restores everything (journal).
- **I5** Repo clean at op boundaries; ops refuse otherwise.
- **I6** No secret material is ever committed: allowlist excludes secret-bearing stores; capture warns (v2 refuses) on secret-typed fields in captured files.
- **I7** Apply is idempotent (same SHA → no-op).
- **I8** Every apply is reversible: journal + backups exist before the first write.

## v2 additions

Namespace-aware settings sync through the seam (`base/user`, not git text merge), conflict side-by-side UI; launcher-level `dsh sync` / pre-boot hook (upstream) for true pre-compose pull; debounced auto-push + quiescence-gated auto-apply with restart gate on dependency-set change; signed/pinned remote (optional commit signing); device roles (publish-only server / consume-only); periodic doctor at startup; `dsh sync reset --hard` (re-clone + full re-apply) behind confirmation.

## Concrete DSH integration points (0.1.0-rc.6)

- Host plugin `@org/dsh-sync` with a `dsh.client` dual-face (ship a **pre-built client bundle**; the UI half registers `settings.section` via slots and shows command rows). Install with `dsh plugin --profile web add @org/dsh-sync` (and headless if desired) — adding the plugin is itself a restart-requiring change; exclude the plugin's own entry from the dependency-delta restart gate until the first post-install boot.
- Reuse `withFileLock`/`writeFileAtomic` (`@deepseek-ai/dsh-atomic-write`), `resolveDshHome`/`dshHomePath` (`@deepseek-ai/dsh-home-paths`), `ctx.settings` describe/validate for apply and redaction, `ctx.commands.register`, and the `settings.section` slot.

---

**Top 3 must-fix before v1:** (1) allowlist-by-construction, not deny list; (2) patch-file apply = RCE transport → pinned remote + diff-confirmation gate; (3) settings.yaml is machine-local → namespace-level policy, not whole-file sync.
