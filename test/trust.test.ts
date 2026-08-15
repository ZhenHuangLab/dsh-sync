import { describe, expect, it } from 'vitest'
import { assertTrustedAuthority, isLoopbackHostname, isTrustedApiRequest } from '../src/host/trust.ts'
import { SyncError } from '../src/shared/errors.ts'

describe('trust fence', () => {
  it('accepts loopback Host and same-origin Origin', () => {
    expect(isLoopbackHostname('127.0.0.1')).toBe(true)
    expect(isTrustedApiRequest({
      headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' },
    }, [])).toBe(true)
  })

  it('rejects cross-site and untrusted hosts', () => {
    expect(isTrustedApiRequest({
      headers: { host: '127.0.0.1:3080', 'sec-fetch-site': 'cross-site' },
    }, [])).toBe(false)
    expect(isTrustedApiRequest({
      headers: { host: 'evil.example:3080' },
    }, [])).toBe(false)
  })

  it('allows an explicit trusted authority', () => {
    expect(isTrustedApiRequest({
      headers: { host: '192.168.1.8:3080', origin: 'http://192.168.1.8:3080' },
    }, ['192.168.1.8:3080'])).toBe(true)
  })

  it('refuses non-canonical trustedHosts at config time', () => {
    expect(() => assertTrustedAuthority('user@host')).toThrow(SyncError)
    expect(() => assertTrustedAuthority('host/path')).toThrow(SyncError)
  })
})
