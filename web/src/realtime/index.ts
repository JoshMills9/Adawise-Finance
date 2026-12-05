// Wires the connection manager to the app's data layer.
// Imported once at the app root (App.tsx); the side effects register the handlers.
// Each event refreshes only the data it changed (see EVENT_AFFECTS in lib/sync.ts).
import { fromMoney } from '../lib/api'
import { goalStore, noticeStore, walletStore } from '../lib/goalStore'
import { refreshNotices } from '../lib/adawise'
import { ON_CONNECT, refresh, refreshForEvent } from '../lib/sync'
import { connectionManager } from './connectionManager'
import type { Notice } from '../lib/demoData'

export { connectionManager } from './connectionManager'
export { waitForPaymentRT } from './paymentWaiter'

// After every connect, refetch what may have changed while disconnected (at-most-once delivery guarantee).
// Only the core data the main screens show; anything else refreshes when its screen opens and finds it stale.
connectionManager.setOnConnectCallback(() => {
  for (const r of ON_CONNECT) void refresh(r, {}, { maxAge: 0 }).catch(() => undefined)
})

// Periodic heartbeat while connected: balances only, and only if nothing refreshed them recently
connectionManager.setStalenessCallback(() => {
  void refresh('wallet').catch(() => undefined)
})

const sliceOn = (goalId?: string | null) => !!goalId && (goalStore.all().find((g) => g.id === goalId)?.slicePercent ?? 0) > 0

// Payment events: show the new wallet balance at once, then refetch what's older than the action's own refresh
connectionManager.onPaymentEvent((event) => {
  const { goal_id, circle_id, wallet_balance } = event.data

  if (event.type === 'payment.settled' && wallet_balance !== undefined) {
    walletStore.setBalance(fromMoney(wallet_balance))
  }

  void refreshForEvent(event.type, { goalId: goal_id ?? undefined, circleId: circle_id ?? undefined }, { slice: sliceOn(goal_id) })
})

// Everything else other people or the server did
connectionManager.onAppEvent((event) => {
  const d = event.data
  const goalId = (d.goal_id as string | null | undefined) ?? undefined
  const circleId = (d.circle_id as string | null | undefined) ?? undefined

  if (event.type === 'notification.new') {
    const text = (d.body ?? d.title) as string
    const deepLinkType = d.deep_link_type as string | null
    const deepLinkId = d.deep_link_id as string | null
    const kind: Notice['kind'] =
      deepLinkType === 'saveme' ? 'saveme'
      : deepLinkType === 'circle' ? 'circle'
      : 'money'
    const link =
      deepLinkType === 'goal' && deepLinkId ? `/adawise/goal/${deepLinkId}`
      : deepLinkType === 'circle' && deepLinkId ? `/adawise/circle/${deepLinkId}`
      : undefined
    noticeStore.push({ kind, text, link })
    // Full list refetch only while the notifications screen is open
    if (window.location.pathname === '/adawise/notifications') {
      void refreshNotices().catch(() => undefined)
    }
    return
  }

  if (import.meta.env.DEV && !(event.type in { 'saveme.requested': 1, 'saveme.approved': 1, 'saveme.declined': 1, 'saveme.closed': 1, 'partner.invite.accepted': 1, 'partner.invite.declined': 1, 'circle.member.joined': 1, 'circle.contribution': 1 })) {
    console.debug('[ws] unknown event type:', event.type)
  }
  void refreshForEvent(event.type, { goalId, circleId })
})
