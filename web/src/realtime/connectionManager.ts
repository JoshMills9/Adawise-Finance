// Manages the single Adawise WebSocket connection for the whole app.
// The socket is a pure optimisation: if it is down the app behaves exactly as today.
import { auth, api, UNAUTHORIZED_EVENT } from '../lib/api'

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'degraded' | 'disabled'

export type PaymentEventData = {
  payment_id: string
  wallet_balance?: string
  goal_id?: string | null
  circle_id?: string | null
  status: string
  reason?: string
}

export type PaymentEvent = {
  type: 'payment.settled' | 'payment.failed'
  id: string
  ts: string
  data: PaymentEventData
}

export type AppEvent = {
  type: string
  id: string
  ts: string
  data: Record<string, unknown>
}

type Listener = () => void
type PaymentHandler = (event: PaymentEvent) => void
type AppEventHandler = (event: AppEvent) => void

// Delay sequence (ms): 1 s, 2 s, 4 s, 8 s, capped at 30 s
const DELAYS = [1_000, 2_000, 4_000, 8_000, 30_000] as const
const JITTER = 0.3           // ±30 %
const DEDUP_MAX = 200
const STABLE_MS = 30_000     // reset backoff after this long connected
const HIDDEN_CLOSE_MS = 60_000
const STALE_INTERVAL_MS = 5 * 60 * 1_000  // heartbeat: refetch core data every 5 min while connected

function withJitter(ms: number): number {
  return Math.round(ms * (1 + JITTER * (Math.random() * 2 - 1)))
}

class ConnectionManager {
  private state: ConnectionState = 'idle'
  private stateListeners = new Set<Listener>()
  private paymentHandlers = new Set<PaymentHandler>()
  private appEventHandlers = new Set<AppEventHandler>()

  private socket: WebSocket | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private stableTimer: ReturnType<typeof setTimeout> | null = null
  private hiddenTimer: ReturnType<typeof setTimeout> | null = null
  private stalenessTimer: ReturnType<typeof setTimeout> | null = null

  private consecutiveFailures = 0
  private backoffIndex = 0
  // Tracks whether the previous close was 4001/4003 so we do at most one immediate retry
  private in4001Retry = false

  private seenIds = new Set<string>()
  private seenIdQueue: string[] = []

  // Injected from realtime/index.ts to avoid a circular import with adawise.ts
  private onConnectCallback: (() => void) | null = null
  private stalenessCallback: (() => void) | null = null

  // For staleness: last fire time (collapse bursts) and hidden-at timestamp
  private lastStale = 0
  private hiddenAt = 0

  private started = false

  start() {
    if (this.started) return
    this.started = true
    if (auth.isSignedIn()) void this.connect()
    window.addEventListener(UNAUTHORIZED_EVENT, this.onUnauthorized)
    document.addEventListener('visibilitychange', this.onVisibilityChange)
    window.addEventListener('online', this.onOnline)
  }

  stop() {
    this.started = false
    this.teardown()
    window.removeEventListener(UNAUTHORIZED_EVENT, this.onUnauthorized)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    window.removeEventListener('online', this.onOnline)
  }

  /** Open after Adawise sign-in. No-op if already open or scheduled. */
  openFor() {
    if (!this.started || this.socket || this.retryTimer) return
    void this.connect()
  }

  /** Close on Adawise sign-out. */
  closeFor() {
    this.teardown()
  }

  setOnConnectCallback(fn: () => void) {
    this.onConnectCallback = fn
  }

  setStalenessCallback(fn: () => void) {
    this.stalenessCallback = fn
  }

  getState(): ConnectionState { return this.state }

  subscribe(l: Listener): () => void {
    this.stateListeners.add(l)
    return () => { this.stateListeners.delete(l) }
  }

  isConnected(): boolean { return this.state === 'connected' }

  onPaymentEvent(h: PaymentHandler): () => void {
    this.paymentHandlers.add(h)
    return () => { this.paymentHandlers.delete(h) }
  }

