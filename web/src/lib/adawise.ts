// Adawise backend ↔ app: maps API payloads into the app's own types (so screens don't change)
// and wraps the calls each screen makes. Results land in the stores in goalStore.ts.
import { api, ApiError, auth, firstDetail, fromMoney, list, toMoney, type ApiUser, type PaymentAttempt } from './api'
import { connectionManager } from '../realtime/connectionManager'
import { onboarding } from './onboarding'
import { invalidate, markFresh, refreshAfter, registerFetchers } from './sync'
import { waitForPaymentRT } from '../realtime/paymentWaiter'
import { ghs, type Relationship, type Activity, type SupportedGoal, type Circle, type Frequency, type Goal, type GoalType, type Notice, type Partner } from './demoData'
import { firstName, initials, iso, isPhone, toE164 } from './format'
import { badgeStore, circleInviteStore, circleStore, contactStore, goalStore, noticeStore, pocketStore, prefsStore, profileStore, saveMeStore, supportStore, walletStore, type WalletEntry } from './goalStore'

/* ---------- API shapes (only the fields the app reads) ---------- */

type ApiGoalType = 'flexible' | 'goal_locked' | 'time_locked'
type ApiSchedule = {
  amount_per_period: string
  frequency: Frequency
  term_months: number
  start_date: string
  /** Null once the plan has nothing left to collect (e.g. the goal is completed) */
  next_due_date: string | null
  auto_save_enabled?: boolean
  reminders_enabled?: boolean
  /** Paid towards the current period, and what's left of it (never negative) */
  period_paid?: string
  period_remaining?: string
}
type ApiPartner = {
  id: string
  /** The saver's own label for this person (the name sent with the invite) */
  name: string | null
  first_name: string
  initials: string
  status: 'invited' | 'accepted' | 'declined' | 'removed'
  role: 'saver' | 'supporter'
  /** How they know the saver; "" when not set */
  relationship?: Relationship | ''
}
export type ApiGoal = {
  id: string
  name: string
  icon: string
  type: ApiGoalType
  target: string
  balance: string
  status?: 'active' | 'completed' | 'closed'
  percent_of_target?: string
  /** Still needed to reach the target; null for flexible goals outside a circle (no cap) */
  remaining_to_target?: string | null
  completed_at?: string | null
  reached_on?: string | null
  can_contribute?: boolean
  can_withdraw?: boolean
  can_save_me?: boolean
  /** False for interest-free goals (milestones still count, no interest is paid) */
  earns_interest?: boolean
  /** Percent of each future contribution moved into the emergency pocket: 0, 5, 10, 15 or 20 */
  safety_slice_percent?: number
  lock_state?: { locked: boolean; amount_to_go: string | null; unlocks_on: string | null; message: string } | null
  schedule?: ApiSchedule | null
  partners?: unknown[]
  circle_id?: string | null
  created_at: string
}
type ApiRecordKind =
  | 'topup'
  | 'allocation'
  | 'release'
  | 'withdrawal'
  | 'withdrawal_failed'
  | 'save_me_received'
  | 'interest'
  | 'milestone_interest'
  | 'loan_proceeds'
  | 'loan_repayment'
  /** Goal → emergency pocket after a contribution (goal activity and /emergency/transactions only) */
  | 'safety_slice'
  /** Emergency pocket → wallet */
  | 'emergency_withdrawal'
export type ApiRecord = {
  id: string
  kind: ApiRecordKind
  direction: 'credit' | 'debit'
  amount: string
  goal_id: string | null
  payment_attempt: string | null
  created_at: string
}

/* ---------- mapping ---------- */

const TYPE_IN: Record<ApiGoalType, GoalType> = { flexible: 'flexible', goal_locked: 'goal-locked', time_locked: 'time-locked' }
const TYPE_OUT: Record<GoalType, ApiGoalType> = { flexible: 'flexible', 'goal-locked': 'goal_locked', 'time-locked': 'time_locked' }

const day = (dateTime: string) => (dateTime.length <= 10 ? dateTime : iso(new Date(dateTime)))

function toPartners(raw: unknown[] | undefined): Partner[] | undefined {
  const ps = (raw ?? [])
    .map((p) => p as Partial<ApiPartner>)
    .filter((p) => p.status === 'invited' || p.status === 'accepted')
    .map<Partner>((p) => {
      // Prefer the name the saver gave; older invites (sent without one) come back as a phone number
      const looksLikePhone = /^\+?\d{7,}$/.test(p.first_name ?? '')
      const contact = !p.name && looksLikePhone ? contactStore.find(p.first_name!) : undefined
      const label = p.name || contact?.name
      return {
        id: p.id,
        name: label ? firstName(label) : (p.first_name ?? 'Partner'),
        initials: label ? initials(label) : (p.initials ?? 'P'),
        role: p.role === 'saver' ? 'saver' : 'supporter',
        status: p.status === 'accepted' ? 'active' : 'invited',
        relationship: p.relationship || undefined,
      }
    })
  return ps.length ? ps : undefined
}

export function toGoal(g: ApiGoal, prev?: Goal): Goal {
  const s = g.schedule
  return {
    id: g.id,
    name: g.name,
    icon: g.icon || 'target',
    type: TYPE_IN[g.type] ?? 'flexible',
    saved: fromMoney(g.balance),
    target: fromMoney(g.target),
    createdAt: day(g.created_at),
    // GoalRead has no end_date, so the unlock date comes from the lock state (or what we already knew)
    unlockDate: g.lock_state?.unlocks_on ? day(g.lock_state.unlocks_on) : prev?.unlockDate,
    partners: toPartners(g.partners),
    nextContribution: s?.next_due_date ? { amount: fromMoney(s.amount_per_period), due: s.next_due_date } : undefined,
    plan: s
      ? {
          frequency: s.frequency,
          months: s.term_months,
          amount: fromMoney(s.amount_per_period),
          autoSave: s.auto_save_enabled ?? true,
          reminders: s.reminders_enabled ?? true,
          periodPaid: s.period_paid !== undefined ? fromMoney(s.period_paid) : undefined,
          periodRemaining: s.period_remaining !== undefined ? fromMoney(s.period_remaining) : undefined,
        }
      : undefined,
    completed: g.status === 'completed' || !!g.completed_at,
    reachedOn: g.reached_on ? day(g.reached_on) : g.completed_at ? day(g.completed_at) : undefined,
    can:
      g.can_contribute === undefined && g.can_withdraw === undefined && g.can_save_me === undefined
        ? undefined
        : { contribute: g.can_contribute ?? true, withdraw: g.can_withdraw ?? true, saveMe: g.can_save_me ?? true },
    percent: g.percent_of_target !== undefined ? fromMoney(g.percent_of_target) : undefined,
    remaining:
      g.remaining_to_target != null
        ? fromMoney(g.remaining_to_target)
        : g.remaining_to_target === undefined && g.type !== 'flexible'
          ? Math.max(0, fromMoney(g.target) - fromMoney(g.balance))
          : undefined,
    lock: g.lock_state ? { locked: g.lock_state.locked, message: g.lock_state.message } : undefined,
    earnsInterest: g.earns_interest ?? prev?.earnsInterest ?? true,
    slicePercent: g.safety_slice_percent ?? prev?.slicePercent,
    // Not in GoalRead: kept from the last /activity fetch and the local loan demo
    activity: prev?.activity,
    credit: prev?.credit,
  }
}

