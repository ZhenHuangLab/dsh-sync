import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { DoctorReport, SyncPlan, SyncStatus } from '../shared/types.ts'
import { api } from './api.ts'

export interface GitSyncState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  notice: string | null
  sync?: SyncStatus
  plan?: SyncPlan | null
  doctor?: DoctorReport
}

export function messageOf(error: unknown): string {
  if (error instanceof Error) {
    const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
    if (code === 'settings-conflict' || code === 'conflict') return error.message
    return error.message
  }
  return String(error)
}

export class GitSyncStore {
  readonly store: SnapshotStore<GitSyncState>
  private generation = 0

  constructor() {
    this.store = createSnapshotStore<GitSyncState>({
      status: 'idle',
      error: null,
      notice: null,
    })
  }

  async retry(): Promise<void> {
    return this.load()
  }

  async load(): Promise<void> {
    const gen = ++this.generation
    this.store.update((draft) => {
      if (draft.status === 'idle') draft.status = 'loading'
      draft.error = null
    })
    try {
      const [sync, plan] = await Promise.all([api.status(), api.plan()])
      if (gen !== this.generation) return
      this.store.update((draft) => {
        draft.status = 'ready'
        draft.sync = sync
        draft.plan = plan
        draft.error = null
      })
    } catch (error) {
      if (gen !== this.generation) return
      this.store.update((draft) => {
        draft.status = draft.sync ? 'ready' : 'error'
        draft.error = messageOf(error)
      })
    }
  }
}

export function refreshIfLoaded(controller: GitSyncStore): void {
  if (controller.store.getSnapshot().status === 'idle') return
  void controller.load()
}
