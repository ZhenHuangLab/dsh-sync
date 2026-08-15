/**
 * High-confidence secret scanner. Diagnostics name the path and rule only.
 * The matched value never appears in errors, logs, or API payloads.
 */
import { SyncError } from '../shared/errors.ts'
import type { ScanFinding } from '../shared/types.ts'

export interface ScanTarget {
  path: string
  text: string
}

const RULES: Array<{ id: string; re: RegExp }> = [
  { id: 'private-key-header', re: /-----BEGIN (?:RSA |OPENSSH |EC |DSA |PGP )?PRIVATE KEY-----/ },
  { id: 'github-pat', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { id: 'github-fine-grained', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { id: 'gitlab-pat', re: /\bglpat-[A-Za-z0-9_\-]{20,}\b/ },
  { id: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'stripe-live', re: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
  { id: 'google-api-key', re: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
]

const USERINFO_REMOTE = /^https?:\/\/[^/\s]+@/i

export function scanText(path: string, text: string): ScanFinding[] {
  const findings: ScanFinding[] = []
  for (const rule of RULES) {
    if (rule.re.test(text)) findings.push({ rule: rule.id, path })
  }
  return findings
}

export function scanTargets(targets: readonly ScanTarget[]): ScanFinding[] {
  const findings: ScanFinding[] = []
  for (const target of targets) findings.push(...scanText(target.path, target.text))
  return findings
}

export function rejectHttpsUserinfo(remoteUrl: string): void {
  if (USERINFO_REMOTE.test(remoteUrl.trim())) {
    throw new SyncError('secret', 'remote URL contains embedded userinfo; use SSH, gh, or a credential helper (rule: remote-userinfo)')
  }
}

export function isPublicRemoteHint(remoteUrl: string): boolean {
  const url = remoteUrl.trim()
  if (url === '') return false
  return /github\.com[:/]/i.test(url) || /gitlab\.com[:/]/i.test(url) || /^https?:\/\//i.test(url)
}

export function formatScanError(findings: readonly ScanFinding[]): string {
  const lines = findings.map((finding) => `${finding.path} (${finding.rule})`)
  return `secret scan refused the payload; rotate first if already published: ${lines.join(', ')}`
}

export function assertCleanScan(targets: readonly ScanTarget[]): void {
  const findings = scanTargets(targets)
  if (findings.length > 0) throw new SyncError('secret', formatScanError(findings))
}
