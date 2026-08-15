import { describe, expect, it } from 'vitest'
import { formatScanError, rejectHttpsUserinfo, scanTargets } from '../src/host/secret-scan.ts'
import { SyncError } from '../src/shared/errors.ts'

describe('secret scan', () => {
  it('reports path and rule only', () => {
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz012345'
    const findings = scanTargets([{ path: 'payload/settings.namespaces.yaml', text: `token: ${secret}` }])
    expect(findings).toEqual([{ path: 'payload/settings.namespaces.yaml', rule: 'github-pat' }])
    const message = formatScanError(findings)
    expect(message).toContain('github-pat')
    expect(message).not.toContain(secret)
  })

  it('rejects remotes with URL userinfo', () => {
    expect(() => rejectHttpsUserinfo('https://user:ghp_secret@github.com/org/repo.git')).toThrow(SyncError)
    expect(() => rejectHttpsUserinfo('git@github.com:org/repo.git')).not.toThrow()
  })
})
