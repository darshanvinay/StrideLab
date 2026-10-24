import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { loadEnv, type Plugin, type ProxyOptions } from 'vite'
import { handleCoachRequest } from './server/gemini.ts'

/**
 * Adds the AI server's origin to the CSP connect-src allowlist, but only when
 * VITE_AI_BASE_URL is an absolute URL (e.g. a self-hosted inference server).
 * The default `/ollama` path is same-origin and needs no CSP change.
 */
function aiConnectSrc(baseUrl: string | undefined): Plugin {
  let origin: string | null = null
  try {
    if (baseUrl && /^https?:\/\//i.test(baseUrl)) origin = new URL(baseUrl).origin
  } catch {
    origin = null
  }
  return {
    name: 'stridelab-ai-csp',
    transformIndexHtml(html) {
      return origin ? html.replace("connect-src 'self'", `connect-src 'self' ${origin}`) : html
    },
  }
}

function localCoachApi(): Plugin {
  return {
    name: 'stridelab-local-coach-api',
    configureServer(server) {
      server.middlewares.use('/api/coach', (req, res) => { void handleCoachRequest(req, res) })
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/coach', (req, res) => { void handleCoachRequest(req, res) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Vite loads .env.local into `env` but not process.env; the server-only handler reads it there.
  if (env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) process.env.GEMINI_API_KEY = env.GEMINI_API_KEY
  if (env.VITE_GEMINI_MODEL && !process.env.VITE_GEMINI_MODEL) process.env.VITE_GEMINI_MODEL = env.VITE_GEMINI_MODEL
  // Where the local dev/preview server forwards /ollama requests. Never used by deployed static builds.
  const ollamaTarget = env.STRIDELAB_OLLAMA_URL || 'http://127.0.0.1:11434'
  const ollamaProxy: Record<string, ProxyOptions> = {
    '/ollama': {
      target: ollamaTarget,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/ollama/, ''),
      configure: (proxy) => {
        // Requests are server-to-server from here, so drop the browser Origin to avoid Ollama CORS rejections.
        proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'))
      },
    },
  }

  return {
    plugins: [react(), tailwindcss(), aiConnectSrc(env.VITE_AI_BASE_URL), localCoachApi()],
    server: { proxy: ollamaProxy },
    preview: { proxy: ollamaProxy },
    test: { include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts'] },
  }
})
