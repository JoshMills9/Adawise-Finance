// Wires the connection manager to the app's data layer.
// Imported once at the app root (App.tsx); the side effects register the handlers.
import { fromMoney } from '../lib/api'
import { noticeStore, walletStore } from '../lib/goalStore'
import { refreshAdawise, refreshCircle, refreshGoal, refreshNotices, refreshSaveMe, refreshWallet } from '../lib/adawise'
import { connectionManager } from './connectionManager'
import type { Notice } from '../lib/demoData'

export { connectionManager } from './connectionManager'
export { waitForPaymentRT } from './paymentWaiter'

// After every connect, refetch core data once (at-most-once delivery guarantee)
connectionManager.setOnConnectCallback(() => {
  void refreshAdawise().catch(() => undefined)
})

// Periodic heartbeat: refetch wallet + home summary every 5 min while connected
connectionManager.setStalenessCallback(() => {
  void refreshWallet().catch(() => undefined)
})

// Handle payment events: update wallet balance optimistically, then refetch
connectionManager.onPaymentEvent((event) => {
  const { goal_id, wallet_balance } = event.data

  if (event.type === 'payment.settled' && wallet_balance !== undefined) {
    walletStore.setBalance(fromMoney(wallet_balance))
  }

  void refreshWallet().catch(() => undefined)
  if (goal_id) void refreshGoal(goal_id).catch(() => undefined)
})

// Handle all other named events
connectionManager.onAppEvent((event) => {
  const d = event.data

  switch (event.type) {
    case 'notification.new': {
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
      break
    }

    case 'saveme.requested':
    case 'saveme.declined':
    case 'saveme.closed':
      void refreshSaveMe().catch(() => undefined)
      break

    case 'saveme.approved': {
      void refreshSaveMe().catch(() => undefined)
      const goalId = d.goal_id as string | undefined
      if (goalId) void refreshGoal(goalId).catch(() => undefined)
      break
    }

    case 'partner.invite.accepted':
    case 'partner.invite.declined': {
      const goalId = d.goal_id as string | undefined
      if (goalId) void refreshGoal(goalId).catch(() => undefined)
      break
    }

    case 'circle.member.joined':
    case 'circle.contribution': {
      const circleId = d.circle_id as string | undefined
      if (circleId) void refreshCircle(circleId).catch(() => undefined)
      break
    }

    default:
      if (import.meta.env.DEV) console.debug('[ws] unknown event type:', event.type)
  }
})
