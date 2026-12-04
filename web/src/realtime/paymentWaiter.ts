// Socket-aware payment waiter. When the socket is connected, resolves from the
// payment event instead of polling. Falls back to the existing waitForPayment
// (api.ts) when not connected or when the socket drops mid-wait.
import { api, ApiError, waitForPayment, type PaymentAttempt } from '../lib/api'
import { connectionManager } from './connectionManager'

// Fallback poll intervals (ms) used after the 20 s check: 3, 5, 8, 13, then cap at 15
const POLL_DELAYS = [3_000, 5_000, 8_000, 13_000, 15_000] as const

function failureFor(status: string): ApiError {
  return new ApiError(
    status === 'expired'
      ? 'The MoMo approval expired. Please try again.'
      : 'MoMo declined the payment. Please try again.',
    402,
    `payment_${status}`,
  )
}

/**
 * Drop-in replacement for waitForPayment that uses the WebSocket when connected.
 * Falls back to REST polling (the existing behaviour) when not connected.
 */
export function waitForPaymentRT(
  attempt: PaymentAttempt,
  opts?: { timeoutMs?: number },
): Promise<PaymentAttempt> {
  if (!connectionManager.isConnected()) {
    return waitForPayment(attempt, opts)
  }

  return new Promise<PaymentAttempt>((resolve, reject) => {
    const id = attempt.id
    let done = false
    let pollingStarted = false
    let fallback20: ReturnType<typeof setTimeout> | null = null
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let overallTimeout: ReturnType<typeof setTimeout> | null = null
    let unsubscribeState: (() => void) | null = null
    let unsubscribePayment: (() => void) | null = null

    function cleanup() {
      done = true
      if (fallback20) { clearTimeout(fallback20); fallback20 = null }
      if (pollTimer) { clearTimeout(pollTimer); pollTimer = null }
      if (overallTimeout) { clearTimeout(overallTimeout); overallTimeout = null }
      unsubscribeState?.()
      unsubscribePayment?.()
      unsubscribeState = null
      unsubscribePayment = null
    }

    function succeed(p: PaymentAttempt) {
      if (done) return
      cleanup()
      resolve(p)
    }

    function fail(e: unknown) {
      if (done) return
      cleanup()
      reject(e)
    }

    function startPolling() {
      if (done || pollingStarted) return
      pollingStarted = true
      let pollIndex = 0

      async function doPoll() {
        if (done) return
        try {
          const p = await api.get<PaymentAttempt>(`/payments/${id}/`)
          if (done) return
          if (p.status === 'succeeded') { succeed(p); return }
          if (p.status !== 'pending') { fail(failureFor(p.status)); return }
        } catch { /* network error — keep polling */ }
        const delay = POLL_DELAYS[Math.min(pollIndex++, POLL_DELAYS.length - 1)]
        pollTimer = setTimeout(() => { void doPoll() }, delay)
      }

      void doPoll()
    }

    // Listen for the payment event
    unsubscribePayment = connectionManager.onPaymentEvent((event) => {
      if (event.data.payment_id !== id) return
      if (event.type === 'payment.settled') {
        succeed({ ...attempt, status: 'succeeded', completed_at: event.ts })
      } else {
        fail(failureFor(event.data.status))
      }
    })

    // If the socket drops mid-wait, start fallback polling immediately
    unsubscribeState = connectionManager.subscribe(() => {
      if (!done && !connectionManager.isConnected()) {
        if (fallback20) { clearTimeout(fallback20); fallback20 = null }
        startPolling()
      }
    })

    // Check current status once immediately — catches events that arrived before this waiter registered
    void api.get<PaymentAttempt>(`/payments/${id}/`).then(p => {
      if (done) return
      if (p.status === 'succeeded') { succeed(p); return }
      if (p.status !== 'pending') { fail(failureFor(p.status)); return }
    }).catch(() => { /* ignore: will wait for event or fallback */ })

    // 20 s fallback: one status check, then poll if still pending
    fallback20 = setTimeout(() => {
      fallback20 = null
      if (done) return
      void api.get<PaymentAttempt>(`/payments/${id}/`).then(p => {
        if (done) return
        if (p.status === 'succeeded') { succeed(p); return }
        if (p.status !== 'pending') { fail(failureFor(p.status)); return }
        startPolling()
      }).catch(() => {
        if (!done) startPolling()
      })
    }, 20_000)

    // Overall timeout — matches the existing waitForPayment default
    const timeoutMs = opts?.timeoutMs ?? 240_000
    overallTimeout = setTimeout(() => {
      fail(new ApiError(
        'MoMo is taking longer than usual. Check your activity in a moment.',
        408,
        'payment_timeout',
      ))
    }, timeoutMs)
  })
}
