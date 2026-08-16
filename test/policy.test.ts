import { describe, expect, it } from 'vitest'
import {
  assertPosixRel,
  enumerateLogicalItems,
  payloadJoin,
  rejectCaseCollisions,
  settingsItemId,
} from '../src/host/policy.ts'
import { defaultConfig } from '../src/shared/types.ts'
import { SyncError } from '../src/shared/errors.ts'

describe('policy allowlist', () => {
  it('enumerates only selected logical items', () => {
    const items = enumerateLogicalItems({
      config: {
        ...defaultConfig(),
        selectedNamespaces: ['llm-pi-ai'],
        selectedProfiles: ['web'],
        includeHomePatch: false,
        selectedAgentPresets: ['anchored-standard'],
      },
      joinHome: (...parts) => ['/tmp/dsh-home', ...parts].join('/'),
      userPresetFiles: [
        { presetId: 'anchored-standard', rel: 'agent.cordis.yml' },
        { presetId: 'anchored-standard', rel: 'instruction-hint.mjs' },
      ],
    })
    const ids = items.map((item) => item.id)
    expect(ids).toContain(settingsItemId('llm-pi-ai'))
    expect(ids).toContain('file:profiles/web/package.json')
    expect(ids).not.toContain('file:profiles/headless/package.json')
    expect(ids).not.toContain('file:home/cordis.patch.yml')
    expect(ids).toContain('file:agent-presets/anchored-standard/agent.cordis.yml')
    expect(ids).toContain('file:agent-presets/anchored-standard/instruction-hint.mjs')
    expect(items.every((item) => !item.liveAbs?.includes('node_modules'))).toBe(true)
  })

  it('rejects path traversal', () => {
    expect(() => assertPosixRel('../secrets')).toThrow(SyncError)
    expect(() => assertPosixRel('/etc/passwd')).toThrow(SyncError)
  })

  it('rejects case collisions', () => {
    expect(() => rejectCaseCollisions(['Foo', 'foo'])).toThrow(/case-colliding/)
  })

  it('joins payload roots without confusing metadata with live paths', () => {
    expect(payloadJoin('payload', 'settings.namespaces.yaml')).toBe('payload/settings.namespaces.yaml')
    expect(payloadJoin('.', 'settings.namespaces.yaml')).toBe('settings.namespaces.yaml')
  })
})
