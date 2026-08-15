/**
 * Namespace-projected settings. Never syncs the live settings.yaml as a file.
 * Uses the redacted descriptor user layer, strips local-only paths, and
 * applies via path-level mutate() so secrets stay on the machine.
 */
import type { SettingsDescriptor, SettingsPathOp as SeamOp } from '@deepseek-ai/dsh-settings'
import { cloneJson, deepEqual, isPlainObject } from '../shared/deep-equal.ts'
import { encodeYaml, decodeYaml } from '../shared/yaml.ts'
import { sha256Text } from '../shared/hash.ts'
import { SyncError } from '../shared/errors.ts'
import { DSH_COMPAT, type SettingsPathOp, type SyncConfig } from '../shared/types.ts'
import { pathIsLocalOnly } from './policy.ts'
import { mergeSettingsUser, type PathConflict } from './merge.ts'

export interface NamespaceSlice {
  user: unknown
}

export interface SettingsDocument {
  schemaVersion: 1
  kind: 'dsh-sync.settings'
  dshVersion: string
  namespaces: Record<string, NamespaceSlice>
}

export interface DescriptorView {
  ns: string
  user: unknown
  revision: number
  applies: 'live' | 'restart'
  secrets: string[][]
  registered: boolean
}

export function descriptorsByNs(descriptors: readonly SettingsDescriptor[]): Map<string, SettingsDescriptor> {
  return new Map(descriptors.map((item) => [String(item.ns), item]))
}

export function viewOf(desc: SettingsDescriptor | undefined, ns: string): DescriptorView {
  return {
    ns,
    user: desc?.user,
    revision: desc?.revision ?? 0,
    applies: desc?.applies ?? 'live',
    secrets: (desc?.secrets ?? []).map((secret) => [...secret.path]),
    registered: desc !== undefined,
  }
}

export function stripProjection(
  config: SyncConfig,
  ns: string,
  user: unknown,
  secretPaths: readonly (readonly string[])[],
): unknown {
  let next = cloneJson(user)
  for (const path of secretPaths) next = unsetPath(next, path)
  next = stripLocalOnly(config, ns, next)
  return next === undefined ? undefined : next
}

function stripLocalOnly(config: SyncConfig, ns: string, value: unknown, path: string[] = []): unknown {
  if (pathIsLocalOnly(config, ns, path) && path.length > 0) return undefined
  if (!isPlainObject(value)) return value
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value)) {
    const kept = stripLocalOnly(config, ns, child, [...path, key])
    if (kept !== undefined || (isPlainObject(child) && kept === undefined && !pathIsLocalOnly(config, ns, [...path, key]))) {
      if (!(isPlainObject(child) && kept === undefined && pathIsLocalOnly(config, ns, [...path, key]))) {
        if (kept !== undefined) out[key] = kept
      }
    }
  }
  return out
}

export function unsetPath(value: unknown, path: readonly string[]): unknown {
  if (path.length === 0) return undefined
  if (!isPlainObject(value)) return value
  const [head, ...rest] = path
  if (head === undefined || !Object.hasOwn(value, head)) return value
  const next = { ...value }
  if (rest.length === 0) {
    delete next[head]
    return next
  }
  next[head] = unsetPath(next[head], rest)
  return next
}

export function getPath(value: unknown, path: readonly string[]): unknown {
  let current = value
  for (const key of path) {
    if (!isPlainObject(current) || !Object.hasOwn(current, key)) return undefined
    current = current[key]
  }
  return current
}

export function setPath(value: unknown, path: readonly string[], nextValue: unknown): unknown {
  if (path.length === 0) return nextValue
  const [head, ...rest] = path
  if (head === undefined) return nextValue
  const record = isPlainObject(value) ? { ...value } : {}
  record[head] = rest.length === 0 ? nextValue : setPath(record[head], rest, nextValue)
  return record
}

export function encodeSettingsDocument(namespaces: Record<string, NamespaceSlice>, dshVersion = DSH_COMPAT): string {
  const doc: SettingsDocument = {
    schemaVersion: 1,
    kind: 'dsh-sync.settings',
    dshVersion,
    namespaces,
  }
  return encodeYaml(doc)
}

export function decodeSettingsDocument(text: string | undefined): SettingsDocument {
  if (text === undefined || text.trim() === '') {
    return { schemaVersion: 1, kind: 'dsh-sync.settings', dshVersion: DSH_COMPAT, namespaces: {} }
  }
  const parsed = decodeYaml(text)
  if (!isPlainObject(parsed) || parsed.kind !== 'dsh-sync.settings') {
    return { schemaVersion: 1, kind: 'dsh-sync.settings', dshVersion: DSH_COMPAT, namespaces: {} }
  }
  const namespaces = isPlainObject(parsed.namespaces) ? parsed.namespaces as Record<string, NamespaceSlice> : {}
  return {
    schemaVersion: 1,
    kind: 'dsh-sync.settings',
    dshVersion: typeof parsed.dshVersion === 'string' ? parsed.dshVersion : DSH_COMPAT,
    namespaces,
  }
}

