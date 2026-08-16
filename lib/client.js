window.__ModuleLoader__.load({ id: "dsh-sync", factory: (require) => { var module = { exports: {} }; var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  SyncSection: () => SyncSection,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);
var import_dsh_client_web_react2 = require("@deepseek-ai/dsh-client-web-react");

// src/client/store.ts
var import_client = require("@deepseek-ai/dsh-client-runtime/client");

// src/shared/types.ts
var API_PREFIX = "/dsh-sync/api/v1";
var REQUEST_HEADER = "x-dsh-sync-request";
var REQUEST_HEADER_VALUE = "1";
function profileFromRepoRel(repoRel) {
  const match = /^profiles\/([^/]+)\//.exec(repoRel);
  return match?.[1];
}

// src/client/api.ts
async function call(method, path, body) {
  const headers = {};
  const init = { method, credentials: "same-origin", headers };
  if (method !== "GET") {
    headers[REQUEST_HEADER] = REQUEST_HEADER_VALUE;
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(body ?? {});
  }
  const response = await fetch(`${API_PREFIX}${path}`, init);
  const json = await response.json();
  if (!json.ok) {
    const error = new Error(json.error.message);
    error.code = json.error.code;
    throw error;
  }
  return json.value;
}
var api = {
  status: () => call("GET", "/status"),
  plan: () => call("GET", "/plan"),
  saveConfig: (patch) => call("PUT", "/config", patch),
  check: () => call("POST", "/check"),
  applySettings: (selection) => call("POST", "/apply-settings", selection ?? {}),
  approveExecutable: (selection) => call("POST", "/approve-executable", selection),
  restoreLocal: (selection) => call("POST", "/restore-local", selection),
  push: () => call("POST", "/push"),
  pull: () => call("POST", "/pull"),
  resolve: (id, decision, path, excluded) => call("POST", "/resolve", {
    id,
    decision,
    ...path?.length ? { path } : {},
    ...excluded ? { excluded } : {}
  }),
  doctor: () => call("POST", "/doctor"),
  recover: () => call("POST", "/recover")
};
function openEvents(onEvent) {
  const source = new EventSource(`${API_PREFIX}/events`);
  const handler = (event) => onEvent(event.type);
  source.addEventListener("status", handler);
  source.addEventListener("plan", handler);
  source.addEventListener("phase", handler);
  source.addEventListener("config", handler);
  return () => source.close();
}

// src/client/store.ts
function messageOf(error) {
  if (error instanceof Error) {
    const code = "code" in error ? String(error.code ?? "") : "";
    if (code === "settings-conflict" || code === "conflict") return error.message;
    return error.message;
  }
  return String(error);
}
var GitSyncStore = class {
  store;
  generation = 0;
  constructor() {
    this.store = (0, import_client.createSnapshotStore)({
      status: "idle",
      error: null,
      notice: null
    });
  }
  async retry() {
    return this.load();
  }
  async load() {
    const gen = ++this.generation;
    this.store.update((draft) => {
      if (draft.status === "idle") draft.status = "loading";
      draft.error = null;
    });
    try {
      const [sync, plan] = await Promise.all([api.status(), api.plan()]);
      if (gen !== this.generation) return;
      this.store.update((draft) => {
        draft.status = "ready";
        draft.sync = sync;
        draft.plan = plan;
        draft.error = null;
      });
    } catch (error) {
      if (gen !== this.generation) return;
      this.store.update((draft) => {
        draft.status = draft.sync ? "ready" : "error";
        draft.error = messageOf(error);
      });
    }
  }
};
function refreshIfLoaded(controller) {
  if (controller.store.getSnapshot().status === "idle") return;
  void controller.load();
}

// src/client/SyncSection.tsx
var import_react2 = require("react");
var import_dsh_client_ui_primitives2 = require("@deepseek-ai/dsh-client-ui-primitives");
var import_dsh_client_ui_primitives3 = require("@deepseek-ai/dsh-client-ui-primitives");
var import_dsh_client_web_react = require("@deepseek-ai/dsh-client-web-react");

// src/shared/line-diff.ts
var MAX_DIFF_LINES = 1e4;
var MAX_MYERS_CELLS = 2e6;
var EOF_NEWLINE_KEY = "eof-newline";
var WHOLE_FILE_KEY = "whole-file";
function splitLines(text) {
  if (text === "") return { lines: [], trailingNewline: false };
  const trailingNewline = text.endsWith("\n");
  return {
    lines: (trailingNewline ? text.slice(0, -1) : text).split("\n"),
    trailingNewline
  };
}
function lineDiff(oldText, newText) {
  const previous = splitLines(oldText ?? "");
  const next = splitLines(newText);
  const n = previous.lines.length;
  const m = next.lines.length;
  if (n + m > MAX_DIFF_LINES || n * m > MAX_MYERS_CELLS) {
    return [{
      kind: "add",
      text: `\u22EF ${n} \u2192 ${m} \u22EF`,
      key: WHOLE_FILE_KEY
    }];
  }
  const max = n + m;
  if (max === 0) return appendEofChange([], previous, next);
  const offset = max;
  const frontier = new Int32Array(2 * max + 1);
  frontier.fill(-1);
  frontier[offset + 1] = 0;
  const trace = [];
  for (let depth = 0; depth <= max; depth += 1) {
    const current = frontier.slice();
    for (let diagonal = -depth; diagonal <= depth; diagonal += 2) {
      const index = offset + diagonal;
      const fromInsert = diagonal === -depth || diagonal !== depth && (frontier[index - 1] ?? -1) < (frontier[index + 1] ?? -1);
      let oldIndex = fromInsert ? frontier[index + 1] ?? -1 : (frontier[index - 1] ?? -1) + 1;
      let newIndex = oldIndex - diagonal;
      while (oldIndex < n && newIndex < m && previous.lines[oldIndex] === next.lines[newIndex]) {
        oldIndex += 1;
        newIndex += 1;
      }
      current[index] = oldIndex;
      if (oldIndex >= n && newIndex >= m) {
        trace.push(current);
        return backtrack(trace, previous, next, offset);
      }
    }
    trace.push(current);
    frontier.set(current);
  }
  throw new Error("could not compute line diff");
}
function backtrack(trace, previous, next, offset) {
  let oldIndex = previous.lines.length;
  let newIndex = next.lines.length;
  const result = [];
  for (let depth = trace.length - 1; depth > 0; depth -= 1) {
    const prior = trace[depth - 1];
    if (!prior) throw new Error("invalid diff trace");
    const diagonal = oldIndex - newIndex;
    const fromInsert = diagonal === -depth || diagonal !== depth && (prior[offset + diagonal - 1] ?? -1) < (prior[offset + diagonal + 1] ?? -1);
    const previousDiagonal = fromInsert ? diagonal + 1 : diagonal - 1;
    const previousOld = prior[offset + previousDiagonal] ?? -1;
    const previousNew = previousOld - previousDiagonal;
    while (oldIndex > previousOld && newIndex > previousNew) {
      oldIndex -= 1;
      newIndex -= 1;
      result.push({ kind: "equal", text: previous.lines[oldIndex] ?? "", oldIndex, newIndex });
    }
    if (fromInsert) {
      newIndex -= 1;
      result.push({ kind: "add", text: next.lines[newIndex] ?? "", key: `+${newIndex}`, newIndex });
    } else {
      oldIndex -= 1;
      result.push({ kind: "del", text: previous.lines[oldIndex] ?? "", key: `-${oldIndex}`, oldIndex });
    }
  }
  while (oldIndex > 0 && newIndex > 0) {
    oldIndex -= 1;
    newIndex -= 1;
    result.push({ kind: "equal", text: previous.lines[oldIndex] ?? "", oldIndex, newIndex });
  }
  while (oldIndex > 0) {
    oldIndex -= 1;
    result.push({ kind: "del", text: previous.lines[oldIndex] ?? "", key: `-${oldIndex}`, oldIndex });
  }
  while (newIndex > 0) {
    newIndex -= 1;
    result.push({ kind: "add", text: next.lines[newIndex] ?? "", key: `+${newIndex}`, newIndex });
  }
  result.reverse();
  return appendEofChange(result, previous, next);
}
function appendEofChange(lines, previous, next) {
  if (previous.trailingNewline !== next.trailingNewline) {
    lines.push({ kind: "add", text: next.trailingNewline ? "Final newline" : "No final newline", key: EOF_NEWLINE_KEY });
  }
  return lines;
}
function changeKeys(lines) {
  return lines.flatMap((line) => line.key === void 0 ? [] : [line.key]);
}

// src/client/ReviewDiff.tsx
var import_react = require("react");
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");

// src/client/locales.ts
var NS = "settings.gitSync";
var en = {
  nav: "Git Sync",
  title: "Git Sync",
  intro: "This machine and the Git remote can each change the same files. Compare, decide any conflicts, then push your copy \u2014 or apply theirs.",
  status: "Status",
  remote: "Remote",
  branch: "Branch",
  lastOp: "Last operation",
  unconfigured: "No remote configured",
  upToDate: "Up to date",
  localAhead: "Ready to push local changes",
  remoteAhead: "Remote has changes to apply",
  diverged: "Both sides changed \u2014 apply remote first, or keep local then push",
  conflicted: "Cherry-pick lines in each conflict, or keep all local / take all remote",
  pendingExec: "Remote files can run code \u2014 review before applying",
  restartRequired: "A restart is required after applying profile manifests",
  installRequired: "Run dsh plugin --profile <name> install after applying package.json",
  recoveryRequired: "An interrupted write must be repaired first",
  staleLockNotice: "A previous operation left a stale lock. Repair clears it, then Compare again.",
  checkHintLock: "Repair the stale operation lock first.",
  recovered: "Repaired",
  publicRemote: "This remote looks public. A leaked secret cannot be unpublished from Git history \u2014 rotate first.",
  ackPublic: "I understand history is permanent",
  writableNotice: "This surface is process-local until a remote is configured.",
  nextTitle: "Next",
  nextRecover: "Repair the last interrupted write, then Compare again.",
  nextConfigure: "Save a Git remote URL first.",
  nextConflicts: "Cherry-pick local vs remote lines in each conflict, or keep all local / take all remote. Then Push if this machine should win.",
  nextExec: "Review the remote files, then apply them. They can change plugins or run code.",
  nextSettings: "Apply the remote settings to this machine.",
  nextPush: "Keep-local decisions are already recorded. Push sends this machine\u2019s copy to Git.",
  nextCheck: "Compare only reads. Nothing is written until you apply or push.",
  nextUpToDate: "This machine matches Git.",
  outgoingTitle: "Local changes (not pushed)",
  emptyOutgoing: "No local-only changes.",
  restoreFromGit: "Restore from Git",
  restoreSelected: "Restore selected from Git",
  restoredFromGit: "Restored from Git",
  restoreLocalHint: "All local-only changes start selected. Turn off lines you still want to keep on this machine; selected changes are restored from Git.",
  restoreSettingsHint: "This namespace changed only on this machine. Restore replaces synchronized fields with Git; secrets and local-only paths stay local.",
  keepLocalOnly: "Keep local only",
  keptLocalOnly: "Kept local only",
  check: "Compare",
  checking: "Comparing",
  applySettings: "Apply remote settings",
  applyingSettings: "Applying settings",
  approveExec: "Apply remote files",
  applyingExec: "Applying files",
  push: "Push local to Git",
  pushing: "Pushing",
  recover: "Repair",
  recovering: "Repairing",
  doctor: "Inspect",
  saveConfig: "Save configuration",
  saving: "Saving",
  saved: "Saved",
  retry: "Retry",
  emptyPlan: "Compare with Git to see conflicts, incoming changes, and local outgoing changes in one view.",
  emptyState: "Nothing to do. This machine and Git are in sync.",
  hintUnconfigured: "Configure a Git remote in Advanced first.",
  checkHintPending: "Another operation is in progress.",
  checkHintRecovery: "Repair the interrupted write first.",
  applyHintNoSafe: "No safe settings waiting.",
  applyHintConflict: "Resolve conflicts first.",
  applyHintRecovery: "Repair the interrupted write first.",
  execHintNoExec: "No executable files waiting.",
  execHintConflict: "Resolve conflicts first.",
  pushHintNoOutgoing: "Nothing local to push.",
  resolveHintNone: "No conflicts to resolve.",
  unsavedConfig: "Unsaved configuration changes.",
  doctorOk: "No issues found.",
  retrying: "Retrying",
  doctoring: "Inspecting",
  removeToken: "Remove {token}",
  savedRunDoctor: "Saved. Run Inspect below to verify the remote.",
  localOnlyPathsTitle: "Keep local-only setting paths",
  localOnlyPathsHint: "YAML map: namespace \u2192 dotted setting paths kept on this machine only.",
  localOnlyFilesTitle: "Files kept local",
  localOnlyFilesHint: "Exact repo-relative files ignored by sync, for example profiles/web/package.json. Their local contents are not changed.",
  localOnlyInvalid: "Local-only paths must be a YAML map of string paths.",
  remoteInvalidUserinfo: "Remote URL must not contain embedded credentials.",
  periodicInvalid: "Periodic fetch must be a whole number between 0 and 1440 minutes.",
  close: "Close",
  reviewDiffs: "Review diff",
  reviewAllDiffs: "Review remote diffs",
  reviewConflict: "Cherry-pick lines",
  reviewConflictHint: "Both sides changed this file. Selected +/\u2212 lines become the resolved file. Turn off a + to drop that remote line; turn off a \u2212 to keep the local line.",
  resolveSelected: "Resolve selected lines",
  reviewRequired: "Select at least one change to apply.",
  reviewToggleHint: "All remote changes start selected. Click +/\u2212 only to skip a line.",
  reviewFileOnlyChange: "This is a file creation, deletion, or final-newline change and applies as one change.",
  reviewSelected: "{applied} of {total} changes selected",
  selectAllChanges: "Select all",
  deselectAllChanges: "Deselect all",
  toggleIncludeAdd: "Include this added line",
  toggleExcludeAdd: "Exclude this added line",
  toggleIncludeDel: "Apply this deletion",
  toggleExcludeDel: "Keep this local line",
  applyPatched: "Apply selected lines",
  keepAllConfirmTitle: "Keep all local?",
  takeAllConfirmTitle: "Take all remote?",
  batchConfirmBody: "This resolves every listed conflict: {files}.",
  batchConfirmAck: "I understand this resolves all conflicts at once",
  loadFailed: "Could not load Git Sync status.",
  conflict: "A newer change landed; check again.",
  none: "None",
  safeTitle: "Remote settings to apply",
  safeIntro: "These settings change live on this machine. Secrets stay here.",
  emptySafe: "No remote settings waiting.",
  execTitle: "Remote files to apply",
  execIntro: "These files can change plugins or run code. They are never applied automatically.",
  emptyExec: "No remote files waiting.",
  conflictsTitle: "Conflicts",
  conflictsIntro: "Pick lines from local and remote (like cherry-pick), or keep/take a whole file. Settings conflicts are decided per key.",
  emptyConflicts: "No conflicts.",
  keepLocal: "Keep local",
  takeRemote: "Take remote",
  followUp: "Follow-up",
  installHint: "dsh plugin --profile {profile} install",
  restartHint: "Restart if the live tree looks wrong.",
  relaunching: "Reloading",
  keepAll: "Keep all local",
  takeAll: "Take all remote",
  willInstall: "dsh plugin --profile {profile} install",
  willRestart: "Recomposes the live plugin tree",
  pushHintConflict: "Decide each conflict first",
  pushHintRemote: "Apply or keep-local the remote changes first",
  advancedTitle: "Repository and diagnostics",
  relConverged: "in sync",
  relLocal: "changed only on this machine",
  relRemote: "remote only",
  relConflict: "conflict",
  relMergeable: "mergeable",
  configTitle: "Repository",
  remoteUrl: "Remote URL",
  remoteHint: "SSH or HTTPS without embedded credentials. Origin is verified before every fetch and push.",
  branchLabel: "Branch",
  payloadRoot: "Payload root",
  payloadPayload: "payload/",
  payloadDot: "repository root (legacy)",
  namespaces: "Settings namespaces",
  namespacesHint: "Settings namespaces to sync. agent-presets includes the selected default preset setting.",
  profiles: "Profiles",
  profileWeb: "web",
  profileHeadless: "headless",
  agentPresets: "Agent presets",
  agentPresetsHint: "Preset IDs to sync recursively, for example anchored-standard. Only listed preset directories are included.",
  includeHomePatch: "Include home-level cordis.patch.yml",
  autoSafe: "After boot, apply safe settings automatically",
  periodic: "Periodic fetch (minutes, 0 = off)",
  trustedHosts: "Trusted hosts",
  trustedHint: "Non-loopback Host authorities allowed to call this plugin API. Leave empty for loopback only.",
  doctorTitle: "Inspect",
  recoveryTitle: "Repair",
  execRiskTitle: "Apply executable configuration?",
  execRiskBody: "These files can execute JavaScript, change plugins, or rewrite the composed tree. The remote commit will be applied to: {files}. In-flight agent work may be torn down.",
  execRiskBodyPartial: "These files can execute JavaScript, change plugins, or rewrite the composed tree. Only the selected changes will be applied to: {files}. In-flight agent work may be torn down.",
  restoreRiskTitle: "Restore executable file from Git?",
  restoreRiskBody: "Git\u2019s version can change plugins, execute JavaScript, or rewrite the composed tree. It will replace the local version of: {files}.",
  restoreRiskBodyPartial: "The selected Git changes can change plugins or execute JavaScript. They will be restored into: {files}.",
  execAck: "I reviewed the diff and accept this supply-chain risk",
  execCancel: "Cancel",
  execConfirm: "Apply files",
  relation: "Relation",
  noRemote: "(not set)",
  rowStatus: "Status",
  rowStatusDetail: "Show sync relation, remote, and last operation",
  rowCheck: "Compare",
  rowCheckDetail: "Fetch remote and recompute what differs",
  rowPull: "Pull safe settings",
  rowPullDetail: "Apply settings only; leave executable files pending",
  rowPush: "Push",
  rowPushDetail: "Capture the selected projection and fast-forward push"
};
var zh = {
  nav: "Git \u540C\u6B65",
  title: "Git \u540C\u6B65",
  intro: "\u8FD9\u53F0\u673A\u5668\u548C Git \u8FDC\u7AEF\u53EF\u80FD\u5404\u81EA\u6539\u540C\u4E00\u6279\u6587\u4EF6\u3002\u5148\u5BF9\u6BD4\u8FDC\u7AEF\uFF0C\u51B2\u7A81\u5C31\u6311\u9009\u4FDD\u7559\u8C01\uFF0C\u7136\u540E\u63A8\u9001\u672C\u673A\u7248\u672C\uFF0C\u6216\u5E94\u7528\u8FDC\u7AEF\u7248\u672C\u3002",
  status: "\u72B6\u6001",
  remote: "\u8FDC\u7AEF",
  branch: "\u5206\u652F",
  lastOp: "\u6700\u8FD1\u64CD\u4F5C",
  unconfigured: "\u5C1A\u672A\u914D\u7F6E\u8FDC\u7AEF",
  upToDate: "\u5DF2\u540C\u6B65",
  localAhead: "\u53EF\u4EE5\u628A\u672C\u673A\u6539\u52A8\u63A8\u5230 Git",
  remoteAhead: "Git \u4E0A\u6709\u6539\u52A8\uFF0C\u9700\u8981\u5148\u5E94\u7528\u5230\u672C\u673A",
  diverged: "\u4E24\u8FB9\u90FD\u6539\u8FC7\u2014\u2014\u5148\u5E94\u7528\u8FDC\u7AEF\uFF0C\u6216\u4FDD\u7559\u672C\u673A\u518D\u63A8\u9001",
  conflicted: "\u5728\u6BCF\u4E2A\u51B2\u7A81\u91CC\u6311\u9009\u672C\u673A/\u8FDC\u7AEF\u7684\u884C\uFF0C\u6216\u6574\u6587\u4EF6\u4FDD\u7559\u672C\u673A / \u91C7\u7528\u8FDC\u7AEF",
  pendingExec: "\u8FDC\u7AEF\u6587\u4EF6\u53EF\u80FD\u6539\u63D2\u4EF6\u6216\u6267\u884C\u4EE3\u7801\uFF0C\u5E94\u7528\u524D\u5148\u770B\u4E00\u773C",
  restartRequired: "\u5E94\u7528 profile \u6E05\u5355\u540E\u9700\u8981\u91CD\u542F",
  installRequired: "\u5E94\u7528 package.json \u540E\u8BF7\u8FD0\u884C dsh plugin --profile <name> install",
  recoveryRequired: "\u5FC5\u987B\u5148\u4FEE\u590D\u88AB\u4E2D\u65AD\u7684\u5199\u5165",
  staleLockNotice: "\u4E0A\u6B21\u64CD\u4F5C\u7559\u4E0B\u4E86\u5931\u6548\u9501\u3002\u4FEE\u590D\u4E2D\u65AD\u4F1A\u6E05\u6389\u5B83\uFF0C\u7136\u540E\u8BF7\u518D\u5BF9\u6BD4\u8FDC\u7AEF\u3002",
  checkHintLock: "\u8BF7\u5148\u4FEE\u590D\u5931\u6548\u7684\u64CD\u4F5C\u9501\u3002",
  recovered: "\u5DF2\u4FEE\u590D\u4E2D\u65AD",
  publicRemote: "\u8BE5\u8FDC\u7AEF\u770B\u8D77\u6765\u662F\u516C\u5F00\u4ED3\u5E93\u3002\u5DF2\u7ECF\u8FDB\u5165 Git \u5386\u53F2\u7684\u5BC6\u94A5\u65E0\u6CD5\u9760\u5220\u9664\u6587\u4EF6\u6536\u56DE\u2014\u2014\u8BF7\u5148\u8F6E\u6362\u3002",
  ackPublic: "\u6211\u7406\u89E3\u5386\u53F2\u4E0D\u53EF\u64A4\u56DE",
  writableNotice: "\u5728\u914D\u7F6E\u8FDC\u7AEF\u4E4B\u524D\uFF0C\u6B64\u754C\u9762\u53EA\u4F5C\u7528\u4E8E\u672C\u8FDB\u7A0B\u3002",
  nextTitle: "\u4E0B\u4E00\u6B65",
  nextRecover: "\u5148\u4FEE\u590D\u4E0A\u6B21\u4E2D\u65AD\u7684\u5199\u5165\uFF0C\u518D\u5BF9\u6BD4\u8FDC\u7AEF\u3002",
  nextConfigure: "\u5148\u4FDD\u5B58\u4E00\u4E2A Git \u8FDC\u7AEF\u5730\u5740\u3002",
  nextConflicts: "\u5728\u6BCF\u4E2A\u51B2\u7A81\u91CC\u6311\u9009\u672C\u673A\u6216\u8FDC\u7AEF\u7684\u884C\uFF08\u7C7B\u4F3C cherry-pick\uFF09\uFF0C\u6216\u6574\u6587\u4EF6\u4FDD\u7559\u672C\u673A / \u91C7\u7528\u8FDC\u7AEF\u3002\u82E5\u672C\u673A\u8D62\uFF0C\u518D\u63A8\u9001\u3002",
  nextExec: "\u5148\u770B\u8FDC\u7AEF\u6587\u4EF6\uFF0C\u518D\u5E94\u7528\u3002\u5B83\u4EEC\u53EF\u80FD\u6539\u63D2\u4EF6\u6216\u6267\u884C\u4EE3\u7801\u3002",
  nextSettings: "\u628A\u8FDC\u7AEF\u8BBE\u7F6E\u5E94\u7528\u5230\u8FD9\u53F0\u673A\u5668\u3002",
  nextPush: "\u300C\u4FDD\u7559\u672C\u673A\u300D\u5DF2\u7ECF\u8BB0\u4E0B\u3002\u63A8\u9001\u4F1A\u628A\u8FD9\u53F0\u673A\u5668\u7684\u526F\u672C\u53D1\u5230 Git\u3002",
  nextCheck: "\u5BF9\u6BD4\u8FDC\u7AEF\u53EA\u8BFB\u53D6\uFF0C\u4E0D\u4F1A\u6539\u6587\u4EF6\u3002\u8981\u5199\u5165\u672C\u673A\u6216 Git\uFF0C\u518D\u70B9\u5E94\u7528\u6216\u63A8\u9001\u3002",
  nextUpToDate: "\u8FD9\u53F0\u673A\u5668\u548C Git \u4E00\u81F4\u3002",
  outgoingTitle: "\u672C\u673A\u6539\u52A8\uFF08\u5C1A\u672A\u63A8\u9001\uFF09",
  emptyOutgoing: "\u6CA1\u6709\u4EC5\u5B58\u5728\u4E8E\u672C\u673A\u7684\u6539\u52A8\u3002",
  restoreFromGit: "\u6062\u590D Git \u7248\u672C",
  restoreSelected: "\u4ECE Git \u6062\u590D\u6240\u9009\u53D8\u66F4",
  restoredFromGit: "\u5DF2\u6062\u590D Git \u7248\u672C",
  restoreLocalHint: "\u9ED8\u8BA4\u9009\u4E2D\u5168\u90E8\u4EC5\u672C\u673A\u53D8\u66F4\u3002\u5173\u6389\u4ECD\u60F3\u7559\u5728\u672C\u673A\u5E76\u63A8\u9001\u7684\u884C\uFF1B\u9009\u4E2D\u7684\u53D8\u66F4\u4F1A\u6062\u590D\u6210 Git \u7248\u672C\u3002",
  restoreSettingsHint: "\u8FD9\u4E2A\u8BBE\u7F6E\u547D\u540D\u7A7A\u95F4\u53EA\u5728\u672C\u673A\u6539\u8FC7\u3002\u6062\u590D\u4F1A\u7528 Git \u66FF\u6362\u53EF\u540C\u6B65\u5B57\u6BB5\uFF1B\u5BC6\u94A5\u548C\u672C\u5730\u4FDD\u7559\u8DEF\u5F84\u4E0D\u4F1A\u52A8\u3002",
  keepLocalOnly: "\u4EC5\u4FDD\u7559\u672C\u673A",
  keptLocalOnly: "\u5DF2\u8BBE\u4E3A\u4EC5\u4FDD\u7559\u672C\u673A",
  check: "\u5BF9\u6BD4\u8FDC\u7AEF",
  checking: "\u6B63\u5728\u5BF9\u6BD4",
  applySettings: "\u5E94\u7528\u8FDC\u7AEF\u8BBE\u7F6E",
  applyingSettings: "\u6B63\u5728\u5E94\u7528\u8BBE\u7F6E",
  approveExec: "\u5E94\u7528\u8FDC\u7AEF\u6587\u4EF6",
  applyingExec: "\u6B63\u5728\u5E94\u7528\u6587\u4EF6",
  push: "\u63A8\u9001\u672C\u673A\u5230 Git",
  pushing: "\u6B63\u5728\u63A8\u9001",
  recover: "\u4FEE\u590D\u4E2D\u65AD",
  recovering: "\u6B63\u5728\u4FEE\u590D",
  doctor: "\u81EA\u68C0",
  saveConfig: "\u4FDD\u5B58\u914D\u7F6E",
  saving: "\u6B63\u5728\u4FDD\u5B58",
  saved: "\u5DF2\u4FDD\u5B58",
  retry: "\u91CD\u8BD5",
  emptyPlan: "\u70B9\u51FB\u300C\u5BF9\u6BD4\u8FDC\u7AEF\u300D\uFF0C\u4E00\u6B21\u67E5\u770B\u51B2\u7A81\u3001\u5F85\u5E94\u7528\u9879\u548C\u672C\u673A\u5F85\u63A8\u9001\u9879\u3002",
  emptyState: "\u6CA1\u6709\u5F85\u5904\u7406\u53D8\u66F4\uFF0C\u8FD9\u53F0\u673A\u5668\u4E0E Git \u4E00\u81F4\u3002",
  hintUnconfigured: "\u8BF7\u5148\u901A\u8FC7\u53F3\u4E0A\u89D2\u8BBE\u7F6E\u56FE\u6807\u914D\u7F6E Git \u8FDC\u7AEF\u3002",
  checkHintPending: "\u53E6\u4E00\u4E2A\u64CD\u4F5C\u6B63\u5728\u8FDB\u884C\u3002",
  checkHintRecovery: "\u8BF7\u5148\u4FEE\u590D\u88AB\u4E2D\u65AD\u7684\u5199\u5165\u3002",
  applyHintNoSafe: "\u6CA1\u6709\u5F85\u5E94\u7528\u7684\u5B89\u5168\u8BBE\u7F6E\u3002",
  applyHintConflict: "\u8BF7\u5148\u5904\u7406\u51B2\u7A81\u3002",
  applyHintRecovery: "\u8BF7\u5148\u4FEE\u590D\u88AB\u4E2D\u65AD\u7684\u5199\u5165\u3002",
  execHintNoExec: "\u6CA1\u6709\u5F85\u5E94\u7528\u7684\u53EF\u6267\u884C\u6587\u4EF6\u3002",
  execHintConflict: "\u8BF7\u5148\u5904\u7406\u51B2\u7A81\u3002",
  pushHintNoOutgoing: "\u6CA1\u6709\u5F85\u63A8\u9001\u7684\u672C\u673A\u53D8\u66F4\u3002",
  resolveHintNone: "\u6CA1\u6709\u9700\u8981\u5904\u7406\u7684\u51B2\u7A81\u3002",
  unsavedConfig: "\u914D\u7F6E\u6709\u672A\u4FDD\u5B58\u7684\u6539\u52A8\u3002",
  doctorOk: "\u672A\u53D1\u73B0\u95EE\u9898\u3002",
  retrying: "\u6B63\u5728\u91CD\u8BD5",
  doctoring: "\u6B63\u5728\u81EA\u68C0",
  removeToken: "\u79FB\u9664 {token}",
  savedRunDoctor: "\u5DF2\u4FDD\u5B58\u3002\u53EF\u5728\u4E0B\u65B9\u81EA\u68C0\u4ED3\u5E93\u72B6\u6001\u3002",
  localOnlyPathsTitle: "\u4EC5\u4FDD\u7559\u672C\u673A\u7684\u8BBE\u7F6E\u8DEF\u5F84",
  localOnlyPathsHint: "YAML \u6620\u5C04\uFF1A\u547D\u540D\u7A7A\u95F4 \u2192 \u4EC5\u4FDD\u7559\u5728\u672C\u673A\u7684\u70B9\u5206\u8BBE\u7F6E\u8DEF\u5F84\u5217\u8868\u3002",
  localOnlyFilesTitle: "\u4EC5\u4FDD\u7559\u672C\u673A\u7684\u6587\u4EF6",
  localOnlyFilesHint: "\u586B\u5199\u540C\u6B65\u4ED3\u5E93\u5185\u7684\u7CBE\u786E\u76F8\u5BF9\u8DEF\u5F84\uFF0C\u4F8B\u5982 profiles/web/package.json\u3002\u540C\u6B65\u4F1A\u5FFD\u7565\u5B83\uFF0C\u4E0D\u4F1A\u6539\u672C\u673A\u5185\u5BB9\u3002",
  localOnlyInvalid: "\u672C\u5730\u4FDD\u7559\u8DEF\u5F84\u5FC5\u987B\u662F\u300C\u5B57\u7B26\u4E32\u8DEF\u5F84\u5217\u8868\u300D\u5F62\u5F0F\u7684 YAML \u6620\u5C04\u3002",
  remoteInvalidUserinfo: "\u8FDC\u7AEF URL \u4E0D\u80FD\u5305\u542B\u5185\u5D4C\u51ED\u636E\u3002",
  periodicInvalid: "\u5B9A\u671F fetch \u5FC5\u987B\u662F 0 \u5230 1440 \u4E4B\u95F4\u7684\u6574\u6570\u5206\u949F\u3002",
  close: "\u5173\u95ED",
  reviewDiffs: "\u67E5\u770B diff",
  reviewAllDiffs: "\u5BA1\u9605\u8FDC\u7AEF diff",
  reviewConflict: "\u6311\u9009\u884C",
  reviewConflictHint: "\u4E24\u8FB9\u90FD\u6539\u8FC7\u8FD9\u4E2A\u6587\u4EF6\u3002\u52FE\u9009\u7684 +/\u2212 \u4F1A\u7EC4\u6210\u89E3\u51B3\u7ED3\u679C\u3002\u4E0D\u9009\u7684\u8FDC\u7AEF\u65B0\u589E\u4F1A\u4E22\u6389\uFF1B\u4E0D\u9009\u7684\u5220\u9664\u4F1A\u4FDD\u7559\u672C\u673A\u90A3\u4E00\u884C\u3002",
  resolveSelected: "\u5E94\u7528\u6240\u9009\u884C\u5E76\u89E3\u51B3\u51B2\u7A81",
  reviewRequired: "\u8BF7\u81F3\u5C11\u9009\u62E9\u4E00\u5904\u53D8\u66F4\u540E\u518D\u5E94\u7528\u3002",
  reviewToggleHint: "\u9ED8\u8BA4\u5DF2\u5168\u9009\u8FDC\u7AEF\u53D8\u66F4\u3002\u53EA\u6709\u8981\u8DF3\u8FC7\u67D0\u884C\u65F6\u624D\u70B9 +/\u2212\u3002",
  reviewFileOnlyChange: "\u8FD9\u662F\u6587\u4EF6\u521B\u5EFA\u3001\u5220\u9664\u6216\u672B\u5C3E\u6362\u884C\u53D8\u66F4\uFF0C\u5C06\u4F5C\u4E3A\u4E00\u5904\u53D8\u66F4\u6574\u4F53\u5E94\u7528\u3002",
  reviewSelected: "\u5DF2\u9009 {applied}/{total} \u5904\u53D8\u66F4",
  selectAllChanges: "\u5168\u9009",
  deselectAllChanges: "\u5168\u4E0D\u9009",
  toggleIncludeAdd: "\u5E94\u7528\u6B64\u65B0\u589E\u884C",
  toggleExcludeAdd: "\u4E0D\u5E94\u7528\u6B64\u65B0\u589E\u884C",
  toggleIncludeDel: "\u5E94\u7528\u6B64\u5220\u9664",
  toggleExcludeDel: "\u4FDD\u7559\u6B64\u672C\u673A\u884C",
  applyPatched: "\u5E94\u7528\u6240\u9009\u884C",
  keepAllConfirmTitle: "\u5168\u90E8\u4FDD\u7559\u672C\u673A\uFF1F",
  takeAllConfirmTitle: "\u5168\u90E8\u91C7\u7528\u8FDC\u7AEF\uFF1F",
  batchConfirmBody: "\u6B64\u64CD\u4F5C\u4F1A\u5904\u7406\u5217\u51FA\u7684\u6240\u6709\u51B2\u7A81\uFF1A{files}\u3002",
  batchConfirmAck: "\u6211\u7406\u89E3\u8FD9\u4F1A\u4E00\u6B21\u5904\u7406\u6240\u6709\u51B2\u7A81",
  loadFailed: "\u65E0\u6CD5\u52A0\u8F7D Git \u540C\u6B65\u72B6\u6001\u3002",
  conflict: "\u6709\u66F4\u65B0\u7684\u66F4\u6539\uFF1B\u8BF7\u91CD\u65B0\u5BF9\u6BD4\u3002",
  none: "\u65E0",
  safeTitle: "\u5F85\u5E94\u7528\u7684\u8FDC\u7AEF\u8BBE\u7F6E",
  safeIntro: "\u8FD9\u4E9B\u8BBE\u7F6E\u4F1A\u7ACB\u523B\u6539\u8FD9\u53F0\u673A\u5668\u3002\u5BC6\u94A5\u7559\u5728\u672C\u673A\u3002",
  emptySafe: "\u6CA1\u6709\u7B49\u5F85\u5E94\u7528\u7684\u8FDC\u7AEF\u8BBE\u7F6E\u3002",
  execTitle: "\u5F85\u5E94\u7528\u7684\u8FDC\u7AEF\u6587\u4EF6",
  execIntro: "\u8FD9\u4E9B\u6587\u4EF6\u53EF\u80FD\u6539\u63D2\u4EF6\u6216\u6267\u884C\u4EE3\u7801\uFF0C\u4E0D\u4F1A\u81EA\u52A8\u5E94\u7528\u3002",
  emptyExec: "\u6CA1\u6709\u7B49\u5F85\u5E94\u7528\u7684\u8FDC\u7AEF\u6587\u4EF6\u3002",
  conflictsTitle: "\u51B2\u7A81",
  conflictsIntro: "\u50CF cherry-pick \u4E00\u6837\u4ECE\u672C\u673A\u548C\u8FDC\u7AEF\u6311\u884C\uFF0C\u6216\u6574\u6587\u4EF6\u4FDD\u7559/\u91C7\u7528\u3002\u8BBE\u7F6E\u51B2\u7A81\u6309\u5B57\u6BB5\u51B3\u5B9A\u3002",
  emptyConflicts: "\u6CA1\u6709\u51B2\u7A81\u3002",
  keepLocal: "\u4FDD\u7559\u672C\u673A",
  takeRemote: "\u91C7\u7528\u8FDC\u7AEF",
  followUp: "\u540E\u7EED\u6B65\u9AA4",
  installHint: "dsh plugin --profile {profile} install",
  restartHint: "\u82E5\u7EC4\u5408\u5F02\u5E38\u8BF7\u91CD\u542F\u3002",
  relaunching: "\u6B63\u5728\u91CD\u8F7D",
  keepAll: "\u5168\u90E8\u4FDD\u7559\u672C\u5730",
  takeAll: "\u5168\u90E8\u91C7\u7528\u8FDC\u7AEF",
  willInstall: "dsh plugin --profile {profile} install",
  willRestart: "\u4F1A\u91CD\u7EC4\u5408\u5B9E\u65F6\u63D2\u4EF6\u6811",
  pushHintConflict: "\u5148\u5904\u7406\u6BCF\u4E2A\u51B2\u7A81",
  pushHintRemote: "\u5148\u5E94\u7528\u8FDC\u7AEF\uFF0C\u6216\u5BF9\u51B2\u7A81\u9009\u4FDD\u7559\u672C\u673A",
  advancedTitle: "\u9AD8\u7EA7\u8BBE\u7F6E",
  relConverged: "\u5DF2\u5BF9\u9F50",
  relLocal: "\u53EA\u5728\u672C\u673A\u6539\u8FC7",
  relRemote: "\u4EC5\u8FDC\u7AEF",
  relConflict: "\u51B2\u7A81",
  relMergeable: "\u53EF\u5408\u5E76",
  configTitle: "\u4ED3\u5E93",
  remoteUrl: "\u8FDC\u7AEF URL",
  remoteHint: "\u4F7F\u7528\u4E0D\u542B\u5185\u5D4C\u51ED\u636E\u7684 SSH \u6216 HTTPS\u3002\u6BCF\u6B21 fetch/push \u524D\u90FD\u4F1A\u6838\u5BF9 origin\u3002",
  branchLabel: "\u5206\u652F",
  payloadRoot: "\u8F7D\u8377\u6839",
  payloadPayload: "payload/",
  payloadDot: "\u4ED3\u5E93\u6839\uFF08\u517C\u5BB9\u65E7\u5E03\u5C40\uFF09",
  namespaces: "\u8BBE\u7F6E\u547D\u540D\u7A7A\u95F4",
  namespacesHint: "\u8981\u540C\u6B65\u7684\u8BBE\u7F6E\u547D\u540D\u7A7A\u95F4\u3002agent-presets \u5305\u542B\u9ED8\u8BA4\u9884\u8BBE\u7B49\u9009\u62E9\u8BBE\u7F6E\u3002",
  profiles: "Profile",
  profileWeb: "web",
  profileHeadless: "headless",
  agentPresets: "Agent \u9884\u8BBE",
  agentPresetsHint: "\u586B\u5199\u8981\u5B8C\u6574\u9012\u5F52\u540C\u6B65\u7684\u9884\u8BBE ID\uFF0C\u4F8B\u5982 anchored-standard\u3002\u53EA\u6709\u5217\u51FA\u7684\u9884\u8BBE\u76EE\u5F55\u4F1A\u88AB\u7EB3\u5165\u540C\u6B65\u3002",
  includeHomePatch: "\u5305\u542B\u5BB6\u76EE\u5F55\u7EA7 cordis.patch.yml",
  autoSafe: "\u542F\u52A8\u540E\u81EA\u52A8\u5E94\u7528\u5B89\u5168\u8BBE\u7F6E",
  periodic: "\u5B9A\u671F fetch\uFF08\u5206\u949F\uFF0C0 \u4E3A\u5173\u95ED\uFF09",
  trustedHosts: "\u53D7\u4FE1\u4EFB\u4E3B\u673A",
  trustedHint: "\u5141\u8BB8\u8C03\u7528\u672C\u63D2\u4EF6 API \u7684\u975E\u56DE\u73AF Host\u3002\u7559\u7A7A\u5219\u4EC5\u56DE\u73AF\u3002",
  doctorTitle: "\u81EA\u68C0",
  recoveryTitle: "\u4FEE\u590D\u4E2D\u65AD",
  execRiskTitle: "\u5E94\u7528\u53EF\u6267\u884C\u914D\u7F6E\uFF1F",
  execRiskBody: "\u8FD9\u4E9B\u6587\u4EF6\u53EF\u4EE5\u6267\u884C JavaScript\u3001\u6539\u52A8\u63D2\u4EF6\u6216\u91CD\u5199\u7EC4\u5408\u6811\u3002\u5C06\u5E94\u7528\u8FDC\u7AEF\u63D0\u4EA4\u5230\uFF1A{files}\u3002\u8FDB\u884C\u4E2D\u7684 Agent \u5DE5\u4F5C\u53EF\u80FD\u88AB\u62C6\u6389\u3002",
  execRiskBodyPartial: "\u8FD9\u4E9B\u6587\u4EF6\u53EF\u4EE5\u6267\u884C JavaScript\u3001\u6539\u52A8\u63D2\u4EF6\u6216\u91CD\u5199\u7EC4\u5408\u6811\u3002\u53EA\u4F1A\u628A\u6240\u9009\u53D8\u66F4\u5E94\u7528\u5230\uFF1A{files}\u3002\u8FDB\u884C\u4E2D\u7684 Agent \u5DE5\u4F5C\u53EF\u80FD\u88AB\u62C6\u6389\u3002",
  restoreRiskTitle: "\u6062\u590D Git \u4E2D\u7684\u53EF\u6267\u884C\u6587\u4EF6\uFF1F",
  restoreRiskBody: "Git \u7248\u672C\u53EF\u80FD\u6539\u63D2\u4EF6\u3001\u6267\u884C JavaScript \u6216\u91CD\u5199\u7EC4\u5408\u6811\u3002\u5B83\u4F1A\u66FF\u6362\u8FD9\u4E9B\u672C\u673A\u6587\u4EF6\uFF1A{files}\u3002",
  restoreRiskBodyPartial: "\u6240\u9009 Git \u53D8\u66F4\u53EF\u80FD\u6539\u63D2\u4EF6\u6216\u6267\u884C JavaScript\uFF0C\u5C06\u6062\u590D\u5230\uFF1A{files}\u3002",
  execAck: "\u6211\u5DF2\u5BA1\u9605 diff\uFF0C\u5E76\u63A5\u53D7\u6B64\u4F9B\u5E94\u94FE\u98CE\u9669",
  execCancel: "\u53D6\u6D88",
  execConfirm: "\u5E94\u7528\u6587\u4EF6",
  relation: "\u5173\u7CFB",
  noRemote: "\uFF08\u672A\u8BBE\u7F6E\uFF09",
  rowStatus: "\u72B6\u6001",
  rowStatusDetail: "\u663E\u793A\u540C\u6B65\u5173\u7CFB\u3001\u8FDC\u7AEF\u548C\u6700\u8FD1\u64CD\u4F5C",
  rowCheck: "\u5BF9\u6BD4\u8FDC\u7AEF",
  rowCheckDetail: "\u62C9\u53D6\u8FDC\u7AEF\u5E76\u91CD\u7B97\u5DEE\u5F02",
  rowPull: "\u62C9\u53D6\u5B89\u5168\u8BBE\u7F6E",
  rowPullDetail: "\u53EA\u5E94\u7528\u8BBE\u7F6E\uFF1B\u53EF\u6267\u884C\u6587\u4EF6\u4FDD\u6301\u5F85\u6279\u51C6",
  rowPush: "\u63A8\u9001",
  rowPushDetail: "\u6355\u83B7\u6240\u9009\u6295\u5F71\u5E76\u5FEB\u8FDB\u63A8\u9001"
};

// src/client/SyncSection.module.css
var css = ".s8e0a7e_section {\n  max-width: 720px;\n  color: var(--dsw-alias-label-primary);\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n\n.s8e0a7e_header {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 12px;\n}\n\n.s8e0a7e_headerCopy {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.s8e0a7e_headerActions {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-inline-start: auto;\n  flex-shrink: 0;\n}\n\n.s8e0a7e_title {\n  margin: 0;\n  color: var(--dsw-alias-label-primary);\n  font-size: 16px;\n  font-weight: 500;\n  line-height: 24px;\n}\n\n.s8e0a7e_notice {\n  margin: 0;\n  color: var(--dsw-alias-state-warn-label);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_recoveryRow {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  padding: 8px 10px;\n  border: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_recoveryCopy {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.s8e0a7e_savedNotice {\n  margin: 0;\n  color: var(--dsw-alias-state-success-primary);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_error {\n  margin: 0;\n  color: var(--dsw-alias-state-error-primary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_status {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding: 10px 0;\n  border-bottom: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_statusHeading {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  min-height: 22px;\n}\n\n.s8e0a7e_statusDot {\n  flex: 0 0 auto;\n}\n\n.s8e0a7e_statusBody {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding-inline-start: 18px;\n}\n\n.s8e0a7e_row {\n  display: flex;\n  align-items: flex-start;\n  gap: 8px;\n  padding: 10px 0;\n  border-bottom: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_rowDot {\n  flex: 0 0 auto;\n  margin-top: 6px;\n}\n\n.s8e0a7e_rowBody {\n  min-width: 0;\n  flex: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.s8e0a7e_rowName {\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  font-weight: 500;\n  line-height: 22px;\n}\n\n.s8e0a7e_rowMeta {\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_rowActions {\n  display: inline-flex;\n  align-items: center;\n  justify-content: flex-end;\n  flex-wrap: wrap;\n  gap: 4px;\n  margin-inline-start: auto;\n}\n\n.s8e0a7e_statusText {\n  color: var(--dsw-alias-label-secondary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_group {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  padding-top: 4px;\n  border-bottom: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_groupHeading {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.s8e0a7e_groupTitle {\n  margin: 0;\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  font-weight: 500;\n  line-height: 22px;\n}\n\n.s8e0a7e_groupCount {\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n  font-variant-numeric: tabular-nums;\n}\n\n.s8e0a7e_groupActions {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 8px;\n  margin-top: 2px;\n}\n\n.s8e0a7e_advanced {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  padding: 10px 0;\n  border-top: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_field {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n\n.s8e0a7e_label {\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_hint {\n  margin: 0;\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_checkRow {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_nativeControl {\n  font: inherit;\n}\n\n.s8e0a7e_textareaControl {\n  width: 100%;\n  min-height: 120px;\n  resize: vertical;\n  padding: 8px;\n  border: 1px solid var(--dsw-alias-border-l2);\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n}\n\n.s8e0a7e_numberControl {\n  width: 180px;\n}\n\n.s8e0a7e_live {\n  min-height: 18px;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.s8e0a7e_emptyBlock {\n  display: flex;\n  flex-direction: column;\n  align-items: flex-start;\n  gap: 8px;\n  padding: 10px 0;\n}\n\n.s8e0a7e_skeleton {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  padding: 10px 0;\n}\n\n.s8e0a7e_skeletonLine {\n  display: block;\n  height: 16px;\n  border-radius: 8px;\n  background: var(--dsw-alias-interactive-bg-secondary);\n}\n\n.s8e0a7e_skeletonLine:nth-child(2) {\n  height: 22px;\n}\n\n.s8e0a7e_skeletonLine:nth-child(3) {\n  width: 62%;\n  height: 12px;\n}\n\n.s8e0a7e_report {\n  margin: 0;\n  padding-inline-start: 18px;\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.s8e0a7e_reportItem {\n  color: var(--dsw-alias-label-secondary);\n}\n\n@media (width <= 560px) {\n  .s8e0a7e_header {\n    flex-direction: column;\n  }\n\n  .s8e0a7e_headerActions {\n    margin-inline-start: 0;\n  }\n\n  .s8e0a7e_groupActions {\n    align-items: stretch;\n    flex-direction: column;\n  }\n\n  .s8e0a7e_row {\n    flex-wrap: wrap;\n  }\n\n  .s8e0a7e_rowActions {\n    flex: 1 0 100%;\n    margin-inline-start: 18px;\n  }\n}\n\n.s8e0a7e_reviewModal.s8e0a7e_reviewModal {\n  width: min(960px, 100%);\n  max-height: calc(100vh - 48px);\n}\n\n.s8e0a7e_reviewModalContent {\n  display: flex;\n  flex-direction: column;\n  flex: 1 1 auto;\n  gap: 10px;\n  min-width: 0;\n  min-height: 0;\n  overflow: auto;\n  overscroll-behavior: contain;\n}\n\n.s8e0a7e_reviewToolbar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  flex-wrap: wrap;\n}\n\n.s8e0a7e_reviewToolbarActions,\n.s8e0a7e_reviewDiffToolbarActions {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  flex-shrink: 0;\n}\n\n.s8e0a7e_reviewList {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  min-width: 0;\n}\n\n.s8e0a7e_modalActions {\n  display: flex;\n  justify-content: flex-end;\n  gap: 8px;\n}\n\n@media (width <= 560px) {\n  .s8e0a7e_modalActions {\n    flex-direction: column;\n    align-items: stretch;\n  }\n}\n\n.s8e0a7e_pathConflictList {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  padding-inline-start: 22px;\n}\n\n.s8e0a7e_pathConflictRow {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.s8e0a7e_pathConflictCopy {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  flex: 1;\n}\n\n.s8e0a7e_pathConflictName {\n  min-width: 0;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 12px;\n  line-height: 18px;\n  overflow-wrap: anywhere;\n}\n\n.s8e0a7e_pathConflictSides {\n  display: grid;\n  grid-template-columns: 1fr 1fr;\n  gap: 8px;\n  min-width: 0;\n}\n\n.s8e0a7e_pathConflictSide {\n  min-width: 0;\n  margin: 0;\n  color: var(--dsw-alias-label-tertiary);\n  font-family: var(--dsw-alias-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);\n  font-size: 12px;\n  line-height: 18px;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n@media (width <= 560px) {\n  .s8e0a7e_pathConflictRow {\n    flex-direction: column;\n    align-items: stretch;\n  }\n\n  .s8e0a7e_pathConflictSides {\n    grid-template-columns: 1fr;\n  }\n}\n\n.s8e0a7e_tokenField {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 6px;\n  min-height: 36px;\n  padding: 6px;\n  border: 1px solid var(--dsw-alias-border-l2);\n  background: transparent;\n}\n\n.s8e0a7e_tokenNative {\n  flex: 1;\n  min-width: 120px;\n  border: 0;\n  outline: 0;\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n}\n\n.s8e0a7e_reviewDiff {\n  overflow: hidden;\n  border: 1px solid var(--dsw-alias-border-l2);\n  border-radius: 8px;\n  background: var(--dsw-alias-surface-l1);\n}\n\n.s8e0a7e_reviewDiffToolbar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  flex-wrap: wrap;\n  min-height: 40px;\n  padding: 8px 12px;\n  border-bottom: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_reviewDiffToolbarMeta {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  flex-wrap: wrap;\n}\n\n.s8e0a7e_reviewDiffToolbar strong {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.s8e0a7e_reviewDiffSummary,\n.s8e0a7e_reviewDiffHint,\n.s8e0a7e_reviewDiffEmpty {\n  margin: 0;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 12px;\n}\n\n.s8e0a7e_reviewDiffHint {\n  margin: 0;\n  padding: 8px 12px;\n  border-bottom: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_reviewDiffLines {\n  overflow: auto;\n  max-height: min(56vh, 640px);\n  overscroll-behavior: contain;\n}\n\n.s8e0a7e_reviewDiffLine {\n  display: grid;\n  grid-template-columns: 64px minmax(max-content, 1fr);\n  min-height: 24px;\n  color: var(--dsw-alias-label-primary);\n  font-family: var(--dsw-alias-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);\n  font-size: 12px;\n  line-height: 24px;\n}\n\n.s8e0a7e_reviewDiffLine[data-kind='add'] {\n  background: var(--dsw-alias-success-surface, var(--dsw-alias-surface-l2));\n}\n\n.s8e0a7e_reviewDiffLine[data-kind='del'] {\n  background: var(--dsw-alias-danger-surface, var(--dsw-alias-surface-l2));\n}\n\n.s8e0a7e_reviewDiffLine[data-excluded='true'] {\n  opacity: 0.5;\n}\n\n.s8e0a7e_reviewDiffChangeMeta {\n  position: sticky;\n  left: 0;\n  z-index: 1;\n  display: grid;\n  grid-template-columns: 32px 32px;\n  background: inherit;\n  color: var(--dsw-alias-label-secondary);\n  text-align: right;\n}\n\n.s8e0a7e_reviewDiffToggle,\n.s8e0a7e_reviewDiffMarker {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 32px;\n  min-height: 24px;\n  border: 0;\n  background: transparent;\n  color: currentColor;\n  font: inherit;\n}\n\n.s8e0a7e_reviewDiffToggle {\n  cursor: pointer;\n}\n\n.s8e0a7e_reviewDiffToggle:focus-visible {\n  outline: 2px solid var(--dsw-alias-focus-ring);\n  outline-offset: -2px;\n}\n\n.s8e0a7e_reviewDiffLineNumber {\n  box-sizing: border-box;\n  padding-inline-end: 8px;\n  border-inline-end: 1px solid var(--dsw-alias-border-l2);\n  user-select: none;\n}\n\n.s8e0a7e_reviewDiffText {\n  min-width: max-content;\n  margin: 0;\n  padding: 0 12px;\n  white-space: pre;\n  font: inherit;\n}\n\n.s8e0a7e_reviewDiffEmpty {\n  padding: 12px;\n}\n";
var tagId = "dsh-sync/SyncSection.module.css";
if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
  const tag = document.createElement("style");
  tag.dataset.plugin = "dsh-sync";
  tag.dataset.pluginCss = tagId;
  tag.textContent = css;
  document.head.appendChild(tag);
}
var SyncSection_default = { "section": "s8e0a7e_section", "header": "s8e0a7e_header", "headerCopy": "s8e0a7e_headerCopy", "headerActions": "s8e0a7e_headerActions", "title": "s8e0a7e_title", "notice": "s8e0a7e_notice", "recoveryRow": "s8e0a7e_recoveryRow", "recoveryCopy": "s8e0a7e_recoveryCopy", "savedNotice": "s8e0a7e_savedNotice", "error": "s8e0a7e_error", "status": "s8e0a7e_status", "statusHeading": "s8e0a7e_statusHeading", "statusDot": "s8e0a7e_statusDot", "statusBody": "s8e0a7e_statusBody", "row": "s8e0a7e_row", "rowDot": "s8e0a7e_rowDot", "rowBody": "s8e0a7e_rowBody", "rowName": "s8e0a7e_rowName", "rowMeta": "s8e0a7e_rowMeta", "rowActions": "s8e0a7e_rowActions", "statusText": "s8e0a7e_statusText", "group": "s8e0a7e_group", "groupHeading": "s8e0a7e_groupHeading", "groupTitle": "s8e0a7e_groupTitle", "groupCount": "s8e0a7e_groupCount", "groupActions": "s8e0a7e_groupActions", "advanced": "s8e0a7e_advanced", "field": "s8e0a7e_field", "label": "s8e0a7e_label", "hint": "s8e0a7e_hint", "checkRow": "s8e0a7e_checkRow", "nativeControl": "s8e0a7e_nativeControl", "textareaControl": "s8e0a7e_textareaControl", "numberControl": "s8e0a7e_numberControl", "live": "s8e0a7e_live", "emptyBlock": "s8e0a7e_emptyBlock", "skeleton": "s8e0a7e_skeleton", "skeletonLine": "s8e0a7e_skeletonLine", "report": "s8e0a7e_report", "reportItem": "s8e0a7e_reportItem", "reviewModal": "s8e0a7e_reviewModal", "reviewModalContent": "s8e0a7e_reviewModalContent", "reviewToolbar": "s8e0a7e_reviewToolbar", "reviewToolbarActions": "s8e0a7e_reviewToolbarActions", "reviewDiffToolbarActions": "s8e0a7e_reviewDiffToolbarActions", "reviewList": "s8e0a7e_reviewList", "modalActions": "s8e0a7e_modalActions", "pathConflictList": "s8e0a7e_pathConflictList", "pathConflictRow": "s8e0a7e_pathConflictRow", "pathConflictCopy": "s8e0a7e_pathConflictCopy", "pathConflictName": "s8e0a7e_pathConflictName", "pathConflictSides": "s8e0a7e_pathConflictSides", "pathConflictSide": "s8e0a7e_pathConflictSide", "tokenField": "s8e0a7e_tokenField", "tokenNative": "s8e0a7e_tokenNative", "reviewDiff": "s8e0a7e_reviewDiff", "reviewDiffToolbar": "s8e0a7e_reviewDiffToolbar", "reviewDiffToolbarMeta": "s8e0a7e_reviewDiffToolbarMeta", "reviewDiffSummary": "s8e0a7e_reviewDiffSummary", "reviewDiffHint": "s8e0a7e_reviewDiffHint", "reviewDiffEmpty": "s8e0a7e_reviewDiffEmpty", "reviewDiffLines": "s8e0a7e_reviewDiffLines", "reviewDiffLine": "s8e0a7e_reviewDiffLine", "reviewDiffChangeMeta": "s8e0a7e_reviewDiffChangeMeta", "reviewDiffToggle": "s8e0a7e_reviewDiffToggle", "reviewDiffMarker": "s8e0a7e_reviewDiffMarker", "reviewDiffLineNumber": "s8e0a7e_reviewDiffLineNumber", "reviewDiffText": "s8e0a7e_reviewDiffText" };

// src/client/ReviewDiff.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function ReviewDiff({
  path,
  oldText,
  newText,
  excluded,
  editable,
  t,
  hint,
  onExcludedChange
}) {
  const lines = (0, import_react.useMemo)(() => lineDiff(oldText, newText), [oldText, newText]);
  const keys = (0, import_react.useMemo)(() => changeKeys(lines), [lines]);
  const excludedSet = (0, import_react.useMemo)(() => new Set(excluded), [excluded]);
  const fileOnlyChange = keys.length === 0;
  const total = fileOnlyChange ? 1 : keys.length;
  const applied = fileOnlyChange ? 1 : keys.filter((key) => !excludedSet.has(key)).length;
  const toggle = (key) => {
    if (!onExcludedChange) return;
    const next = new Set(excludedSet);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onExcludedChange([...next]);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.reviewDiff, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.reviewDiffToolbar, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: path }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.reviewDiffToolbarMeta, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.reviewDiffSummary, role: "status", "aria-atomic": "true", children: t("reviewSelected", { applied, total }) }),
        editable && keys.length > 0 && onExcludedChange && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.reviewDiffToolbarActions, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            import_dsh_client_ui_primitives.Button,
            {
              type: "button",
              variant: "ghost",
              size: "sm",
              disabled: applied === total,
              onClick: () => onExcludedChange([]),
              children: t("selectAllChanges")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            import_dsh_client_ui_primitives.Button,
            {
              type: "button",
              variant: "ghost",
              size: "sm",
              disabled: applied === 0,
              onClick: () => onExcludedChange([...keys]),
              children: t("deselectAllChanges")
            }
          )
        ] })
      ] })
    ] }),
    editable && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.reviewDiffHint, children: hint ?? t("reviewToggleHint") }),
    fileOnlyChange && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.reviewDiffHint, children: t("reviewFileOnlyChange") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.reviewDiffLines, children: [
      lines.map((line, index) => {
        const key = line.key;
        const off = Boolean(key && excludedSet.has(key));
        const marker = line.kind === "add" ? "+" : line.kind === "del" ? "\u2212" : " ";
        return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
          "div",
          {
            className: SyncSection_default.reviewDiffLine,
            "data-kind": line.kind,
            "data-excluded": off || void 0,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: SyncSection_default.reviewDiffChangeMeta, children: [
                editable && key ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                  "button",
                  {
                    type: "button",
                    className: SyncSection_default.reviewDiffToggle,
                    "aria-pressed": !off,
                    "aria-label": line.kind === "add" ? off ? t("toggleIncludeAdd") : t("toggleExcludeAdd") : off ? t("toggleIncludeDel") : t("toggleExcludeDel"),
                    onClick: () => toggle(key),
                    children: marker
                  }
                ) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.reviewDiffMarker, "aria-hidden": "true", children: marker }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.reviewDiffLineNumber, "aria-hidden": "true", children: line.kind === "add" ? line.newIndex : line.oldIndex })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", { className: SyncSection_default.reviewDiffText, children: line.text === "" ? " " : line.text })
            ]
          },
          key ?? `eq:${line.oldIndex}:${line.newIndex}:${index}`
        );
      }),
      lines.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.reviewDiffEmpty, children: t("none") })
    ] })
  ] });
}

