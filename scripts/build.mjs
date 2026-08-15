#!/usr/bin/env node
/**
 * Host/CLI: tsc (Node ESM). Client: esbuild CJS wrapped in ModuleLoader,
 * with CSS Modules injected as data-plugin-css style tags.
 */
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
mkdirSync(new URL('../lib', import.meta.url), { recursive: true })

execFileSync('npx', ['tsc', '-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' })

const PLUGIN_ID = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).name

const cssModules = {
  name: 'dsh-css-modules',
  setup(buildApi) {
    buildApi.onLoad({ filter: /\.module\.css$/ }, async (args) => {
      const source = readFileSync(args.path, 'utf8')
      const file = relative(root, args.path).replaceAll('\\', '/')
      const hash = `s${createHash('sha1').update(file).digest('hex').slice(0, 6)}`
      const mapping = {}
      const css = source.replace(/\.([A-Za-z_][\w-]*)/g, (full, name, offset) => {
        const before = source.slice(0, offset)
        if (before.includes('@') && /@media[^{]*$/.test(before)) return full
        const scoped = `${hash}_${name}`
        mapping[name] = scoped
        return `.${scoped}`
      })
      const tagId = `${PLUGIN_ID}/${basename(args.path)}`
      const js = `
const css = ${JSON.stringify(css)};
const tagId = ${JSON.stringify(tagId)};
if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
  const tag = document.createElement("style");
  tag.dataset.plugin = ${JSON.stringify(PLUGIN_ID)};
  tag.dataset.pluginCss = tagId;
  tag.textContent = css;
  document.head.appendChild(tag);
}
export default ${JSON.stringify(mapping)};
`
      return { contents: js, loader: 'js' }
    })
  },
}

await build({
  absWorkingDir: root,
  entryPoints: ['src/client/index.tsx'],
  outfile: 'lib/client.js',
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: ['es2022'],
  sourcemap: true,
  jsx: 'automatic',
  plugins: [cssModules],
  external: [
    '@deepseek-ai/*',
    'react',
    'react-dom',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'scheduler',
  ],
  banner: {
    js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PLUGIN_ID)}, factory: (require) => { var module = { exports: {} }; var exports = module.exports;`,
  },
  footer: {
    js: 'return module.exports; } });',
  },
  logLevel: 'info',
})

mkdirSync(new URL('../lib/client', import.meta.url), { recursive: true })
writeFileSync(new URL('../lib/client/index.d.ts', import.meta.url), `export const inject: string[];\nexport function apply(ctx: unknown): void;\n`)
console.log('built host + client')