export function captureNamespaces(
  config: SyncConfig,
  descriptors: readonly SettingsDescriptor[],
  preserve: Record<string, NamespaceSlice> = {},
): { document: SettingsDocument; pending: string[]; views: DescriptorView[] } {
  const byNs = descriptorsByNs(descriptors)
  const namespaces: Record<string, NamespaceSlice> = {}
  const pending: string[] = []
  const views: DescriptorView[] = []
  for (const ns of config.selectedNamespaces) {
    const desc = byNs.get(ns)
    const view = viewOf(desc, ns)
    views.push(view)
    if (!view.registered) {
      pending.push(ns)
      // Keep the repo slice so a push from a machine missing that plugin cannot delete it.
      if (preserve[ns]) namespaces[ns] = cloneJson(preserve[ns]) as NamespaceSlice
      continue
    }
    namespaces[ns] = {
      user: stripProjection(config, ns, view.user, view.secrets),
    }
  }
  return {
    document: { schemaVersion: 1, kind: 'dsh-sync.settings', dshVersion: DSH_COMPAT, namespaces },
    pending,
    views,
  }
}

export function hashDocument(document: SettingsDocument): string {
  return sha256Text(encodeSettingsDocument(document.namespaces, document.dshVersion))
}

export function mergeNamespace(
  config: SyncConfig,
  ns: string,
  baseUser: unknown,
  localUser: unknown,
  remoteUser: unknown,
  secretPaths: readonly (readonly string[])[],
): { value: unknown; conflicts: PathConflict[]; relation: ReturnType<typeof mergeSettingsUser>['relation'] } {
  const base = stripProjection(config, ns, baseUser, secretPaths)
  const local = stripProjection(config, ns, localUser, secretPaths)
  const remote = stripProjection(config, ns, remoteUser, secretPaths)
  const merged = mergeSettingsUser(base, local, remote)
  return { value: merged.value, conflicts: merged.conflicts, relation: merged.relation }
}

export function diffToOps(
  current: unknown,
  desired: unknown,
  protectedPaths: readonly (readonly string[])[],
): SettingsPathOp[] {
  const ops: SettingsPathOp[] = []
  walkDiff(current, desired, [], protectedPaths, ops)
  return ops
}

function walkDiff(
  current: unknown,
  desired: unknown,
  path: string[],
  protectedPaths: readonly (readonly string[])[],
  ops: SettingsPathOp[],
): void {
  if (isProtected(path, protectedPaths) || deepEqual(current, desired)) return
  const currentObj = isPlainObject(current)
  const desiredObj = isPlainObject(desired)
  if (currentObj && desiredObj) {
    walkObject(current, desired, path, protectedPaths, ops)
    return
  }
  if (hasProtectedDescendant(path, protectedPaths)) {
    if (desired !== undefined && !desiredObj) {
      const label = path.length === 0 ? '<root>' : path.join('.')
      throw new SyncError('validation', `cannot replace ${label}; it contains secret or local-only settings`)
    }
    walkObject(currentObj ? current : {}, desiredObj ? desired : {}, path, protectedPaths, ops)
    return
  }
  if (desired === undefined) {
    if (current !== undefined) ops.push({ op: 'unset', path })
    return
  }
  ops.push({ op: 'set', path, value: cloneJson(desired) })
}

function walkObject(
  current: Record<string, unknown>,
  desired: Record<string, unknown>,
  path: string[],
  protectedPaths: readonly (readonly string[])[],
  ops: SettingsPathOp[],
): void {
  const keys = new Set([...Object.keys(current), ...Object.keys(desired)])
  for (const key of keys) {
    const hasCurrent = Object.hasOwn(current, key)
    const hasDesired = Object.hasOwn(desired, key)
    walkDiff(
      hasCurrent ? current[key] : undefined,
      hasDesired ? desired[key] : undefined,
      [...path, key],
      protectedPaths,
      ops,
    )
  }
}

function isProtected(path: readonly string[], protectedPaths: readonly (readonly string[])[]): boolean {
  return protectedPaths.some((protectedPath) =>
    path.length >= protectedPath.length
    && protectedPath.every((part, index) => path[index] === part))
}

function hasProtectedDescendant(path: readonly string[], protectedPaths: readonly (readonly string[])[]): boolean {
  return protectedPaths.some((protectedPath) =>
    protectedPath.length > path.length
    && path.every((part, index) => protectedPath[index] === part))
}

export function toSeamOps(ops: readonly SettingsPathOp[]): SeamOp[] {
  return ops.map((op) => op.op === 'unset'
    ? { op: 'unset', path: op.path }
    : { op: 'set', path: op.path, value: op.value })
}

export function invertOps(current: unknown, ops: readonly SettingsPathOp[]): SettingsPathOp[] {
  const compensation: SettingsPathOp[] = []
  for (const op of ops) {
    const prior = getPath(current, op.path)
    if (prior === undefined) compensation.push({ op: 'unset', path: op.path })
    else compensation.push({ op: 'set', path: op.path, value: cloneJson(prior) })
  }
  return compensation.reverse()
}
