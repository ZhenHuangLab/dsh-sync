import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp } from 'node:fs/promises'
import { SyncService } from '../src/host/sync-service.ts'
import * as git from '../src/host/git.ts'

function gitC(cwd: string, args: string[]): void {
  execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', ...args], { cwd, stdio: 'pipe' })
}

async function seedRemoteWithoutHygiene(root: string): Promise<string> {
  const work = join(root, 'seed')
  const bare = join(root, 'remote.git')
  await mkdir(work)
  gitC(work, ['init', '-b', 'main'])
  await writeFile(join(work, 'README.md'), 'seed\n')
  await mkdir(join(work, 'profiles', 'web'), { recursive: true })
  await writeFile(
    join(work, 'profiles', 'web', 'package.json'),
    `${JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies: { foo: '1.0.0' } }, null, 2)}\n`,
  )
  await writeFile(join(work, 'profiles', 'web', 'cordis.patch.yml'), '- insert: []\n')
  gitC(work, ['add', '.'])
  gitC(work, ['commit', '-m', 'seed without gitattributes'])
  execFileSync('git', ['clone', '--bare', work, bare], { stdio: 'pipe' })
  return bare
}

describe('push hygiene', () => {
  it('pushes after cloning a remote that has no .gitattributes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-sync-hygiene-'))
    const bare = await seedRemoteWithoutHygiene(root)
    const home = join(root, 'home')
    await mkdir(join(home, 'profiles', 'web'), { recursive: true })
    await writeFile(
      join(home, 'profiles', 'web', 'package.json'),
      `${JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies: { foo: '1.1.0' } }, null, 2)}\n`,
    )
    await writeFile(join(home, 'profiles', 'web', 'cordis.patch.yml'), '- insert: []\n')

    const service = new SyncService({ home, dshVersion: '0.1.0-rc.6' })
    await service.start()
    await service.putConfig({
      remoteUrl: bare,
      branch: 'main',
      payloadRoot: '.',
      selectedNamespaces: [],
      selectedProfiles: ['web'],
      includeAgentPresets: false,
      includeHomePatch: false,
    })
    const plan = await service.check()
    const pkg = plan.items.find((item) => item.id === 'file:profiles/web/package.json')
    expect(pkg?.relation).toBe('conflict')
    await service.resolve('file:profiles/web/package.json', 'keep-local')
    const pushed = await service.push()
    expect(pushed.items.find((item) => item.id === 'file:profiles/web/package.json')?.relation).toBe('converged')
    await access(join(home, '.dsh-sync', 'repo', '.gitattributes'))
    service.stop()
  }, 30_000)

  it('discards leftover sidecar dirt before the next check', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-sync-dirt-'))
    const bare = await seedRemoteWithoutHygiene(root)
    const home = join(root, 'home')
    await mkdir(join(home, 'profiles', 'web'), { recursive: true })
    await writeFile(join(home, 'profiles', 'web', 'package.json'), '{"name":"dsh-profile-web","private":true}\n')
    await writeFile(join(home, 'profiles', 'web', 'cordis.patch.yml'), '- insert: []\n')

    const service = new SyncService({ home, dshVersion: '0.1.0-rc.6' })
    await service.start()
    await service.putConfig({
      remoteUrl: bare,
      branch: 'main',
      payloadRoot: '.',
      selectedNamespaces: [],
      selectedProfiles: ['web'],
      includeAgentPresets: false,
      includeHomePatch: false,
    })
    await service.check()
    await writeFile(join(home, '.dsh-sync', 'repo', 'settings.namespaces.yaml'), 'stale: true\n')
    await writeFile(join(home, '.dsh-sync', 'repo', 'profiles', 'web', 'package.json'), '{"stale":true}\n')
    const again = await service.check()
    expect(again.items.length).toBeGreaterThan(0)
    service.stop()
  }, 30_000)

  it('addPaths skips missing untracked names and stages tracked deletions', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-sync-add-'))
    const repo = join(root, 'repo')
    await mkdir(repo)
    const ctx: git.GitContext = {
      repo,
      hooksEmpty: join(root, 'hooks'),
      identityName: 't',
      identityEmail: 't@example.invalid',
    }
    await mkdir(ctx.hooksEmpty)
    await git.configureRepo(ctx)
    await writeFile(join(repo, 'keep.txt'), 'keep\n')
    await git.addPaths(ctx, ['keep.txt', '.gitattributes', 'missing-untracked.txt'])
    await git.commit(ctx, 'add keep')
    const { rm } = await import('node:fs/promises')
    await rm(join(repo, 'keep.txt'))
    await git.addPaths(ctx, ['keep.txt', 'still-missing.txt'])
    const status = await git.git(ctx, ['status', '--porcelain=v1'])
    expect(status.stdout).toMatch(/D\s+keep\.txt/)
    expect(status.stdout).not.toMatch(/still-missing/)
  })
})
