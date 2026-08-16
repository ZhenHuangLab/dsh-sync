/**
 * Positive allowlist. Operations never walk $DSH_HOME and subtract a deny list.
 * Every readable/writable/staged path is an enumerated logical item.
 */
import { basename, posix } from 'node:path'
import type { FileClass, LogicalItem, PayloadRoot, SyncConfig } from '../shared/types.ts'
import { SyncError } from '../shared/errors.ts'

export const PRESET_ID = /^[a-z0-9][a-z0-9._-]{0,62}$/
export const SETTINGS_NS = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

/** Defense-in-depth names written into the sidecar .gitignore. Not the policy. */
export const DENY_GITIGNORE = [
  '.credentials.yaml',
  '.anonymous-user-id',
  '.env',
  '.env.*',
  '*.lock',
  '*.tmp',
  'sessions/',
  'storages/',
  'node_modules/',
  '.pnpm/',
  '.dsh-sync/',
  'cordis.yml',
]

export const RAW_FILE_SPECS = [
  { id: 'file:profiles/web/package.json', repoRel: 'profiles/web/package.json', liveRel: 'profiles/web/package.json', profile: 'web', fileClass: 'restart' as const },
  { id: 'file:profiles/web/cordis.patch.yml', repoRel: 'profiles/web/cordis.patch.yml', liveRel: 'profiles/web/cordis.patch.yml', profile: 'web', fileClass: 'executable' as const },
  { id: 'file:profiles/headless/package.json', repoRel: 'profiles/headless/package.json', liveRel: 'profiles/headless/package.json', profile: 'headless', fileClass: 'restart' as const },
  { id: 'file:profiles/headless/cordis.patch.yml', repoRel: 'profiles/headless/cordis.patch.yml', liveRel: 'profiles/headless/cordis.patch.yml', profile: 'headless', fileClass: 'executable' as const },
  { id: 'file:home/cordis.patch.yml', repoRel: 'home/cordis.patch.yml', liveRel: 'cordis.patch.yml', profile: undefined, fileClass: 'executable' as const },
] as const

export function settingsItemId(ns: string): string {
  return `settings:${ns}`
}

export function settingsRepoRel(): string {
  return 'settings.namespaces.yaml'
}

export function assertSafeSegment(segment: string, label: string): void {
  if (segment === '' || segment === '.' || segment === '..') {
    throw new SyncError('validation', `${label} contains an empty or parent path segment`)
  }
  if (segment.includes('\0') || /[\x00-\x1f]/.test(segment)) {
    throw new SyncError('validation', `${label} contains a control character`)
  }
  if (segment.endsWith(' ') || segment.endsWith('.')) {
    throw new SyncError('validation', `${label} has a platform-invalid trailing character`)
  }
  if (WINDOWS_RESERVED.test(segment)) {
    throw new SyncError('validation', `${label} uses a reserved device name`)
  }
}

export function assertPosixRel(rel: string, label = 'path'): string {
  const normalized = posix.normalize(rel.replaceAll('\\', '/'))
  if (posix.isAbsolute(normalized) || normalized.startsWith('../') || normalized === '..') {
    throw new SyncError('validation', `${label} escapes the allowlist root: ${rel}`)
  }
  if (normalized.startsWith('./')) {
    throw new SyncError('validation', `${label} is not a clean relative path: ${rel}`)
  }
  for (const segment of normalized.split('/')) assertSafeSegment(segment, label)
  return normalized
}

export function payloadJoin(payloadRoot: PayloadRoot, repoRel: string): string {
  const rel = assertPosixRel(repoRel)
  return payloadRoot === '.' ? rel : posix.join('payload', rel)
}

export function rejectCaseCollisions(paths: readonly string[]): void {
  const seen = new Map<string, string>()
  for (const path of paths) {
    const key = path.toLowerCase()
    const prior = seen.get(key)
    if (prior !== undefined && prior !== path) {
      throw new SyncError('validation', `case-colliding paths: ${prior} and ${path}`)
    }
    seen.set(key, path)
  }
}

export function isDeniedName(name: string): boolean {
  const base = basename(name)
  if (base === '.credentials.yaml' || base === '.anonymous-user-id') return true
  if (base === 'cordis.yml' || base === '.env' || base.startsWith('.env.')) return true
  if (base.endsWith('.lock') || base.endsWith('.tmp')) return true
  if (base === 'node_modules' || base === '.pnpm' || base === '.dsh-sync') return true
  return false
}

export interface UserPresetFile {
  presetId: string
  rel: string
}

export interface InventoryInput {
  config: SyncConfig
  joinHome: (...parts: string[]) => string
  userPresetFiles: readonly UserPresetFile[]
}

export function enumerateLogicalItems(input: InventoryInput): LogicalItem[] {
  const items: LogicalItem[] = []
  const localOnlyFiles = new Set(input.config.localOnlyFiles)
  for (const ns of input.config.selectedNamespaces) {
    if (!SETTINGS_NS.test(ns)) {
      throw new SyncError('validation', `invalid settings namespace: ${ns}`)
    }
    items.push({
      id: settingsItemId(ns),
      kind: 'settings-namespace',
      fileClass: 'safe-live',
      repoRel: settingsRepoRel(),
      namespace: ns,
      applies: 'live',
    })
  }

  for (const spec of RAW_FILE_SPECS) {
    if (spec.id === 'file:home/cordis.patch.yml' && !input.config.includeHomePatch) continue
    if (spec.profile && !input.config.selectedProfiles.includes(spec.profile)) continue
    if (localOnlyFiles.has(spec.repoRel)) continue
    items.push({
      id: spec.id,
      kind: 'raw-file',
      fileClass: spec.fileClass,
      repoRel: spec.repoRel,
      liveAbs: input.joinHome(...spec.liveRel.split('/')),
    })
  }

  const selectedPresets = new Set(input.config.selectedAgentPresets)
  for (const { presetId, rel: rawRel } of input.userPresetFiles) {
    if (!selectedPresets.has(presetId)) continue
    if (!PRESET_ID.test(presetId)) {
      throw new SyncError('validation', `invalid agent preset id: ${presetId}`)
    }
    const rel = assertPosixRel(rawRel, `agent preset ${presetId} file`)
    const parts = rel.split('/')
    if (parts.some((part) => part.startsWith('.') || isDeniedName(part))) {
      throw new SyncError('validation', `agent preset ${presetId} contains a denied path: ${rel}`)
    }
    const repoRel = `agent-presets/${presetId}/${rel}`
    if (localOnlyFiles.has(repoRel)) continue
    items.push({
      id: `file:${repoRel}`,
      kind: 'raw-file',
      fileClass: 'executable',
      repoRel,
      liveAbs: input.joinHome('.agent-presets', presetId, ...parts),
    })
  }

  rejectCaseCollisions(items.map((item) => item.repoRel))
  return items
}

export function fileClassOf(item: LogicalItem): FileClass {
  return item.fileClass
}

export function isExecutable(item: LogicalItem): boolean {
  return item.fileClass === 'executable'
}

export function localOnlyPrefixes(config: SyncConfig, ns: string): string[] {
  return config.localOnlyPaths[ns] ?? []
}

export function pathIsLocalOnly(config: SyncConfig, ns: string, path: readonly string[]): boolean {
  const dotted = path.join('.')
  return localOnlyPrefixes(config, ns).some((prefix) => dotted === prefix || dotted.startsWith(`${prefix}.`))
}
