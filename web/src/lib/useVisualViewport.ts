import { useEffect, useRef, type RefObject } from 'react'

/**
 * Drives a chat screen's size and position from the *visual* viewport instead of
 * `vh`/`dvh`.
 *
 * On mobile Safari `vh` (and `100vh`) is the *large* viewport: it does not shrink
 * when the on-screen keyboard opens, so a bottom-docked composer ends up hidden
 * behind the keyboard and the page grows taller than the visible area. The visual
 * viewport API, by contrast, reports the slice that's actually on screen.
 *
 * While a chat screen is mounted this hook writes, on `ref`:
 *   • `--chat-vh`  — the visible height (shell uses `height: var(--chat-vh, 100dvh)`),
 *     so the shell exactly fills the space above the keyboard;
 *   • `--vv-top`   — `visualViewport.offsetTop`: iOS can still *pan* the layout
 *     viewport, leaving `offsetTop > 0`; a shell anchored at `top: var(--vv-top)`
 *     stays glued to the visible area instead of scrolling above it;
 *   • `--kb-inset` — the keyboard's size (`innerHeight − height − offsetTop`);
 *   • `data-kb-open` — toggled once the keyboard is clearly up.
 *
 * It also *position-locks* the document while mounted (`body { position: fixed }`),
 * which — unlike `overflow: hidden` alone — leaves no layout scroll for iOS to pan,
 * so the fixed header can never be pushed off-screen. The previous styles and scroll
 * position are restored on unmount. Falls back to `window.resize` + the `100dvh` CSS
 * default when `visualViewport` is unavailable.
 *
 * `onKeyboardOpen`, if given, fires on a real keyboard open transition (not on
 * toolbar-collapse resize noise), so the caller can re-pin the thread to the bottom.
 */