// src/client/SyncSection.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var RELATION_COPY = {
  UNCONFIGURED: "unconfigured",
  UP_TO_DATE: "upToDate",
  LOCAL_AHEAD: "localAhead",
  REMOTE_AHEAD: "remoteAhead",
  DIVERGED_MERGEABLE: "diverged",
  CONFLICTED: "conflicted",
  PENDING_EXECUTABLE_APPROVAL: "pendingExec",
  RESTART_REQUIRED: "restartRequired",
  INSTALL_REQUIRED: "installRequired"
};
var ITEM_RELATION_COPY = {
  converged: "relConverged",
  "local-only": "relLocal",
  "remote-only": "relRemote",
  conflict: "relConflict",
  mergeable: "relMergeable"
};
function dotOf(relation, phase, recovery) {
  if (recovery || relation === "CONFLICTED") return "error";
  if (phase !== "IDLE" && phase !== "AWAITING_CONFIRMATION" && phase !== "CONFLICT") return "ongoing";
  if (relation === "UP_TO_DATE") return "done";
  return "warning";
}
function itemDot(relation) {
  if (relation === "conflict") return "error";
  if (relation === "converged") return "done";
  return "warning";
}
function SyncSection(props) {
  const { controller, useSnapshot, t } = props;
  if (!controller || !useSnapshot || !t) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(SyncSectionReady, { controller, useSnapshot, t });
}
function SyncSectionReady({
  controller,
  useSnapshot,
  t
}) {
  const snap = useSnapshot((state) => state);
  const sync = snap.sync;
  const plan = snap.plan;
  const [notice, setNotice] = (0, import_react2.useState)(null);
  const [error, setError] = (0, import_react2.useState)(null);
  const [busy, setBusy] = (0, import_react2.useState)(false);
  const [riskOpen, setRiskOpen] = (0, import_react2.useState)(false);
  const [ack, setAck] = (0, import_react2.useState)(false);
  const [reviewOpen, setReviewOpen] = (0, import_react2.useState)(false);
  const [excludedByItem, setExcludedByItem] = (0, import_react2.useState)({});
  const [execSelection, setExecSelection] = (0, import_react2.useState)();
  const execSelectionRef = (0, import_react2.useRef)(execSelection);
  execSelectionRef.current = execSelection;
  const [conflictResolve, setConflictResolve] = (0, import_react2.useState)();
  const conflictResolveRef = (0, import_react2.useRef)(conflictResolve);
  conflictResolveRef.current = conflictResolve;
  const [localRestore, setLocalRestore] = (0, import_react2.useState)();
  const localRestoreRef = (0, import_react2.useRef)(localRestore);
  localRestoreRef.current = localRestore;
  const [batchDecision, setBatchDecision] = (0, import_react2.useState)(null);
  const [batchAck, setBatchAck] = (0, import_react2.useState)(false);
  const [draft, setDraft] = (0, import_react2.useState)(null);
  const [doctorReport, setDoctorReport] = (0, import_react2.useState)();
  const [advancedOpen, setAdvancedOpen] = (0, import_react2.useState)(false);
  const configSig = sync ? configSignature(sync) : "";
  const syncRef = (0, import_react2.useRef)(sync);
  syncRef.current = sync;
  (0, import_react2.useEffect)(() => {
    if (snap.status === "idle") void controller.load();
  }, [controller, snap.status]);
  (0, import_react2.useEffect)(() => {
    const current = syncRef.current;
    if (!current) return;
    setDraft(draftFromSync(current));
  }, [configSig]);
  const lockStale = Boolean(sync?.lock.stale);
  const recoveryNeeded = Boolean(sync?.recoveryRequired || lockStale);
  (0, import_react2.useEffect)(() => {
    if (sync && (!sync.configured || recoveryNeeded)) setAdvancedOpen(true);
  }, [sync?.configured, recoveryNeeded]);
  (0, import_react2.useEffect)(() => {
    setExcludedByItem({});
    setExecSelection(void 0);
    setConflictResolve(void 0);
    setLocalRestore(void 0);
    setReviewOpen(false);
    setRiskOpen(false);
    setAck(false);
  }, [plan?.id]);
  const run = async (fn, ok, after) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      await controller.load();
      if (ok) setNotice(ok);
      after?.();
      return null;
    } catch (cause) {
      const message = messageOf(cause);
      setError(message);
      return message;
    } finally {
      setBusy(false);
    }
  };
  const [check, checking] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => api.check()));
  const [applySafe, applyingSafe] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => {
    if (!plan) return Promise.resolve();
    const items = plan.items.filter((item) => item.kind === "settings-namespace" && (item.relation === "remote-only" || item.relation === "mergeable"));
    return api.applySettings(selectionForItems(plan.id, items, excludedByItem));
  }, t("saved")));
  const [push, pushing] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => api.push(), t("saved")));
  const [save, saving] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    if (!draft) return;
    await api.saveConfig(fromDraft(draft, t));
  }, t("savedRunDoctor")));
  const [doctor, doctoring] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    setDoctorReport(await api.doctor());
  }));
  const [recover, recovering] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    setDoctorReport(await api.recover());
  }, t("recovered")));
  const [approve, approving] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    const restore = localRestoreRef.current;
    if (restore) {
      await api.restoreLocal(restore);
      setRiskOpen(false);
      setAck(false);
      setLocalRestore(void 0);
      setExecSelection(void 0);
      return;
    }
    const patch = conflictResolveRef.current;
    if (patch) {
      await api.resolve(patch.id, "take-remote", void 0, patch.excluded);
      setRiskOpen(false);
      setAck(false);
      setConflictResolve(void 0);
      setExecSelection(void 0);
      return;
    }
    const selection = execSelectionRef.current;
    if (!selection) return;
    await api.approveExecutable(selection);
    setRiskOpen(false);
    setAck(false);
    setExecSelection(void 0);
  }, t("saved")));
  const [retry, retrying] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => void 0));
  const pending = busy || checking || applyingSafe || pushing || saving || doctoring || recovering || approving || retrying;
  const relation = sync?.relation ?? "UNCONFIGURED";
  const statusLabel = t(RELATION_COPY[relation]);
  const safeItems = plan?.items.filter((item) => item.kind === "settings-namespace" && item.relation !== "converged" && item.relation !== "conflict" && item.relation !== "local-only") ?? [];
  const execItems = plan?.items.filter((item) => item.fileClass !== "safe-live" && item.relation !== "converged" && item.relation !== "local-only" && item.relation !== "conflict") ?? [];
  const conflicts = plan?.items.filter((item) => item.relation === "conflict") ?? [];
  const outgoing = plan?.items.filter((item) => item.relation === "local-only") ?? [];
  const hasUnappliedRemote = plan?.items.some((item) => item.relation === "remote-only" || item.relation === "mergeable") ?? false;
  const hasChanges = conflicts.length > 0 || safeItems.length > 0 || execItems.length > 0 || outgoing.length > 0;
  const canPush = Boolean(sync?.configured && !recoveryNeeded && conflicts.length === 0 && !hasUnappliedRemote && outgoing.length > 0);
  const selectedExecItems = execSelection?.ids ? (plan?.items ?? []).filter((item) => execSelection.ids?.includes(item.id)) : execItems;
  const execNames = selectedExecItems.map((item) => item.repoRel).join(", ") || t("none");
  const execPartial = selectedExecItems.some((item) => (execSelection?.excluded?.[item.id]?.length ?? 0) > 0);
  const execHasSelection = selectedExecItems.some((item) => selectedChangeCount(item, execSelection?.excluded?.[item.id] ?? []) > 0);
  const conflictNames = conflicts.map((item) => item.namespace ?? item.repoRel).join(", ") || t("none");
  const installProfiles = sync?.installProfiles ?? [];
  const initialLoading = !sync && (snap.status === "idle" || snap.status === "loading");
  const initialError = !sync && snap.status === "error";
  const dirty = Boolean(sync && draft && draftSignature(draft) !== configSig);
  const configErrors = draft ? draftValidationErrors(draft, t) : [];
  const saveDisabled = pending || !dirty || configErrors.length > 0;
  const checkDisabled = pending || initialLoading || recoveryNeeded;
  const checkHint = sync?.recoveryRequired ? t("checkHintRecovery") : lockStale ? t("checkHintLock") : pending ? t("checkHintPending") : t("emptyPlan");
  const operationHint = (specific) => {
    if (sync?.recoveryRequired) return t("applyHintRecovery");
    if (lockStale) return t("checkHintLock");
    if (!sync?.configured) return t("hintUnconfigured");
    if (pending) return t("checkHintPending");
    return specific ?? "";
  };
  const applySafeDisabled = pending || !sync?.configured || recoveryNeeded || conflicts.length > 0 || safeItems.length === 0;
  const applySafeHint = operationHint(conflicts.length > 0 ? t("applyHintConflict") : safeItems.length === 0 ? t("applyHintNoSafe") : "");
  const reviewExecDisabled = pending || !sync?.configured || recoveryNeeded || conflicts.length > 0 || execItems.length === 0;
  const reviewExecHint = operationHint(conflicts.length > 0 ? t("execHintConflict") : execItems.length === 0 ? t("execHintNoExec") : "");
  const execSelectedCount = execItems.reduce(
    (count, item) => count + selectedChangeCount(item, excludedByItem[item.id] ?? []),
    0
  );
  const approveExecDisabled = reviewExecDisabled || execSelectedCount === 0;
  const approveExecHint = operationHint(
    conflicts.length > 0 ? t("execHintConflict") : execItems.length === 0 ? t("execHintNoExec") : execSelectedCount === 0 ? t("reviewRequired") : ""
  );
  const pushDisabled = pending || !canPush;
  const pushHint = operationHint(conflicts.length > 0 ? t("pushHintConflict") : hasUnappliedRemote ? t("pushHintRemote") : outgoing.length === 0 ? t("pushHintNoOutgoing") : "");
  const resolveAllDisabled = pending || recoveryNeeded;
  const resolveAllHint = sync?.recoveryRequired ? t("applyHintRecovery") : lockStale ? t("checkHintLock") : pending ? t("checkHintPending") : conflicts.length === 0 ? t("resolveHintNone") : "";
  const advancedHint = dirty ? `${t("advancedTitle")} \xB7 ${t("unsavedConfig")}` : t("advancedTitle");
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: SyncSection_default.section, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("header", { className: SyncSection_default.header, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.headerCopy, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("intro"), side: "bottom", maxWidth: 320, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h2", { className: SyncSection_default.title, children: t("title") }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.headerActions, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: checkHint, side: "bottom", maxWidth: 260, disabled: !checkHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          import_dsh_client_ui_primitives2.Button,
          {
            variant: "outline",
            size: "sm",
            icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives3.IconRefreshOutline16, {}),
            disabled: checkDisabled,
            onClick: check,
            children: checking ? t("checking") : t("check")
          }
        ) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: advancedHint, side: "bottom", maxWidth: 260, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          import_dsh_client_ui_primitives2.Button,
          {
            variant: "ghost",
            size: "sm",
            icon: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives3.IconSettingsOutline16, {}),
            "aria-label": t("advancedTitle"),
            "aria-expanded": advancedOpen,
            onClick: () => setAdvancedOpen((value) => !value)
          }
        ) })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.live, "aria-live": "polite", children: [
      notice && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.savedNotice, children: notice }),
      error && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.error, children: error }),
      !error && snap.error && sync && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.error, children: snap.error })
    ] }),
    initialLoading && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.skeleton, "aria-busy": "true", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.skeletonLine }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.skeletonLine }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.skeletonLine })
    ] }),
    initialError && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.emptyBlock, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.error, children: snap.error }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "outline", size: "md", disabled: pending, onClick: retry, children: retrying ? t("retrying") : t("retry") })
    ] }),
    sync && !initialLoading && !initialError && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.status, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.statusHeading, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.StateDot, { className: SyncSection_default.statusDot, state: dotOf(relation, sync.phase, recoveryNeeded) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.rowName, children: t("status") })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.statusBody, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.statusText, children: statusLabel }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.rowMeta, children: [
            t("remote"),
            ": ",
            sync.remoteUrl || t("noRemote"),
            " \xB7 ",
            t("branch"),
            ": ",
            sync.branch,
            sync.lastOperation ? ` \xB7 ${t("lastOp")}: ${sync.lastOperation.name}` : ""
          ] })
        ] })
      ] }),
      sync.publicRemote && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.notice, role: "status", children: t("publicRemote") }),
      recoveryNeeded && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.recoveryRow, role: "status", children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.recoveryCopy, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.notice, children: sync.recoveryRequired ? t("recoveryRequired") : t("staleLockNotice") }),
          lockStale && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { className: SyncSection_default.hint, children: [
            sync.lock.host ?? "unknown",
            " pid ",
            sync.lock.pid ?? "?"
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "primary", size: "sm", disabled: pending, onClick: recover, children: recovering ? t("recovering") : t("recover") })
      ] }),
      !sync.configured && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.notice, children: t("writableNotice") }),
      sync.relaunching && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.savedNotice, role: "status", children: t("relaunching") }),
      plan && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
        !hasChanges && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.savedNotice, children: t("emptyState") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(Group, { title: t("conflictsTitle"), count: conflicts.length, empty: conflicts.length === 0 ? t("emptyConflicts") : void 0, actions: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.groupActions, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: resolveAllHint, side: "bottom", maxWidth: 260, disabled: !resolveAllHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { size: "sm", variant: "ghost", disabled: resolveAllDisabled, onClick: () => {
            setBatchAck(false);
            setBatchDecision("keep-local");
          }, children: t("keepAll") }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: resolveAllHint, side: "bottom", maxWidth: 260, disabled: !resolveAllHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { size: "sm", variant: "ghost", disabled: resolveAllDisabled, onClick: () => {
            setBatchAck(false);
            setBatchDecision("take-remote");
          }, children: t("takeAll") }) })
        ] }), children: [
          conflicts.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.hint, children: t("conflictsIntro") }),
          conflicts.map((item) => item.kind === "settings-namespace" && item.conflicts?.length ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ItemRow, { item, t, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.pathConflictList, children: item.conflicts.map((conflict) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.pathConflictRow, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.pathConflictCopy, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.pathConflictName, children: conflict.path.join(".") }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.pathConflictSides, children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("pre", { className: SyncSection_default.pathConflictSide, children: [
                  t("keepLocal"),
                  ": ",
                  conflict.localText ?? t("none")
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("pre", { className: SyncSection_default.pathConflictSide, children: [
                  t("takeRemote"),
                  ": ",
                  conflict.remoteText ?? t("none")
                ] })
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.rowActions, children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { size: "sm", variant: "ghost", disabled: resolveAllDisabled, onClick: () => void run(() => api.resolve(item.id, "keep-local", conflict.path)), children: t("keepLocal") }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { size: "sm", variant: "ghost", disabled: resolveAllDisabled, onClick: () => void run(() => api.resolve(item.id, "take-remote", conflict.path)), children: t("takeRemote") })
            ] })
          ] }, conflict.path.join("."))) }) }, item.id) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            ItemRow,
            {
              item,
              t,
              pending,
              editable: Boolean(item.preview),
              hint: t("reviewConflictHint"),
              applyLabel: t("resolveSelected"),
              reviewLabel: t("reviewConflict"),
              excluded: excludedByItem[item.id] ?? [],
              onExcludedChange: (excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded })),
              onKeepLocal: () => run(() => api.resolve(item.id, "keep-local"), t("saved")),
              onApply: (excluded) => {
                if (!plan) return t("conflict");
                if (item.fileClass !== "safe-live") {
                  setExcludedByItem((current) => ({ ...current, [item.id]: excluded }));
                  setConflictResolve({ id: item.id, excluded });
                  setExecSelection(selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id]));
                  setAck(false);
                  setRiskOpen(true);
                  return null;
                }
                return run(
                  () => api.resolve(item.id, "take-remote", void 0, excluded),
                  t("saved")
                );
              },
              actions: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { size: "sm", variant: "ghost", disabled: resolveAllDisabled, onClick: () => void run(() => api.resolve(item.id, "keep-local")), children: t("keepLocal") }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { size: "sm", variant: "ghost", disabled: resolveAllDisabled, onClick: () => void run(() => api.resolve(item.id, "take-remote")), children: t("takeRemote") })
              ] })
            },
            `${plan?.id}:${item.id}`
          ))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(Group, { title: t("safeTitle"), count: safeItems.length, empty: safeItems.length === 0 ? t("emptySafe") : void 0, actions: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: applySafeHint, side: "bottom", maxWidth: 260, disabled: !applySafeHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "outline", size: "sm", disabled: applySafeDisabled, onClick: applySafe, children: applyingSafe ? t("applyingSettings") : t("applySettings") }) }), children: [
          safeItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.hint, children: t("safeIntro") }),
          safeItems.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            ItemRow,
            {
              item,
              t,
              pending,
              editable: true,
              excluded: excludedByItem[item.id] ?? [],
              onExcludedChange: (excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded })),
              onApply: (excluded) => {
                if (!plan) return Promise.resolve(t("conflict"));
                return run(
                  () => api.applySettings(selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id])),
                  t("saved")
                );
              }
            },
            `${plan?.id}:${item.id}`
          ))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(Group, { title: t("execTitle"), count: execItems.length, empty: execItems.length === 0 ? t("emptyExec") : void 0, actions: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.groupActions, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: reviewExecHint, side: "bottom", maxWidth: 260, disabled: !reviewExecHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "outline", size: "sm", disabled: reviewExecDisabled, onClick: () => {
            setAck(false);
            setReviewOpen(true);
          }, children: t("reviewAllDiffs") }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: approveExecHint, side: "bottom", maxWidth: 260, disabled: !approveExecHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "outline", size: "sm", disabled: approveExecDisabled, onClick: () => {
            if (!plan) return;
            setExecSelection(selectionForItems(plan.id, execItems, excludedByItem));
            setAck(false);
            setRiskOpen(true);
          }, children: approving ? t("applyingExec") : t("approveExec") }) })
        ] }), children: [
          execItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.hint, children: t("execIntro") }),
          execItems.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            ItemRow,
            {
              item,
              t,
              pending,
              editable: true,
              excluded: excludedByItem[item.id] ?? [],
              onExcludedChange: (excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded })),
              onApply: (excluded) => {
                if (!plan) return null;
                setExcludedByItem((current) => ({ ...current, [item.id]: excluded }));
                setExecSelection(selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id]));
                setAck(false);
                setRiskOpen(true);
                return null;
              }
            },
            `${plan?.id}:${item.id}`
          ))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Group, { title: t("outgoingTitle"), count: outgoing.length, empty: outgoing.length === 0 ? t("emptyOutgoing") : void 0, actions: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: pushHint, side: "bottom", maxWidth: 260, disabled: !pushHint, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "outline", size: "sm", disabled: pushDisabled, onClick: push, children: pushing ? t("pushing") : t("push") }) }), children: outgoing.map((item) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          ItemRow,
          {
            item,
            t,
            pending,
            editable: item.kind === "raw-file",
            hint: item.kind === "raw-file" ? t("restoreLocalHint") : t("restoreSettingsHint"),
            applyLabel: item.kind === "raw-file" ? t("restoreSelected") : t("restoreFromGit"),
            reviewLabel: t("restoreFromGit"),
            openLabel: t("restoreFromGit"),
            actions: item.kind === "raw-file" && sync ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              import_dsh_client_ui_primitives2.Button,
              {
                size: "sm",
                variant: "ghost",
                disabled: pending,
                onClick: () => void run(async () => {
                  await api.saveConfig({
                    localOnlyFiles: [.../* @__PURE__ */ new Set([...sync.localOnlyFiles, item.repoRel])]
                  });
                  await api.check();
                }, t("keptLocalOnly")),
                children: t("keepLocalOnly")
              }
            ) : void 0,
            excluded: excludedByItem[item.id] ?? [],
            onExcludedChange: (excluded) => setExcludedByItem((current) => ({ ...current, [item.id]: excluded })),
            onApply: (excluded) => {
              if (!plan) return null;
              const selection = selectionForItems(plan.id, [item], { [item.id]: excluded }, [item.id]);
              if (item.fileClass !== "safe-live") {
                setExcludedByItem((current) => ({ ...current, [item.id]: excluded }));
                setLocalRestore(selection);
                setExecSelection(selection);
                setAck(false);
                setRiskOpen(true);
                return null;
              }
              return run(() => api.restoreLocal(selection), t("restoredFromGit"));
            }
          },
          `${plan?.id}:${item.id}`
        )) }),
        (sync.installRequired || sync.restartRequired) && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(Group, { title: t("followUp"), count: installProfiles.length + (sync.restartRequired ? 1 : 0), children: [
          installProfiles.map((profile) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.notice, children: t("installHint", { profile }) }, profile)),
          sync.restartRequired && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.notice, children: t("restartHint") })
        ] })
      ] })
    ] }),
    advancedOpen && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: SyncSection_default.advanced, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        ConfigFields,
        {
          draft,
          pending,
          publicRemote: Boolean(sync?.publicRemote),
          dirty,
          saveDisabled,
          errors: configErrors,
          t,
          onChange: setDraft,
          onSave: save,
          saving
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("doctorTitle") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.groupActions, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: sync?.recoveryRequired ? t("applyHintRecovery") : lockStale ? t("checkHintLock") : "", side: "bottom", maxWidth: 260, disabled: !recoveryNeeded, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "outline", size: "md", disabled: pending, onClick: doctor, children: doctoring ? t("doctoring") : t("doctor") }) }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: recoveryNeeded ? "primary" : "outline", size: "md", disabled: pending, onClick: recover, children: recovering ? t("recovering") : t("recover") })
      ] }),
      doctorReport && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("ul", { className: SyncSection_default.report, children: [
        doctorReport.issues.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("li", { className: SyncSection_default.savedNotice, children: t("doctorOk") }),
        doctorReport.issues.map((issue) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { className: SyncSection_default.reportItem, children: [
          issue.severity,
          ": ",
          issue.message
        ] }, `${issue.code}:${issue.message}`))
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      ExecDiffReviewModal,
      {
        open: reviewOpen,
        items: execItems,
        excludedByItem,
        t,
        onExcludedChange: (id, keys) => setExcludedByItem((current) => ({ ...current, [id]: keys })),
        onClose: () => setReviewOpen(false),
        onContinue: () => {
          if (!plan) return;
          setReviewOpen(false);
          setExecSelection(selectionForItems(plan.id, execItems, excludedByItem));
          setAck(false);
          setRiskOpen(true);
        }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      import_dsh_client_ui_primitives2.RiskConfirmation,
      {
        open: batchDecision !== null,
        title: batchDecision === "keep-local" ? t("keepAllConfirmTitle") : t("takeAllConfirmTitle"),
        description: t("batchConfirmBody", { files: conflictNames }),
        acknowledgeLabel: t("batchConfirmAck"),
        cancelLabel: t("execCancel"),
        confirmLabel: batchDecision === "keep-local" ? t("keepAll") : t("takeAll"),
        acknowledged: batchAck,
        disabled: pending,
        onAcknowledgedChange: setBatchAck,
        onCancel: () => {
          setBatchDecision(null);
          setBatchAck(false);
        },
        onConfirm: () => {
          const decision = batchDecision;
          if (!decision) return;
          void run(async () => {
            for (const item of conflicts) await api.resolve(item.id, decision);
          }, t("saved"), () => {
            setBatchDecision(null);
            setBatchAck(false);
          });
        }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      import_dsh_client_ui_primitives2.RiskConfirmation,
      {
        open: riskOpen,
        title: t(localRestore ? "restoreRiskTitle" : "execRiskTitle"),
        description: t(
          localRestore ? execPartial ? "restoreRiskBodyPartial" : "restoreRiskBody" : execPartial ? "execRiskBodyPartial" : "execRiskBody",
          { files: execNames }
        ),
        acknowledgeLabel: t("execAck"),
        cancelLabel: t("execCancel"),
        confirmLabel: approving ? t("applyingExec") : t(localRestore ? "restoreFromGit" : "execConfirm"),
        acknowledged: ack,
        disabled: pending || !execHasSelection,
        onAcknowledgedChange: setAck,
        onCancel: () => {
          setRiskOpen(false);
          setAck(false);
          setConflictResolve(void 0);
          setLocalRestore(void 0);
          setExecSelection(void 0);
        },
        onConfirm: approve
      }
    )
  ] });
}
function Group({
  title,
  count,
  actions,
  empty,
  children
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: SyncSection_default.group, children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.groupHeading, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: SyncSection_default.groupTitle, children: title }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.groupCount, children: count })
    ] }),
    actions,
    children,
    empty && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.hint, children: empty })
  ] });
}
function TokenInput({
  value,
  disabled,
  ariaLabel,
  removeLabel,
  onChange
}) {
  const [draft, setDraft] = (0, import_react2.useState)("");
  const tokens = value.split(",").map((item) => item.trim()).filter(Boolean);
  const commit = (raw) => {
    const additions = raw.split(",").map((item) => item.trim()).filter(Boolean);
    if (additions.length > 0) {
      const next = [...tokens];
      for (const addition of additions) {
        if (!next.includes(addition)) next.push(addition);
      }
      onChange(next.join(", "));
    }
    setDraft("");
  };
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.tokenField, children: [
    tokens.map((token) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_dsh_client_ui_primitives2.Pill, { disabled, "aria-label": removeLabel(token), onClick: () => onChange(tokens.filter((item) => item !== token).join(", ")), children: [
      token,
      " \xD7"
    ] }, token)),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
      "input",
      {
        className: `${SyncSection_default.nativeControl} ${SyncSection_default.tokenNative}`,
        value: draft,
        disabled,
        "aria-label": ariaLabel,
        onChange: (event) => setDraft(event.target.value),
        onBlur: (event) => commit(event.target.value),
        onKeyDown: (event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit(draft);
          } else if (event.key === "Backspace" && draft === "" && tokens.length > 0) {
            onChange(tokens.slice(0, -1).join(", "));
          }
        }
      }
    )
  ] });
}
function ConfigFields({
  draft,
  pending,
  publicRemote,
  dirty,
  saveDisabled,
  errors,
  t,
  onChange,
  onSave,
  saving
}) {
  if (!draft) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("configTitle") }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("remoteHint"), side: "bottom", maxWidth: 280, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("remoteUrl") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Input, { value: draft.remoteUrl, onChange: (event) => onChange({ ...draft, remoteUrl: event.target.value }), disabled: pending })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("branchLabel") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Input, { value: draft.branch, onChange: (event) => onChange({ ...draft, branch: event.target.value }), disabled: pending })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("payloadRoot") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { className: SyncSection_default.nativeControl, value: draft.payloadRoot, disabled: pending, onChange: (event) => onChange({ ...draft, payloadRoot: event.target.value === "." ? "." : "payload" }), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "payload", children: t("payloadPayload") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: ".", children: t("payloadDot") })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("namespacesHint"), side: "bottom", maxWidth: 280, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("namespaces") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(TokenInput, { value: draft.selectedNamespaces, disabled: pending, ariaLabel: t("namespaces"), removeLabel: (token) => t("removeToken", { token }), onChange: (value) => onChange({ ...draft, selectedNamespaces: value }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("localOnlyPathsHint"), side: "bottom", maxWidth: 320, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("localOnlyPathsTitle") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "textarea",
        {
          className: `${SyncSection_default.nativeControl} ${SyncSection_default.textareaControl}`,
          value: draft.localOnlyPathsText,
          rows: 6,
          disabled: pending,
          onChange: (event) => onChange({ ...draft, localOnlyPathsText: event.target.value })
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("localOnlyFilesHint"), side: "bottom", maxWidth: 320, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("localOnlyFilesTitle") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        TokenInput,
        {
          value: draft.localOnlyFiles,
          disabled: pending,
          ariaLabel: t("localOnlyFilesTitle"),
          removeLabel: (token) => t("removeToken", { token }),
          onChange: (value) => onChange({ ...draft, localOnlyFiles: value })
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.checkRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.web, disabled: pending, onChange: (event) => onChange({ ...draft, web: event.target.checked }) }),
      t("profileWeb")
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.checkRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.headless, disabled: pending, onChange: (event) => onChange({ ...draft, headless: event.target.checked }) }),
      t("profileHeadless")
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("agentPresetsHint"), side: "bottom", maxWidth: 320, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("agentPresets") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        TokenInput,
        {
          value: draft.selectedAgentPresets,
          disabled: pending,
          ariaLabel: t("agentPresets"),
          removeLabel: (token) => t("removeToken", { token }),
          onChange: (value) => onChange({ ...draft, selectedAgentPresets: value })
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.checkRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.includeHomePatch, disabled: pending, onChange: (event) => onChange({ ...draft, includeHomePatch: event.target.checked }) }),
      t("includeHomePatch")
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.checkRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.autoApplySafeSettings, disabled: pending, onChange: (event) => onChange({ ...draft, autoApplySafeSettings: event.target.checked }) }),
      t("autoSafe")
    ] }),
    publicRemote && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.checkRow, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.publicRemoteWarningAck, disabled: pending, onChange: (event) => onChange({ ...draft, publicRemoteWarningAck: event.target.checked }) }),
      t("ackPublic")
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("periodic") }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "input",
        {
          className: `${SyncSection_default.nativeControl} ${SyncSection_default.numberControl}`,
          type: "number",
          min: 0,
          max: 1440,
          step: 1,
          value: draft.periodicFetchMinutes,
          disabled: pending,
          onChange: (event) => onChange({ ...draft, periodicFetchMinutes: event.target.value })
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("label", { className: SyncSection_default.field, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: t("trustedHint"), side: "bottom", maxWidth: 280, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: SyncSection_default.label, children: t("trustedHosts") }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(TokenInput, { value: draft.trustedHosts, disabled: pending, ariaLabel: t("trustedHosts"), removeLabel: (token) => t("removeToken", { token }), onChange: (value) => onChange({ ...draft, trustedHosts: value }) })
    ] }),
    dirty && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.notice, children: t("unsavedConfig") }),
    errors.map((message) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.error, children: message }, message)),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.groupActions, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "primary", size: "md", disabled: saveDisabled, onClick: onSave, children: saving ? t("saving") : t("saveConfig") }) })
  ] });
}
function ExecDiffReviewModal({
  open,
  items,
  excludedByItem,
  t,
  onExcludedChange,
  onClose,
  onContinue
}) {
  const selected = items.reduce(
    (count, item) => count + selectedChangeCount(item, excludedByItem[item.id] ?? []),
    0
  );
  const total = items.reduce((count, item) => count + totalChangeCount(item), 0);
  const canApply = selected > 0;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    import_dsh_client_ui_primitives2.Modal,
    {
      open,
      onClose,
      title: t("reviewAllDiffs"),
      closeLabel: t("close"),
      description: t("execIntro"),
      className: SyncSection_default.reviewModal,
      contentClassName: SyncSection_default.reviewModalContent,
      footer: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.modalActions, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "ghost", size: "md", onClick: onClose, children: t("execCancel") }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "primary", size: "md", disabled: !canApply, onClick: onContinue, children: selected === total ? t("approveExec") : t("applyPatched") })
      ] }),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.reviewToolbar, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.reviewDiffSummary, role: "status", "aria-atomic": "true", children: t("reviewSelected", { applied: selected, total }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.reviewToolbarActions, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              import_dsh_client_ui_primitives2.Button,
              {
                variant: "ghost",
                size: "sm",
                disabled: selected === total,
                onClick: () => {
                  for (const item of items) onExcludedChange(item.id, []);
                },
                children: t("selectAllChanges")
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              import_dsh_client_ui_primitives2.Button,
              {
                variant: "ghost",
                size: "sm",
                disabled: selected === 0,
                onClick: () => {
                  for (const item of items) onExcludedChange(item.id, itemChangeKeys(item));
                },
                children: t("deselectAllChanges")
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.reviewList, children: items.map((item) => item.preview ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          ReviewDiff,
          {
            path: item.preview.path,
            oldText: item.preview.oldText,
            newText: item.preview.newText,
            excluded: excludedByItem[item.id] ?? [],
            editable: true,
            t,
            onExcludedChange: (keys) => onExcludedChange(item.id, keys)
          },
          item.id
        ) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.hint, children: t("none") }, item.id)) }),
        !canApply && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.hint, children: t("reviewRequired") })
      ]
    }
  );
}
function ItemRow({
  item,
  actions,
  children,
  t,
  editable = false,
  pending = false,
  excluded = [],
  hint,
  applyLabel,
  reviewLabel,
  openLabel,
  onExcludedChange,
  onKeepLocal,
  onApply
}) {
  const [open, setOpen] = (0, import_react2.useState)(false);
  const [applyError, setApplyError] = (0, import_react2.useState)(null);
  const profile = profileFromRepoRel(item.repoRel);
  const preview = item.preview;
  const selected = selectedChangeCount(item, excluded);
  const canApply = Boolean(onApply && (!editable || selected > 0) && !pending);
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.row, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.StateDot, { className: SyncSection_default.rowDot, state: itemDot(item.relation) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.rowBody, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(ItemName, { item, t, profile }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.rowMeta, children: t(ITEM_RELATION_COPY[item.relation]) })
      ] }),
      (actions || item.preview || openLabel && onApply) && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.rowActions, children: [
        actions,
        (item.preview || openLabel && onApply) && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: reviewLabel ?? t("reviewDiffs"), side: "bottom", maxWidth: 240, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          import_dsh_client_ui_primitives2.Button,
          {
            size: "sm",
            variant: "ghost",
            icon: openLabel ? void 0 : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives3.IconCodeOutline16, {}),
            "aria-label": reviewLabel ?? t("reviewDiffs"),
            onClick: () => {
              setApplyError(null);
              setOpen(true);
            },
            children: openLabel
          }
        ) })
      ] })
    ] }),
    children,
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
      import_dsh_client_ui_primitives2.Modal,
      {
        open,
        onClose: () => setOpen(false),
        title: item.preview?.path ?? item.repoRel,
        closeLabel: t("close"),
        className: SyncSection_default.reviewModal,
        contentClassName: SyncSection_default.reviewModalContent,
        footer: onApply ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: SyncSection_default.modalActions, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Button, { variant: "ghost", size: "md", onClick: () => setOpen(false), children: t("execCancel") }),
          onKeepLocal && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            import_dsh_client_ui_primitives2.Button,
            {
              variant: "ghost",
              size: "md",
              disabled: pending,
              onClick: () => {
                void (async () => {
                  setApplyError(null);
                  const message = await onKeepLocal();
                  if (message) setApplyError(message);
                  else setOpen(false);
                })();
              },
              children: t("keepLocal")
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            import_dsh_client_ui_primitives2.Button,
            {
              variant: "primary",
              size: "md",
              disabled: !canApply,
              onClick: () => {
                void (async () => {
                  setApplyError(null);
                  const message = await onApply(excluded);
                  if (message) setApplyError(message);
                  else setOpen(false);
                })();
              },
              children: applyLabel ?? t("applyPatched")
            }
          )
        ] }) : void 0,
        children: [
          preview && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            ReviewDiff,
            {
              path: preview.path,
              oldText: preview.oldText,
              newText: preview.newText,
              excluded,
              editable,
              t,
              hint,
              onExcludedChange: editable ? onExcludedChange : void 0
            }
          ),
          applyError && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: SyncSection_default.error, role: "alert", children: applyError })
        ]
      }
    )
  ] });
}
function draftFromSync(sync) {
  return {
    remoteUrl: sync.remoteUrl,
    branch: sync.branch,
    payloadRoot: sync.payloadRoot,
    selectedNamespaces: sync.selectedNamespaces.join(", "),
    localOnlyPathsText: encodeLocalOnlyPaths(sync.localOnlyPaths),
    localOnlyFiles: sync.localOnlyFiles.join(", "),
    web: sync.selectedProfiles.includes("web"),
    headless: sync.selectedProfiles.includes("headless"),
    selectedAgentPresets: sync.selectedAgentPresets.join(", "),
    includeHomePatch: sync.includeHomePatch,
    autoApplySafeSettings: sync.autoApplySafeSettings,
    periodicFetchMinutes: String(sync.periodicFetchMinutes),
    trustedHosts: sync.trustedHosts.join(", "),
    publicRemoteWarningAck: sync.publicRemoteWarningAck
  };
}
function configSignature(sync) {
  return [
    sync.remoteUrl.trim(),
    sync.branch.trim(),
    sync.payloadRoot,
    sync.selectedNamespaces.map((item) => item.trim()).filter(Boolean).join(","),
    encodeLocalOnlyPaths(sync.localOnlyPaths),
    sync.localOnlyFiles.map((item) => item.trim()).filter(Boolean).sort().join(","),
    [...sync.selectedProfiles].sort().join(","),
    sync.selectedAgentPresets.map((item) => item.trim()).filter(Boolean).sort().join(","),
    String(sync.includeHomePatch),
    String(sync.autoApplySafeSettings),
    String(sync.periodicFetchMinutes),
    sync.trustedHosts.map((item) => item.trim()).filter(Boolean).join(","),
    String(sync.publicRemoteWarningAck)
  ].join("\0");
}
function draftSignature(draft) {
  const profiles = [draft.web ? "web" : "", draft.headless ? "headless" : ""].filter(Boolean).sort();
  return [
    draft.remoteUrl.trim(),
    draft.branch.trim(),
    draft.payloadRoot,
    draft.selectedNamespaces.split(",").map((item) => item.trim()).filter(Boolean).join(","),
    draft.localOnlyPathsText.trim(),
    draft.localOnlyFiles.split(",").map((item) => item.trim()).filter(Boolean).sort().join(","),
    profiles.join(","),
    draft.selectedAgentPresets.split(",").map((item) => item.trim()).filter(Boolean).sort().join(","),
    String(draft.includeHomePatch),
    String(draft.autoApplySafeSettings),
    String(Number(draft.periodicFetchMinutes) || 0),
    draft.trustedHosts.split(",").map((item) => item.trim()).filter(Boolean).join(","),
    String(draft.publicRemoteWarningAck)
  ].join("\0");
}
function ItemName({ item, t, profile }) {
  const name = item.namespace ?? item.repoRel;
  const hint = item.installRequired && profile ? t("willInstall", { profile }) : item.restartRequired ? t("willRestart") : void 0;
  if (!hint) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.rowName, children: name });
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_dsh_client_ui_primitives2.Tooltip, { label: hint, side: "bottom", maxWidth: 280, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: SyncSection_default.rowName, children: name }) });
}
function fromDraft(draft, t) {
  const localOnlyPaths = parseLocalOnlyPaths(draft.localOnlyPathsText);
  if (localOnlyPaths === null) throw new Error(t("localOnlyInvalid"));
  const profiles = [];
  if (draft.web) profiles.push("web");
  if (draft.headless) profiles.push("headless");
  return {
    remoteUrl: draft.remoteUrl.trim(),
    branch: draft.branch.trim() || "main",
    payloadRoot: draft.payloadRoot,
    selectedNamespaces: draft.selectedNamespaces.split(",").map((item) => item.trim()).filter(Boolean),
    localOnlyPaths,
    localOnlyFiles: draft.localOnlyFiles.split(",").map((item) => item.trim()).filter(Boolean),
    selectedProfiles: profiles,
    selectedAgentPresets: draft.selectedAgentPresets.split(",").map((item) => item.trim()).filter(Boolean),
    includeHomePatch: draft.includeHomePatch,
    autoApplySafeSettings: draft.autoApplySafeSettings,
    periodicFetchMinutes: Number(draft.periodicFetchMinutes) || 0,
    trustedHosts: draft.trustedHosts.split(",").map((item) => item.trim()).filter(Boolean),
    publicRemoteWarningAck: draft.publicRemoteWarningAck
  };
}
function unquoteYamlScalar(value) {
  const text = value.trim();
  if (text.length >= 2 && (text.startsWith('"') && text.endsWith('"') || text.startsWith("'") && text.endsWith("'"))) {
    return text.slice(1, -1);
  }
  return text;
}
function encodeLocalOnlyPaths(paths) {
  const namespaces = Object.keys(paths).sort();
  return namespaces.map((ns) => {
    const entries = [...paths[ns] ?? []];
    if (entries.length === 0) return `${ns}: []`;
    return `${ns}:
${entries.map((path) => `  - ${path}`).join("\n")}`;
  }).join("\n");
}
function parseLocalOnlyPaths(text) {
  if (text.trim() === "") return {};
  const result = {};
  let current = null;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (line === "") continue;
    const emptyList = /^([^:]+):\s*\[\]$/.exec(line);
    if (emptyList) {
      const ns = unquoteYamlScalar(emptyList[1] ?? "");
      if (!ns) return null;
      result[ns] = [];
      current = null;
      continue;
    }
    const namespace = /^([^:]+):$/.exec(line);
    if (namespace) {
      const ns = unquoteYamlScalar(namespace[1] ?? "");
      if (!ns) return null;
      result[ns] = [];
      current = ns;
      continue;
    }
    if (current) {
      const item = /^-\s*(.+)$/.exec(line);
      if (item?.[1]) {
        result[current]?.push(unquoteYamlScalar(item[1]));
        continue;
      }
      return null;
    }
    return null;
  }
  return result;
}
function itemChangeKeys(item) {
  if (!item.preview) return [];
  return changeKeys(lineDiff(item.preview.oldText, item.preview.newText));
}
function totalChangeCount(item) {
  if (!item.preview) return 0;
  const keys = itemChangeKeys(item);
  return keys.length > 0 ? keys.length : 1;
}
function selectedChangeCount(item, excluded) {
  if (!item.preview) return 0;
  const keys = itemChangeKeys(item);
  const changes = keys.length > 0 ? keys : ["file-change"];
  const excludedSet = new Set(excluded);
  return changes.filter((key) => !excludedSet.has(key)).length;
}
function selectionForItems(planId, items, excludedByItem, ids = items.map((item) => item.id)) {
  const excluded = {};
  for (const item of items) {
    const keys = excludedByItem[item.id];
    if (keys && keys.length > 0) excluded[item.id] = keys;
  }
  return {
    planId,
    ids,
    excluded: Object.keys(excluded).length > 0 ? excluded : void 0
  };
}
function draftValidationErrors(draft, t) {
  const errors = [];
  if (/^https?:\/\/[^/\s]+@/i.test(draft.remoteUrl.trim())) {
    errors.push(t("remoteInvalidUserinfo"));
  }
  const periodic = Number(draft.periodicFetchMinutes);
  if (!Number.isInteger(periodic) || periodic < 0 || periodic > 1440) {
    errors.push(t("periodicInvalid"));
  }
  if (parseLocalOnlyPaths(draft.localOnlyPathsText) === null) {
    errors.push(t("localOnlyInvalid"));
  }
  return errors;
}

