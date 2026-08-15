/**
 * One in-process queue plus one cross-process lock.
 * Never deletes another apparently live lock merely because it is old.
 */
import { writeFile, readFile, rm } from 'node:fs/promises'
import { hostname } from 'node:os'
import { SyncError } from '../shared/errors.ts'
import { processStartIdentity } from './paths.ts'

export interface LockMeta {
  pid: number
  host: string
  startedAt: string
  processStart: string
}

const RETRY_INITIAL_MS = 50
const RETRY_MAX_MS = 400
const DEFAULT_TIMEOUT_MS = 120_000

export class ProcessLock {
  private tail: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly lockPath: string,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {}

  enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.tail.then(operation, operation)
    this.tail = run.then(() => undefined, () => undefined)
    return run
  }

  async withLock<T>(operation: () => Promise<T>): Promise<T> {
    return this.enqueue(() => this.hold(operation))
  }

  async read(): Promise<LockMeta | undefined> {
    try {
      return JSON.parse(await readFile(this.lockPath, 'utf8')) as LockMeta
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  private async hold<T>(operation: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + this.timeoutMs
    let delay = RETRY_INITIAL_MS
    const meta: LockMeta = {
      pid: process.pid,
      host: hostname(),
      startedAt: new Date().toISOString(),
      processStart: processStartIdentity(),
    }
    for (;;) {
      try {
        await writeFile(this.lockPath, `${JSON.stringify(meta)}\n`, { mode: 0o600, flag: 'wx' })
        break
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        const existing = await this.read()
        if (existing && existing.host === hostname() && !pidAlive(existing.pid)) {
          throw new SyncError(
            'lock',
            `stale operation lock at ${this.lockPath} (pid ${existing.pid} is not running). Run /sync doctor then /sync recover.`,
          )
        }
        if (Date.now() >= deadline) {
          const owner = existing ? `${existing.host} pid ${existing.pid}` : 'unknown owner'
          throw new SyncError('lock', `timed out waiting for the operation lock (${owner})`)
        }
        await sleep(delay)
        delay = Math.min(delay * 2, RETRY_MAX_MS)
      }
    }
    try {
      return await operation()
    } finally {
      await rm(this.lockPath, { force: true })
    }
  }
}

export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
