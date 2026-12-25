import { defineConfig, loadEnv } from 'vite'
import { existsSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import creator from './src/data/creator.json' with { type: 'json' }
import { DEFAULT_APP_VERSION } from './src/data/releaseDefaults.ts'

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  if (command === 'build' && existsSync(new URL('./public/lesson-videos/048/', import.meta.url)))
    throw new Error('请先将未署名的 048 母版移出 public，再构建可分发版本。')
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const version = process.env.VITE_APP_VERSION || env.VITE_APP_VERSION || DEFAULT_APP_VERSION
  const builtAt = process.env.VITE_APP_BUILT_AT || env.VITE_APP_BUILT_AT || new Date().toISOString()
  const bundleRevision = process.env.VITE_APP_BUNDLE_REVISION || env.VITE_APP_BUNDLE_REVISION || '1'
  if (!/^MATE-\d{8}-\d{3}$/.test(version)) throw new Error('VITE_APP_VERSION must use MATE-YYYYMMDD-NNN')
  if (!Number.isSafeInteger(Number(bundleRevision)) || Number(bundleRevision) < 1) throw new Error('VITE_APP_BUNDLE_REVISION must be a positive integer')
  if (!Number.isFinite(Date.parse(builtAt))) throw new Error('VITE_APP_BUILT_AT must be a valid timestamp')
  const snapshotSchema = '7'
  const releaseInfo = JSON.stringify({ release: version, bundleRevision: Number(bundleRevision), snapshotSchema: 7, createdUtc: builtAt, scope: '053 study center, daily checks, delayed review and timed checkpoints; Schema 7, signed media 051' })
  const authorship = JSON.stringify(creator)
  return {
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(version),
      'import.meta.env.VITE_APP_BUILT_AT': JSON.stringify(builtAt),
      'import.meta.env.VITE_APP_BUNDLE_REVISION': JSON.stringify(bundleRevision),
      'import.meta.env.VITE_APP_SNAPSHOT_SCHEMA': JSON.stringify(snapshotSchema),
    },
    plugins: [react(), tailwindcss(), {
      name: 'mate-release-metadata',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { name: 'author', content: creator.author }, injectTo: 'head' },
          { tag: 'meta', attrs: { name: 'creator', content: creator.signature }, injectTo: 'head' },
          { tag: 'link', attrs: { rel: 'author', type: 'application/json', href: '/authorship.json' }, injectTo: 'head' },
        ]
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'release-info.json', source: releaseInfo })
        this.emitFile({ type: 'asset', fileName: 'authorship.json', source: authorship })
      },
      configureServer(server) {
        server.middlewares.use('/authorship.json', (_req, res) => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(authorship)
        })
        server.middlewares.use('/release-info.json', (_req, res) => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(releaseInfo)
        })
      },
    }],
    server: {
      proxy: {
        '/api': 'http://localhost:8787',
        '/papers': 'http://localhost:8787',
      },
    },
  }
})
