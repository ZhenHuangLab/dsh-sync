import { describe, expect, it } from 'vitest'
import { applyPathDecision, classifyTriple, mergeSettingsUser } from '../src/host/merge.ts'

describe('three-way merge', () => {
  it('classifies remote-only, local-only, converged, conflict', () => {
    expect(classifyTriple({ a: 1 }, { a: 1 }, { a: 2 })).toBe('remote-only')
    expect(classifyTriple({ a: 1 }, { a: 3 }, { a: 1 })).toBe('local-only')
    expect(classifyTriple({ a: 1 }, { a: 2 }, { a: 2 })).toBe('converged')
    expect(classifyTriple({ a: 1 }, { a: 2 }, { a: 3 })).toBe('conflict')
  })

  it('merges disjoint map keys and treats arrays as atomic', () => {
    const merged = mergeSettingsUser(
      { keep: 1, left: 'a', list: [1] },
      { keep: 1, left: 'b', list: [1] },
      { keep: 1, left: 'a', right: 'c', list: [1] },
    )
    expect(merged.relation).toBe('mergeable')
    expect(merged.value).toEqual({ keep: 1, left: 'b', right: 'c', list: [1] })
    expect(merged.conflicts).toEqual([])

    const arrayConflict = mergeSettingsUser({ list: [1] }, { list: [2] }, { list: [3] })
    expect(arrayConflict.relation).toBe('conflict')
    expect(arrayConflict.conflicts[0]?.path).toEqual(['list'])
  })

  it('applies a path decision without losing the merged rest', () => {
    const merged = { providers: { cpa: { baseURL: 'tailscale', keep: 'local' }, other: { enabled: true } } }
    expect(applyPathDecision(
      merged,
      ['providers', 'cpa', 'baseURL'],
      'take-remote',
      'local-value',
      'remote-value',
    )).toEqual({ providers: { cpa: { baseURL: 'remote-value', keep: 'local' }, other: { enabled: true } } })
  })

  it('treats local deletion of an unchanged key as a deletion', () => {
    const merged = mergeSettingsUser({ gone: 1, stay: 2 }, { stay: 2 }, { gone: 1, stay: 2 })
    expect(merged.relation).toBe('local-only')
    expect(merged.value).toEqual({ stay: 2 })
  })
})
