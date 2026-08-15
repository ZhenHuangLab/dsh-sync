import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SyncService } from '../src/host/sync-service.ts'

async function seedHome(home: string, pkg: string): Promise<void> {
  await mkdir(join(home, 'profiles', 'web'), { recursive: true })
  await writeFile(join(home, 'profiles', 'web', 'package.json'), pkg)
  await writeFile(join(home, 'profiles', 'web', 'cordis.patch.yml'), '- insert: []\n')
}

describe('two homes against one bare remote', () => {
  it('pushes a capture from A and sees it as remote-only on B', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-sync-int-'))
    const bare = join(root, 'remote.git')
    const homeA = join(root, 'home-a')
    const homeB = join(root, 'home-b')
    execFileSync('git', ['init', '--bare', bare], { stdio: 'pipe' })
    await seedHome(homeA, JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies: { foo: '1.0.0' } }, null, 2) + '\n')
    await mkdir(join(homeB, 'profiles', 'web'), { recursive: true })
    await writeFile(join(homeB, 'profiles', 'web', 'cordis.patch.yml'), '- insert: []\n')

    const a = new SyncService({ home: homeA, dshVersion: '0.1.0-rc.6' })
    const b = new SyncService({ home: homeB, dshVersion: '0.1.0-rc.6' })
    await a.start()
    await b.start()
    await a.putConfig({
      remoteUrl: bare,
      branch: 'main',
      payloadRoot: 'payload',
      selectedNamespaces: [],
      selectedProfiles: ['web'],
      includeAgentPresets: false,
      includeHomePatch: false,
    })
    await b.putConfig({
      remoteUrl: bare,
      branch: 'main',
      payloadRoot: 'payload',
      selectedNamespaces: [],
      selectedProfiles: ['web'],
      includeAgentPresets: false,
      includeHomePatch: false,
    })

    const pushed = await a.push()
    expect(pushed.items.some((item) => item.id === 'file:profiles/web/package.json')).toBe(true)

    const planB = await b.check()
    const pkg = planB.items.find((item) => item.id === 'file:profiles/web/package.json')
    expect(pkg?.relation).toBe('remote-only')
    expect(pkg?.fileClass).toBe('restart')
    expect(pkg?.installRequired).toBe(true)

    await b.approveExecutable({ planId: planB.id, ids: ['file:profiles/web/package.json'] })
    const after = await readFile(join(homeB, 'profiles', 'web', 'package.json'), 'utf8')
    expect(after).toContain('"foo": "1.0.0"')
    const liveA = await readFile(join(homeA, 'profiles', 'web', 'package.json'), 'utf8')
    expect(after).toBe(liveA)

    a.stop()
    b.stop()
  }, 30_000)
})
