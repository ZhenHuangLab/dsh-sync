import { describe, expect, it } from 'vitest'
import { defaultConfig } from '../src/shared/types.ts'
import { decodeSettingsDocument, diffToOps, encodeSettingsDocument, stripProjection } from '../src/host/settings-projection.ts'

describe('settings projection', () => {
  it('strips secret and local-only paths', () => {
    const config = {
      ...defaultConfig(),
      localOnlyPaths: { 'llm-pi-ai': ['providers.local-only'] },
    }
    const user = {
      providers: {
        cpa: { baseURL: 'http://100.71.26.121:8317/v1', apiKey: 'SECRET' },
        'local-only': { baseURL: 'http://127.0.0.1' },
      },
    }
    const stripped = stripProjection(config, 'llm-pi-ai', user, [['providers', 'cpa', 'apiKey']])
    expect(stripped).toEqual({
      providers: {
        cpa: { baseURL: 'http://100.71.26.121:8317/v1' },
      },
    })
  })

  it('does not silently drop baseURL', () => {
    const stripped = stripProjection(defaultConfig(), 'llm-pi-ai', { baseURL: 'http://example' }, [])
    expect(stripped).toEqual({ baseURL: 'http://example' })
  })

  it('round-trips the projection document', () => {
    const text = encodeSettingsDocument({ 'agent-default-model': { user: { provider: 'cpa', model: 'x' } } })
    const doc = decodeSettingsDocument(text)
    expect(doc.kind).toBe('dsh-sync.settings')
    expect(doc.namespaces['agent-default-model']?.user).toEqual({ provider: 'cpa', model: 'x' })
  })

  it('derives path ops without touching unseen secret fields', () => {
    const current = { keep: 1, secret: 'hidden' }
    const desired = { keep: 2 }
    const ops = diffToOps(current, desired, [['secret']], () => false)
    expect(ops).toEqual([{ op: 'set', path: ['keep'], value: 2 }])
    expect(ops.some((op) => op.path[0] === 'secret')).toBe(false)
  })
})
