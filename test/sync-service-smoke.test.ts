import { describe, expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SyncService } from '../src/host/sync-service.ts'

describe('SyncService', () => {
  it('starts unconfigured and reports doctor issues without touching $DSH_HOME walk', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-sync-home-'))
    const service = new SyncService({ home, dshVersion: '0.1.0-rc.6' })
    await service.start()
    const status = await service.status()
    expect(status.configured).toBe(false)
    expect(status.relation).toBe('UNCONFIGURED')
    expect(status.selectedNamespaces).toContain('llm-pi-ai')
    const doctor = await service.doctor()
    expect(doctor.issues.some((issue) => issue.code === 'unconfigured')).toBe(true)
    service.stop()
  })
})