const GOAL_KIND: Partial<Record<ApiRecordKind, Activity['kind']>> = {
  allocation: 'deposit',
  release: 'withdrawal',
  save_me_received: 'rescue',
  interest: 'interest',
  milestone_interest: 'interest',
  loan_proceeds: 'credit',
  loan_repayment: 'repayment',
}

/** A goal's own activity: money in and out of the goal (wallet-only records are skipped) */
export const toGoalActivity = (records: ApiRecord[]): Activity[] =>
  records.flatMap((r) => {
    const kind = GOAL_KIND[r.kind]
    // An interest-free goal's milestone can come back as a 0.00 interest record: nothing to show
    if (kind === 'interest' && fromMoney(r.amount) === 0) return []
    if (r.kind === 'safety_slice') return [{ id: r.id, kind: 'withdrawal' as const, amount: fromMoney(r.amount), date: day(r.created_at), note: 'Safety slice to emergency pocket' }]
    return kind ? [{ id: r.id, kind, amount: fromMoney(r.amount), date: day(r.created_at) }] : []
  })

/** Two records belong to one money movement (top-up → allocation, release → withdrawal) */
function sameMove(a: ApiRecord, b: ApiRecord) {
  if (a.payment_attempt && a.payment_attempt === b.payment_attempt) return true
  return a.amount === b.amount && Math.abs(Date.parse(a.created_at) - Date.parse(b.created_at)) < 60_000
}

/**
 * Wallet transactions → the home feed. A MoMo payment into a goal is one allocation carrying the
 * payment (older ones may be top-up + allocation), and a goal withdrawal is release + withdrawal;
 * each movement shows once.
 */
export function toWalletFeed(records: ApiRecord[]): WalletEntry[] {
  const out: WalletEntry[] = []
  for (const r of records) {
    const amount = fromMoney(r.amount)
    const date = day(r.created_at)
    const pair = (kind: ApiRecordKind) => records.find((x) => x !== r && x.kind === kind && sameMove(r, x))
    switch (r.kind) {
      case 'topup':
        if (!pair('allocation')) out.push({ id: r.id, kind: 'deposit', amount, date, source: 'momo' })
        break
      case 'allocation':
        out.push({ id: r.id, kind: 'deposit', amount, date, goalId: r.goal_id ?? undefined, source: r.payment_attempt || pair('topup') ? 'momo' : 'wallet' })
        break
      case 'release': {
        // Paired with a withdrawal → shown there; on its own the money moved to Available
        if (!pair('withdrawal')) out.push({ id: r.id, kind: 'withdrawal', amount, date, goalId: r.goal_id ?? undefined, to: 'wallet' })
        break
      }
      case 'withdrawal': {
        const release = pair('release')
        out.push({ id: r.id, kind: 'withdrawal', amount, date, goalId: (r.goal_id ?? release?.goal_id) || undefined, to: 'momo', fromPocket: !release && !!pair('emergency_withdrawal') })
        break
      }
      case 'emergency_withdrawal':
        // Paired with a MoMo withdrawal → shown there; on its own the money moved to Available
        if (!pair('withdrawal')) out.push({ id: r.id, kind: 'deposit', amount, date, source: 'wallet', fromPocket: true })
        break
      case 'save_me_received':
        out.push({ id: r.id, kind: 'rescue', amount, date, goalId: r.goal_id ?? undefined })
        break
      case 'interest':
      case 'milestone_interest':
        if (amount > 0) out.push({ id: r.id, kind: 'interest', amount, date, goalId: r.goal_id ?? undefined })
        break
      case 'loan_proceeds':
        out.push({ id: r.id, kind: 'credit', amount, date, goalId: r.goal_id ?? undefined })
        break
      case 'loan_repayment':
        out.push({ id: r.id, kind: 'repayment', amount, date, goalId: r.goal_id ?? undefined })
        break
      // withdrawal_failed: the money is back in the wallet; the balance already shows it
      // safety_slice: goal → pocket, shown in the goal's activity and the pocket sheet
    }
  }
  return out
}

/* ---------- auth ---------- */

/** `onboarded`: has a goal or circle; missing on older backends */
type SessionResponse = { token: string; user_id: string; phone: string; name: string; onboarded?: boolean }

export async function signIn(phone: string, name: string): Promise<ApiUser> {
  const res = await api.post<SessionResponse>('/auth/session', { phone, name })
  const user = { user_id: res.user_id, phone: res.phone, name: res.name }
  auth.set(res.token, user)
  // A new session starts with nothing counted as fresh (another user may have signed in on this device)
  invalidate()
  forgetPinStatus()
  onboarding.setFromServer(res.onboarded)
  connectionManager.openFor()
  return user
}

/* ---------- reads ---------- */

export async function refreshGoals() {
  const rows = await list<ApiGoal>('/goals/')
  const prev = new Map(goalStore.all().map((g) => [g.id, g]))
  // A circle gives each member a goal; the app shows those under the circle, not in My goals
  goalStore.replaceAll(rows.filter((g) => g.status !== 'closed' && !g.circle_id).map((g) => toGoal(g, prev.get(g.id))))
}

/** One goal's detail and activity (used by the goal screen) */
type ApiMilestones = { months_elapsed: number; interest_paid_total: string; items: { months: number; status: string }[] }

export async function refreshGoal(id: string, { activity = true, milestones = true }: { activity?: boolean; milestones?: boolean } = {}) {
  const [g, records, ms] = await Promise.all([
    api.get<ApiGoal>(`/goals/${id}/`),
    activity ? list<ApiRecord>(`/goals/${id}/activity/`, {}, 1) : null,
    milestones ? api.get<ApiMilestones>(`/goals/${id}/milestones/`).catch(() => null) : null,
  ])
  const prev = goalStore.all().find((x) => x.id === id)
  // A circle member's goal is shown under its circle, never in My goals
  if (g.circle_id && !prev) return
  goalStore.upsert({
    ...toGoal(g, prev),
    activity: records ? toGoalActivity(records) : prev?.activity,
    milestones: ms
      ? { months: ms.months_elapsed, interest: fromMoney(ms.interest_paid_total), earned: ms.items.filter((m) => m.status === 'earned').map((m) => m.months) }
      : prev?.milestones,
  })
}

