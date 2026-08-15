# DSH Config Sync Plugin — Refined Architecture

## Executive decision

Build a **dual-face DSH plugin** with a Host sync engine and a theme-independent Web settings section. Keep Git in a **sidecar checkout** under `$DSH_HOME/.dsh-sync/`; never turn `$DSH_HOME` itself into a repository.

The design should combine:

- `@narumitw/pi-sync`: sidecar state, canonical snapshots, one lock, explicit conflict decisions, transaction journals, recovery, and secret scanning.
- `pi-config-sync`: positive file selection, external Git credentials, non-interactive Git, fast-forward-only behavior, and no destructive force workflow.
- DSH-specific behavior: namespace-aware settings, explicit executable-config review, Web-first control, profile/restart awareness, and a custom Host↔Web transport.

Do **not** ship v1 as “copy a few files, run git pull/push.” DSH settings, profile patches, plugin manifests, and agent presets have different validation, security, and reload semantics.

---

## 1. Corrections to the earlier plan

### 1.1 Positive allowlist is the security boundary

A hard deny list is still useful as defense in depth, but it is not the primary policy. New DSH storage paths, hidden files, dependency symlinks, or future credential files will always outrun a deny list.

The capture engine must enumerate only known logical items. It must never walk `$DSH_HOME` and subtract denied paths.

### 1.2 Do not sync the live `settings.yaml` as one opaque file

`settings.yaml` is one file but contains many independently registered namespaces, per-namespace revisions, schema validation, custom validation callbacks, secret roles, and `applies: live|restart` metadata.

Use a **repository projection** such as `payload/settings.namespaces.yaml`, containing only explicitly selected namespaces and only their non-secret, non-local paths. Apply primarily through path-level `ctx.settings.mutate()` with `expectedRevision` rather than overwriting the file; use `replace()` only when the plugin owns a complete, unredacted namespace view and intentionally wants wholesale reset semantics.

This is not an argument that `baseURL` must be local. In this deployment the Tailscale `baseURL` is intentionally portable. Machine-local handling must be an explicit per-path policy; it must not silently remove `baseURL`.

### 1.3 Patches, presets, and package manifests are executable supply-chain input

These are not ordinary preferences:

- `cordis.patch.yml` / `agent.cordis.yml` may carry `!!js` and alter the composed plugin tree.
- `tool-bootstrap.mjs` is JavaScript.
- profile `package.json` can introduce packages and lifecycle scripts.
- `pnpm-workspace.yaml` may grant `allowBuilds` permissions.

Treat them as **executable configuration**. They may be fetched and previewed automatically, but v1 must not auto-apply them. Applying requires an explicit risk confirmation naming the files and remote commit.

### 1.4 A third-party browser settings namespace is not enough in rc.6

`ctx.settingsScope` in the browser goes through the Host API proxy, whose settings namespace allowlist is static. A new `dsh-sync` namespace does not automatically become browser-readable. The generated `dsh-api-remotes` facade is also a closed application selection, not an arbitrary third-party RPC registry.

Therefore v1 should use a **plugin-owned HTTP/SSE endpoint** registered through `ctx.webServer`, with strict request trust checks. An upstream extensible remote/API registration seam would be preferable later.

### 1.5 Startup pull cannot update the plugin tree before that tree boots

The sync plugin is loaded from the profile it would be trying to change. A Host startup hook therefore runs too late to modify `package.json` or profile patches before composition.

V1 automatic startup behavior may fetch and apply safe settings after boot. Pre-boot profile application requires a separate `dsh-sync` CLI/wrapper and belongs in v2 or an explicit bootstrap flow.

### 1.6 “Theme independent” means semantic binding, not no theme contract

The Web UI should not import `ui-theme`, inspect `data-ds-dark-theme`, compute color scheme, or use literal colors. It should consume official primitives and stable `--dsw-alias-*` semantic tokens. This makes it adapt to light, dark, and third-party alias overrides without binding to a particular theme implementation.

It cannot be independent of DSH slot/primitives API versions; those remain plugin compatibility contracts.

