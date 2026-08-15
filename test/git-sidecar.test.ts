import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyTriple } from '../src/host/merge.ts'
import { packageDepDelta } from '../src/host/files.ts'

describe('git sidecar helpers', () => {
  it('can init a bare remote and clone without a shell', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-sync-git-'))
    const bare = join(root, 'remote.git')
    const work = join(root, 'work')
    execFileSync('git', ['init', '--bare', bare], { stdio: 'pipe' })
    await mkdir(work)
    execFileSync('git', ['-c', 'core.hooksPath=/tmp', 'clone', bare, work], { stdio: 'pipe' })
    execFileSync('git', ['-C', work, 'config', 'user.email', 't@example.invalid'], { stdio: 'pipe' })
    execFileSync('git', ['-C', work, 'config', 'user.name', 't'], { stdio: 'pipe' })
    await writeFile(join(work, 'README.md'), 'ok\n')
    execFileSync('git', ['-C', work, 'add', '--', 'README.md'], { stdio: 'pipe' })
    execFileSync('git', ['-C', work, 'commit', '-m', 'init'], { stdio: 'pipe' })
    expect(() => execFileSync('git', ['-C', work, 'push', 'origin', 'HEAD:refs/heads/main'], { stdio: 'pipe' })).not.toThrow()
  })

  it('treats a moved remote as a non-fast-forward situation at the plan layer', () => {
    expect(classifyTriple('A', 'A', 'B')).toBe('remote-only')
    expect(classifyTriple('A', 'C', 'B')).toBe('conflict')
  })

  it('ignores this plugin when computing install/restart gates', () => {
    const local = JSON.stringify({ dependencies: { '@zhenhuanglab/dsh-sync': '0.1.0', foo: '1' } })
    const remote = JSON.stringify({ dependencies: { '@zhenhuanglab/dsh-sync': '0.2.0', foo: '1' } })
    expect(packageDepDelta(local, remote)).toEqual({ install: false, restart: false })
    const changed = JSON.stringify({ dependencies: { foo: '2' } })
    expect(packageDepDelta(local, changed).install).toBe(true)
  })
})
