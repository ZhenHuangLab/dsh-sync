import { createHash } from 'node:crypto'

export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function sha256Bytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export function shortId(text: string, n = 12): string {
  return sha256Text(text).slice(0, n)
}
