import { ensureOrThrow, type Resource } from '../lib/sync'
import { useEffect, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react'
import { MIN_FIRST_DEPOSIT, onboarding } from '../lib/onboarding'
import { useNavigate } from 'react-router-dom'
import { useToast } from '../components/ui'
import {
  BadgeIcon,
  BellIcon,
  CashOutIcon,
  ChevronRight,
  ClockIcon,
  DropletIcon,
  EyeIcon,
  EyeOffIcon,
  FlagIcon,
  LifebuoyIcon,
  LockIcon,
  UsersIcon,
  WalletIcon,
} from '../components/icons'
import {
  SHOW_PARTNER_SIDE,

  GOAL_TYPE_LABEL,
  circleProgress,
  ghs,
  goalPct,
  shortDate,
  totals,
  type Circle,
  type Goal,
  type SupportedGoal,
  SHOW_EMERGENCY,
} from '../lib/demoData'
import { usePocket } from '../lib/emergency'
import { useThemeColor } from '../lib/useThemeColor'
import { Glyph } from '../components/goalIcons'
import { CircleInvites } from '../components/circleInvites'
import { MoneySheet, Progress, Radio, Sheet, PrimaryButton } from '../components/ada'
import { AdaTabBar, TAB_BAR_SPACE } from './AdaTabs'
import { contributeToGoal, errorText, withdrawAvailable, withdrawFromPocket } from '../lib/adawise'
import { useBadges, useCircles, useGoals, useRequests, useSaveMe, useUnreadCount, useWallet } from "../lib/goalStore"

const ADA_DARK = '#00547B'

type Icon = ComponentType<{ size?: number; style?: CSSProperties }>
/** Max items per list on the Adawise home; the arrows open the full lists */
/** The swipeable highlight cards (Save Me left, fixed deposits, WiseBadges, circles) */
const SHOW_HIGHLIGHTS = false

/** What the home screen reads: totals and next contributions (goals, wallet), circle invites, the bell, the pocket for withdraw */
const HOME_DATA: Resource[] = [
  'goals',
  'wallet',
  'circleInvites',
  'notices',
  ...(SHOW_EMERGENCY ? (['pocket'] as const) : []),
  ...(SHOW_HIGHLIGHTS ? (['saveme', 'badges', 'circles'] as const) : []),
]

/** Adawise home tab: wallet card (Save / Withdraw) → quick actions → next contributions */
export function Adawise() {
  useThemeColor(ADA_DARK)
  const navigate = useNavigate()
  const [toast, toastNode] = useToast()
  const [hidden, setHidden] = useState(true) // amounts start hidden; the eye shows them
  const goals = useGoals()
  const circles = useCircles()
  const saveMe = useSaveMe()
  const badges = useBadges()
  const unread = useUnreadCount()
  const pending = useRequests().filter((r) => r.status === 'pending')
  const pendingInvites = pending.filter((r) => r.kind === 'invite').length
  const pendingSaveMe = pending.filter((r) => r.kind === 'saveme').length
  const wallet = useWallet()
  const pocket = usePocket()
  // The pocket is its own account on the server: it isn't part of the wallet balance
  const pocketHeld = SHOW_EMERGENCY ? pocket.balance : 0
  const [paying, setPaying] = useState<Goal | null>(null)
  const [withdrawing, setWithdrawing] = useState(false)
  const [source, setSource] = useState<WithdrawSource | null>(null)
  const computed = totals(goals)
  // The API's home totals (wallet included) win; until they load, work them out from the goals + wallet
  const total = wallet.summary?.total ?? computed.total + wallet.balance
  const locked = wallet.summary?.locked ?? computed.locked
  const available = wallet.summary?.available ?? computed.available + wallet.balance
  const canWithdraw = available > 0 || pocketHeld > 0
  const money = (n: number) => (hidden ? 'GHS ****' : ghs(n))
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    // Only what this screen shows, and only if stale: cached data is on screen meanwhile
    ensureOrThrow(HOME_DATA)
      .catch((e: unknown) => toast(errorText(e)))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={`font-ada home-adawise ada-home-container min-h-full bg-[#f4f6f7] ${TAB_BAR_SPACE}`}>
      {/* ---- Section 1: header + wallet card ---- */}
      <section className="ada-s1">
        {/* Dark header: 156px bottom padding leaves room for the wallet card to overlap the navy curve */}
        <div
          className="ada-card-gradient ada-home-hdr app-topbar pt-[calc(env(safe-area-inset-top)+20px)]"
          style={{ '--tp': '20px' } as CSSProperties}
        >
          <div className="flex w-full items-center justify-between">
            <span className="grid place-items-center">
              <img src="/brand/adawise-logo.png" alt="Adawise" width={29} height={29} className="size-[29px] object-contain brightness-0 invert" />
            </span>
            <h1 className="ada-home-title font-bold tracking-[0.02em] text-white">Adawise</h1>
            <button
              type="button"
              aria-label={`Notifications, ${unread} new`}
              onClick={() => navigate('/adawise/notifications')}
              className="ada-bell-btn relative grid size-11 place-items-center text-white active:opacity-60"
            >
              <BellIcon size={24} />
              {unread > 0 && (
                <span className="absolute right-[4px] top-[4px] grid h-[19px] min-w-[19px] place-items-center rounded-full bg-yellow px-1 text-[11px] font-bold text-navy">
                  {unread}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Wallet card: negative top margin pulls it up to overlap the navy curve */}
        <div className="ada-wallet-card relative flex flex-col bg-white shadow-[0_6px_20px_rgba(8,36,38,0.14)]">
          {/* "My savings" tag */}
          <span className="ada-wallet-tag absolute left-0 top-0 flex items-center gap-1 rounded-br-[9px] rounded-tl-[inherit] bg-yellow px-[10px] py-[4px] font-semibold text-navy">
            <WalletIcon size={12} /> My savings
          </span>
          {/* Eye toggle */}
          <button
            type="button"
            aria-label={hidden ? 'Show amounts' : 'Hide amounts'}
            onClick={() => setHidden((h) => !h)}
            className="absolute right-[14px] top-[10px] text-ada-dark active:opacity-60"
          >
            {hidden ? <EyeIcon size={30} /> : <EyeOffIcon size={30} />}
          </button>

          {/* Balance */}
          <div className="ada-balance-wrap flex flex-col items-center px-[18px]">
            <p className="ada-total-lbl text-muted">Total savings</p>
            <p className="ada-balance-amt font-medium text-ada-dark">
              {money(total)}
            </p>
          </div>

          {/* Locked / Available */}
          <div className="grid grid-cols-2 pb-[14px]">
            <div className="text-center">
              <p className="ada-stat-lbl text-muted">Locked</p>
              <p className="ada-stat-val font-bold text-ada-dark">{money(locked)}</p>
            </div>
            <div className="border-l border-[#e6e6e6] text-center">
              <p className="ada-stat-lbl text-muted">Available</p>
              <p className="ada-stat-val font-bold text-ada-dark">{money(available)}</p>
            </div>
          </div>

          {/* Withdraw */}
          <div className="border-t border-[#e6e6e6]">
            <button
              type="button"
              disabled={!canWithdraw}
              onClick={() => setWithdrawing(true)}
              className="ada-action-btn flex w-full items-center justify-center gap-[8px] text-ada active:bg-[#f7f9f9] disabled:text-[#a3adae] disabled:active:bg-transparent"
            >
              <CashOutIcon size={17} />
              <span className="ada-action-span font-semibold">Withdraw</span>
            </button>
          </div>
        </div>
      </section>

      {/* ---- Invited supporters who skipped getting started: nudge them to start their own goal ---- */}
      {!onboarding.isDone() && (
        <section className="px-4 pt-4">
          <button
            type="button"
            onClick={() => navigate('/adawise/start')}
            className="ada-card-gradient flex w-full items-center gap-3 rounded-[16px] px-4 py-4 text-left text-white active:brightness-110"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-bold">Start your own goal</span>
              <span className="block text-[13px] text-white/75">Set one up in under a minute, from {ghs(MIN_FIRST_DEPOSIT, 0)}</span>
            </span>
            <ChevronRight size={18} className="shrink-0" />
          </button>
        </section>
      )}

      {/* ---- Section 2: Quick actions ---- */}
      <section className="ada-s2">
        <h2 className="ada-quick-h2 font-medium text-ink">Quick actions</h2>
        <div className="ada-qtile-grid grid grid-cols-2 px-[18px]">
          <QuickTile icon={FlagIcon} title="Create goal" subtitle="Save on your own" tileColor="#00547b" onClick={() => navigate('/adawise/new-goal')} />
          <QuickTile icon={UsersIcon} title="Create circle" subtitle="Save with others" tileColor="#003a5c" onClick={() => navigate('/adawise/new-circle')} />
        </div>
      </section>

      {/* ---- Circle invites waiting for an answer ---- */}
      <CircleInvites />

      {/* ---- Requests for you (invites + Save Me asks from people you support) ---- */}
      {SHOW_PARTNER_SIDE && (
        <section className="px-4 pt-3">
          <button
            type="button"
            onClick={() => navigate('/adawise/requests')}
            className={`flex w-full items-center justify-between gap-3 rounded-[16px] px-4 py-[14px] text-left shadow-[0_2px_12px_rgba(0,0,0,0.06)] ${pending.length ? 'bg-white ring-2 ring-ada/40' : 'bg-white'}`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="text-ada-dark">
                <UsersIcon size={22} />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-ada-dark">Requests for you</span>
                <span className="block text-[12.5px] leading-snug text-muted">
                  {pending.length
                    ? [
                        pendingSaveMe && `${pendingSaveMe} Save Me request${pendingSaveMe > 1 ? 's' : ''}`,
                        pendingInvites && `${pendingInvites} invite${pendingInvites > 1 ? 's' : ''}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'All caught up'}
                </span>
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {pending.length > 0 && <span className="rounded-full bg-ada-soft px-2 py-[2px] text-[12px] font-semibold text-ada-dark">{pending.length} new</span>}
              <span className="text-dot">
                <ChevronRight size={18} />
              </span>
            </span>
          </button>
        </section>
      )}

      {/* ---- Highlights (swipe) — hidden; set SHOW_HIGHLIGHTS to true to restore ---- */}
      {SHOW_HIGHLIGHTS && (
        <section className="mt-5 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          <Highlight
            icon={LifebuoyIcon}
            image="save-me"
            label="Save Me left"
            value={`${saveMe.left} of ${saveMe.allowed}`}
            note="Resets 1 Jan"
            tone="from-[#003a5c] to-[#00547b]"
          />
          <Highlight icon={BadgeIcon} image="badges" label="WiseBadges" value={`${badges.filter((b) => b.earned).length} of ${badges.length}`} note="3, 6, 9 & 12-month milestones" tone="from-[#003a5c] to-[#0a6a96]" onClick={() => navigate('/adawise/badges')} />
          <Highlight icon={UsersIcon} image="circles" label="Active circles" value={String(circles.length)} note="Growing" tone="from-[#003a5c] to-[#005f8a]" />
        </section>
      )}

      {/* ---- Section 3: Next contributions — 1 always, 2 at ≥800px, 3 at ≥900px ---- */}
      <section className="ada-s3">
        {(() => {
          const sorted = sortByPriority(upcoming(goals))
          const topGoal = sorted[0]
          const secondGoal = sorted[1]
          const thirdGoal = sorted[2]
          // First load with nothing cached yet: hold the space with a skeleton
          if (!topGoal) return loading ? <NextContributionsSkeleton /> : null
          return (
            <>
              <div className="ada-next-head flex items-center justify-between">
                <h2 className="ada-next-h2 font-medium text-ink">Next contributions</h2>
                <button
                  type="button"
                  onClick={() => navigate('/adawise/contributions')}
                  aria-label="View more contributions"
                  className="flex items-center gap-[3px] py-[13px] pl-3 pr-1 text-muted active:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ada"
                >
                  <span className="ada-view-more">View more</span>
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="ada-contrib-wrap mx-[18px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
                <ContributionRow
                  goal={topGoal}
                  money={money}
                  onOpen={() => navigate(`/adawise/goal/${topGoal.id}`)}
                  onPay={() => setPaying(topGoal)}
                />
              </div>
              {secondGoal && (
                <div className="ada-contrib-second ada-contrib-wrap mx-[18px] mt-[10px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
                  <ContributionRow
                    goal={secondGoal}
                    money={money}
                    onOpen={() => navigate(`/adawise/goal/${secondGoal.id}`)}
                    onPay={() => setPaying(secondGoal)}
                  />
                </div>
              )}
              {thirdGoal && (
                <div className="ada-contrib-third ada-contrib-wrap mx-[18px] mt-[10px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
                  <ContributionRow
                    goal={thirdGoal}
                    money={money}
                    onOpen={() => navigate(`/adawise/goal/${thirdGoal.id}`)}
                    onPay={() => setPaying(thirdGoal)}
                  />
                </div>
              )}
            </>
          )
        })()}
      </section>

      <AdaTabBar />

      {/* Pay a scheduled contribution right here: straight to payment approval */}
      <MoneySheet
        open={paying !== null}
        mode="deposit"
        title="Confirm payment"
        to={paying?.name ?? ''}
        // Never more than the goal still needs (the server would only take that much anyway)
        fixedAmount={paying?.nextContribution ? Math.min(paying.nextContribution.amount, paying.remaining ?? Infinity) || undefined : undefined}
        run={(amt) => contributeToGoal(paying!.id, amt)}
        onClose={() => setPaying(null)}
        onDone={(amt) => {
          toast(`${ghs(amt)} saved to ${paying?.name}`)
          setPaying(null)
        }}
      />
      {/* Withdraw: pick where the money comes from, then the usual withdraw flow */}
      <WithdrawSourceSheet
        open={withdrawing}
        walletBalance={available}
        pocketBalance={pocketHeld}
        onClose={() => setWithdrawing(false)}
        onPick={(src) => {
          setWithdrawing(false)
          setSource(src)
        }}
      />
      <MoneySheet
        open={source !== null}
        mode="withdraw"
        title="Withdraw"
        to={source?.kind === 'pocket' ? 'Emergency pocket' : 'Wallet'}
        max={source?.amount}
        run={(amt, pin) => (source?.kind === 'pocket' ? withdrawFromPocket(amt, pin) : withdrawAvailable(amt, pin))}
        onClose={() => setSource(null)}
        onDone={(amt) => {
          toast(`${ghs(amt)} sent to your MoMo wallet`)
          setSource(null)
        }}
      />
      {toastNode}
    </div>
  )
}

/* ---------- pieces ---------- */

function QuickTile({ icon: I, title, subtitle, tileColor, onClick }: { icon: Icon; title: string; subtitle: string; tileColor: string; onClick: () => void }) {
  return (
    <div className="ada-qtile relative pt-[12px]">
      {/* White strip behind tile: inset and height controlled via CSS */}
      <div
        aria-hidden
        className="ada-qtile-strip pointer-events-none absolute top-0 border-[0.5px] border-[#dde1e3] bg-white"
      />
      <button
        type="button"
        onClick={onClick}
        className="ada-qtile-btn relative z-10 flex h-full w-full flex-col text-left transition active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/60"
        style={{ backgroundColor: tileColor }}
      >
        {/* Badge centred in flex:1 wrapper */}
        <span className="flex flex-1 items-center justify-center">
          <span
            className="ada-qtile-badge grid place-items-center rounded-full"
            style={{ background: 'rgba(255,255,255,0.20)', color: 'white' }}
          >
            <I size={49} />
          </span>
        </span>
        <div className="text-center">
          <p className="ada-qtile-title font-medium text-white">{title}</p>
          <p className="ada-qtile-sub text-white/85">{subtitle}</p>
        </div>
      </button>
    </div>
  )
}

/**
 * Swipeable stat card. Drop a photo at /public/adawise/highlights/<image>.jpg and it
 * shows behind a dark overlay (like the Adawise app); until then the gradient is used.
 */
function Highlight({
  icon: I,
  image,
  label,
  value,
  note,
  tone,
  onClick,
}: {
  icon: Icon
  image: string
  label: string
  value: string
  note: string
  tone: string
  onClick?: () => void
}) {
  const [photo, setPhoto] = useState(false)
  const Box = onClick ? 'button' : 'div'
  return (
    <Box
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={`relative w-[62%] shrink-0 snap-start narrow:w-[80%] overflow-hidden rounded-[18px] bg-gradient-to-br ${tone} p-4 text-left text-white ${onClick ? 'active:scale-[0.98]' : ''}`}
    >
      <img
        src={`/adawise/highlights/${image}.jpg`}
        alt=""
        onLoad={() => setPhoto(true)}
        className={`absolute inset-0 h-full w-full object-cover ${photo ? '' : 'hidden'}`}
      />
      {photo ? (
        <span className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/35 to-black/10" />
      ) : (
        <span className="absolute -right-3 -top-3 opacity-15">
          <I size={86} />
        </span>
      )}
      <p className="relative text-[14px] font-semibold text-white/90 [text-shadow:0_1px_4px_rgba(0,0,0,0.4)]">{label}</p>
      <p className="relative mt-1 whitespace-nowrap text-[clamp(22px,7.4vw,28px)] font-bold leading-tight [text-shadow:0_1px_6px_rgba(0,0,0,0.4)]">{value}</p>
      <p className="relative mt-1 text-[13px] text-white/85">{note}</p>
    </Box>
  )
}


function Avatar({ initials, ring }: { initials: string; ring?: boolean }) {
  return (
    <span
      className={`grid size-[30px] shrink-0 place-items-center rounded-full bg-ada-soft text-[10.5px] font-bold tracking-normal text-ada-dark ${ring ? 'ring-2 ring-white' : ''}`}
    >
      {initials}
    </span>
  )
}

const TYPE_ICON: Record<Goal['type'], Icon> = {
  'goal-locked': LockIcon,
  'time-locked': ClockIcon,
  flexible: DropletIcon,
}

/** "Supported by Esi & Yaw", "Invites sent to Kofi & Esi"… */
function partnerSummary(ps: NonNullable<Goal['partners']>) {
  const names = ps.map((p) => p.name).join(' & ')
  if (ps.every((p) => p.status === 'invited')) return `${ps.length > 1 ? 'Invites' : 'Invite'} sent to ${names}`
  return `Supported by ${names}`
}

export function GoalCard({ goal: g, money, onClick }: { goal: Goal; money: (n: number) => string; onClick: () => void }) {
  const I = TYPE_ICON[g.type]
  const pct = goalPct(g)
  const unlock: ReactNode =
    g.type === 'goal-locked'
      ? `Unlocks at ${ghs(g.target, 0)}`
      : g.type === 'time-locked'
        ? `Unlocks ${shortDate(g.unlockDate!)}`
        : 'Withdraw anytime'

  return (
    <button type="button" onClick={onClick} className="rounded-[16px] bg-white p-4 text-left shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[16px] font-bold text-ada-dark">
          <I size={20} /> {g.name}
        </span>
        <span className="rounded-full bg-[#eef2f4] px-2 py-[2px] text-[12px] font-semibold text-muted">{GOAL_TYPE_LABEL[g.type]}</span>
      </div>
      <Progress value={pct} />
      <div className="flex items-center justify-between text-[13px] text-muted">
        <span>
          <span className="font-semibold text-ink">{money(g.saved)}</span> / {ghs(g.target, 0)}
        </span>
        <span className="font-semibold text-ada-dark">{pct}%</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-[6px] text-[12.5px] text-muted">
        <span className="whitespace-nowrap">{unlock}</span>
        {g.partners?.length ? (
          <span className="flex min-w-0 max-w-full items-center gap-[6px]">
            <span className="flex shrink-0 -space-x-[5px]">
              {g.partners.map((p) => (
                <Avatar key={p.name} initials={p.initials} ring />
              ))}
            </span>
            <span className="truncate">{partnerSummary(g.partners)}</span>
          </span>
        ) : null}
      </div>
    </button>
  )
}

/** Placeholder for the Next contributions section while goals load */
function NextContributionsSkeleton() {
  const bar = 'animate-pulse rounded-full bg-[#e6eaec]'
  const row = (extra = '') => (
    <div className={`ada-contrib-wrap mx-[18px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)] ${extra}`}>
      <div className="ada-contrib-row flex items-center gap-3">
        <span className="ada-contrib-icon shrink-0 animate-pulse bg-[#e6eaec]" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className={`${bar} h-[12px] w-[55%]`} />
          <div className={`${bar} h-[10px] w-[35%]`} />
        </div>
        <div className={`${bar} h-[12px] w-[56px] shrink-0`} />
        <div className="h-[38px] w-[58px] shrink-0 animate-pulse rounded-full bg-[#e6eaec]" />
      </div>
    </div>
  )
  return (
    <div aria-busy="true" aria-label="Loading next contributions">
      <div className="ada-next-head flex items-center justify-between">
        <div className={`${bar} my-[13px] h-[14px] w-[150px]`} />
        <div className={`${bar} h-[12px] w-[70px]`} />
      </div>
      {row()}
      {row('ada-contrib-second mt-[10px]')}
      {row('ada-contrib-third mt-[10px]')}
    </div>
  )
}

/** Goals with a next contribution due */
export const upcoming = (goals: Goal[]) =>
  goals.filter((g) => g.nextContribution && !g.completed)

/** Overdue oldest first, then soonest due date, then largest amount */
export const sortByPriority = (goals: Goal[]) => {
  const today = new Date().toISOString().slice(0, 10)
  return [...goals].sort((a, b) => {
    const aOver = a.nextContribution!.due < today
    const bOver = b.nextContribution!.due < today
    if (aOver !== bOver) return aOver ? -1 : 1
    const dueDiff = a.nextContribution!.due.localeCompare(b.nextContribution!.due)
    if (dueDiff !== 0) return dueDiff
    return b.nextContribution!.amount - a.nextContribution!.amount
  })
}

export function ContributionRow({ goal: g, money, onPay, onOpen }: { goal: Goal; money: (n: number) => string; onPay: () => void; onOpen?: () => void }) {
  return (
    <div className="ada-contrib-row flex items-center gap-3">
      {/* Tapping the row opens the goal; Pay stays a separate button */}
      <button type="button" onClick={onOpen} disabled={!onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-70">
        <span className="ada-contrib-icon shrink-0 grid place-items-center bg-surface text-ink">
          <Glyph name={g.icon} size={23} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ada-contrib-name truncate font-bold text-ada-dark">{g.name}</p>
          <p className="ada-contrib-date truncate text-muted">Due {shortDate(g.nextContribution!.due)}</p>
        </div>
        <p className="ada-contrib-amt shrink-0 font-bold text-ink">{money(g.nextContribution!.amount)}</p>
      </button>
      <button
        type="button"
        onClick={onPay}
        className="ada-pay-btn shrink-0 rounded-full bg-ada font-bold text-white active:brightness-110"
      >
        Pay
      </button>
    </div>
  )
}

export function CircleCard({ circle: c, onClick }: { circle: Circle; onClick: () => void }) {
  const pct = circleProgress(c)
  return (
    <button type="button" onClick={onClick} className="rounded-[16px] bg-white p-4 text-left shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
      <div className="flex items-center justify-between">
        <span className="text-[16px] font-bold text-ada-dark">
          <span className="inline-flex items-center gap-2">
            <Glyph name={c.icon} size={18} className="text-ada" />
            {c.name}
          </span>
        </span>
        <span className="text-[13px] text-muted">{c.members.length} members</span>
      </div>
      <Progress value={pct} />
      <div className="flex items-center justify-between">
        <div className="flex -space-x-[6px]">
          {c.members.slice(0, 4).map((m) => (
            <Avatar key={m.name} initials={m.initials} ring />
          ))}
          {c.members.length > 4 && (
            <span className="grid size-[30px] place-items-center rounded-full bg-[#e9e9e9] text-[11px] font-bold text-muted ring-2 ring-white">
              +{c.members.length - 4}
            </span>
          )}
        </div>
        <span className="text-[13px] text-muted">Group progress {pct}%</span>
      </div>
    </button>
  )
}

/** Someone else's goal you're a partner on: progress only, never amounts (onCheer: demo partner side only) */
export function SupportedCard({ goal: s, onCheer }: { goal: SupportedGoal; onCheer?: () => void }) {
  const pct = Math.min(100, Math.round(s.percent ?? (s.target ? ((s.saved ?? 0) / s.target) * 100 : 0)))
  return (
    <div className="rounded-[16px] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
      <div className="flex items-center gap-3">
        <Avatar initials={s.initials} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug text-ada-dark">
            {s.person} · {s.goalName}
          </p>
          {s.streak && <p className="truncate text-[12.5px] text-muted">{s.streak}</p>}
        </div>
        {onCheer && (
          <button type="button" onClick={onCheer} className="h-[32px] shrink-0 rounded-full border-2 border-ada px-3 text-[13px] narrow:px-2 font-semibold text-ada active:bg-ada-soft">
            Cheer
          </button>
        )}
      </div>
      <Progress value={pct} />
      <div className="flex justify-between text-[12.5px] text-muted">
        <span>{GOAL_TYPE_LABEL[s.type]} · You support</span>
        <span className="font-semibold text-ada-dark">{pct}%</span>
      </div>
    </div>
  )
}

/* ---------- withdraw ---------- */

type WithdrawSource = { kind: 'wallet' | 'pocket'; amount: number }

/** Where to withdraw from: the Adawise wallet (wallet + unlocked goals and circles, the card's Available) or the emergency pocket */
function WithdrawSourceSheet({
  open,
  walletBalance,
  pocketBalance,
  onClose,
  onPick,
}: {
  open: boolean
  walletBalance: number
  pocketBalance: number
  onClose: () => void
  onPick: (s: WithdrawSource) => void
}) {
  const [picked, setPicked] = useState<string>('')
  const options: { id: string; title: string; sub: string; amount: number; src: WithdrawSource }[] = [
    ...(walletBalance > 0 ? [{ id: 'wallet', title: 'Adawise wallet', sub: 'Wallet, unlocked goals & circles', amount: walletBalance, src: { kind: 'wallet', amount: walletBalance } as const }] : []),
    ...(pocketBalance > 0 ? [{ id: 'pocket', title: 'Emergency pocket', sub: 'From your safety slices', amount: pocketBalance, src: { kind: 'pocket', amount: pocketBalance } as const }] : []),
  ]
  const choice = options.find((o) => o.id === picked)

  return (
    <Sheet
      open={open}
      onClose={() => {
        setPicked('')
        onClose()
      }}
      label="Withdraw"
    >
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">Withdraw to MoMo</h2>
      <p className="mt-1 text-[14px] text-muted">Choose where the money comes from.</p>

      {options.length ? (
        <div className="mt-4 divide-y divide-[#eef0f1] overflow-hidden rounded-[16px] border border-[#e6ebec]">
          {options.map((o) => (
            <button key={o.id} type="button" onClick={() => setPicked(o.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#f7f9f9]">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ada-dark">{o.title}</span>
                <span className="block truncate text-[12.5px] text-muted">{o.sub}</span>
              </span>
              <span className="shrink-0 text-[14.5px] font-bold text-ink">{ghs(o.amount)}</span>
              <Radio on={picked === o.id} />
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-6 rounded-[16px] bg-[#f4f6f7] px-4 py-6 text-center text-[14px] text-muted">Nothing is unlocked to withdraw right now.</p>
      )}
      <p className="mt-3 text-[12.5px] text-muted">Taken from your wallet first, then from goals and circles that are unlocked. Locked money stays put.</p>

      <div className="mt-5">
        <PrimaryButton
          disabled={!choice}
          onClick={() => {
            if (!choice) return
            setPicked('')
            onPick(choice.src)
          }}
        >
          Continue
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