type HomeSummary = { total_savings?: string; locked?: string; available?: string }

export async function refreshWallet() {
  const [balance, records, home] = await Promise.all([
    api.get<{ balance: string }>('/wallet/'),
    list<ApiRecord>('/wallet/transactions/', { page_size: 50 }, 1),
    // /home has no response schema in the spec; read the three totals it describes if present
    api.get<HomeSummary>('/home/').catch(() => null),
  ])
  const summary =
    home && home.total_savings !== undefined
      ? { total: fromMoney(home.total_savings), locked: fromMoney(home.locked), available: fromMoney(home.available) }
      : undefined
  walletStore.replace({ balance: fromMoney(balance.balance), activity: toWalletFeed(records), summary })
}

/* Screens load through lib/sync.ts (ensure / refreshAfter), which calls these fetchers only for stale or changed data */

/* ---------- notifications ---------- */

type ApiNotification = { id: string; kind: string; title: string; body: string; data: Record<string, unknown> | null; read_at: string | null; created_at: string }

function noticeKind(k: string): Notice['kind'] {
  if (k.startsWith('saveme')) return 'saveme'
  if (k === 'partner_invited') return 'invite'
  if (k.startsWith('partner')) return 'partner'
  if (k.startsWith('circle')) return 'circle'
  if (k === 'milestone_reached' || k === 'goal_completed') return 'milestone'
  return 'money'
}

function toNotice(n: ApiNotification): Notice {
  const d = n.data ?? {}
  // Requests made of *you* (invites, Save Me asks) belong to the partner side
  const forMe = n.kind === 'partner_invited' || n.kind === 'saveme_requested'
  const link =
    n.kind === 'circle_invited'
      ? '/adawise' // circle invites are answered on the Adawise home screen
      : forMe
        ? '/adawise/requests'
        : typeof d.circle_id === 'string'
      ? `/adawise/circle/${d.circle_id}`
      : typeof d.goal_id === 'string'
        ? `/adawise/goal/${d.goal_id}`
        : undefined
  return { id: n.id, text: n.body || n.title, date: day(n.created_at), read: !!n.read_at, link, kind: noticeKind(n.kind) }
}

export async function refreshNotices() {
  const rows = await list<ApiNotification>('/notifications/', { page_size: 50 }, 1)
  noticeStore.replaceAll(rows.map(toNotice))
}

export async function markAllNoticesRead() {
  noticeStore.markAllRead()
  await api.post('/notifications/read-all/')
}

/* ---------- Save Me ---------- */

export async function refreshSaveMe() {
  const s = await api.get<{ saveme_used: number; saveme_limit: number; saveme_remaining: number }>('/saveme/status/')
  saveMeStore.replace(s.saveme_used, s.saveme_limit)
}

export type SaveMeStatus = 'pending' | 'approved' | 'declined' | 'expired' | 'cancelled' | 'completed' | 'failed'
type ApiSaveMe = { id: string; partner_name: string | null; amount: string; status: SaveMeStatus }

/** Asks for help covering a contribution. It goes to every accepted partner and the first to approve wins (one open request at a time). */
export const askPartners = (goalId: string, amount: number, message = '') =>
  api.post<ApiSaveMe>(`/goals/${goalId}/saveme/`, { amount: toMoney(amount), message })

export async function saveMeRequest(id: string) {
  const rows = await list<ApiSaveMe>('/saveme/requests/', {}, 1)
  return rows.find((r) => r.id === id)
}

export const cancelSaveMe = (id: string) => api.post<ApiSaveMe>(`/saveme/requests/${id}/cancel/`)

/* ---------- WiseBadges and profile ---------- */

type ApiBadges = {
  earned_count: number
  total: number
  interest_paid_total: string
  next_milestone: { months: number; progress_months: number; percent: number } | null
  badges: { key: string; months: number; name: string; status: 'locked' | 'earned' | string; earned_on: string | null; percent: number }[]
}

export async function refreshBadges() {
  const b = await api.get<ApiBadges>('/badges/')
  badgeStore.replace(
    b.badges.map((x) => {
      const earned = x.status === 'earned'
      const pct = earned ? 100 : Math.max(0, Math.min(100, x.percent))
      return {
        months: x.months,
        name: x.name,
        earned,
        earnedOn: x.earned_on ?? undefined,
        // Months saved towards this badge, from the API's percent (kept fractional so the bar matches it exactly)
        now: (pct / 100) * x.months,
      }
    }),
    { interestPaid: fromMoney(b.interest_paid_total) },
  )
}

type ApiProfile = { name: string; phone: string; total_saved: string; goals_count: number; circles_count: number; loan: { owed: string } }

export async function refreshProfile() {
  const p = await api.get<ApiProfile>('/profile/')
  profileStore.replace({ name: p.name, phone: p.phone, totalSaved: fromMoney(p.total_saved), goals: p.goals_count, circles: p.circles_count, loanOwed: fromMoney(p.loan?.owed) })
}

/* ---------- your preferences (/me) ---------- */

type ApiMe = { prefers_interest_free?: boolean; onboarded?: boolean }

export async function refreshPrefs() {
  const me = await api.get<ApiMe>('/me')
  prefsStore.replace({ interestFree: !!me.prefers_interest_free })
  onboarding.setFromServer(me.onboarded)
}

/** The "Interest-free savings" switch. Only affects goals created afterwards. Optimistic, rolled back if refused. */
export async function setInterestFree(on: boolean) {
  const before = prefsStore.get()
  prefsStore.replace({ interestFree: on })
  try {
    const me = await api.patch<ApiMe>('/me', { prefers_interest_free: on })
    prefsStore.replace({ interestFree: !!me.prefers_interest_free })
  } catch (e) {
    if (before) prefsStore.replace(before)
    throw e
  }
}

/** Makes a goal interest-free. One way only: the API won't turn interest back on (400 interest_cannot_be_reenabled). */
export async function makeGoalInterestFree(goalId: string) {
  const g = await api.patch<ApiGoal>(`/goals/${goalId}/`, { earns_interest: false })
  const prev = goalStore.all().find((x) => x.id === goalId)
  goalStore.upsert(toGoal(g, prev))
}

/* ---------- goals you support (you're their accountability partner) ---------- */

// The spec gives no response schema for /partnering, only that it holds the goal name, owner first
// name, progress, lock state and role (no amounts). Field names follow PartnerInviteResponse, with
// fallbacks in case the rows are shaped differently.
type ApiPartnered = {
  id?: string
  goal_id?: string
  goal_name?: string
  name?: string
  goal_icon?: string
  icon?: string
  goal_type?: ApiGoalType
  type?: ApiGoalType
  goal?: { id?: string; name?: string; icon?: string; type?: ApiGoalType }
  owner_first_name?: string
  owner_name?: string
  owner_initials?: string
  owner?: { first_name?: string; name?: string; initials?: string }
  percent_of_target?: string | number
  progress?: string | number
  lock_state?: { locked?: boolean; message?: string } | null
  locked?: boolean
  role?: string
}

