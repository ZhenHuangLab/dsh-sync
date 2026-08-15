/**
 * Non-interactive Git via execFile. Never interpolates a shell.
 * Origin is re-verified before every remote operation. Fast-forward only.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { SyncError } from '../shared/errors.ts'
import { DENY_GITIGNORE } from './policy.ts'
import { writePrivate } from './paths.ts'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT_MS = 60_000
const MAX_OUTPUT = 1 << 20

export interface GitContext {
  repo: string
  hooksEmpty: string
  identityName: string
  identityEmail: string
}

export interface GitResult {
  stdout: string
  stderr: string
}

export async function git(ctx: GitContext, args: string[], options?: { allowFail?: boolean }): Promise<GitResult> {
  try {
    const { stdout, stderr } = await execFileAsync('git', ['-c', `core.hooksPath=${ctx.hooksEmpty}`, '-c', 'core.autocrlf=false', ...args], {
      cwd: ctx.repo,
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_ASKPASS: 'echo',
        GIT_CONFIG_NOSYSTEM: '1',
        GC_AUTO: '0',
      },
    })
    return { stdout: stdout.toString(), stderr: stderr.toString() }
  } catch (error) {
    if (options?.allowFail) {
      const err = error as { stdout?: string; stderr?: string; message?: string }
      return { stdout: String(err.stdout ?? ''), stderr: String(err.stderr ?? err.message ?? '') }
    }
    const err = error as { stdout?: string; stderr?: string; message?: string; code?: string }
    if (err.code === 'ENOENT') throw new SyncError('git', 'git executable is not available on PATH')
    const detail = String(err.stderr ?? err.stdout ?? err.message ?? 'git failed').trim()
    if (detail.includes('index.lock')) {
      throw new SyncError('git', 'git index is locked; retry after the other git process exits (never delete index.lock blindly)')
    }
    if (/pathspec '.+' did not match any files/.test(detail)) {
      throw new SyncError('git', 'sidecar checkout is missing a file the push list expected; retry Check, then Push')
    }
    throw new SyncError('git', `git ${args.join(' ')} failed: ${truncate(detail, 800)}`)
  }
}

export async function repoExists(repo: string): Promise<boolean> {
  try {
    await access(join(repo, '.git'))
    return true
  } catch {
    return false
  }
}

export async function ensureHygieneFiles(ctx: GitContext): Promise<void> {
  await writePrivate(join(ctx.repo, '.gitattributes'), '* text=auto eol=lf\n')
  await writePrivate(join(ctx.repo, '.gitignore'), `${DENY_GITIGNORE.join('\n')}\n`)
}

export async function configureRepo(ctx: GitContext): Promise<void> {
  if (!(await repoExists(ctx.repo))) await git(ctx, ['init', '-b', 'main'])
  await git(ctx, ['config', 'user.name', ctx.identityName])
  await git(ctx, ['config', 'user.email', ctx.identityEmail])
  await git(ctx, ['config', 'core.autocrlf', 'false'])
  await git(ctx, ['config', 'core.hooksPath', ctx.hooksEmpty])
  await ensureHygieneFiles(ctx)
  await addPaths(ctx, ['.gitattributes', '.gitignore'])
  const status = await git(ctx, ['status', '--porcelain=v1'])
  if (status.stdout.trim() !== '') {
    await git(ctx, ['commit', '-m', 'dsh-sync: initialize sidecar hygiene'])
  }
}

export async function ensureOrigin(ctx: GitContext, remoteUrl: string, branch: string): Promise<void> {
  const remotes = await git(ctx, ['remote'], { allowFail: true })
  if (!remotes.stdout.split('\n').map((line) => line.trim()).includes('origin')) {
    await git(ctx, ['remote', 'add', 'origin', remoteUrl])
  } else {
    const current = (await git(ctx, ['remote', 'get-url', 'origin'])).stdout.trim()
    if (current !== remoteUrl) {
      throw new SyncError('refused', `origin URL ${current} does not match local config ${remoteUrl}`)
    }
  }
  await git(ctx, ['config', `branch.${branch}.remote`, 'origin'])
  await git(ctx, ['config', `branch.${branch}.merge`, `refs/heads/${branch}`])
}

export async function verifyOrigin(ctx: GitContext, remoteUrl: string): Promise<void> {
  const current = (await git(ctx, ['remote', 'get-url', 'origin'])).stdout.trim()
  if (current !== remoteUrl) {
    throw new SyncError('refused', `origin URL drifted to ${current}; expected ${remoteUrl}`)
  }
}

export async function isClean(ctx: GitContext): Promise<boolean> {
  const status = await git(ctx, ['status', '--porcelain=v1'])
  return status.stdout.trim() === ''
}

export async function hasMergeHead(ctx: GitContext): Promise<boolean> {
  try {
    await access(join(ctx.repo, '.git', 'MERGE_HEAD'))
    return true
  } catch {
    return false
  }
}

export async function currentHead(ctx: GitContext): Promise<string | null> {
  const result = await git(ctx, ['rev-parse', '--verify', 'HEAD'], { allowFail: true })
  const sha = result.stdout.trim()
  return /^[0-9a-f]{40}$/.test(sha) ? sha : null
}

export async function revParse(ctx: GitContext, rev: string): Promise<string | null> {
  const result = await git(ctx, ['rev-parse', '--verify', rev], { allowFail: true })
  const sha = result.stdout.trim()
  return /^[0-9a-f]{40}$/.test(sha) ? sha : null
}

export async function showFile(ctx: GitContext, rev: string, path: string): Promise<string | undefined> {
  const result = await git(ctx, ['show', `${rev}:${path}`], { allowFail: true })
  if (result.stderr.includes('does not exist') || result.stderr.includes('exists on disk, but not in') || result.stderr.includes('bad revision')) {
    return undefined
  }
  if (result.stderr && !result.stdout) return undefined
  return result.stdout
}

export async function listTree(ctx: GitContext, rev: string): Promise<string[]> {
  const result = await git(ctx, ['ls-tree', '-r', '--name-only', rev], { allowFail: true })
  if (!result.stdout.trim()) return []
  return result.stdout.split('\n').map((line) => line.trim()).filter(Boolean)
}

export async function fetchBranch(ctx: GitContext, remoteUrl: string, branch: string): Promise<void> {
  await verifyOrigin(ctx, remoteUrl)
  try {
    await git(ctx, ['fetch', '--no-tags', 'origin', branch])
  } catch (error) {
    if (error instanceof SyncError && /couldn.t find remote ref|no such ref/i.test(error.message)) return
    throw error
  }
}

export async function resetHard(ctx: GitContext, rev: string): Promise<void> {
  await git(ctx, ['reset', '--hard', rev])
}

/** Reset tracked files and drop leftover capture debris. The sidecar is plugin-owned. */
export async function resetClean(ctx: GitContext, rev: string): Promise<void> {
  await resetHard(ctx, rev)
  await git(ctx, ['clean', '-fd'])
}

