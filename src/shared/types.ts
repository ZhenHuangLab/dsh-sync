/** Shared wire + engine vocabulary. Host and client import this; no Node APIs. */

export const PLUGIN_ID = '@zhenhuanglab/dsh-sync'
export const PLUGIN_SHORT_ID = 'dsh-sync'
export const API_PREFIX = '/dsh-sync/api/v1'
export const REQUEST_HEADER = 'x-dsh-sync-request'
export const REQUEST_HEADER_VALUE = '1'
export const SCHEMA_VERSION = 1 as const
export const DSH_COMPAT = '0.1.0-rc.6'
export const SIDECAR_DIR = '.dsh-sync'
export const SELF_PACKAGE = '@zhenhuanglab/dsh-sync'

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
  selectedProfiles: Array<'web' | 'headless'>
  includeHomePatch: boolean
  includeAgentPresets: boolean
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

export interface SyncState {
  schemaVersion: typeof SCHEMA_VERSION
  device: DeviceIdentity
  baseCommit: string | null
  lastRemoteCommit: string | null
  lastLocalCaptureHash: string | null
  lastAppliedPlanId: string | null
  lastOperation: LastOperation | null
  dshVersion: string
  pendingPlanId: string | null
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
  recoveryRequired: boolean
  selectedNamespaces: string[]
  selectedProfiles: Array<'web' | 'headless'>
  includeHomePatch: boolean
  includeAgentPresets: boolean
  autoApplySafeSettings: boolean
  periodicFetchMinutes: number
  trustedHosts: string[]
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

export const DEFAULT_NAMESPACES = ['llm-pi-ai', 'agent-default-model'] as const
export const DEFAULT_PROFILES = ['web', 'headless'] as const

export function defaultConfig(): SyncConfig {
  return {
    schemaVersion: SCHEMA_VERSION,
    remoteUrl: '',
    branch: 'main',
    payloadRoot: 'payload',
    selectedNamespaces: [...DEFAULT_NAMESPACES],
    localOnlyPaths: {},
    selectedProfiles: [...DEFAULT_PROFILES],
    includeHomePatch: false,
    includeAgentPresets: true,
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
    lastRemoteCommit: null,
    lastLocalCaptureHash: null,
    lastAppliedPlanId: null,
    lastOperation: null,
    dshVersion,
    pendingPlanId: null,
  }
}