export function toSupported(r: ApiPartnered): SupportedGoal | null {
  const id = r.goal_id ?? r.goal?.id ?? r.id
  const goalName = r.goal_name ?? r.goal?.name ?? r.name
  if (!id || !goalName) return null
  const owner = r.owner_first_name ?? r.owner?.first_name ?? firstName(r.owner_name ?? r.owner?.name ?? 'Saver')
  const type = r.goal_type ?? r.goal?.type ?? r.type
  const locked = r.lock_state?.locked ?? r.locked
  return {
    id,
    person: owner,
    initials: r.owner_initials ?? r.owner?.initials ?? initials(owner),
    goalName,
    icon: r.goal_icon ?? r.goal?.icon ?? r.icon ?? 'target',
    type: (type && TYPE_IN[type]) || 'flexible',
    percent: fromMoney(r.percent_of_target ?? r.progress),
    lock: locked === undefined ? undefined : { locked, message: r.lock_state?.message },
    role: r.role === 'saver' ? 'saver' : 'supporter',
    streak: r.lock_state?.message ?? '',
  }
}

export async function refreshSupporting() {
  const rows = await list<ApiPartnered>('/partnering/')
  supportStore.replaceAll(rows.flatMap((r) => toSupported(r) ?? []))
}

/* ---------- emergency pocket ---------- */

type ApiPocket = { has_pocket: boolean; balance: string; buffer: string; room: string; default_slice_percent: number; slice_percent_choices: number[] }

const toPocket = (p: ApiPocket) => ({
  hasPocket: p.has_pocket,
  balance: fromMoney(p.balance),
  buffer: fromMoney(p.buffer),
  room: fromMoney(p.room),
  defaultSlice: p.default_slice_percent,
  sliceChoices: p.slice_percent_choices,
})

/** Pocket balance and limit. Never creates a pocket on the server. */
export async function refreshPocket() {
  pocketStore.replace(toPocket(await api.get<ApiPocket>('/emergency/')))
}

/** The pocket limit (the API calls it the buffer). Lowering it below the balance takes nothing out. */
export async function setPocketBuffer(amount: number) {
  pocketStore.replace(toPocket(await api.patch<ApiPocket>('/emergency/', { buffer: toMoney(amount) })))
}

/** A goal's safety slice for future contributions; optimistic, rolled back if refused */
export async function setGoalSlice(goalId: string, pct: number) {
  const before = goalStore.all().find((g) => g.id === goalId)
  goalStore.update(goalId, (g) => ({ ...g, slicePercent: pct }))
  try {
    const g = await api.patch<ApiGoal>(`/goals/${goalId}/`, { safety_slice_percent: pct })
    goalStore.upsert(toGoal(g, goalStore.all().find((x) => x.id === goalId)))
  } catch (e) {
    if (before) goalStore.upsert(before)
    throw e
  }
}

export type PocketMove = { id: string; kind: 'slice' | 'withdrawal'; amount: number; date: string; goalId?: string }

/** Safety slices in and withdrawals out, newest first */
export async function pocketActivity(): Promise<PocketMove[]> {
  const rows = await list<ApiRecord>('/emergency/transactions/', { page_size: 20 }, 1)
  return rows.flatMap((r) =>
    r.kind === 'safety_slice' || r.kind === 'emergency_withdrawal'
      ? [{ id: r.id, kind: r.kind === 'safety_slice' ? ('slice' as const) : ('withdrawal' as const), amount: fromMoney(r.amount), date: day(r.created_at), goalId: r.goal_id ?? undefined }]
      : [],
  )
}

// Set once the pocket → wallet step went through but the MoMo step didn't, so a retry doesn't move it twice
let inWallet: number | null = null

/** Pocket → wallet (instant), then wallet → MoMo */
export async function withdrawFromPocket(amount: number, pin?: string) {
  if (inWallet !== amount) {
    await api.post('/emergency/withdraw/', { amount: toMoney(amount) }, { idempotent: true })
    inWallet = amount
  }
  try {
    await withdrawFromWallet(amount, pin, { refresh: false })
  } catch (e) {
    await refreshAfter('pocket.withdrawal').catch(() => undefined)
    if (isPinError(e)) throw e // the money waits in the wallet; the retry asks for the PIN and only does the MoMo step
    throw new ApiError(`Your ${ghs(amount)} left the pocket and is in your Adawise wallet, but sending it to MoMo didn't work. Try again to finish.`, 422, 'pocket_momo_failed')
  }
  inWallet = null
  await refreshAfter('pocket.withdrawal')
}

/* ---------- WiseCircles ---------- */

type ApiCategory = 'hostel_fund' | 'group_trip' | 'school_fees' | 'celebration' | 'business' | 'christmas'
const CATEGORY_ICON: Record<ApiCategory, string> = {
  hostel_fund: 'home',
  group_trip: 'travel',
  school_fees: 'school',
  celebration: 'party',
  business: 'business',
  christmas: 'gift',
}
/** The API only knows six categories; any other icon is sent as the closest fit */
const ICON_CATEGORY: Record<string, ApiCategory> = { home: 'hostel_fund', travel: 'group_trip', school: 'school_fees', party: 'celebration', business: 'business', gift: 'christmas' }

type ApiMember = {
  id: string
  phone: string | null
  status: 'joined' | 'invited' | 'declined' | 'accepted_pending_signup' | 'left' | 'removed'
  first_name: string
  initials: string
  is_me: boolean
  percent_of_target: string
  balance: string | null
  target: string | null
}
type ApiCircle = {
  id: string
  name: string
  category: ApiCategory
  show_amounts: boolean
  is_owner: boolean
  plan: { amount_per_period: string; frequency: Frequency; term_months: number; end_date: string; target: string }
  my_goal_id: string | null
  status?: 'active' | 'completed' | 'closed'
  members: ApiMember[]
}
type ApiCircleRow = { id: string; created_at: string }

