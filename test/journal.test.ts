import { describe, expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clearJournal, journalIncomplete, readJournal, writeJournal, type Journal } from '../src/host/journal.ts'

describe('journal', () => {
  it('round-trips and detects incomplete apply', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-sync-journal-'))
    const path = join(dir, 'journal.json')
    const journal: Journal = {
      schemaVersion: 1,
      operationId: 'op1',
      op: 'apply-settings',
      startedAt: new Date().toISOString(),
      device: 'dev',
      status: 'APPLYING',
      files: [],
      settings: [],
    }
    await writeJournal(path, journal)
    const read = await readJournal(path)
    expect(journalIncomplete(read)).toBe(true)
    await clearJournal(path)
    expect(await readJournal(path)).toBeUndefined()
  })
})