  onAppEvent(h: AppEventHandler): () => void {
    this.appEventHandlers.add(h)
    return () => { this.appEventHandlers.delete(h) }
  }

  private setState(s: ConnectionState) {
    if (this.state === s) return
    this.state = s
    this.stateListeners.forEach(l => l())
    if (s === 'connected') this.scheduleStaleness()
  }

  private fireStaleness() {
    if (this.state !== 'connected') return
    // Collapse: skip if another fire happened within the last 10 s
    const now = Date.now()
    if (now - this.lastStale < 10_000) return
    this.lastStale = now
    if (this.stalenessCallback) {
      try { this.stalenessCallback() } catch { /* guard */ }
    }
  }

  private scheduleStaleness() {
    if (this.stalenessTimer) return
    this.stalenessTimer = setTimeout(() => {
      this.stalenessTimer = null
      this.fireStaleness()
      if (this.state === 'connected') this.scheduleStaleness()
    }, STALE_INTERVAL_MS)
  }

  private clearTimers() {
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null }
    if (this.stableTimer) { clearTimeout(this.stableTimer); this.stableTimer = null }
    if (this.stalenessTimer) { clearTimeout(this.stalenessTimer); this.stalenessTimer = null }
  }

  private teardown() {
    this.clearTimers()
    if (this.hiddenTimer) { clearTimeout(this.hiddenTimer); this.hiddenTimer = null }
    if (this.socket) {
      const s = this.socket
      this.socket = null
      s.onopen = s.onclose = s.onmessage = s.onerror = null
      try { s.close() } catch { /* ignore */ }
    }
    this.consecutiveFailures = 0
    this.backoffIndex = 0
    this.in4001Retry = false
    this.setState('idle')
  }

  private scheduleReconnect(delayMs: number) {
    this.clearTimers()
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      void this.connect()
    }, delayMs)
  }

  private nextDelay(): number {
    const idx = Math.min(this.backoffIndex, DELAYS.length - 1)
    this.backoffIndex++
    return withJitter(DELAYS[idx])
  }

  private async connect() {
    if (!auth.isSignedIn()) return

    this.setState(this.consecutiveFailures >= 5 ? 'degraded' : 'connecting')

    // Fetch a fresh ticket immediately before each connect attempt — tickets are single-use
    const fetchedAt = Date.now()
    let ticket: string
    let wsPath: string
    try {
      const r = await api.post<{ ticket: string; expires_in: number; ws_path: string }>('/ws/ticket/')
      ticket = r.ticket
      wsPath = r.ws_path
    } catch {
      // 401 is routed through UNAUTHORIZED_EVENT; anything else: back off
      this.in4001Retry = false
      this.onFailure()
      this.scheduleReconnect(this.nextDelay())
      return
    }

    // Fall back to the same backend host the proxy already points to
    const wsBase = (import.meta.env['VITE_WS_BASE_URL'] as string | undefined)
      ?? 'wss://adawise-momo-backend.onrender.com'

    const url = `${wsBase.replace(/\/$/, '')}${wsPath}?ticket=${encodeURIComponent(ticket)}`

    let ws: WebSocket
    try { ws = new WebSocket(url) } catch {
      this.in4001Retry = false
      this.onFailure()
      this.scheduleReconnect(this.nextDelay())
      return
    }

    this.socket = ws

    ws.onopen = () => {
      if (this.socket !== ws) return
      this.consecutiveFailures = 0
      this.backoffIndex = 0
      this.in4001Retry = false
      this.setState('connected')
      if (import.meta.env.DEV) console.debug('[ws] connected')
      // Reset backoff if the connection stays stable
      this.stableTimer = setTimeout(() => { this.backoffIndex = 0 }, STABLE_MS)
      if (this.onConnectCallback) {
        try { this.onConnectCallback() } catch { /* guard */ }
      }
    }

    ws.onerror = () => { /* all error info comes through onclose */ }

    ws.onclose = (ev) => {
      if (this.socket !== ws) return
      this.socket = null
      this.clearTimers()

      if (import.meta.env.DEV) {
        console.debug(`[ws] closed code=${ev.code}${ev.reason ? ` reason="${ev.reason}"` : ''}`)
      }

      if (ev.code === 4001 || ev.code === 4003) {
        // 4001: invalid/used ticket. 4003: expired ticket (client held it too long).
        if (import.meta.env.DEV && ev.code === 4003) {
          const ageS = Math.round((Date.now() - fetchedAt) / 1000)
          console.warn(`[ws] 4003: ticket was ${ageS}s old at connect — ticket should be fetched immediately before connecting`)
        }
        this.onFailure()
        if (!this.in4001Retry) {
          // Immediate retry once with a fresh ticket
          this.in4001Retry = true
          void this.connect()
        } else {
          // Second consecutive 4001/4003: normal backoff
          this.in4001Retry = false
          this.scheduleReconnect(this.nextDelay())
        }
        return
      }

      // All other codes (including 1006: Render cold-start or transient drop) — backoff
      this.in4001Retry = false
      this.onFailure()
      this.scheduleReconnect(this.nextDelay())
    }

    ws.onmessage = (ev) => {
      if (this.socket !== ws) return
      try {
        const msg = JSON.parse(ev.data as string) as {
          type?: string; id?: string; ts?: string; data?: unknown
        }

        // Deduplication
        if (msg.id) {
          if (this.seenIds.has(msg.id)) return
          this.seenIds.add(msg.id)
          this.seenIdQueue.push(msg.id)
          if (this.seenIdQueue.length > DEDUP_MAX) {
            const evicted = this.seenIdQueue.shift()!
            this.seenIds.delete(evicted)
          }
        }

        if (msg.type === 'ping') {
          try { ws.send(JSON.stringify({ type: 'pong' })) } catch { /* ignore */ }
          return
        }

        if (msg.type === 'payment.settled' || msg.type === 'payment.failed') {
          this.paymentHandlers.forEach(h => { try { h(msg as PaymentEvent) } catch { /* guard */ } })
          return
        }

        // All other named events go to app-event handlers registered in index.ts
        if (msg.type && msg.id) {
          this.appEventHandlers.forEach(h => { try { h(msg as AppEvent) } catch { /* guard */ } })
        }
      } catch (e) {
        if (import.meta.env.DEV) console.warn('[ws] malformed message:', e)
      }
    }
  }

  private onFailure() {
    this.consecutiveFailures++
    if (this.consecutiveFailures >= 5) {
      if (this.consecutiveFailures === 5 && import.meta.env.DEV) {
        console.warn('[ws] 5 consecutive failures — entering degraded state. If you see persistent 1006s, check that this origin is in WS_ALLOWED_ORIGINS on the backend.')
      }
      this.setState('degraded')
    }
  }

  private onUnauthorized = () => {
    // Token rejected by the server: close the socket. The app navigates to sign-in.
    this.teardown()
  }

  private onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.hiddenAt = Date.now()
      // Close the socket if the tab stays hidden for more than 60 s
      this.hiddenTimer = setTimeout(() => {
        if (document.visibilityState === 'hidden') {
          this.teardown()
        }
      }, HIDDEN_CLOSE_MS)
    } else {
      const wasHiddenMs = this.hiddenAt > 0 ? Date.now() - this.hiddenAt : 0
      this.hiddenAt = 0
      if (this.hiddenTimer) { clearTimeout(this.hiddenTimer); this.hiddenTimer = null }
      if (!this.socket && !this.retryTimer && auth.isSignedIn()) {
        void this.connect()
        // Core data refetch happens inside onopen via the callback
      }
      // Belt-and-suspenders: if the socket is still alive but was hidden >60 s, refetch now
      if (this.state === 'connected' && wasHiddenMs > HIDDEN_CLOSE_MS) {
        this.fireStaleness()
      }
    }
  }

  private onOnline = () => {
    if (!this.socket && !this.retryTimer && auth.isSignedIn() && this.started) {
      void this.connect()
    }
  }
}

export const connectionManager = new ConnectionManager()