function toCircle(c: ApiCircle, createdAt: string | undefined, prev?: Circle): Circle {
  const target = fromMoney(c.plan.target)
  return {
    id: c.id,
    name: c.name,
    icon: prev?.icon && ICON_CATEGORY[prev.icon] === c.category ? prev.icon : (CATEGORY_ICON[c.category] ?? 'group'),
    targetPerMember: target,
    months: c.plan.term_months,
    frequency: c.plan.frequency,
    // Detail has no created_at; the list row does (or work it back from the end date)
    createdAt: createdAt ? day(createdAt) : (prev?.createdAt ?? day(c.plan.end_date)),
    showAmounts: c.show_amounts,
    members: c.members
      // accepted_pending_signup: said yes by SMS link but hasn't made an account yet, so still waiting
      .filter((m) => m.status === 'joined' || m.status === 'invited' || m.status === 'accepted_pending_signup')
      .map((m) => {
        const contact = m.phone ? contactStore.find(m.phone) : undefined
        const pct = fromMoney(m.percent_of_target)
        return {
          id: m.id,
          phone: m.phone ?? undefined,
          name: m.is_me ? 'You' : contact && (m.status !== 'joined' || /^\W/.test(m.first_name)) ? firstName(contact.name) : m.first_name,
          initials: contact && m.initials === '?' ? initials(contact.name) : m.initials,
          // Amounts are hidden unless show_amounts is on; the % is always there
          saved: m.balance !== null ? fromMoney(m.balance) : Math.round((pct / 100) * target * 100) / 100,
          status: m.status === 'joined' ? 'active' : 'invited',
          you: m.is_me || undefined,
        }
      }),
    // The feed comes from /circles/{id}/activity/ (refreshCircle); keep what we had until it loads
    activity: prev?.activity ?? [],
    myGoalId: c.my_goal_id ?? undefined,
    isOwner: c.is_owner,
    completed: c.status === 'completed',
  }
}

export async function refreshCircles() {
  const rows = await list<ApiCircleRow>('/circles/')
  const prev = new Map(circleStore.all().map((c) => [c.id, c]))
  const details = await Promise.all(rows.map((r) => api.get<ApiCircle>(`/circles/${r.id}/`)))
  circleStore.replaceAll(details.map((c, i) => toCircle(c, rows[i]!.created_at, prev.get(c.id))))
}

type ApiCircleActivity = {
  id: string
  kind: 'member_joined' | 'member_saved' | 'member_left' | 'milestone'
  member_first_name: string | null
  is_me: boolean
  /** Null unless the circle shows amounts or it's yours */
  amount: string | null
  percent_of_target: string | null
  threshold_pct: number | null
  created_at: string
}

function toCircleActivity(rows: ApiCircleActivity[]): Circle['activity'] {
  return rows.map((a) => {
    const who = a.is_me ? 'You' : (a.member_first_name ?? 'Someone')
    const text =
      a.kind === 'member_joined'
        ? `${who} joined the circle`
        : a.kind === 'member_left'
          ? `${who} left the circle`
          : a.kind === 'milestone'
            ? `The circle reached ${a.threshold_pct ?? 0}% of its goal`
            : a.amount !== null
              ? `${who} saved ${ghs(fromMoney(a.amount))}`
              : `${who} saved${a.percent_of_target ? ` · now at ${Math.round(fromMoney(a.percent_of_target))}%` : ''}`
    return { id: a.id, text, date: day(a.created_at) }
  })
}

export async function refreshCircle(id: string, { feed: withFeed = true }: { feed?: boolean } = {}) {
  const prev = circleStore.all().find((x) => x.id === id)
  // Your goal in the circle says whether its money can be withdrawn yet; fetched alongside when its id is already known
  const myGoal = (goalId?: string | null) => (goalId ? api.get<ApiGoal>(`/goals/${goalId}/`).catch(() => null) : Promise.resolve(null))
  const [c, feed, early] = await Promise.all([
    api.get<ApiCircle>(`/circles/${id}/`),
    withFeed ? list<ApiCircleActivity>(`/circles/${id}/activity/`, {}, 1).catch(() => null) : null, // the circle still opens without its feed
    myGoal(prev?.myGoalId),
  ])
  const mine = early ?? (c.my_goal_id && c.my_goal_id !== prev?.myGoalId ? await myGoal(c.my_goal_id) : null)
  const circle = {
    ...toCircle(c, undefined, prev),
    myWithdraw: mine
      ? { allowed: !!mine.can_withdraw, reason: mine.lock_state?.message || (mine.can_withdraw ? 'Available to withdraw.' : 'Locked until the circle is complete.') }
      : prev?.myWithdraw,
  }
  circleStore.upsert(feed ? { ...circle, activity: toCircleActivity(feed) } : circle)
}

/** Someone picked from the user's saved contacts */
export type Person = { name: string; phone: string }
const toNamed = (people: Person[]) => people.map((p) => ({ name: p.name.trim().slice(0, 60), phone: toE164(p.phone) }))

export type NewCircleInput = { name: string; icon: string; target: number; months: number; frequency: Frequency; members: Person[]; showAmounts: boolean }

export async function createCircle(input: NewCircleInput): Promise<Circle> {
  // Catch what we can before spending an invite SMS
  const me = auth.user()?.phone
  if (me && input.members.some((m) => toE164(m.phone) === toE164(me))) throw new ApiError("You're already in the circle. Remove your own number from the invites.", 400, 'self_invite')
  if (input.members.some((m) => !isPhone(m.phone))) throw new ApiError('One of the phone numbers looks wrong. Check the invites and try again.', 400, 'bad_phone')
  const c = await api.post<ApiCircle>('/circles/', {
    name: input.name,
    category: ICON_CATEGORY[input.icon] ?? 'celebration',
    target: toMoney(input.target),
    term_months: input.months,
    frequency: input.frequency,
    members: toNamed(input.members),
    show_amounts: input.showAmounts,
  })
  if (!c || typeof c !== 'object' || !('id' in c)) throw new ApiError('Adawise sent back something unexpected. Check your circles before trying again.', 502, 'bad_response')
  const circle = { ...toCircle(c, new Date().toISOString()), icon: input.icon }
  circleStore.upsert(circle)
  markFresh('circle', { circleId: circle.id })
  onboarding.markCreated() // the backend now counts this user as onboarded; no refetch needed
  return circle
}

/** Owner only (403 otherwise): rename the circle or change whether members see amounts. Optimistic. */
export async function updateCircle(id: string, patch: { name?: string; showAmounts?: boolean }) {
  const before = circleStore.all().find((c) => c.id === id)
  if (before) {
    circleStore.upsert({
      ...before,
      ...(patch.name !== undefined && { name: patch.name.trim() }),
      ...(patch.showAmounts !== undefined && { showAmounts: patch.showAmounts }),
    })
  }
  try {
    const c = await api.patch<ApiCircle>(`/circles/${id}/`, { name: patch.name?.trim(), show_amounts: patch.showAmounts })
    circleStore.upsert(toCircle(c, undefined, circleStore.all().find((x) => x.id === id)))
  } catch (e) {
    if (before) circleStore.upsert(before)
    throw e
  }
}

/* ---------- circle invites sent to you ---------- */

type ApiCircleInvite = { id: string; circle_name: string; circle_category: string; target: string; owner_name: string; status?: string }

export async function refreshCircleInvites() {
  const rows = await list<ApiCircleInvite>('/circle-invites/', {}, 1)
  circleInviteStore.replaceAll(
    rows
      .filter((r) => !r.status || r.status === 'invited')
      .map((r) => ({
        id: r.id,
        circleName: r.circle_name,
        icon: CATEGORY_ICON[r.circle_category as ApiCategory] ?? 'group',
        target: fromMoney(r.target),
        ownerName: r.owner_name,
      })),
  )
}

