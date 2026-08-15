import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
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
    expect(status.localOnlyPaths).toEqual({})
    const doctor = await service.doctor()
    expect(doctor.issues.some((issue) => issue.code === 'unconfigured')).toBe(true)
    service.stop()
  })

  it('reports a stale local operation lock and recover clears it without self-reporting', async () => {
    const home = await mkdtemp(join(tmpdir(), 'dsh-sync-stale-service-'))
    const service = new SyncService({ home, dshVersion: '0.1.0-rc.6' })
    await service.start()
    await writeFile(service.paths.lock, JSON.stringify({
      pid: 999999,
      host: hostname(),
      startedAt: new Date().toISOString(),
      processStart: 'other',
    }))

    const before = await service.status()
    expect(before.lock).toEqual({ held: true, stale: true, host: hostname(), pid: 999999 })

    const doctor = await service.doctor()
    const lockIssue = doctor.issues.find((issue) => issue.code === 'lock')
    expect(lockIssue).toMatchObject({ severity: 'error' })
    expect(lockIssue?.message).toContain('stale operation lock')

    const report = await service.recover()
    expect(report.issues.some((issue) => issue.code === 'lock')).toBe(false)

    const after = await service.status()
    expect(after.lock).toEqual({ held: false, stale: false })
    service.stop()
  })
})
