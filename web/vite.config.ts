// esbuild resolves this when Vite runs the config; tsc has no @types/node, so the
// import is suppressed rather than pulling node types in just for the build stamp.
// @ts-expect-error -- no @types/node in this project
import { execSync } from 'node:child_process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const FALLBACK_TARGET = 'https://adawise-momo-backend.onrender.com'

// Short git SHA, baked in so the installed PWA can prove which shell each browser
// is actually serving — the first thing to rule out when a fix "doesn't apply".
function gitSha() {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'nogit'
  }
}

// Resolved once per build so the baked-in constants and the injected <meta> agree.
const BUILD_SHA = gitSha()
const BUILD_TIME = new Date().toISOString()

// Inject <meta name="build" content="<sha> <time>"> so the running build is
// readable from View Source without a console — the on-screen stamp is gated off
// in normal production loads.
const buildMetaPlugin = {
  name: 'adawise-build-meta',
  transformIndexHtml() {
    return [
      {
        tag: 'meta',
        attrs: { name: 'build', content: `${BUILD_SHA} ${BUILD_TIME}` },
        injectTo: 'head' as const,
      },
    ]
  },
}

export default defineConfig(({ mode }) => {
  // API_PROXY_TARGET has no VITE_ prefix so it is never bundled into the client.
  const env = loadEnv(mode, '.', '')
  const apiTarget = env.API_PROXY_TARGET || FALLBACK_TARGET
  if (!env.API_PROXY_TARGET) {
    console.warn('[vite] API_PROXY_TARGET not set; falling back to hardcoded backend URL')
  }
  const proxy = { '/api': { target: apiTarget, changeOrigin: true, secure: true } }

  return {
    server: { proxy },
    preview: { proxy },
    define: {
      __BUILD_SHA__: JSON.stringify(BUILD_SHA),
      __BUILD_TIME__: JSON.stringify(BUILD_TIME),
    },
    plugins: [
      buildMetaPlugin,
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon.svg'],
        manifest: {
          name: 'MoMo · Adawise Demo',
          short_name: 'MoMo Demo',
          description: 'Adawise Finance prototype for the MoMo Fintech Lab hackathon',
          theme_color: '#0E1F2E',
          background_color: '#0E1F2E',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          icons: [
            { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
            { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,woff2}'],
          navigateFallbackDenylist: [/^\/api\//],
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          // Network-first for navigation so a new deploy's index.html is picked up immediately.
          runtimeCaching: [
            {
              urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
              handler: 'NetworkFirst' as const,
              options: { cacheName: 'html-nav-cache' },
            },
          ],
        },
      }),
    ],
  }
})