/** Joins the circle; the API makes you a goal in it */
export async function acceptCircleInvite(inviteId: string): Promise<Circle> {
  const c = await api.post<ApiCircle>(`/circle-invites/${inviteId}/accept/`)
  circleInviteStore.remove(inviteId)
  const circle = toCircle(c, new Date().toISOString())
  circleStore.upsert(circle)
  return circle
}

export async function declineCircleInvite(inviteId: string) {
  await api.post(`/circle-invites/${inviteId}/decline/`)
  circleInviteStore.remove(inviteId)
}

/** Owner only: sends a fresh SMS link to someone who hasn't joined yet (throttled, and capped per day: 429 invite_limit) */
export async function resendCircleInvite(circleId: string, memberId: string) {
  await api.post(`/circles/${circleId}/members/${memberId}/resend/`)
}

export type InvitePatch = { name?: string; phone?: string }

/** Owner only, while they're still "invited". A new phone number gets a fresh SMS (counted against the daily cap), a name change sends nothing. */
export async function editCircleInvite(circleId: string, memberId: string, patch: InvitePatch) {
  await api.patch(`/circles/${circleId}/members/${memberId}/`, { name: patch.name?.trim(), phone: patch.phone ? toE164(patch.phone) : undefined })
  await refreshAfter('circle.members', { circleId })
}

/** Owner only: withdraws a pending invite (409 if they've already joined) */
export async function cancelCircleInvite(circleId: string, memberId: string) {
  await api.delete(`/circles/${circleId}/members/${memberId}/`)
  await refreshAfter('circle.members', { circleId })
}

export async function inviteToCircle(circleId: string, people: Person[]) {
  await api.post(`/circles/${circleId}/members/`, { members: toNamed(people) })
  // They're added; a failed refresh shouldn't make it look like they weren't
  await refreshAfter('circle.members', { circleId }).catch(() => undefined)
}

/** Your goal in a circle → MoMo, once it's unlocked (same lock rules as any goal) */
export async function withdrawFromCircle(circle: Circle, amount: number) {
  if (!circle.myGoalId) throw new ApiError("Your goal in this circle isn't ready yet. Try again in a moment.", 400)
  const p = await api.post<PaymentAttempt>(`/goals/${circle.myGoalId}/withdrawals/`, { amount: toMoney(amount) }, { idempotent: true })
  await waitForPaymentRT(p)
  await refreshAfter('circle.withdrawal', { circleId: circle.id })
}

/** Adding money to a circle pays into your own goal in it */
export async function contributeToCircle(circle: Circle, amount: number) {
  if (!circle.myGoalId) throw new ApiError("Your goal in this circle isn't ready yet. Try again in a moment.", 400)
  return contributeToGoal(circle.myGoalId, amount, { circleId: circle.id })
}

/* ---------- money movement (MoMo approval is simulated by the backend's provider) ---------- */

const isAttempt = (x: unknown): x is PaymentAttempt => !!x && typeof x === 'object' && 'status' in x && 'direction' in x

/** Deposit: MoMo → Adawise wallet */
export async function depositToWallet(amount: number) {
  const p = await api.post<PaymentAttempt>('/wallet/topups/', { amount: toMoney(amount) }, { idempotent: true })
  await waitForPaymentRT(p)
  await refreshAfter('wallet.deposit')
}

/** Adawise wallet → MoMo. The server checks the withdrawal PIN (when it has the PIN switched on). */
export async function withdrawFromWallet(amount: number, pin?: string, { refresh = true }: { refresh?: boolean } = {}) {
  const p = await api.post<PaymentAttempt>('/wallet/withdrawals/', { amount: toMoney(amount), ...(pin && { withdrawal_pin: pin }) }, { idempotent: true })
  await waitForPaymentRT(p)
  if (refresh) await refreshAfter('wallet.withdrawal')
}

/* ---------- "Adawise wallet" on Home: the wallet plus every unlocked goal and circle ---------- */

type Part = { goalId?: string; circleId?: string; name: string; amount: number }
// The parts already sent, so a retry after a failure only sends what's left
let available: { total: number; parts: Part[]; done: number } | null = null

/** Where the money comes from: the wallet first, then goals that reached their target, then other unlocked goals (largest first) */
async function planAvailable(amount: number): Promise<Part[]> {
  const [w, goals] = await Promise.all([api.get<{ balance: string }>('/wallet/'), list<ApiGoal>('/goals/')])
  const open = goals
    .filter((g) => g.status !== 'closed' && g.can_withdraw && fromMoney(g.balance) > 0)
    .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed') || fromMoney(b.balance) - fromMoney(a.balance))
  const sources: Part[] = [{ name: 'Adawise wallet', amount: fromMoney(w.balance) }, ...open.map((g) => ({ goalId: g.id, circleId: g.circle_id ?? undefined, name: g.name, amount: fromMoney(g.balance) }))]
  const parts: Part[] = []
  let left = Math.round(amount * 100)
  for (const s of sources) {
    const take = Math.min(left, Math.round(s.amount * 100))
    if (take > 0) parts.push({ ...s, amount: take / 100 })
    left -= take
  }
  if (left > 0) {
    const most = sources.reduce((t, s) => t + s.amount, 0)
    throw new ApiError(`You can withdraw up to ${ghs(most)} right now. Pull to refresh and try a smaller amount.`, 400, 'insufficient_available')
  }
  return parts
}

/**
 * Sends `amount` of the user's available money to MoMo: from the wallet first (with the PIN), then from
 * unlocked goals and circles. Each part is its own MoMo payout; a retry only sends the parts that are left.
 */
export async function withdrawAvailable(amount: number, pin?: string) {
  if (available?.total !== amount) available = { total: amount, parts: await planAvailable(amount), done: 0 }
  const plan = available
  try {
    for (; plan.done < plan.parts.length; plan.done++) {
      const part = plan.parts[plan.done]!
      const p = part.goalId
        ? await api.post<PaymentAttempt>(`/goals/${part.goalId}/withdrawals/`, { amount: toMoney(part.amount) }, { idempotent: true })
        : await api.post<PaymentAttempt>('/wallet/withdrawals/', { amount: toMoney(part.amount), ...(pin && { withdrawal_pin: pin }) }, { idempotent: true })
      await waitForPaymentRT(p)
    }
  } catch (e) {
    const sent = plan.parts.slice(0, plan.done).reduce((t, p) => t + p.amount, 0)
    if (!sent) available = null // nothing moved: the next try starts over
    await refreshAfter('available.withdrawal', {}, { circlesTouched: touchedCircles(plan.parts.slice(0, plan.done + 1)) }).catch(() => undefined)
    if (sent > 0 && !isPinError(e)) {
      const part = plan.parts[plan.done]!
      throw new ApiError(`${ghs(sent)} is on its way to MoMo, but the ${ghs(part.amount)} from ${part.name} didn't go through (${errorText(e)}). Try again to send the rest.`, 422, 'partial_withdrawal')
    }
    throw e
  }
  available = null
  await refreshAfter('available.withdrawal', {}, { circlesTouched: touchedCircles(plan.parts) })
}

