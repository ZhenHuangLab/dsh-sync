import { readFile } from 'node:fs/promises'
import {
  defaultState,
  SCHEMA_VERSION,
  type ConflictResolution,
  type DeviceIdentity,
  type ItemBase,
  type SyncState,
} from '../shared/types.ts'
import { writePrivate } from './paths.ts'

export async function readState(path: string, device: DeviceIdentity, dshVersion: string): Promise<SyncState> {
  try {
    const raw = JSON.parse(await readFile(path, 'utf8')) as Partial<SyncState>
    return {
      ...defaultState(device, dshVersion),
      ...raw,
      schemaVersion: SCHEMA_VERSION,
      device: raw.device ?? device,
      dshVersion: raw.dshVersion ?? dshVersion,
      itemBases: normalizeItemBases(raw.itemBases),
      resolutions: normalizeResolutions(raw.resolutions),
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultState(device, dshVersion)
    throw error
  }
}

export async function writeState(path: string, state: SyncState): Promise<void> {
  await writePrivate(path, `${JSON.stringify(state, null, 2)}\n`)
}

function normalizeItemBases(value: unknown): Record<string, ItemBase> {
  const out: Record<string, ItemBase> = Object.create(null) as Record<string, ItemBase>
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [id, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const rec = entry as { kind?: unknown; value?: unknown }
    if (rec.kind === 'raw-file' && (typeof rec.value === 'string' || rec.value === null)) {
      out[id] = { kind: 'raw-file', value: rec.value }
    } else if (rec.kind === 'settings-namespace') {
      out[id] = { kind: 'settings-namespace', value: rec.value ?? null }
    }
  }
  return out
}

function normalizeResolutions(value: unknown): ConflictResolution[] {
  if (!Array.isArray(value)) return []
  const out: ConflictResolution[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const rec = entry as Partial<ConflictResolution>
    if (typeof rec.id !== 'string' || rec.id === '') continue
    if (rec.decision !== 'take-remote' && rec.decision !== 'keep-local') continue
    out.push({
      id: rec.id,
      decision: rec.decision,
      hashBase: typeof rec.hashBase === 'string' ? rec.hashBase : undefined,
      hashLocal: typeof rec.hashLocal === 'string' ? rec.hashLocal : undefined,
      hashRemote: typeof rec.hashRemote === 'string' ? rec.hashRemote : undefined,
    })
  }
  return out
}