---

## 2. Package shape

Recommended package: `@zhenhuanglab/dsh-sync` (placeholder name).

```text
package.json
cordis.patch.yml                 # dsh.bundle patch
src/
  host/
    index.ts                     # apply(ctx)
    sync-service.ts
    web-route.ts
    command.ts
    policy.ts
    settings-projection.ts
    git.ts
    journal.ts
    secret-scan.ts
  client/
    index.tsx                    # apply(ctx)
    SyncSection.tsx
    SyncSection.module.css
    store.ts
    command-decoration.ts
    locales.ts
  cli/
    dsh-sync.ts                  # optional/pre-boot path
```

Package metadata:

- root Host export with `apply()`;
- `./client` browser export;
- `dsh.client` metadata for the Web bundle;
- `dsh.bundle.patch` so `dsh plugin --profile web add ...` activates the package;
- a pre-built client bundle in the published package;
- initially pin peer compatibility tightly to DSH `0.1.0-rc.6` because several seams are still release-candidate contracts.

Install into the Web profile for the Web UI. Install into headless too only if `/sync` must exist there. Both profiles share the same `$DSH_HOME/.dsh-sync` lock and state.

---

## 3. Local state and repository layout

Local-only state, mode `0700` directory and `0600` files:

```text
$DSH_HOME/.dsh-sync/
  config.json                    # remote URL, branch, selections, local overrides
  state.json                     # baseline and derived status
  operation.lock                # cross-process lock
  journal.json                  # current durable operation phase
  repo/                          # plugin-owned clean Git checkout
  staging/                       # current canonical capture / fetched plan
  pending/                       # fetched but unapproved executable changes
  backups/<operation-id>/        # pre-apply copies and metadata
  hooks-empty/                   # core.hooksPath target
```

Recommended remote repository layout:

```text
README.md
.dsh-sync-manifest.yml           # schema/version/selection metadata
.gitattributes
.gitignore
payload/
  settings.namespaces.yaml       # projection, not a raw live settings file
  home/
    cordis.patch.yml             # optional, executable class
  profiles/
    web/
      package.json
      cordis.patch.yml
      pnpm-workspace.yaml        # optional, executable-policy class
    headless/
      package.json
      cordis.patch.yml
      pnpm-workspace.yaml
  agent-presets/
    <id>/
      preset.yml
      agent.cordis.yml
      tool-bootstrap.mjs
```

The current `my-dsh-config` repository can remain usable with `payloadRoot: "."` compatibility mapping, but migrating to `payload/` is safer because repository metadata can never be confused with live DSH paths.

Never accept the remote URL or credentials from the synced manifest. Remote URL, branch, trusted hosts, and local override policy are local-only configuration.

---

## 4. Capture policy

### 4.1 Settings projection

Read `ctx.settings.describe({ redactSecrets: true })`. For every explicitly selected registered namespace:

1. take the raw `user` layer rather than the fully resolved value;
2. remove schema-declared secret paths;
3. remove locally configured machine-only paths;
4. serialize deterministically into `payload/settings.namespaces.yaml`;
5. include namespace revision/hash metadata only in local state, not as authoritative remote data.

Default selection should be conservative and user-visible. For this deployment likely shared namespaces include the CPA provider namespace and `agent-default-model`. UI preferences such as locale/theme may be optional. Onboarding state should stay local by default.

If a namespace is unregistered on the current DSH version, do not write it through the settings seam. Keep it pending and report a version/plugin mismatch.

### 4.2 Raw file classes

Allow only exact logical paths from code plus explicit selection. Do not recursively walk arbitrary roots.

Recommended v1 classes:

- Safe/live: settings namespace projection only.
- Manual/restart-aware: profile `package.json`.
- Manual/executable: home/profile `cordis.patch.yml`, `pnpm-workspace.yaml`, user agent preset files.

Never sync:

