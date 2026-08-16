import {
  API_PREFIX,
  REQUEST_HEADER,
  REQUEST_HEADER_VALUE,
  type ApiResult,
  type ApplySelection,
  type ConflictDecision,
  type DoctorReport,
  type SyncConfig,
  type SyncPlan,
  type SyncStatus,
} from '../shared/types.ts'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const init: RequestInit = { method, credentials: 'same-origin', headers }
  if (method !== 'GET') {
    headers[REQUEST_HEADER] = REQUEST_HEADER_VALUE
    headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body ?? {})
  }
  const response = await fetch(`${API_PREFIX}${path}`, init)
  const json = await response.json() as ApiResult<T>
  if (!json.ok) {
    const error = new Error(json.error.message) as Error & { code: string }
    error.code = json.error.code
    throw error
  }
  return json.value
}

export const api = {
  status: () => call<SyncStatus>('GET', '/status'),
  plan: () => call<SyncPlan | null>('GET', '/plan'),
  saveConfig: (patch: Partial<SyncConfig>) => call<SyncConfig>('PUT', '/config', patch),
  check: () => call<SyncPlan>('POST', '/check'),
  applySettings: (selection?: ApplySelection) => call<SyncPlan>('POST', '/apply-settings', selection ?? {}),
  approveExecutable: (selection: ApplySelection) => call<SyncPlan>('POST', '/approve-executable', selection),
  restoreLocal: (selection: ApplySelection) => call<SyncPlan>('POST', '/restore-local', selection),
  push: () => call<SyncPlan>('POST', '/push'),
  pull: () => call<SyncPlan>('POST', '/pull'),
  resolve: (id: string, decision: ConflictDecision, path?: string[], excluded?: readonly string[]) => call<SyncPlan>('POST', '/resolve', {
    id,
    decision,
    ...(path?.length ? { path } : {}),
    ...(excluded ? { excluded } : {}),
  }),
  doctor: () => call<DoctorReport>('POST', '/doctor'),
  recover: () => call<DoctorReport>('POST', '/recover'),
}

export function openEvents(onEvent: (name: string) => void): () => void {
  const source = new EventSource(`${API_PREFIX}/events`)
  const handler = (event: Event) => onEvent((event as MessageEvent).type)
  source.addEventListener('status', handler)
  source.addEventListener('plan', handler)
  source.addEventListener('phase', handler)
  source.addEventListener('config', handler)
  return () => source.close()
}