export async function checkoutBranch(ctx: GitContext, branch: string): Promise<void> {
  const local = await git(ctx, ['show-ref', '--verify', `refs/heads/${branch}`], { allowFail: true })
  if (local.stdout.trim() === '') {
    const remote = await revParse(ctx, `refs/remotes/origin/${branch}`)
    if (remote) await git(ctx, ['checkout', '-B', branch, `origin/${branch}`])
    else await git(ctx, ['checkout', '-B', branch])
    return
  }
  await git(ctx, ['checkout', branch])
}

export async function addPaths(ctx: GitContext, paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return
  const staged: string[] = []
  for (const path of paths) {
    try {
      await access(join(ctx.repo, path))
      staged.push(path)
      continue
    } catch {
      /* missing on disk — stage only if git already tracks it (deletion). */
    }
    const tracked = await git(ctx, ['ls-files', '--', path], { allowFail: true })
    if (tracked.stdout.trim() !== '') staged.push(path)
  }
  if (staged.length === 0) return
  await git(ctx, ['add', '--', ...staged])
}

export async function commit(ctx: GitContext, message: string): Promise<string | null> {
  const status = await git(ctx, ['status', '--porcelain=v1'])
  if (status.stdout.trim() === '') return currentHead(ctx)
  const result = await git(ctx, ['commit', '-m', message], { allowFail: true })
  if (/nothing to commit/.test(`${result.stdout}\n${result.stderr}`)) return currentHead(ctx)
  const head = await currentHead(ctx)
  if (!head) throw new SyncError('git', `commit failed: ${truncate(result.stderr || result.stdout, 800)}`)
  return head
}

export async function pushFfOnly(ctx: GitContext, remoteUrl: string, branch: string): Promise<void> {
  await verifyOrigin(ctx, remoteUrl)
  try {
    const remoteHead = await revParse(ctx, `refs/remotes/origin/${branch}`)
    const head = await currentHead(ctx)
    if (remoteHead && head) {
      try {
        await execFileAsync('git', ['merge-base', '--is-ancestor', remoteHead, head], {
          cwd: ctx.repo,
          timeout: GIT_TIMEOUT_MS,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        })
      } catch {
        throw new SyncError('conflict', 'push refused: remote advanced; fetch and recompute (no force-push in v1)')
      }
    }
    await git(ctx, ['push', 'origin', `HEAD:refs/heads/${branch}`])
  } catch (error) {
    if (error instanceof SyncError && /non-fast-forward|fetch first|failed to push/i.test(error.message)) {
      throw new SyncError('conflict', 'push refused: remote advanced; fetch and recompute (no force-push in v1)')
    }
    throw error
  }
}

export async function clone(ctx: GitContext, remoteUrl: string, branch: string): Promise<void> {
  await execFileAsync('git', [
    '-c', `core.hooksPath=${ctx.hooksEmpty}`,
    '-c', 'core.autocrlf=false',
    'clone',
    '--single-branch',
    '--branch', branch,
    '--',
    remoteUrl,
    ctx.repo,
  ], {
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: MAX_OUTPUT,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: 'echo',
    },
  }).catch(async (error: { stderr?: string; message?: string }) => {
    const detail = String(error.stderr ?? error.message ?? 'clone failed')
    if (/Remote branch .* not found|not found in upstream|does not appear to be a git repository|You appear to have cloned an empty|couldn't find remote ref|remote HEAD refers to nonexistent/i.test(detail)) {
      await configureRepo(ctx)
      await ensureOrigin(ctx, remoteUrl, branch)
      return
    }
    throw new SyncError('git', `git clone failed: ${truncate(detail, 800)}`)
  })
  await git(ctx, ['config', 'user.name', ctx.identityName])
  await git(ctx, ['config', 'user.email', ctx.identityEmail])
  await git(ctx, ['config', 'core.hooksPath', ctx.hooksEmpty])
  await git(ctx, ['config', 'core.autocrlf', 'false'])
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}
