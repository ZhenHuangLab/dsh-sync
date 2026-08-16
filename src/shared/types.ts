/** Shared wire + engine vocabulary. Host and client import this; no Node APIs. */

export const PLUGIN_ID = 'dsh-sync'
export const PLUGIN_SHORT_ID = 'dsh-sync'
export const API_PREFIX = '/dsh-sync/api/v1'
export const REQUEST_HEADER = 'x-dsh-sync-request'
export const REQUEST_HEADER_VALUE = '1'
export const SCHEMA_VERSION = 1 as const
export const DSH_COMPAT = '0.1.0-rc.6'
export const SIDECAR_DIR = '.dsh-sync'
export const SELF_PACKAGE = 'dsh-sync'

export type PayloadRoot = 'payload' | '.'

export type FileClass = 'safe-live' | 'restart' | 'executable'
export type ItemKind = 'settings-namespace' | 'raw-file'
export type ItemRelation = 'remote-only' | 'local-only' | 'converged' | 'conflict' | 'mergeable'

export type OperationPhase =
  | 'IDLE'
  | 'CAPTURING'
  | 'SCANNING'
  | 'FETCHING'
  | 'PLANNING'
  | 'AWAITING_CONFIRMATION'
  | 'APPLYING_SETTINGS'
  | 'APPLYING_EXECUTABLE'
  | 'VERIFYING'
  | 'COMMITTING'
  | 'PUSHING'
  | 'CONFLICT'
  | 'REFUSED'
  | 'ERROR'
  | 'RECOVERY_REQUIRED'
  | 'RESTORING'

export type DerivedRelation =
  | 'UNCONFIGURED'
  | 'UP_TO_DATE'
  | 'LOCAL_AHEAD'
  | 'REMOTE_AHEAD'
  | 'DIVERGED_MERGEABLE'
  | 'CONFLICTED'
  | 'PENDING_EXECUTABLE_APPROVAL'
  | 'RESTART_REQUIRED'
  | 'INSTALL_REQUIRED'

export type ConflictDecision = 'keep-local' | 'take-remote'

export interface SyncConfig {
  schemaVersion: typeof SCHEMA_VERSION
  remoteUrl: string
  branch: string
  payloadRoot: PayloadRoot
  selectedNamespaces: string[]
  /** Namespace → dotted path prefixes that stay on this machine. */
  localOnlyPaths: Record<string, string[]>
  /** Raw repo-relative paths ignored by sync while remaining unchanged locally. */
  localOnlyFiles: string[]
  selectedProfiles: Array<'web' | 'headless'>
  includeHomePatch: boolean
  /** User preset IDs whose complete directories are synchronized. */
  selectedAgentPresets: string[]
  autoApplySafeSettings: boolean
  periodicFetchMinutes: number
  trustedHosts: string[]
  publicRemoteWarningAck: boolean
}

export interface DeviceIdentity {
  id: string
  hostname: string
  userName: string
}

export interface LastOperation {
  id: string
  name: string
  phase: OperationPhase
  startedAt: string
  finishedAt?: string
  error?: string
}

export interface ConflictResolution {
  id: string
  decision: ConflictDecision
  hashBase?: string
  hashLocal?: string
  hashRemote?: string
}

export type ItemBase =
  | { kind: 'settings-namespace'; value: unknown | null }
  | { kind: 'raw-file'; value: string | null }

export interface SyncState {
  schemaVersion: typeof SCHEMA_VERSION
  device: DeviceIdentity
  baseCommit: string | null
  /** Per-item accepted baseline used while other remote items remain pending. */
  itemBases: Record<string, ItemBase>
  lastRemoteCommit: string | null
  lastLocalCaptureHash: string | null
  lastAppliedPlanId: string | null
  lastOperation: LastOperation | null
  dshVersion: string
  pendingPlanId: string | null
  /** Whole-item conflict picks. Invalidated when any side hash changes. */
  resolutions: ConflictResolution[]
}

export interface LogicalItem {
  id: string
  kind: ItemKind
  fileClass: FileClass
  /** Path relative to the repository payload root (posix). */
  repoRel: string
  /** Absolute live path for raw files; unset for settings projections. */
  liveAbs?: string
  namespace?: string
  applies?: 'live' | 'restart'
}

