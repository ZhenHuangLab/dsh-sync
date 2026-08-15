import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pidAlive, ProcessLock } from '../src/host/lock.ts'
import { SyncError } from '../src/shared/errors.ts'

describe('operation lock', () => {
  it('serializes in-process operations', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-sync-lock-'))
    const lock = new ProcessLock(join(dir, 'operation.lock'), 5_000)
    const order: number[] = []
    await Promise.all([
      lock.withLock(async () => {
        order.push(1)
        await new Promise((resolve) => setTimeout(resolve, 30))
        order.push(2)
      }),
      lock.withLock(async () => {
        order.push(3)
      }),
    ])
    expect(order).toEqual([1, 2, 3])
  })

  it('refuses a stale lock whose pid is dead instead of deleting it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-sync-stale-'))
    const path = join(dir, 'operation.lock')
    await writeFile(path, JSON.stringify({
      pid: 999999,
      host: (await import('node:os')).hostname(),
      startedAt: new Date().toISOString(),
      processStart: 'other',
    }))
    expect(pidAlive(999999)).toBe(false)
    const lock = new ProcessLock(path, 200)
    await expect(lock.withLock(async () => 'nope')).rejects.toBeInstanceOf(SyncError)
  })

  it('breaks a stale local lock when recovery explicitly asks for it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-sync-stale-recover-'))
    const path = join(dir, 'operation.lock')
    await writeFile(path, JSON.stringify({
      pid: 999999,
      host: (await import('node:os')).hostname(),
      startedAt: new Date().toISOString(),
      processStart: 'other',
    }))
    const lock = new ProcessLock(path, 200)
    await expect(lock.withLock(async () => 'recovered', { breakStale: true })).resolves.toBe('recovered')
    await expect(lock.read()).resolves.toBeUndefined()
  })
})
