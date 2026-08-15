import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

describe('theme independence lint', () => {
  it('passes the repo guard', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..')
    const out = execFileSync(process.execPath, ['scripts/lint-theme-guards.mjs'], { cwd: root, encoding: 'utf8' })
    expect(out).toContain('passed')
  })
})
