import { lstat, mkdir, readdir, realpath } from 'node:fs/promises'
import { homedir, hostname, userInfo } from 'node:os'
import { isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { shortId } from '../shared/hash.ts'
import { SIDECAR_DIR } from '../shared/types.ts'
import type { DeviceIdentity } from '../shared/types.ts'
import { SyncError } from '../shared/errors.ts'
import { PRESET_ID, assertSafeSegment, isDeniedName, type UserPresetFile } from './policy.ts'

export const FILE_MODE = 0o600
export const DIR_MODE = 0o700

export interface SidecarPaths {
  home: string
  root: string
  config: string
  state: string
  lock: string
  journal: string
  repo: string
  staging: string
  pending: string
  backups: string
  hooksEmpty: string
}

export function resolveHome(configured?: string): string {
  return resolveDshHome(configured, process.env)
}

export function sidecarPaths(home: string): SidecarPaths {
  const root = join(home, SIDECAR_DIR)
  return {
    home,
    root,
    config: join(root, 'config.json'),
    state: join(root, 'state.json'),
    lock: join(root, 'operation.lock'),
    journal: join(root, 'journal.json'),
    repo: join(root, 'repo'),
    staging: join(root, 'staging'),
    pending: join(root, 'pending'),
    backups: join(root, 'backups'),
    hooksEmpty: join(root, 'hooks-empty'),
  }
}

export function joinHome(home: string, ...parts: string[]): string {
  const abs = resolve(home, ...parts)
  if (!isInside(home, abs)) {
    throw new SyncError('validation', `path escapes $DSH_HOME: ${parts.join('/')}`)
  }
  return abs
}

export function isInside(root: string, candidate: string): boolean {
  const rel = relative(resolve(root), resolve(candidate))
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: DIR_MODE })
}

export async function ensureSidecar(paths: SidecarPaths): Promise<void> {
  await ensureDir(paths.root)
  await ensureDir(paths.repo)
  await ensureDir(paths.staging)
  await ensureDir(paths.pending)
  await ensureDir(paths.backups)
  await ensureDir(paths.hooksEmpty)
}

export async function writePrivate(path: string, content: string): Promise<void> {
  await writeFileAtomic(path, content, { mode: FILE_MODE, dirMode: DIR_MODE })
}

export async function realpathContained(root: string, candidate: string): Promise<string> {
  const resolved = await realpath(candidate)
  if (!isInside(root, resolved)) {
    throw new SyncError('validation', `realpath escaped allowlist root: ${candidate}`)
  }
  return resolved
}

export async function lstatKind(path: string): Promise<'missing' | 'file' | 'dir' | 'symlink' | 'special'> {
  try {
    const { lstat } = await import('node:fs/promises')
    const link = await lstat(path)
    if (link.isSymbolicLink()) return 'symlink'
    if (link.isFile()) return 'file'
    if (link.isDirectory()) return 'dir'
    return 'special'
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing'
    throw error
  }
}

export async function listUserPresetFiles(home: string, presetIds: readonly string[]): Promise<UserPresetFile[]> {
  const root = join(home, '.agent-presets')
  try {
    const info = await lstat(root)
    if (info.isSymbolicLink()) {
      throw new SyncError('validation', 'refusing to follow a symlinked .agent-presets directory')
    }
    if (!info.isDirectory()) return []
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const files: UserPresetFile[] = []
  for (const presetId of [...new Set(presetIds)].sort()) {
    if (!PRESET_ID.test(presetId)) {
      throw new SyncError('validation', `invalid agent preset id: ${presetId}`)
    }
    const presetRoot = join(root, presetId)
    let info
    try {
      info = await lstat(presetRoot)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    if (info.isSymbolicLink()) throw new SyncError('validation', `refusing preset symlink: ${presetId}`)
    if (!info.isDirectory()) throw new SyncError('validation', `agent preset is not a directory: ${presetId}`)
    await walkPresetFiles(presetRoot, presetId, '', files)
  }
  return files.sort((a, b) => `${a.presetId}/${a.rel}`.localeCompare(`${b.presetId}/${b.rel}`))
}

async function walkPresetFiles(
  root: string,
  presetId: string,
  relDir: string,
  files: UserPresetFile[],
): Promise<void> {
  const dir = relDir === '' ? root : join(root, ...relDir.split('/'))
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    assertSafeSegment(entry.name, `agent preset ${presetId} path`)
    if (entry.name.startsWith('.') || isDeniedName(entry.name)) continue
    const rel = relDir === '' ? entry.name : posix.join(relDir, entry.name)
    if (entry.isSymbolicLink()) {
      throw new SyncError('validation', `refusing preset symlink: ${presetId}/${rel}`)
    }
    if (entry.isDirectory()) {
      await walkPresetFiles(root, presetId, rel, files)
      continue
    }
    if (!entry.isFile()) {
      throw new SyncError('validation', `refusing non-file in agent preset: ${presetId}/${rel}`)
    }
    files.push({ presetId, rel })
  }
}

export function deviceIdentity(): DeviceIdentity {
  const host = hostname()
  let userName = 'dsh'
  try {
    userName = userInfo().username || 'dsh'
  } catch {
    userName = process.env.USER ?? 'dsh'
  }
  return {
    id: shortId(`${host}:${userName}:${homedir()}`),
    hostname: host,
    userName,
  }
}

export function processStartIdentity(): string {
  const started = Date.now() - process.uptime() * 1000
  return `${hostname()}:${process.pid}:${Math.floor(started)}`
}
