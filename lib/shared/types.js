/** Shared wire + engine vocabulary. Host and client import this; no Node APIs. */
export const PLUGIN_ID = 'dsh-sync';
export const PLUGIN_SHORT_ID = 'dsh-sync';
export const API_PREFIX = '/dsh-sync/api/v1';
export const REQUEST_HEADER = 'x-dsh-sync-request';
export const REQUEST_HEADER_VALUE = '1';
export const SCHEMA_VERSION = 1;
export const DSH_COMPAT = '0.1.0-rc.6';
export const SIDECAR_DIR = '.dsh-sync';
export const SELF_PACKAGE = 'dsh-sync';
export const DEFAULT_NAMESPACES = ['llm-pi-ai', 'agent-default-model', 'agent-presets'];
export const DEFAULT_PROFILES = ['web', 'headless'];
export function defaultConfig() {
    return {
        schemaVersion: SCHEMA_VERSION,
        remoteUrl: '',
        branch: 'main',
        payloadRoot: 'payload',
        selectedNamespaces: [...DEFAULT_NAMESPACES],
        localOnlyPaths: {},
        localOnlyFiles: [],
        selectedProfiles: [...DEFAULT_PROFILES],
        includeHomePatch: false,
        selectedAgentPresets: [],
        autoApplySafeSettings: false,
        periodicFetchMinutes: 0,
        trustedHosts: [],
        publicRemoteWarningAck: false,
    };
}
export function defaultState(device, dshVersion) {
    return {
        schemaVersion: SCHEMA_VERSION,
        device,
        baseCommit: null,
        itemBases: {},
        lastRemoteCommit: null,
        lastLocalCaptureHash: null,
        lastAppliedPlanId: null,
        lastOperation: null,
        dshVersion,
        pendingPlanId: null,
        resolutions: [],
    };
}
export function profileFromRepoRel(repoRel) {
    const match = /^profiles\/([^/]+)\//.exec(repoRel);
    return match?.[1];
}
//# sourceMappingURL=types.js.map