/**
 * Domain three-way merge. Settings maps merge by key path; arrays are atomic.
 * Raw/executable files are whole-file decisions. Never line-merge YAML.
 */
import { cloneJson, deepEqual, isPlainObject } from '../shared/deep-equal.ts'
import type { ConflictDecision, ItemRelation } from '../shared/types.ts'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export interface PathConflict {
  path: string[]
  base: unknown
  local: unknown
  remote: unknown
}

export interface MapMergeResult {
  relation: ItemRelation
  value: unknown
  conflicts: PathConflict[]
}

export function classifyTriple(base: unknown, local: unknown, remote: unknown): ItemRelation {
  const localEqRemote = deepEqual(local, remote)
  const localEqBase = deepEqual(local, base)
  const remoteEqBase = deepEqual(remote, base)
  if (localEqRemote) return 'converged'
  if (localEqBase && !remoteEqBase) return 'remote-only'
  if (remoteEqBase && !localEqBase) return 'local-only'
  return 'conflict'
}

function mergeMaps(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown> | undefined,
  remote: Record<string, unknown> | undefined,
  path: string[],
  conflicts: PathConflict[],
): Record<string, unknown> {
  const keys = new Set([
    ...Object.keys(base ?? {}),
    ...Object.keys(local ?? {}),
    ...Object.keys(remote ?? {}),
  ])
  const out: Record<string, unknown> = {}
  for (const key of [...keys].sort()) {
    const b = base?.[key]
    const l = local?.[key]
    const r = remote?.[key]
    const here = [...path, key]
    const localMissing = local === undefined || !Object.hasOwn(local, key)
    const remoteMissing = remote === undefined || !Object.hasOwn(remote, key)
    const baseMissing = base === undefined || !Object.hasOwn(base, key)

    if (localMissing && remoteMissing) continue
    const localEqRemote = !localMissing && !remoteMissing && deepEqual(l, r)
    const localEqBase = (localMissing && baseMissing) || (!localMissing && !baseMissing && deepEqual(l, b))
    const remoteEqBase = (remoteMissing && baseMissing) || (!remoteMissing && !baseMissing && deepEqual(r, b))
    if (localEqRemote) {
      if (!localMissing) out[key] = cloneJson(l)
      continue
    }
    if (localEqBase && !remoteEqBase) {
      if (!remoteMissing) out[key] = cloneJson(r)
      continue
    }
    if (remoteEqBase && !localEqBase) {
      if (!localMissing) out[key] = cloneJson(l)
      continue
    }
    if (isPlainObject(l) && isPlainObject(r) && (baseMissing || isPlainObject(b))) {
      out[key] = mergeMaps(
        isPlainObject(b) ? b : undefined,
        l,
        r,
        here,
        conflicts,
      )
      continue
    }
    conflicts.push({ path: here, base: b, local: l, remote: r })
    if (!localMissing) out[key] = cloneJson(l)
  }
  return out
}

export function mergeSettingsUser(
  base: unknown,
  local: unknown,
  remote: unknown,
): MapMergeResult {
  if (deepEqual(local, remote)) {
    return { relation: 'converged', value: cloneJson(local), conflicts: [] }
  }
  if (local === undefined && remote !== undefined && deepEqual(base, undefined)) {
    return { relation: 'remote-only', value: cloneJson(remote), conflicts: [] }
  }
  if (remote === undefined && local !== undefined && (base === undefined || deepEqual(base, remote))) {
    return { relation: classifyTriple(base, local, remote), value: cloneJson(local), conflicts: [] }
  }
  if (isPlainObject(local) || isPlainObject(remote) || isPlainObject(base)) {
    const conflicts: PathConflict[] = []
    const value = mergeMaps(
      isPlainObject(base) ? base : undefined,
      isPlainObject(local) ? local : undefined,
      isPlainObject(remote) ? remote : undefined,
      [],
      conflicts,
    )
    if (conflicts.length > 0) return { relation: 'conflict', value, conflicts }
    const relation = classifyTriple(base, local, remote)
    return { relation: relation === 'conflict' ? 'mergeable' : relation, value, conflicts }
  }
  const relation = classifyTriple(base, local, remote)
  return { relation, value: cloneJson(relation === 'remote-only' ? remote : local), conflicts: [] }
}

export function applyDecision(
  decision: ConflictDecision,
  local: unknown,
  remote: unknown,
): unknown {
  return decision === 'take-remote' ? cloneJson(remote) : cloneJson(local)
}

export function applyPathDecision(
  current: unknown,
  path: readonly string[],
  decision: ConflictDecision,
  local: unknown,
  remote: unknown,
): unknown {
  const chosen = applyDecision(decision, local, remote)
  if (path.length === 0) return chosen
  if (!isPlainObject(current)) return chosen
  const [head, ...rest] = path
  if (head === undefined) return chosen
  const next = { ...current }
  if (rest.length === 0) {
    if (chosen === undefined) delete next[head]
    else next[head] = chosen
    return next
  }
  next[head] = applyPathDecision(next[head], rest, decision, local, remote)
  return next
}
