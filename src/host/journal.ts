import { readFile, rm } from 'node:fs/promises'
import { writePrivate } from './paths.ts'
import type { SettingsPathOp } from '../shared/types.ts'

export type JournalStatus = 'APPLYING' | 'VERIFYING' | 'RESTORING' | 'DONE'

export interface JournalFile {
  logicalId: string
  livePath: string
  backupPath: string
  hashBefore: string | null
  hashAfter?: string
  existed: boolean
}

export interface JournalSettings {
  ns: string
  expectedRevision: number
  ops: SettingsPathOp[]
  compensation: SettingsPathOp[]
}

export interface Journal {
  schemaVersion: 1
  operationId: string
  op: string
  startedAt: string
  device: string
  status: JournalStatus
  files: JournalFile[]
  settings: JournalSettings[]
}

export async function readJournal(path: string): Promise<Journal | undefined> {
  try {
    const raw = JSON.parse(await readFile(path, 'utf8')) as Journal
    if (raw.schemaVersion !== 1) return undefined
    return raw
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export async function writeJournal(path: string, journal: Journal): Promise<void> {
  await writePrivate(path, `${JSON.stringify(journal, null, 2)}\n`)
}

export async function clearJournal(path: string): Promise<void> {
  await rm(path, { force: true })
}

export function journalIncomplete(journal: Journal | undefined): boolean {
  return journal !== undefined && journal.status !== 'DONE'
}
