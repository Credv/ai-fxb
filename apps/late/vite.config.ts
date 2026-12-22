import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import worker from '../../worker/index.js'

// 迟到名单挂在 3ecat.me/late。线上 /api/late 由 worker/index.js + KV 提供(Cloudflare 部署);
// 本地开发没有 Workers 运行时,这里用内存 KV 直接把同一个 worker.fetch 接进 Vite,行为与线上一致。
function localLateApi() {
  const store = new Map<string, string>()
  const kv = {
    async get(key: string, opts?: { type?: string }) {
      const raw = store.get(key)
      if (raw === undefined) return null
      return opts && opts.type === 'json' ? JSON.parse(raw) : raw
    },
    async put(key: string, value: string) {
      store.set(key, value)
    },
    async delete(key: string) {
      store.delete(key)
    },
    async list(opts?: { prefix?: string }) {
      const prefix = (opts && opts.prefix) || ''
      const keys = Array.from(store.keys()).filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name }))
      return { keys, list_complete: true }
    }
  }
  const env = {
    LATE_KV: kv,
    LATE_VIEW_PASSWORD: process.env.LATE_VIEW_PASSWORD || 'dev-view',
    LATE_ADMIN_TOKEN: process.env.LATE_ADMIN_TOKEN || 'dev-admin'
  }
  return {
    name: 'late-local-api',
    configureServer(server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void } }) {
      console.log(`[late] 本地开发口令: 查看=${env.LATE_VIEW_PASSWORD} 管理=${env.LATE_ADMIN_TOKEN}(可用同名环境变量覆盖)`)
      server.middlewares.use(async (req: any, res: any, next: () => void) => {
        const url: string = req.url || ''
        if (url !== '/api/late' && !url.startsWith('/api/late?') && !url.startsWith('/api/late/')) return next()
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
        const headers = new Headers()
        for (const [k, v] of Object.entries(req.headers as Record<string, string | string[] | undefined>)) {
          if (Array.isArray(v)) v.forEach((x) => headers.append(k, x))
          else if (typeof v === 'string') headers.set(k, v)
        }
        const method: string = req.method || 'GET'
        const request = new Request('http://127.0.0.1' + url, {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks)
        })
        const response: Response = await worker.fetch(request, env)
        res.statusCode = response.status
        response.headers.forEach((value, key) => res.setHeader(key, value))
        res.end(Buffer.from(await response.arrayBuffer()))
      })
    }
  }
}

export default defineConfig({
  plugins: [react(), localLateApi()],
  base: '/late/',
  server: { port: 5181, host: true, open: false },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: { manualChunks: { react: ['react', 'react-dom'] } }
    }
  }
})