export function useVisualViewport(ref: RefObject<HTMLElement | null>, onKeyboardOpen?: () => void) {
  // Held in a ref so a fresh callback each render never re-runs the effect (which
  // would re-lock the document and re-attach listeners).
  const onOpen = useRef(onKeyboardOpen)
  onOpen.current = onKeyboardOpen

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const vv = window.visualViewport
    const scrollRoot = document.querySelector<HTMLElement>('[data-scroll-root]')

    // A real keyboard is tall; a URL/tab bar collapsing or expanding is not.
    const KB_THRESHOLD = 120 // px of inset that counts as "keyboard open"
    const TOOLBAR_NOISE = 80 // px: height changes smaller than this, while the
    //                           keyboard is closed, are browser-chrome jitter

    let frame = 0
    let lastHeight: number | null = null
    let kbOpen = false
    // While an input holds focus, viewport resizes are keyboard-driven and ours to react
    // to; with nothing focused they're just browser-chrome jitter we leave alone.
    let focused = false
    // After focus, iOS (esp. Chrome/CriOS) can report a stale, too-large height for
    // a few hundred ms; while settling we accept only *decreases* so the real
    // (keyboard-open) height wins. UA-free — harmless on every engine.
    let settling = false

    const measure = () => {
      frame = 0
      const height = Math.round(vv ? vv.height : window.innerHeight)
      const top = Math.round(vv ? vv.offsetTop : 0)
      const inset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0
      const open = inset > KB_THRESHOLD

      // Always keep the shell pinned to the visible viewport's top, even on a pure
      // pan (offsetTop changes while height doesn't).
      el.style.setProperty('--vv-top', `${top}px`)

      // Swallow toolbar-collapse jitter while the keyboard is closed.
      if (!open && !settling && lastHeight !== null && Math.abs(height - lastHeight) < TOOLBAR_NOISE) return
      // During the post-focus settle, ignore a spurious larger height (keep smaller).
      if (settling && lastHeight !== null && height > lastHeight) return
      if (height === lastHeight) return // no redundant style writes

      lastHeight = height
      el.style.setProperty('--chat-vh', `${height}px`)
      el.style.setProperty('--kb-inset', `${inset}px`)
      if (open) el.setAttribute('data-kb-open', '')
      else el.removeAttribute('data-kb-open')

      if (open !== kbOpen) {
        kbOpen = open
        if (open) onOpen.current?.()
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }

    // --- keep the thread pinned across iOS's multi-stage keyboard animation ---
    // Safari on iOS (especially with the bottom tab bar) collapses its chrome in TWO
    // stages when the keyboard opens, firing two visualViewport resize events ~100-250ms
    // apart. A single post-focus re-pin lands between them and is immediately invalidated
    // by stage two. So while focused we re-pin on EVERY keyboard-relevant resize and keep
    // re-pinning, frame by frame, until the visible height holds steady across two
    // consecutive rAF ticks — only then is the animation actually finished. A later
    // resize (stage two, or the keyboard hiding) restarts the loop.
    let pinFrame = 0
    let pinPrevHeight: number | null = null
    const pin = () => {
      pinFrame = 0
      const height = Math.round(vv ? vv.height : window.innerHeight)
      measure() // keep the CSS vars current with this frame's height
      onOpen.current?.() // re-pin the thread to the bottom
      if (height === pinPrevHeight) {
        pinPrevHeight = null // steady across two consecutive ticks → settled, stop
        return
      }
      pinPrevHeight = height
      pinFrame = requestAnimationFrame(pin)
    }
    const repin = () => {
      if (!focused) return
      pinPrevHeight = null // force at least two fresh comparisons from here
      if (!pinFrame) pinFrame = requestAnimationFrame(pin)
    }

    measure()

    // On focus, re-measure + re-pin across iOS's animation window (not a single shot).
    const settleTimers: number[] = []
    const onFocusIn = () => {
      focused = true
      settling = true
      schedule()
      repin()
      const t1 = window.setTimeout(() => {
        schedule()
        repin()
      }, 100)
      const t2 = window.setTimeout(() => {
        settling = false
        schedule()
        repin()
      }, 300)
      settleTimers.push(t1, t2)
    }
    const onFocusOut = () => {
      focused = false
      if (pinFrame) cancelAnimationFrame(pinFrame)
      pinFrame = 0
      pinPrevHeight = null
    }

    // A keyboard-relevant resize (while focused) re-measures AND restarts the pin loop.
    const onResize = () => {
      schedule()
      repin()
    }

    if (vv) {
      vv.addEventListener('resize', onResize)
      vv.addEventListener('scroll', schedule)
    } else {
      window.addEventListener('resize', onResize)
    }
    window.addEventListener('focusin', onFocusIn)
    window.addEventListener('focusout', onFocusOut)

    // --- position-lock the document: no layout scroll for iOS to pan ---
    const docEl = document.documentElement
    const body = document.body
    const root = document.getElementById('root')
    const prevScrollY = window.scrollY
    const saved = {
      htmlOverflow: docEl.style.overflow,
      htmlHeight: docEl.style.height,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyBottom: body.style.bottom,
      bodyWidth: body.style.width,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      rootOverflow: root?.style.overflow ?? '',
      rootHeight: root?.style.height ?? '',
      scrollRootOverflow: scrollRoot?.style.overflow ?? '',
    }
    docEl.style.overflow = 'hidden'
    docEl.style.height = '100%'
    body.style.position = 'fixed'
    body.style.top = '0'
    body.style.left = '0'
    body.style.right = '0'
    body.style.bottom = '0'
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    body.style.overscrollBehavior = 'none'
    if (root) {
      root.style.overflow = 'hidden'
      root.style.height = '100%'
    }
    if (scrollRoot) scrollRoot.style.overflow = 'hidden'

    return () => {
      if (frame) cancelAnimationFrame(frame)
      if (pinFrame) cancelAnimationFrame(pinFrame)
      for (const t of settleTimers) clearTimeout(t)
      if (vv) {
        vv.removeEventListener('resize', onResize)
        vv.removeEventListener('scroll', schedule)
      } else {
        window.removeEventListener('resize', onResize)
      }
      window.removeEventListener('focusin', onFocusIn)
      window.removeEventListener('focusout', onFocusOut)
      el.style.removeProperty('--chat-vh')
      el.style.removeProperty('--vv-top')
      el.style.removeProperty('--kb-inset')
      el.removeAttribute('data-kb-open')

      docEl.style.overflow = saved.htmlOverflow
      docEl.style.height = saved.htmlHeight
      body.style.position = saved.bodyPosition
      body.style.top = saved.bodyTop
      body.style.left = saved.bodyLeft
      body.style.right = saved.bodyRight
      body.style.bottom = saved.bodyBottom
      body.style.width = saved.bodyWidth
      body.style.overflow = saved.bodyOverflow
      body.style.overscrollBehavior = saved.bodyOverscroll
      if (root) {
        root.style.overflow = saved.rootOverflow
        root.style.height = saved.rootHeight
      }
      if (scrollRoot) scrollRoot.style.overflow = saved.scrollRootOverflow
      window.scrollTo(0, prevScrollY)
    }
  }, [ref])
}