const touchedCircles = (parts: Part[]) => [...new Set(parts.flatMap((p) => (p.circleId ? [p.circleId] : [])))]

/** Goal → MoMo (lock rules are enforced by the backend) */
export async function withdrawFromGoal(goalId: string, amount: number) {
  const p = await api.post<PaymentAttempt>(`/goals/${goalId}/withdrawals/`, { amount: toMoney(amount) }, { idempotent: true })
  await waitForPaymentRT(p)
  await refreshAfter('goal.withdrawal', { goalId })
}

type ContributionResult = { amount?: string; capped?: boolean; requested_amount?: string; payment_attempt?: PaymentAttempt }

/**
 * MoMo → goal (also used for scheduled contributions and a new goal's first deposit).
 * Locked goals and circles only take what's left to reach the target: the server caps the amount,
 * so this returns what was actually saved.
 */
export async function contributeToGoal(goalId: string, amount: number, { circleId }: { circleId?: string } = {}): Promise<number> {
  const res = await api.post<ContributionResult>(`/goals/${goalId}/contributions/`, { amount: toMoney(amount), source: 'momo' }, { idempotent: true })
  const attempt = isAttempt(res) ? res : isAttempt(res?.payment_attempt) ? res.payment_attempt : null
  if (attempt) await waitForPaymentRT(attempt)
  const taken = fromMoney(attempt?.amount ?? res?.amount) || amount
  // The server may have moved a safety slice from the goal into the pocket; only then is the pocket refetched
  const slice = (goalStore.all().find((g) => g.id === goalId)?.slicePercent ?? 0) > 0
  await (circleId ? refreshAfter('circle.contribution', { circleId }, { slice }) : refreshAfter('goal.contribution', { goalId }, { slice }))
  return res?.capped || taken < amount ? taken : amount
}

/* ---------- withdrawal PIN (set and checked by the server) ---------- */

const PIN_CODES = new Set(['invalid_withdrawal_pin', 'withdrawal_pin_locked', 'withdrawal_pin_not_set', 'withdrawal_pin_required'])
/** The withdrawal was refused because of the PIN (no money moved), so the PIN should be asked again */
export const isPinError = (e: unknown): e is ApiError => e instanceof ApiError && !!e.code && PIN_CODES.has(e.code)

const detail = (e: ApiError, key: string) => {
  const v = (e.details as Record<string, unknown> | null | undefined)?.[key]
  return typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : undefined
}
export const pinAttemptsLeft = (e: ApiError) => detail(e, 'attempts_remaining')
/** Seconds until a locked PIN can be tried again (5 minutes when the server doesn't say) */
export const pinRetryAfter = (e: ApiError) => detail(e, 'retry_after_seconds') ?? 300
export const waitText = (secs: number) => (secs >= 60 ? `${Math.ceil(secs / 60)} min` : `${Math.max(1, Math.ceil(secs))}s`)

// The spec gives no schema for the status ("has a PIN, required, locked"), so a few likely names are read
type ApiPinStatus = Record<string, unknown>
const flag = (s: ApiPinStatus, ...keys: string[]) => keys.map((k) => s[k]).find((v): v is boolean => typeof v === 'boolean')
const num = (s: ApiPinStatus, ...keys: string[]) => keys.map((k) => s[k]).find((v): v is number => typeof v === 'number')

export type PinStatus = {
  /** Undefined when the server's answer didn't say; the PIN pad then asks for it and switches to "create" if there's none */
  hasPin?: boolean
  /** Seconds until it can be tried again; 0 when it isn't locked */
  lockedFor: number
}

// Asked each time a withdraw sheet opens; the answer rarely changes, so keep it a few minutes
let pinStatusCache: { at: number; status: PinStatus } | null = null
const PIN_STATUS_MAX_AGE = 5 * 60_000
export const forgetPinStatus = () => {
  pinStatusCache = null
}

export async function withdrawPinStatus(): Promise<PinStatus> {
  if (pinStatusCache && Date.now() - pinStatusCache.at < PIN_STATUS_MAX_AGE && pinStatusCache.status.lockedFor === 0) return pinStatusCache.status
  const status = await fetchPinStatus()
  pinStatusCache = { at: Date.now(), status }
  return status
}

async function fetchPinStatus(): Promise<PinStatus> {
  const s = await api.get<ApiPinStatus>('/me/withdrawal-pin/')
  const locked = flag(s, 'locked', 'is_locked') ?? false
  const until = typeof s.locked_until === 'string' ? (Date.parse(s.locked_until) - Date.now()) / 1000 : undefined
  const lockedFor = Math.max(0, num(s, 'retry_after_seconds', 'locked_for_seconds') ?? until ?? (locked ? 300 : 0))
  return { hasPin: flag(s, 'has_pin', 'pin_set', 'is_set', 'has_withdrawal_pin', 'set'), lockedFor: locked || lockedFor > 0 ? lockedFor : 0 }
}

/** Creates the PIN (the server keeps only a hash) */
export async function createWithdrawPin(pin: string) {
  await api.post('/me/withdrawal-pin/', { pin })
  pinStatusCache = { at: Date.now(), status: { hasPin: true, lockedFor: 0 } }
}

/**
 * Checks the PIN on the server before money moves. Only wallet withdrawals take the PIN themselves;
 * goal and pocket withdrawals don't, and there's no "verify" endpoint, so this "changes" the PIN to
 * itself: the server checks current_pin, counts a wrong one and locks after too many.
 */
export async function verifyWithdrawPin(pin: string) {
  await api.post('/me/withdrawal-pin/', { current_pin: pin, pin }).catch((e) => {
    forgetPinStatus() // a wrong PIN may have locked it: ask the server next time
    throw e
  })
}

/* ---------- goals ---------- */

export type NewGoalInput = {
  name: string
  icon: string
  type: GoalType
  target: number
  endDate?: string
  /** Leave out to follow the profile's interest-free preference */
  earnsInterest?: boolean
  /** Safety slice percent; leave out for the server default */
  slicePercent?: number
  plan: { frequency: Frequency; months: number; amount: number; autoSave: boolean; reminders: boolean; startDate: string }
}