// src/client/command-decoration.ts
function decorateSyncCommand(ctx, t) {
  const command = ctx.commandUi;
  const sessions = ctx.sessions;
  const sessionFor = (session) => sessions.binding(session.sessionId)?.session;
  return command.decorate({
    name: "sync",
    available: (session) => sessionFor(session) !== void 0,
    ui: {
      kind: "popupSelect",
      options: async () => [
        { id: "status", label: t("rowStatus"), detail: t("rowStatusDetail"), active: true },
        { id: "check", label: t("rowCheck"), detail: t("rowCheckDetail") },
        { id: "pull", label: t("rowPull"), detail: t("rowPullDetail") },
        { id: "push", label: t("rowPush"), detail: t("rowPushDetail") }
      ],
      onSelect: async (option, session) => {
        const live = sessionFor(session);
        if (!live) throw new Error("session not materialized");
        const result = await live.command(`/sync ${option.id}`);
        if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
        if (!result.value.matched) throw new Error("host offers no /sync command");
      }
    }
  });
}

// src/client/index.tsx
var inject = ["slots", "locale", "commandUi", "sessions"];
function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-sync: dictionaries");
  const controller = new GitSyncStore();
  const useSnapshot = (0, import_dsh_client_web_react2.bindSnapshotSelector)(controller.store);
  const t = ctx.locale.bind(NS);
  ctx.effect(() => {
    const close = openEvents(() => refreshIfLoaded(controller));
    const reset = ctx.on("connection/reset", () => refreshIfLoaded(controller));
    return () => {
      close();
      reset();
    };
  }, "dsh-sync: sse invalidations");
  ctx.slots.inject("settings.section", () => ctx.slots.register({
    name: "settings.section",
    id: "git-sync",
    order: 20,
    label: () => t("nav"),
    locale: NS,
    inject: () => ({ controller, useSnapshot })
  }, SyncSection));
  ctx.effect(() => decorateSyncCommand(ctx, t), "dsh-sync: /sync decoration");
}
return module.exports; } });
//# sourceMappingURL=client.js.map
