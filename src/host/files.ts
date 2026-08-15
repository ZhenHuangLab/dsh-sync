import { copyFile, lstat, mkdir, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { sha256Bytes, sha256Text } from '../shared/hash.ts'
import { SELF_PACKAGE } from '../shared/types.ts'
import { SyncError } from '../shared/errors.ts'
import { DIR_MODE, FILE_MODE, isInside } from './paths.ts'

export async function readLiveText(path: string): Promise<string | undefined> {
  try {
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new SyncError('validation', `refusing to capture symlink: ${path}`)
    if (!info.isFile()) throw new SyncError('validation', `refusing non-file: ${path}`)
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export async function hashLive(path: string): Promise<string | undefined> {
  const text = await readLiveText(path)
  return text === undefined ? undefined : sha256Text(text)
}

export async function writeLiveAtomic(path: string, content: string, home: string): Promise<void> {
  if (!isInside(home, path)) throw new SyncError('validation', `refusing write outside $DSH_HOME: ${path}`)
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (info?.isSymbolicLink()) throw new SyncError('validation', `refusing to overwrite symlink: ${path}`)
  await mkdir(dirname(path), { recursive: true, mode: DIR_MODE })
  const temp = `${path}.${randomBytes(6).toString('hex')}.tmp`
  const { writeFile } = await import('node:fs/promises')
  try {
    await writeFile(temp, content, { mode: FILE_MODE, flag: 'wx' })
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  const { realpath } = await import('node:fs/promises')
  const resolved = await realpath(path)
  if (!isInside(home, resolved)) {
    throw new SyncError('validation', `write escaped $DSH_HOME after rename: ${path}`)
  }
}

export async function removeLive(path: string, home: string): Promise<void> {
  if (!isInside(home, path)) throw new SyncError('validation', `refusing delete outside $DSH_HOME: ${path}`)
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (!info) return
  if (info.isSymbolicLink()) throw new SyncError('validation', `refusing to delete symlink: ${path}`)
  if (!info.isFile()) throw new SyncError('validation', `refusing to delete non-file: ${path}`)
  await rm(path)
}

export async function backupFile(livePath: string, backupPath: string): Promise<boolean> {
  try {
    const info = await lstat(livePath)
    if (info.isSymbolicLink()) throw new SyncError('validation', `refusing to backup symlink: ${livePath}`)
    if (!info.isFile()) return false
    await mkdir(dirname(backupPath), { recursive: true, mode: DIR_MODE })
    await copyFile(livePath, backupPath)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

export async function restoreBackup(backupPath: string, livePath: string, existed: boolean, home: string): Promise<void> {
  if (!existed) {
    await removeLive(livePath, home)
    return
  }
  const text = await readFile(backupPath, 'utf8')
  await writeLiveAtomic(livePath, text, home)
}

export function hashOptional(text: string | undefined): string | undefined {
  return text === undefined ? undefined : sha256Text(text)
}

export function bytesHash(text: string): string {
  return sha256Bytes(Buffer.from(text, 'utf8'))
}

export function backupJoin(backupsRoot: string, operationId: string, logicalId: string): string {
  return join(backupsRoot, operationId, logicalId.replaceAll(':', '__').replaceAll('/', '__'))
}

export function previewPair(path: string, oldText: string | undefined, newText: string | undefined): {
  path: string
  oldText: string | null
  newText: string
} | undefined {
  if (oldText === newText) return undefined
  return {
    path,
    oldText: oldText ?? null,
    newText: newText ?? '',
  }
}

/** Keep this plugin's own dependency + bundle row when applying a remote package.json. */
export function preserveSelfPackage(remoteText: string, localText: string | undefined): string {
  try {
    const remote = JSON.parse(remoteText) as {
      dependencies?: Record<string, string>
      dsh?: { profile?: { bundles?: string[] } }
    }
    const local = localText
      ? JSON.parse(localText) as { dependencies?: Record<string, string> }
      : undefined
    const spec = local?.dependencies?.[SELF_PACKAGE]
    if (!spec) return remoteText
    remote.dependencies = { ...remote.dependencies, [SELF_PACKAGE]: spec }
    const bundles = remote.dsh?.profile?.bundles ?? []
    if (!bundles.includes(SELF_PACKAGE)) {
      remote.dsh = {
        ...remote.dsh,
        profile: { ...remote.dsh?.profile, bundles: [...bundles, SELF_PACKAGE] },
      }
    }
    return `${JSON.stringify(remote, null, 2)}\n`
  } catch {
    return remoteText
  }
}

export function packageDepDelta(localText: string | undefined, remoteText: string | undefined): { install: boolean; restart: boolean } {
  if (localText === remoteText) return { install: false, restart: false }
  if (localText === undefined || remoteText === undefined) return { install: true, restart: true }
  try {
    const local = JSON.parse(localText) as { dependencies?: Record<string, string> }
    const remote = JSON.parse(remoteText) as { dependencies?: Record<string, string> }
    const a = { ...(local.dependencies ?? {}) }
    const b = { ...(remote.dependencies ?? {}) }
    delete a[SELF_PACKAGE]
    delete b[SELF_PACKAGE]
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    let changed = false
    for (const key of keys) {
      if (a[key] !== b[key]) changed = true
    }
    return { install: changed, restart: changed }
  } catch {
    return { install: true, restart: true }
  }
}