- `.credentials.yaml`;
- `.anonymous-user-id`;
- sessions, storages, state databases, logs;
- any `node_modules`, `.pnpm`, package caches, generated `cordis.yml`;
- `.dsh-sync` itself;
- `.env*`, private keys, credential/token files;
- shipped/system agent presets;
- symlinks, gitlinks/submodules, sockets, devices, or files escaping `$DSH_HOME` after canonicalization.

Reject case-colliding paths and platform-invalid names before committing or applying.

---

## 5. Secret and supply-chain controls

Before every commit and before every apply:

1. enforce the positive path inventory;
2. reject symlinks, gitlinks, submodules, and special files;
3. scan selected settings values and text payloads for private-key headers and high-confidence token formats;
4. scan all files in the candidate payload, not only the newly staged diff;
5. show only path + rule identifier in errors, never the matched value;
6. reject HTTPS remotes containing URL userinfo/token material;
7. use SSH agent, `gh`, or Git credential helpers; store no Git secret in browser or plugin config.

Use `execFile`, never shell interpolation. Set `GIT_TERMINAL_PROMPT=0`, bound output sizes and timeouts, configure `core.hooksPath` to an empty plugin-owned directory, and verify `origin` still matches local configuration before each operation.

A public repository warning should remain visible. The scanner cannot erase an already-published secret from Git history; the recovery guidance must be “rotate first, then rewrite history manually.”

---

## 6. Three-way model and conflicts

Define:

- **B**: `baseCommit`, the last remote commit whose projected payload was successfully reconciled with this machine;
- **L**: current canonical local projection/capture;
- **R**: fetched remote branch head.

For every logical item:

- `L == B && R != B`: remote-only change;
- `L != B && R == B`: local-only change;
- `L == R`: already converged;
- both changed differently: conflict;
- disjoint logical changes: mergeable.

Do not run a normal Git text merge over the sidecar worktree. Compute a domain plan first, then synthesize a clean candidate tree on top of `R`.

Settings merge rules:

- recursively merge maps by key path;
- arrays are atomic in v1;
- scalar/array edits on both sides are a path conflict;
- deleted namespace/path is an explicit operation;
- secret/local-only paths do not participate because they never enter the projection.

Executable/raw files use whole-file conflict decisions in v1. Never silently line-merge `cordis.patch.yml` or `agent.cordis.yml`.

Remote deletion may remove only a path recorded as sync-tracked in the baseline and must appear in the preview. Never delete unrelated local files because they are absent remotely.

No force push in v1. A push is fast-forward only. If the remote moves between fetch and push, fetch again and recompute; do not rebase blindly and do not force.

---

## 7. Apply and recovery

Separate “fetch/plan” from “apply.” Pulling from Git must first create a pending plan without touching live DSH files.

### 7.1 Settings apply

For each selected namespace:

- fetch a fresh redacted descriptor and revision;
- derive path-level `set`/`unset` operations from the plan;
- call `ctx.settings.mutate(ns, ops, expectedRevision)`;
- preserve secret and local-only fields that were not present in the projection;
- use descriptor `applies` to label live versus restart behavior.

Important rc.6 limitation: the public settings seam validates and persists one namespace at a time; it does not expose an all-namespaces transactional dry-run/import. V1 therefore uses revision-fenced sequential writes plus compensating rollback. If a concurrent external write makes rollback unsafe, stop and report a partial-apply recovery state rather than overwriting the newer value.

A future core API should provide atomic `preview/importSections` with expected revisions. That is the route to strict all-or-nothing settings application.

### 7.2 Raw/executable apply

Before touching a live path:

1. acquire the global operation lock;
2. compare the live file hash to the hash observed when the plan was made;
3. write a journal and backup manifest durably;
4. copy only approved explicit files using same-filesystem temp + rename where possible;
5. verify bytes, path containment, type, and mode;
6. retain enough data for deterministic rollback;
7. clear the journal only after verification.

Profile patch changes may trigger a live whole-tree re-compose and disrupt active work. The Web confirmation must state this. `package.json` dependency changes require package installation and a DSH restart; v1 should not automatically run package installation. Show the exact `dsh plugin --profile <name> install` follow-up.

