#!/usr/bin/env node
/**
 * Enforce theme-independence: no hex/rgb literals, no static palette tokens,
 * no theme selectors, no ui-theme runtime import.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const CLIENT = join(ROOT, 'src/client')
const failures = []

const HEX = /#(?:[0-9a-fA-F]{3,8})\b/
const RGB = /\b(?:rgb|rgba|hsl|hsla)\s*\(/
const STATIC = /--dsw-static-/
const THEME_SEL = /data-ds-dark-theme|prefers-color-scheme|\[data-theme\]/
const THEME_IMPORT = /@deepseek-ai\/dsh-client-ui-theme/
const OUTLINE_NONE = /outline\s*:\s*none\b/

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (['.ts', '.tsx', '.css'].includes(extname(path))) check(path)
  }
}

function check(path) {
  const text = readFileSync(path, 'utf8')
  const rel = path.slice(ROOT.length)
  const rules = [
    ['hex-color', HEX],
    ['color-function', RGB],
    ['static-token', STATIC],
    ['theme-selector', THEME_SEL],
    ['ui-theme-import', THEME_IMPORT],
    ['outline-none', OUTLINE_NONE],
  ]
  for (const [id, re] of rules) {
    if (re.test(text)) failures.push(`${rel}: ${id}`)
  }
}

walk(CLIENT)
if (failures.length > 0) {
  console.error('theme-independence guards failed:')
  for (const line of failures) console.error(`  ${line}`)
  process.exit(1)
}
console.log('theme-independence guards passed')