export async function createGoal(input: NewGoalInput): Promise<Goal> {
  const g = await api.post<ApiGoal>('/goals/', {
    name: input.name,
    icon: input.icon,
    type: TYPE_OUT[input.type],
    target: toMoney(input.target),
    end_date: input.endDate ?? null,
    ...(input.earnsInterest !== undefined && { earns_interest: input.earnsInterest }),
    ...(input.slicePercent !== undefined && { safety_slice_percent: input.slicePercent }),
    schedule: {
      amount_per_period: toMoney(input.plan.amount),
      frequency: input.plan.frequency,
      term_months: input.plan.months,
      start_date: input.plan.startDate,
      auto_save_enabled: input.plan.autoSave,
      reminders_enabled: input.plan.reminders,
    },
  })
  const goal = { ...toGoal(g), activity: [] }
  goalStore.upsert(goal)
  onboarding.markCreated() // the backend now counts this user as onboarded; no refetch needed
  return goal
}

/** Invites someone to a goal as a saver ("save with me") or a supporter ("cheer me on") */
export async function invitePartner(goalId: string, person: Person, role: 'saver' | 'supporter', relationship?: Relationship) {
  const [p] = toNamed([person])
  await api.post(`/goals/${goalId}/partners/`, { ...p, role, ...(relationship && { relationship }) })
}

/** Auto-save / reminders toggles; optimistic, rolled back if the API refuses */
export async function updateGoalSettings(goalId: string, patch: { autoSave?: boolean; reminders?: boolean }) {
  const before = goalStore.all().find((g) => g.id === goalId)
  goalStore.update(goalId, (g) => (g.plan ? { ...g, plan: { ...g.plan, ...patch } } : g))
  try {
    await api.patch(`/goals/${goalId}/settings/`, { auto_save_enabled: patch.autoSave, reminders_enabled: patch.reminders })
  } catch (e) {
    if (before) goalStore.upsert(before)
    throw e
  }
}

function friendlyBase(e: ApiError) {
  if (e.code === 'invite_limit' || e.status === 429) return "You've reached today's invite limit, or invited this person a moment ago. Wait a little or try again tomorrow."
  if (e.code === 'insufficient_emergency_balance') return "Your emergency pocket doesn't have that much. Pull to refresh and try a smaller amount."
  if (e.code === 'invalid_buffer') return 'Pick a pocket limit between GHS 10 and GHS 10,000.'
  if (e.code === 'invalid_relationship') return "That relationship isn't one Adawise knows. Pick one of the options shown."
  if (e.code === 'withdrawal_pin_locked') return `Too many wrong PINs. Withdrawals are paused for ${waitText(pinRetryAfter(e))}.`
  if (e.code === 'invalid_withdrawal_pin') {
    const left = pinAttemptsLeft(e)
    return left === undefined ? 'Incorrect withdrawal PIN.' : `Incorrect PIN. ${left} ${left === 1 ? 'try' : 'tries'} left`
  }
  if (e.code === 'withdrawal_pin_not_set') return 'Create a withdrawal PIN first.'
  if (e.code === 'withdrawal_pin_required') return 'Enter your withdrawal PIN to continue.'
  if (e.code === 'invalid_pin_format') return 'Your withdrawal PIN must be 4 digits.'
  if (e.code === 'invalid_safety_slice_percent') return "That safety slice isn't available. Pick one of the options shown."
  if (e.code === 'interest_cannot_be_reenabled') return "Interest can't be turned back on for this goal."
  if (e.code === 'partner_opted_out') return 'One of the people you invited has opted out of SMS invites from Adawise. Remove them or use a different number.'
  if (e.status === 401) return 'Your session has ended. Please sign in again.'
  if (e.status === 403) return "You don't have permission to do that."
  if (e.status >= 500) return 'Adawise is having trouble right now. Please try again in a moment.'
  return e.message
}

/** What to tell the user: special codes and statuses get plain-language messages, the rest use the server's own text */
export function errorText(e: unknown) {
  if (e instanceof ApiError) {
    const base = friendlyBase(e)
    // Always include the server's own reason from `details` when it adds something
    const reason = firstDetail(e.details)
    return reason && !base.toLowerCase().includes(reason.toLowerCase()) ? `${base} (${reason})` : base
  }
  return e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.'
}

/* ---------- closing, leaving, removing ---------- */

/** Closes a goal for good. The API needs its balance at zero first. */
export async function closeGoal(goalId: string) {
  await api.post(`/goals/${goalId}/close/`)
  goalStore.remove(goalId)
  invalidate('goalDetail', { goalId })
}

/** Sends what's left in the goal to MoMo, then closes it */
export async function withdrawAllAndClose(goal: Goal) {
  if (goal.saved > 0) await withdrawFromGoal(goal.id, goal.saved)
  await closeGoal(goal.id)
}

/** Leaves a circle (not its owner). Your goal in it becomes a personal goal, money and all. */
export async function leaveCircle(circleId: string) {
  await api.post(`/circles/${circleId}/leave/`)
  circleStore.remove(circleId)
  await refreshAfter('circle.leave')
}

/** Owner only, while they're still "invited"; same rules as editing a circle invite (a new number gets a fresh SMS) */
export async function editPartnerInvite(goalId: string, partnerId: string, patch: InvitePatch & { role?: 'saver' | 'supporter'; relationship?: Relationship | '' }) {
  await api.patch(`/goals/${goalId}/partners/${partnerId}/`, {
    name: patch.name?.trim(),
    phone: patch.phone ? toE164(patch.phone) : undefined,
    role: patch.role,
    relationship: patch.relationship, // "" clears it
  })
  await refreshAfter('goal.partners', { goalId })
}

/** Sends a fresh SMS link to a partner who hasn't answered yet (throttled, and capped per day: 429 invite_limit) */
export async function resendPartnerInvite(goalId: string, partnerId: string) {
  await api.post(`/goals/${goalId}/partners/${partnerId}/resend/`)
}

export async function removePartner(goalId: string, partnerId: string) {
  await api.delete(`/goals/${goalId}/partners/${partnerId}/`)
  await refreshAfter('goal.partners', { goalId })
}

/* ---------- registered with lib/sync.ts: what each resource fetches ---------- */

registerFetchers({
  goals: () => refreshGoals(),
  wallet: () => refreshWallet(),
  circles: () => refreshCircles(),
  circleInvites: () => refreshCircleInvites(),
  notices: () => refreshNotices(),
  saveme: () => refreshSaveMe(),
  badges: () => refreshBadges(),
  profile: () => refreshProfile(),
  me: () => refreshPrefs(),
  pocket: () => refreshPocket(),
  supporting: () => refreshSupporting(),
  goalDetail: ({ goalId }) => refreshGoal(goalId!),
  goal: ({ goalId }) => refreshGoal(goalId!, { milestones: false }),
  goalInfo: ({ goalId }) => refreshGoal(goalId!, { activity: false, milestones: false }),
  circle: ({ circleId }) => refreshCircle(circleId!),
  circleInfo: ({ circleId }) => refreshCircle(circleId!, { feed: false }),
})
