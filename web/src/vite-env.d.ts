/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_WS_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

// Baked in by Vite `define` (see vite.config.ts): the build's git SHA and ISO
// build time, surfaced by the on-screen build stamp and viewport probe.
declare const __BUILD_SHA__: string
declare const __BUILD_TIME__: string

// Set once on mount by <BuildStamp> so the running build is retrievable on a real
// device without the on-screen overlay.
interface Window {
  __BUILD__?: { sha: string; time: string }
}