On startup, if a journal is incomplete, enter `RECOVERY_REQUIRED` and restore before allowing another sync operation.

---

## 8. State machine

Persist operation phase separately from the derived relation.

Operation phases:

```text
IDLE
  -> CAPTURING -> SCANNING -> FETCHING -> PLANNING
  -> AWAITING_CONFIRMATION
  -> APPLYING_SETTINGS -> VERIFYING
  -> APPLYING_EXECUTABLE -> VERIFYING
  -> COMMITTING -> PUSHING
  -> IDLE

Any phase -> CONFLICT | REFUSED | ERROR
Interrupted apply -> RECOVERY_REQUIRED -> RESTORING -> IDLE | ERROR
```

Derived relation:

```text
UNCONFIGURED
UP_TO_DATE
LOCAL_AHEAD
REMOTE_AHEAD
DIVERGED_MERGEABLE
CONFLICTED
PENDING_EXECUTABLE_APPROVAL
RESTART_REQUIRED
INSTALL_REQUIRED
```

Only one operation may run across all local DSH processes. Use an in-process async queue plus one cross-process lock. Lock metadata should include PID, host, start time, and a process-start identity where available. Never delete another apparently live lock merely because it is old.

---

## 9. Host↔Web transport

Register a unique route such as `/dsh-sync/api/v1` and an SSE route `/dsh-sync/api/v1/events` when `ctx.webServer` exists.

Suggested operations:

```text
GET  /status
GET  /plan
PUT  /config
POST /check
POST /apply-settings
POST /approve-executable
POST /push
POST /resolve
POST /doctor
POST /recover
GET  /events                  # SSE progress/invalidation
```

Security requirements are mandatory because `dsh-host-webserver` itself provides no TLS/auth/origin policy:

- default to loopback requests only;
- validate `Host` and same-origin `Origin`/`Sec-Fetch-Site` where present;
- require JSON content type and a plugin-specific request header for mutations;
- reject GET mutations;
- bound request bodies and response/diff sizes;
- do not enable non-loopback control unless `trustedHosts` are explicitly configured locally;
- redact all diff and error payloads server-side.

Do not promise Electron support for this route in v1; this design targets the DSH Web composition.

---

## 10. Slash command

Host half registers `/sync` through `ctx.commands.register`:

```text
/sync status
/sync check
/sync diff
/sync pull       # applies safe settings only; stages executable changes
/sync push
/sync doctor
/sync recover
```

Bare `/sync` returns status in non-Web clients. In Web, decorate the Host command with `ctx.commandUi.decorate({ ui: { kind: 'popupSelect', ... } })`.

The popup should contain only low-risk quick actions such as status, check, safe pull, and push. Full executable-config review belongs in the settings page. The shared command UI owns all popup chrome, keyboard behavior, focus, and confirmation rendering.

There is no general public “open this settings section” affordance for arbitrary plugins in rc.6, so do not make that a v1 promise.

---

## 11. Theme- and UI-adaptive Web section

Register a dedicated `settings.section`; do not modify an existing theme/settings package and do not import `@deepseek-ai/dsh-client-ui-theme`.

Use:

- `Button`, `Input`, `StateDot`, `Pill`, `DisclosureRow`, `Modal`, `RiskConfirmation`, `DiffBlock`, `Toast`, and official icons from `dsh-client-ui-primitives`;
- CSS Modules and minimal layout rules;
- semantic `--dsw-alias-*` tokens only for any feature-owned color;
- native checkbox/select where no primitive exists;
- text plus state icon/dot, never color alone;
- `aria-live` for operation completion/error;
- responsive stacking at the platform-style narrow breakpoint;
- no custom animation/spinner; use `StateDot state="ongoing"`;
- localized copy and logical CSS properties where practical.

Never use:

- hex/RGB/HSL color literals;
- `--dsw-static-*` palette tokens;
- `body[data-ds-dark-theme]` or `prefers-color-scheme` feature selectors;
- a `ui-theme` runtime import;
- `outline: none`;
- global CSS that styles shell chrome;
- emoji as popup visuals.