export interface SettingsPathOp {
  op: 'set' | 'unset'
  path: readonly string[]
  value?: unknown
}

export interface PlanItemConflict {
  path: string[]
  /** Redacted YAML/scalar of the live value; omitted when the key is absent locally. */
  localText?: string
  /** Redacted YAML/scalar of the remote value; omitted when the key is absent on Git. */
  remoteText?: string
}

export interface PlanItem {
  id: string
  kind: ItemKind
  fileClass: FileClass
  relation: ItemRelation
  repoRel: string
  liveAbs?: string
  namespace?: string
  applies?: 'live' | 'restart'
  hashLocal?: string
  hashRemote?: string
  hashBase?: string
  hashLiveAtPlan?: string
  decision?: ConflictDecision
  restartRequired?: boolean
  installRequired?: boolean
  /** Redacted unified preview; never contains secret values. */
  preview?: { path: string; oldText: string | null; newText: string }
  /** Settings-map conflict paths; present only for path-level decisions. */
  conflicts?: PlanItemConflict[]
}

/** Reviewed apply subset. Omit the whole selection for an unreviewed full apply. */
export interface ApplySelection {
  /** Plan whose positional line keys were reviewed. */
  planId: string
  ids?: string[]
  /** Reviewed change keys excluded from apply, including EOF and whole-file fallbacks. */
  excluded?: Record<string, string[]>
}

export interface SettingsApplySpec {
  ns: string
  expectedRevision: number
  applies: 'live' | 'restart'
  ops: SettingsPathOp[]
}

export interface SyncPlan {
  id: string
  createdAt: string
  baseCommit: string | null
  remoteCommit: string | null
  localCaptureHash: string
  dshVersion: string
  remoteDshVersion?: string
  items: PlanItem[]
  settings: SettingsApplySpec[]
  warnings: string[]
  versionSkew: boolean
}

export interface ScanFinding {
  rule: string
  path: string
}

export interface DoctorReport {
  ok: boolean
  issues: Array<{ code: string; message: string; severity: 'info' | 'warn' | 'error' }>
}

export interface SyncLockStatus {
  held: boolean
  stale: boolean
  host?: string
  pid?: number
}

export interface SyncStatus {
  configured: boolean
  writable: boolean
  phase: OperationPhase
  relation: DerivedRelation
  remoteUrl: string
  branch: string
  payloadRoot: PayloadRoot
  baseCommit: string | null
  remoteCommit: string | null
  lastOperation: LastOperation | null
  device: DeviceIdentity
  dshVersion: string
  versionSkew: boolean
  publicRemote: boolean
  publicRemoteWarningAck: boolean
  pendingExecutable: number
  pendingSettings: number
  conflictCount: number
  restartRequired: boolean
  installRequired: boolean
  /** Profiles whose package.json was applied this process and still need `dsh plugin --profile <name> install`. */
  installProfiles: string[]
  relaunching: boolean
  recoveryRequired: boolean
  selectedNamespaces: string[]
  selectedProfiles: Array<'web' | 'headless'>
  includeHomePatch: boolean
  selectedAgentPresets: string[]
  autoApplySafeSettings: boolean
  periodicFetchMinutes: number
  trustedHosts: string[]
  localOnlyPaths: Record<string, string[]>
  localOnlyFiles: string[]
  lock: SyncLockStatus
  error?: string
}

export interface ApiOk<T> {
  ok: true
  value: T
}

export interface ApiErr {
  ok: false
  error: { code: string; message: string }
}

export type ApiResult<T> = ApiOk<T> | ApiErr

export const DEFAULT_NAMESPACES = ['llm-pi-ai', 'agent-default-model', 'agent-presets'] as const
export const DEFAULT_PROFILES = ['web', 'headless'] as const

export function defaultConfig(): SyncConfig {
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
  }
}

export function defaultState(device: DeviceIdentity, dshVersion: string): SyncState {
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
  }
}

export function profileFromRepoRel(repoRel: string): string | undefined {
  const match = /^profiles\/([^/]+)\//.exec(repoRel)
  return match?.[1]
}
