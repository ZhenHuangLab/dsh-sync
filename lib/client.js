window.__ModuleLoader__.load({ id: "@zhenhuanglab/dsh-sync", factory: (require) => { var module = { exports: {} }; var exports = module.exports;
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
  applySettings: () => call("POST", "/apply-settings"),
  approveExecutable: (ids) => call("POST", "/approve-executable", ids ? { ids } : {}),
  push: () => call("POST", "/push"),
  pull: () => call("POST", "/pull"),
  resolve: (id, decision) => call("POST", "/resolve", { id, decision }),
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
var import_react = require("react");
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
var import_dsh_client_ui_primitives2 = require("@deepseek-ai/dsh-client-ui-primitives");
var import_dsh_client_web_react = require("@deepseek-ai/dsh-client-web-react");

// src/client/SyncSection.module.css
var css = ".s8e0a7e_section {\n  max-width: 720px;\n  color: var(--dsw-alias-label-primary);\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n}\n\n.s8e0a7e_title {\n  margin: 0;\n  color: var(--dsw-alias-label-primary);\n  font-size: 16px;\n  font-weight: 500;\n  line-height: 24px;\n}\n\n.s8e0a7e_intro {\n  margin: 0;\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_notice {\n  margin: 0;\n  color: var(--dsw-alias-state-warn-label);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_savedNotice {\n  margin: 0;\n  color: var(--dsw-alias-state-success-primary);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_error {\n  margin: 0;\n  color: var(--dsw-alias-state-error-primary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_row {\n  display: flex;\n  align-items: flex-start;\n  gap: 10px;\n  padding: 10px 0;\n  border-bottom: 1px solid var(--dsw-alias-border-l2);\n}\n\n.s8e0a7e_rowBody {\n  min-width: 0;\n  flex: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.s8e0a7e_rowName {\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  font-weight: 500;\n  line-height: 22px;\n}\n\n.s8e0a7e_rowMeta {\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_rowActions {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-inline-start: auto;\n}\n\n.s8e0a7e_statusText {\n  color: var(--dsw-alias-label-secondary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_groupTitle {\n  margin: 8px 0 0;\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  font-weight: 500;\n  line-height: 22px;\n}\n\n.s8e0a7e_field {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n\n.s8e0a7e_label {\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_hint {\n  margin: 0;\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.s8e0a7e_checkRow {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  color: var(--dsw-alias-label-primary);\n  font-size: 14px;\n  line-height: 22px;\n}\n\n.s8e0a7e_nativeControl {\n  font: inherit;\n}\n\n.s8e0a7e_actions {\n  display: flex;\n  justify-content: flex-end;\n  flex-wrap: wrap;\n  gap: 8px;\n}\n\n.s8e0a7e_live {\n  min-height: 18px;\n}\n\n.s8e0a7e_actionWide {\n  min-width: 120px;\n}\n\n@media (width <= 560px) {\n  .s8e0a7e_actions {\n    flex-direction: column;\n    align-items: stretch;\n  }\n\n  .s8e0a7e_actionWide {\n    width: 100%;\n    min-width: 0;\n  }\n\n  .s8e0a7e_row {\n    flex-direction: column;\n  }\n\n  .s8e0a7e_rowActions {\n    margin-inline-start: 0;\n  }\n}\n";
var tagId = "@zhenhuanglab/dsh-sync/SyncSection.module.css";
if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
  const tag = document.createElement("style");
  tag.dataset.plugin = "@zhenhuanglab/dsh-sync";
  tag.dataset.pluginCss = tagId;
  tag.textContent = css;
  document.head.appendChild(tag);
}
var SyncSection_default = { "section": "s8e0a7e_section", "title": "s8e0a7e_title", "intro": "s8e0a7e_intro", "notice": "s8e0a7e_notice", "savedNotice": "s8e0a7e_savedNotice", "error": "s8e0a7e_error", "row": "s8e0a7e_row", "rowBody": "s8e0a7e_rowBody", "rowName": "s8e0a7e_rowName", "rowMeta": "s8e0a7e_rowMeta", "rowActions": "s8e0a7e_rowActions", "statusText": "s8e0a7e_statusText", "groupTitle": "s8e0a7e_groupTitle", "field": "s8e0a7e_field", "label": "s8e0a7e_label", "hint": "s8e0a7e_hint", "checkRow": "s8e0a7e_checkRow", "nativeControl": "s8e0a7e_nativeControl", "actions": "s8e0a7e_actions", "live": "s8e0a7e_live", "actionWide": "s8e0a7e_actionWide" };

// src/client/SyncSection.tsx
var import_jsx_runtime = require("react/jsx-runtime");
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
function dotOf(relation, phase, recovery) {
  if (recovery || relation === "CONFLICTED") return "error";
  if (phase !== "IDLE" && phase !== "AWAITING_CONFIRMATION" && phase !== "CONFLICT") return "ongoing";
  if (relation === "UP_TO_DATE") return "done";
  if (relation === "UNCONFIGURED" || relation === "PENDING_EXECUTABLE_APPROVAL") return "warning";
  return "warning";
}
function SyncSection(props) {
  const { controller, useSnapshot, t } = props;
  if (!controller || !useSnapshot || !t) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SyncSectionReady, { controller, useSnapshot, t });
}
function SyncSectionReady({
  controller,
  useSnapshot,
  t
}) {
  const snap = useSnapshot((state) => state);
  const sync = snap.sync;
  const plan = snap.plan;
  const [notice, setNotice] = (0, import_react.useState)(null);
  const [error, setError] = (0, import_react.useState)(null);
  const [riskOpen, setRiskOpen] = (0, import_react.useState)(false);
  const [ack, setAck] = (0, import_react.useState)(false);
  const [draft, setDraft] = (0, import_react.useState)(null);
  const [doctorReport, setDoctorReport] = (0, import_react.useState)();
  (0, import_react.useEffect)(() => {
    if (snap.status === "idle") void controller.load();
  }, [controller, snap.status]);
  (0, import_react.useEffect)(() => {
    if (!sync) return;
    setDraft({
      remoteUrl: sync.remoteUrl,
      branch: sync.branch,
      payloadRoot: sync.payloadRoot,
      selectedNamespaces: sync.selectedNamespaces.join(", "),
      web: sync.selectedProfiles.includes("web"),
      headless: sync.selectedProfiles.includes("headless"),
      includeAgentPresets: sync.includeAgentPresets,
      includeHomePatch: sync.includeHomePatch,
      autoApplySafeSettings: sync.autoApplySafeSettings,
      periodicFetchMinutes: String(sync.periodicFetchMinutes),
      trustedHosts: sync.trustedHosts.join(", "),
      publicRemoteWarningAck: sync.publicRemoteWarningAck
    });
  }, [sync]);
  const run = async (fn, ok) => {
    setError(null);
    setNotice(null);
    try {
      await fn();
      await controller.load();
      if (ok) setNotice(ok);
    } catch (cause) {
      setError(messageOf(cause));
    }
  };
  const [check, checking] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => api.check()));
  const [applySafe, applyingSafe] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => api.applySettings(), t("saved")));
  const [push, pushing] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => api.push(), t("saved")));
  const [save, saving] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    if (!draft) return;
    await api.saveConfig(fromDraft(draft));
  }, t("saved")));
  const [doctor, doctoring] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    setDoctorReport(await api.doctor());
  }));
  const [recover, recovering] = (0, import_dsh_client_web_react.useInvoke)(() => run(() => api.recover(), t("saved")));
  const [approve, approving] = (0, import_dsh_client_web_react.useInvoke)(() => run(async () => {
    await api.approveExecutable();
    setRiskOpen(false);
    setAck(false);
  }, t("saved")));
  const pending = checking || applyingSafe || pushing || saving || doctoring || recovering || approving;
  const relation = sync?.relation ?? "UNCONFIGURED";
  const statusLabel = t(RELATION_COPY[relation]);
  const safeItems = plan?.items.filter((item) => item.kind === "settings-namespace" && item.relation !== "converged" && item.relation !== "conflict" && item.relation !== "local-only") ?? [];
  const execItems = plan?.items.filter((item) => item.fileClass !== "safe-live" && item.relation !== "converged" && item.relation !== "local-only" && item.relation !== "conflict") ?? [];
  const conflicts = plan?.items.filter((item) => item.relation === "conflict") ?? [];
  const execNames = execItems.map((item) => item.repoRel).join(", ") || t("none");
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: SyncSection_default.section, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { className: SyncSection_default.title, children: t("title") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.intro, children: t("intro") }),
    sync && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.row, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.StateDot, { state: dotOf(relation, sync.phase, sync.recoveryRequired) }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.rowBody, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.rowName, children: t("status") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.statusText, children: statusLabel }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.rowMeta, children: [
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
    sync?.publicRemote && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.notice, role: "status", children: t("publicRemote") }),
    sync?.recoveryRequired && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.notice, role: "status", children: t("recoveryRequired") }),
    !sync?.configured && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.notice, children: t("writableNotice") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.actions, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "outline", size: "md", icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives2.IconRefreshOutline16, {}), disabled: pending, onClick: check, children: checking ? t("checking") : t("check") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "primary", size: "md", disabled: pending || safeItems.length === 0 || sync?.recoveryRequired, onClick: applySafe, children: applyingSafe ? t("applyingSettings") : t("applySettings") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "outline", size: "md", disabled: pending || !sync?.configured || sync.recoveryRequired, onClick: push, children: pushing ? t("pushing") : t("push") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.live, "aria-live": "polite", children: [
      notice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.savedNotice, children: notice }),
      (error || snap.error) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.error, children: error ?? snap.error })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("safeTitle") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.intro, children: t("safeIntro") }),
    safeItems.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.rowMeta, children: t("emptySafe") }) : safeItems.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ItemRow, { item }, item.id)),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("conflictsTitle") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.intro, children: t("conflictsIntro") }),
    conflicts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.rowMeta, children: t("emptyConflicts") }) : conflicts.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ItemRow, { item, actions: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { size: "sm", variant: "ghost", disabled: pending, onClick: () => void run(() => api.resolve(item.id, "keep-local")), children: t("keepLocal") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { size: "sm", variant: "ghost", disabled: pending, onClick: () => void run(() => api.resolve(item.id, "take-remote")), children: t("takeRemote") })
    ] }) }, item.id)),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("execTitle") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.intro, children: t("execIntro") }),
    execItems.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.rowMeta, children: t("emptyExec") }) : execItems.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ItemRow, { item }, item.id)),
    execItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.actions, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "primary", size: "md", disabled: pending || sync?.recoveryRequired, onClick: () => {
      setAck(false);
      setRiskOpen(true);
    }, children: t("approveExec") }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      import_dsh_client_ui_primitives.RiskConfirmation,
      {
        open: riskOpen,
        title: t("execRiskTitle"),
        description: t("execRiskBody", { files: execNames }),
        acknowledgeLabel: t("execAck"),
        cancelLabel: t("execCancel"),
        confirmLabel: approving ? t("applyingExec") : t("execConfirm"),
        acknowledged: ack,
        disabled: pending,
        onAcknowledgedChange: setAck,
        onCancel: () => {
          setRiskOpen(false);
          setAck(false);
        },
        onConfirm: approve
      }
    ),
    (sync?.installRequired || sync?.restartRequired) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("followUp") }),
      sync.installRequired && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.notice, children: t("installHint", { profile: "web" }) }),
      sync.restartRequired && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.notice, children: t("restartHint") })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("configTitle") }),
    draft && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.label, children: t("remoteUrl") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Input, { value: draft.remoteUrl, onChange: (event) => setDraft({ ...draft, remoteUrl: event.target.value }), disabled: pending }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.hint, children: t("remoteHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.label, children: t("branchLabel") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Input, { value: draft.branch, onChange: (event) => setDraft({ ...draft, branch: event.target.value }), disabled: pending })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.label, children: t("payloadRoot") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", { className: SyncSection_default.nativeControl, value: draft.payloadRoot, disabled: pending, onChange: (event) => setDraft({ ...draft, payloadRoot: event.target.value === "." ? "." : "payload" }), children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: "payload", children: t("payloadPayload") }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: ".", children: t("payloadDot") })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.label, children: t("namespaces") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Input, { value: draft.selectedNamespaces, onChange: (event) => setDraft({ ...draft, selectedNamespaces: event.target.value }), disabled: pending }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.hint, children: t("namespacesHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.checkRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.web, disabled: pending, onChange: (event) => setDraft({ ...draft, web: event.target.checked }) }),
        t("profileWeb")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.checkRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.headless, disabled: pending, onChange: (event) => setDraft({ ...draft, headless: event.target.checked }) }),
        t("profileHeadless")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.checkRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.includeAgentPresets, disabled: pending, onChange: (event) => setDraft({ ...draft, includeAgentPresets: event.target.checked }) }),
        t("includePresets")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.checkRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.includeHomePatch, disabled: pending, onChange: (event) => setDraft({ ...draft, includeHomePatch: event.target.checked }) }),
        t("includeHomePatch")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.checkRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.autoApplySafeSettings, disabled: pending, onChange: (event) => setDraft({ ...draft, autoApplySafeSettings: event.target.checked }) }),
        t("autoSafe")
      ] }),
      sync?.publicRemote && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.checkRow, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: SyncSection_default.nativeControl, type: "checkbox", checked: draft.publicRemoteWarningAck, disabled: pending, onChange: (event) => setDraft({ ...draft, publicRemoteWarningAck: event.target.checked }) }),
        t("ackPublic")
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.label, children: t("periodic") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Input, { value: draft.periodicFetchMinutes, onChange: (event) => setDraft({ ...draft, periodicFetchMinutes: event.target.value }), disabled: pending })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", { className: SyncSection_default.field, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: SyncSection_default.label, children: t("trustedHosts") }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Input, { value: draft.trustedHosts, onChange: (event) => setDraft({ ...draft, trustedHosts: event.target.value }), disabled: pending }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: SyncSection_default.hint, children: t("trustedHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.actions, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "primary", size: "md", disabled: pending, onClick: save, children: saving ? t("saving") : t("saveConfig") }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: SyncSection_default.groupTitle, children: t("doctorTitle") }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.actions, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "outline", size: "md", disabled: pending, onClick: doctor, children: t("doctor") }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.Button, { className: SyncSection_default.actionWide, variant: "outline", size: "md", disabled: pending || !sync?.recoveryRequired, onClick: recover, children: recovering ? t("recovering") : t("recover") })
    ] }),
    doctorReport && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", { className: SyncSection_default.rowMeta, children: [
      doctorReport.issues.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: t("none") }),
      doctorReport.issues.map((issue) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
        issue.severity,
        ": ",
        issue.message
      ] }, `${issue.code}:${issue.message}`))
    ] })
  ] });
}
function ItemRow({ item, actions }) {
  const [open, setOpen] = (0, import_react.useState)(false);
  const expandable = Boolean(item.preview);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.row, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.StateDot, { state: item.relation === "conflict" ? "error" : item.relation === "converged" ? "done" : "warning" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.rowBody, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.rowName, children: item.id }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: SyncSection_default.rowMeta, children: [
          item.relation,
          " \xB7 ",
          item.fileClass,
          item.applies ? ` \xB7 ${item.applies}` : ""
        ] })
      ] }),
      actions && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: SyncSection_default.rowActions, children: actions })
    ] }),
    expandable && item.preview && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      import_dsh_client_ui_primitives.DisclosureRow,
      {
        icon: null,
        title: item.preview.path,
        open,
        expandable: true,
        onToggle: () => setOpen((value) => !value),
        children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_dsh_client_ui_primitives.DiffBlock, { diffs: [{ path: item.preview.path, oldText: item.preview.oldText, newText: item.preview.newText }] })
      }
    )
  ] });
}
function fromDraft(draft) {
  const profiles = [];
  if (draft.web) profiles.push("web");
  if (draft.headless) profiles.push("headless");
  return {
    remoteUrl: draft.remoteUrl.trim(),
    branch: draft.branch.trim() || "main",
    payloadRoot: draft.payloadRoot,
    selectedNamespaces: draft.selectedNamespaces.split(",").map((item) => item.trim()).filter(Boolean),
    selectedProfiles: profiles,
    includeAgentPresets: draft.includeAgentPresets,
    includeHomePatch: draft.includeHomePatch,
    autoApplySafeSettings: draft.autoApplySafeSettings,
    periodicFetchMinutes: Number(draft.periodicFetchMinutes) || 0,
    trustedHosts: draft.trustedHosts.split(",").map((item) => item.trim()).filter(Boolean),
    publicRemoteWarningAck: draft.publicRemoteWarningAck
  };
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

// src/client/locales.ts
var NS = "settings.gitSync";
var en = {
  nav: "Git Sync",
  title: "Git Sync",
  intro: "Reconcile selected DSH settings and reviewed profile files through a sidecar Git repository. Secrets, sessions, and credentials never enter the payload.",
  status: "Status",
  remote: "Remote",
  branch: "Branch",
  lastOp: "Last operation",
  unconfigured: "No remote configured",
  upToDate: "Up to date",
  localAhead: "Local changes to push",
  remoteAhead: "Remote changes to review",
  diverged: "Local and remote both changed",
  conflicted: "Conflicts need a decision",
  pendingExec: "Executable configuration awaits approval",
  restartRequired: "A restart is required after applying profile manifests",
  installRequired: "Run dsh plugin --profile <name> install after applying package.json",
  recoveryRequired: "An interrupted apply must be recovered first",
  publicRemote: "This remote looks public. A leaked secret cannot be unpublished from Git history \u2014 rotate first.",
  ackPublic: "I understand history is permanent",
  writableNotice: "This surface is process-local until a remote is configured.",
  check: "Check",
  checking: "Checking",
  applySettings: "Apply settings",
  applyingSettings: "Applying settings",
  approveExec: "Apply executable files",
  applyingExec: "Applying executable files",
  push: "Push",
  pushing: "Pushing",
  recover: "Recover",
  recovering: "Recovering",
  doctor: "Doctor",
  saveConfig: "Save configuration",
  saving: "Saving",
  saved: "Saved",
  retry: "Retry",
  loadFailed: "Could not load Git Sync status.",
  conflict: "A newer change landed; check again.",
  none: "None",
  safeTitle: "Safe settings",
  safeIntro: "Namespace projections apply through the settings seam. Secret and machine-only paths stay on this device.",
  emptySafe: "No pending settings changes.",
  execTitle: "Executable configuration",
  execIntro: "Patches, presets, and package manifests can run code or change the plugin tree. They are never auto-applied.",
  emptyExec: "No pending executable files.",
  conflictsTitle: "Conflicts",
  conflictsIntro: "Choose keep local or take remote for each conflicting item. Arrays and whole executable files are atomic.",
  emptyConflicts: "No conflicts.",
  keepLocal: "Keep local",
  takeRemote: "Take remote",
  followUp: "Follow-up",
  installHint: "After applying package.json, run: dsh plugin --profile {profile} install, then restart DSH.",
  restartHint: "Profile patches recompose the live tree and can tear down in-flight work. Restart if the composition looks wrong.",
  configTitle: "Repository",
  remoteUrl: "Remote URL",
  remoteHint: "SSH or HTTPS without embedded credentials. Origin is verified before every fetch and push.",
  branchLabel: "Branch",
  payloadRoot: "Payload root",
  payloadPayload: "payload/",
  payloadDot: "repository root (legacy)",
  namespaces: "Settings namespaces",
  namespacesHint: "Comma-separated kebab-case namespaces. Default: llm-pi-ai, agent-default-model.",
  profiles: "Profiles",
  profileWeb: "web",
  profileHeadless: "headless",
  includePresets: "Include user agent presets",
  includeHomePatch: "Include home-level cordis.patch.yml",
  autoSafe: "After boot, apply safe settings automatically",
  periodic: "Periodic fetch (minutes, 0 = off)",
  trustedHosts: "Trusted hosts",
  trustedHint: "Non-loopback Host authorities allowed to call this plugin API. Leave empty for loopback only.",
  doctorTitle: "Doctor",
  recoveryTitle: "Recovery",
  execRiskTitle: "Apply executable configuration?",
  execRiskBody: "These files can execute JavaScript, change plugins, or rewrite the composed tree. The remote commit will be applied to: {files}. In-flight agent work may be torn down.",
  execAck: "I reviewed the diff and accept this supply-chain risk",
  execCancel: "Cancel",
  execConfirm: "Apply files",
  relation: "Relation",
  noRemote: "(not set)",
  rowStatus: "Status",
  rowStatusDetail: "Show sync relation, remote, and last operation",
  rowCheck: "Check",
  rowCheckDetail: "Fetch remote and recompute the domain plan",
  rowPull: "Pull safe settings",
  rowPullDetail: "Apply settings only; leave executable files pending",
  rowPush: "Push",
  rowPushDetail: "Capture the selected projection and fast-forward push"
};
var zh = {
  nav: "Git \u540C\u6B65",
  title: "Git \u540C\u6B65",
  intro: "\u901A\u8FC7\u4FA7\u8F66 Git \u4ED3\u5E93\u6838\u5BF9\u5DF2\u9009\u62E9\u7684 DSH \u8BBE\u7F6E\u4E0E\u7ECF\u5BA1\u9605\u7684 profile \u6587\u4EF6\u3002\u5BC6\u94A5\u3001\u4F1A\u8BDD\u548C\u51ED\u636E\u4E0D\u4F1A\u8FDB\u5165\u8F7D\u8377\u3002",
  status: "\u72B6\u6001",
  remote: "\u8FDC\u7AEF",
  branch: "\u5206\u652F",
  lastOp: "\u6700\u8FD1\u64CD\u4F5C",
  unconfigured: "\u5C1A\u672A\u914D\u7F6E\u8FDC\u7AEF",
  upToDate: "\u5DF2\u540C\u6B65",
  localAhead: "\u6709\u5F85\u63A8\u9001\u7684\u672C\u5730\u66F4\u6539",
  remoteAhead: "\u6709\u5F85\u5BA1\u9605\u7684\u8FDC\u7AEF\u66F4\u6539",
  diverged: "\u672C\u5730\u4E0E\u8FDC\u7AEF\u5747\u6709\u66F4\u6539",
  conflicted: "\u9700\u8981\u5148\u89E3\u51B3\u51B2\u7A81",
  pendingExec: "\u53EF\u6267\u884C\u914D\u7F6E\u7B49\u5F85\u6279\u51C6",
  restartRequired: "\u5E94\u7528 profile \u6E05\u5355\u540E\u9700\u8981\u91CD\u542F",
  installRequired: "\u5E94\u7528 package.json \u540E\u8BF7\u8FD0\u884C dsh plugin --profile <name> install",
  recoveryRequired: "\u5FC5\u987B\u5148\u6062\u590D\u88AB\u4E2D\u65AD\u7684\u5E94\u7528",
  publicRemote: "\u8BE5\u8FDC\u7AEF\u770B\u8D77\u6765\u662F\u516C\u5F00\u4ED3\u5E93\u3002\u5DF2\u7ECF\u8FDB\u5165 Git \u5386\u53F2\u7684\u5BC6\u94A5\u65E0\u6CD5\u9760\u5220\u9664\u6587\u4EF6\u6536\u56DE\u2014\u2014\u8BF7\u5148\u8F6E\u6362\u3002",
  ackPublic: "\u6211\u7406\u89E3\u5386\u53F2\u4E0D\u53EF\u64A4\u56DE",
  writableNotice: "\u5728\u914D\u7F6E\u8FDC\u7AEF\u4E4B\u524D\uFF0C\u6B64\u754C\u9762\u53EA\u4F5C\u7528\u4E8E\u672C\u8FDB\u7A0B\u3002",
  check: "\u68C0\u67E5",
  checking: "\u6B63\u5728\u68C0\u67E5",
  applySettings: "\u5E94\u7528\u8BBE\u7F6E",
  applyingSettings: "\u6B63\u5728\u5E94\u7528\u8BBE\u7F6E",
  approveExec: "\u5E94\u7528\u53EF\u6267\u884C\u6587\u4EF6",
  applyingExec: "\u6B63\u5728\u5E94\u7528\u53EF\u6267\u884C\u6587\u4EF6",
  push: "\u63A8\u9001",
  pushing: "\u6B63\u5728\u63A8\u9001",
  recover: "\u6062\u590D",
  recovering: "\u6B63\u5728\u6062\u590D",
  doctor: "\u8BCA\u65AD",
  saveConfig: "\u4FDD\u5B58\u914D\u7F6E",
  saving: "\u6B63\u5728\u4FDD\u5B58",
  saved: "\u5DF2\u4FDD\u5B58",
  retry: "\u91CD\u8BD5",
  loadFailed: "\u65E0\u6CD5\u52A0\u8F7D Git \u540C\u6B65\u72B6\u6001\u3002",
  conflict: "\u6709\u66F4\u65B0\u7684\u66F4\u6539\uFF1B\u8BF7\u91CD\u65B0\u68C0\u67E5\u3002",
  none: "\u65E0",
  safeTitle: "\u5B89\u5168\u8BBE\u7F6E",
  safeIntro: "\u547D\u540D\u7A7A\u95F4\u6295\u5F71\u901A\u8FC7\u8BBE\u7F6E\u7F1D\u5E94\u7528\u3002\u5BC6\u94A5\u4E0E\u4EC5\u672C\u673A\u8DEF\u5F84\u7559\u5728\u6B64\u8BBE\u5907\u3002",
  emptySafe: "\u6CA1\u6709\u5F85\u5E94\u7528\u7684\u8BBE\u7F6E\u66F4\u6539\u3002",
  execTitle: "\u53EF\u6267\u884C\u914D\u7F6E",
  execIntro: "\u8865\u4E01\u3001\u9884\u8BBE\u548C\u5305\u6E05\u5355\u53EF\u4EE5\u6267\u884C\u4EE3\u7801\u6216\u6539\u52A8\u63D2\u4EF6\u6811\u3002v1 \u7EDD\u4E0D\u4F1A\u81EA\u52A8\u5E94\u7528\u5B83\u4EEC\u3002",
  emptyExec: "\u6CA1\u6709\u5F85\u6279\u51C6\u7684\u53EF\u6267\u884C\u6587\u4EF6\u3002",
  conflictsTitle: "\u51B2\u7A81",
  conflictsIntro: "\u5BF9\u6BCF\u4E2A\u51B2\u7A81\u9879\u9009\u62E9\u4FDD\u7559\u672C\u5730\u6216\u91C7\u7528\u8FDC\u7AEF\u3002\u6570\u7EC4\u4E0E\u6574\u4E2A\u53EF\u6267\u884C\u6587\u4EF6\u6309\u6574\u4F53\u5904\u7406\u3002",
  emptyConflicts: "\u6CA1\u6709\u51B2\u7A81\u3002",
  keepLocal: "\u4FDD\u7559\u672C\u5730",
  takeRemote: "\u91C7\u7528\u8FDC\u7AEF",
  followUp: "\u540E\u7EED\u6B65\u9AA4",
  installHint: "\u5E94\u7528 package.json \u540E\u8BF7\u8FD0\u884C\uFF1Adsh plugin --profile {profile} install\uFF0C\u7136\u540E\u91CD\u542F DSH\u3002",
  restartHint: "Profile \u8865\u4E01\u4F1A\u6574\u6811\u91CD\u7EC4\u5408\uFF0C\u5E76\u53EF\u80FD\u62C6\u6389\u8FDB\u884C\u4E2D\u7684\u5DE5\u4F5C\u3002\u82E5\u7EC4\u5408\u5F02\u5E38\u8BF7\u91CD\u542F\u3002",
  configTitle: "\u4ED3\u5E93",
  remoteUrl: "\u8FDC\u7AEF URL",
  remoteHint: "\u4F7F\u7528\u4E0D\u542B\u5185\u5D4C\u51ED\u636E\u7684 SSH \u6216 HTTPS\u3002\u6BCF\u6B21 fetch/push \u524D\u90FD\u4F1A\u6838\u5BF9 origin\u3002",
  branchLabel: "\u5206\u652F",
  payloadRoot: "\u8F7D\u8377\u6839",
  payloadPayload: "payload/",
  payloadDot: "\u4ED3\u5E93\u6839\uFF08\u517C\u5BB9\u65E7\u5E03\u5C40\uFF09",
  namespaces: "\u8BBE\u7F6E\u547D\u540D\u7A7A\u95F4",
  namespacesHint: "\u9017\u53F7\u5206\u9694\u7684 kebab-case \u547D\u540D\u7A7A\u95F4\u3002\u9ED8\u8BA4\uFF1Allm-pi-ai, agent-default-model\u3002",
  profiles: "Profile",
  profileWeb: "web",
  profileHeadless: "headless",
  includePresets: "\u5305\u542B\u7528\u6237 Agent \u9884\u8BBE",
  includeHomePatch: "\u5305\u542B\u5BB6\u76EE\u5F55\u7EA7 cordis.patch.yml",
  autoSafe: "\u542F\u52A8\u540E\u81EA\u52A8\u5E94\u7528\u5B89\u5168\u8BBE\u7F6E",
  periodic: "\u5B9A\u671F fetch\uFF08\u5206\u949F\uFF0C0 \u4E3A\u5173\u95ED\uFF09",
  trustedHosts: "\u53D7\u4FE1\u4EFB\u4E3B\u673A",
  trustedHint: "\u5141\u8BB8\u8C03\u7528\u672C\u63D2\u4EF6 API \u7684\u975E\u56DE\u73AF Host\u3002\u7559\u7A7A\u5219\u4EC5\u56DE\u73AF\u3002",
  doctorTitle: "\u8BCA\u65AD",
  recoveryTitle: "\u6062\u590D",
  execRiskTitle: "\u5E94\u7528\u53EF\u6267\u884C\u914D\u7F6E\uFF1F",
  execRiskBody: "\u8FD9\u4E9B\u6587\u4EF6\u53EF\u4EE5\u6267\u884C JavaScript\u3001\u6539\u52A8\u63D2\u4EF6\u6216\u91CD\u5199\u7EC4\u5408\u6811\u3002\u5C06\u5E94\u7528\u8FDC\u7AEF\u63D0\u4EA4\u5230\uFF1A{files}\u3002\u8FDB\u884C\u4E2D\u7684 Agent \u5DE5\u4F5C\u53EF\u80FD\u88AB\u62C6\u6389\u3002",
  execAck: "\u6211\u5DF2\u5BA1\u9605 diff\uFF0C\u5E76\u63A5\u53D7\u6B64\u4F9B\u5E94\u94FE\u98CE\u9669",
  execCancel: "\u53D6\u6D88",
  execConfirm: "\u5E94\u7528\u6587\u4EF6",
  relation: "\u5173\u7CFB",
  noRemote: "\uFF08\u672A\u8BBE\u7F6E\uFF09",
  rowStatus: "\u72B6\u6001",
  rowStatusDetail: "\u663E\u793A\u540C\u6B65\u5173\u7CFB\u3001\u8FDC\u7AEF\u548C\u6700\u8FD1\u64CD\u4F5C",
  rowCheck: "\u68C0\u67E5",
  rowCheckDetail: "\u62C9\u53D6\u8FDC\u7AEF\u5E76\u91CD\u7B97\u9886\u57DF\u8BA1\u5212",
  rowPull: "\u62C9\u53D6\u5B89\u5168\u8BBE\u7F6E",
  rowPullDetail: "\u53EA\u5E94\u7528\u8BBE\u7F6E\uFF1B\u53EF\u6267\u884C\u6587\u4EF6\u4FDD\u6301\u5F85\u6279\u51C6",
  rowPush: "\u63A8\u9001",
  rowPushDetail: "\u6355\u83B7\u6240\u9009\u6295\u5F71\u5E76\u5FEB\u8FDB\u63A8\u9001"
};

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
