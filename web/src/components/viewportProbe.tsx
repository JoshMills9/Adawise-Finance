// Temporary iOS viewport diagnostics — REMOVE once the chat-shell keyboard
// behaviour is confirmed across Safari / Chrome / Brave on iOS.
//
//  • <BuildStamp>     proves which shell (git SHA + build time) a browser is
//                     actually serving, so a stale service-worker cache can be
//                     ruled out. The visible overlay renders only in dev or with
//                     `?build=1`; in a normal production load it renders nothing
//                     but still exposes the stamp via console.info, window.__BUILD__
//                     and the <meta name="build"> tag so it stays retrievable on a
//                     real device.
//  • <ViewportProbe>  inert dead code unless the URL carries `?vvdebug=1`; when
//                     enabled it overlays live visualViewport numbers to screenshot.
import { useEffect, useRef, useState } from 'react'

const BUILD = `${__BUILD_SHA__} · ${new Date(__BUILD_TIME__).toLocaleString()}`

// Visible only in dev or when the URL opts in with `?build=1` — otherwise the
// overlap-with-Continue tap hazard in production is avoided. The diagnostic itself
// (console/window/meta) stays on in every build; this gate is purely cosmetic.
const SHOW_STAMP =
  import.meta.env.DEV ||
  (typeof location !== 'undefined' && new URLSearchParams(location.search).get('build') === '1')

/** Build stamp. Always exposes the SHA + time non-visually (console.info,
 *  window.__BUILD__) on mount so it's retrievable on a real device; renders the
 *  tiny on-screen overlay only when SHOW_STAMP is set. */
export function BuildStamp() {
  useEffect(() => {
    console.info('[build]', __BUILD_SHA__, __BUILD_TIME__)
    window.__BUILD__ = { sha: __BUILD_SHA__, time: __BUILD_TIME__ }
  }, [])

  if (!SHOW_STAMP) return null

  return (
    <div
      style={{
        position: 'fixed',
        left: 'calc(env(safe-area-inset-left) + 4px)',
        bottom: 'calc(env(safe-area-inset-bottom) + 2px)',
        zIndex: 2147483647,
        font: '9px/1.2 monospace',
        color: '#fff',
        background: 'rgba(0,0,0,0.35)',
        padding: '1px 4px',
        borderRadius: 3,
        pointerEvents: 'none',
        opacity: 0.6,
      }}
    >
      {BUILD}
    </div>
  )
}

/** Which iOS browser chrome we're inside. All are WebKit; this is for the overlay
 *  label only — never for layout branching. */
function uaLabel(): string {
  const ua = navigator.userAgent
  // `navigator.brave` is Brave's own async flag; its presence alone is a good hint.
  if ((navigator as unknown as { brave?: unknown }).brave) return 'Brave'
  if (/CriOS/.test(ua)) return 'CriOS'
  if (/FxiOS/.test(ua)) return 'FxiOS'
  if (/EdgiOS/.test(ua)) return 'EdgiOS'
  return 'Safari'
}

/**
 * Live visualViewport overlay, enabled only with `?vvdebug=1`. Updates on every
 * visualViewport resize/scroll, window resize, focusin, focusout and scroll, and
 * counts the viewport resizes fired since the last focus (toolbar-collapse noise
 * shows up here). Returns null — and attaches nothing — otherwise, so it is inert
 * in normal production use.
 */
export function ViewportProbe() {
  const enabled = typeof location !== 'undefined' && new URLSearchParams(location.search).get('vvdebug') === '1'
  const [, tick] = useState(0)
  const resizes = useRef(0)
  // Timestamp of the last focus, and the last 6 vv.height readings since it. Makes
  // iOS's two-stage toolbar collapse (two resizes ~100-250ms apart) visible in a
  // screenshot: a jump, a pause, then a second jump, each with its Δms from focus.
  const focusT = useRef(0)
  const history = useRef<{ t: number; h: number }[]>([])

  useEffect(() => {
    if (!enabled) return
    const vv = window.visualViewport
    const rerender = () => tick((n) => n + 1)
    const onVvResize = () => {
      resizes.current += 1
      if (vv) {
        const t = focusT.current ? Math.round(performance.now() - focusT.current) : 0
        history.current = [...history.current, { t, h: Math.round(vv.height * 100) / 100 }].slice(-6)
      }
      rerender()
    }
    const onFocusIn = () => {
      resizes.current = 0
      focusT.current = performance.now()
      history.current = []
      rerender()
    }
    vv?.addEventListener('resize', onVvResize)
    vv?.addEventListener('scroll', rerender)
    window.addEventListener('resize', rerender)
    window.addEventListener('scroll', rerender, true)
    window.addEventListener('focusin', onFocusIn)
    window.addEventListener('focusout', rerender)
    return () => {
      vv?.removeEventListener('resize', onVvResize)
      vv?.removeEventListener('scroll', rerender)
      window.removeEventListener('resize', rerender)
      window.removeEventListener('scroll', rerender, true)
      window.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('focusout', rerender)
    }
  }, [enabled])

  if (!enabled) return null

  const vv = window.visualViewport
  const shell = document.querySelector<HTMLElement>('.chat-shell')
  const rect = shell?.getBoundingClientRect()
  const chatVh = shell ? getComputedStyle(shell).getPropertyValue('--chat-vh').trim() || '(unset)' : '(no shell)'
  const vvTop = shell ? getComputedStyle(shell).getPropertyValue('--vv-top').trim() || '(unset)' : '(no shell)'
  const kb = vv ? Math.round(window.innerHeight - vv.height - vv.offsetTop) : 0
  const num = (n: number | undefined) => (n === undefined ? '-' : Math.round(n * 100) / 100)

  const rows: [string, unknown][] = [
    ['build', BUILD],
    ['ua', uaLabel()],
    ['innerHeight', window.innerHeight],
    ['vv.height', num(vv?.height)],
    ['vv.offsetTop', num(vv?.offsetTop)],
    ['vv.pageTop', num(vv?.pageTop)],
    ['vv.scale', num(vv?.scale)],
    ['scrollY', Math.round(window.scrollY)],
    ['--chat-vh', chatVh],
    ['--vv-top', vvTop],
    ['shell top', rect ? Math.round(rect.top) : '-'],
    ['shell height', rect ? Math.round(rect.height) : '-'],
    ['shell bottom', rect ? Math.round(rect.bottom) : '-'],
    ['doc scrollH', document.scrollingElement?.scrollHeight ?? '-'],
    ['kb', kb],
    ['resizes', resizes.current],
  ]

  const histLines = history.current.length
    ? history.current.map((e) => `  +${String(e.t).padStart(5)}ms  ${e.h}`).join('\n')
    : '  (none since focus)'
  const body = `${rows.map(([k, v]) => `${k.padEnd(13)}: ${v}`).join('\n')}\nvv.height log:\n${histLines}`

  return (
    <div
      style={{
        position: 'fixed',
        top: 'calc(env(safe-area-inset-top) + 2px)',
        left: 'calc(env(safe-area-inset-left) + 2px)',
        zIndex: 2147483647,
        font: '10px/1.35 monospace',
        color: '#0f0',
        background: 'rgba(0,0,0,0.78)',
        padding: '4px 6px',
        borderRadius: 4,
        pointerEvents: 'none',
        whiteSpace: 'pre',
      }}
    >
      {body}
    </div>
  )
}