Suggested page structure:

1. overall sync status, remote/branch, last operation;
2. safe settings changes and `Apply settings` action;
3. conflicts requiring path-level decisions;
4. executable/profile changes with file diff and risk confirmation;
5. restart/install requirements;
6. repository/configuration controls;
7. doctor/recovery details.

The client store should use the plugin HTTP API plus SSE invalidations. It should not bind a private `dsh-sync` namespace through `settingsScope`, because that namespace is not exposed by the current Host settings proxy.

---

## 12. V1 and V2 scope

### V1

- one Git remote and branch;
- sidecar clone;
- Web settings section;
- `/sync` host command + popup decoration;
- namespace-projected settings;
- explicit fixed/path-safe raw file selection;
- check/diff/safe pull/push/doctor/recover;
- secret scan;
- no force push;
- no session sync;
- no automatic package install;
- no automatic executable-config apply;
- no auto-push;
- optional periodic fetch/status refresh, off by default;
- post-boot auto-apply of safe settings only, opt-in.

### V2

- pre-boot CLI/wrapper for profile changes;
- transactional settings import if DSH exposes a core preview/import seam;
- richer per-path conflict editor;
- optional explicit package installation with streamed logs and risk gate;
- multiple remotes/backends if actually needed;
- scheduling and device labels;
- optional encrypted payloads, designed separately rather than hiding Git credentials in the UI.

---

## 13. Invariants

1. **Allowlist by construction:** no operation can discover an unselected DSH path.
2. **One writer:** one in-process queue plus one cross-process operation lock.
3. **Fetch is non-mutating:** remote reads create plans/pending data only.
4. **Validate and scan before live mutation:** invalid or secret-bearing candidates are refused.
5. **Clean sidecar:** every operation starts from a verified plugin-owned repository state.
6. **No secret persistence:** credentials and schema-secret/local-only values never enter Git payloads, browser diffs, or logs.
7. **Idempotent apply:** repeating an already completed plan produces no live change.
8. **Reversible mutation:** every raw-file mutation has a durable journal and pre-image; settings writes are revision-fenced and compensated where safe.
9. **No silent code execution:** executable configuration is never auto-applied.
10. **No history rewriting:** v1 never force-pushes or automatically rewrites Git history.

---

## 14. Verification plan

Host/unit tests:

- positive path policy, path traversal, symlink/gitlink/case collision;
- settings redaction and local override projection;
- map three-way merge, atomic arrays, deletion semantics;
- secret scanner with no secret value in diagnostics;
- lock contention and stale-lock behavior;
- push rejection when remote advances;
- operation crash at every journal phase and deterministic recovery;
- concurrent `ctx.settings` revision conflict and safe partial rollback;
- malicious remote tree and version mismatch.

Integration tests:

- two temporary DSH homes against one bare remote;
- bootstrap choices with both local and remote data;
- safe settings hot-publish;
- profile patch approval and disruption warning;
- package manifest producing install/restart flags;
- public remote warning and non-interactive auth failure.

Web tests:

- section slot registration and client injection;
- light/dark by toggling the body theme attribute, without plugin JS awareness;
- arbitrary semantic alias overrides;
- 320 px, 200% zoom, keyboard-only, screen-reader labels;
- reduced-motion and high-contrast smoke tests;
- read-only/unavailable API state;
- all pending/error outcomes announced via text and `aria-live`;
- lint guards for literal colors, static tokens, theme selectors, and `ui-theme` imports.

---

## Final recommendation

Proceed, but implement v1 as a **policy-driven snapshot/reconciliation service with a Web control plane**, not as a thin Git wrapper. The three non-negotiable corrections are:

1. settings are synchronized as a redacted namespace projection with path-level local overrides;
2. executable/profile configuration is fetched and reviewed separately, never auto-applied;
3. the Web UI uses a secured plugin-owned API and semantic primitives/tokens, with zero dependency on a specific theme runtime.
