import { readFile } from 'node:fs/promises'
import { defaultState, SCHEMA_VERSION, type DeviceIdentity, type SyncState } from '../shared/types.ts'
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
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultState(device, dshVersion)
    throw error
  }
}

export async function writeState(path: string, state: SyncState): Promise<void> {
  await writePrivate(path, `${JSON.stringify(state, null, 2)}\n`)
}
