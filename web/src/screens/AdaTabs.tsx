// Adawise bottom tabs (Home, Goals, Circles, Profile) and the Goals, Circles and Profile tab screens.
import { ensure, type Resource } from '../lib/sync'
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ADA_DARK, Chip, DEMO_NAME, DEMO_WALLET, EmptyState, ToggleRow as _ToggleRow, card } from '../components/ada' // _ToggleRow: kept for hidden interest-free toggle
import { ChevronRight, FlagIcon, HomeIcon, PlusIcon, ProfileIcon, SearchIcon, UsersIcon } from '../components/icons'
import { GOAL_TYPE_LABEL, SHOW_EMERGENCY, SHOW_PARTNER_SIDE, SHOW_SAVE_ME_LOAN, SHOW_SUPPORTING, creditLeft, circleProgress, ghs, totals, type Frequency, type GoalType } from '../lib/demoData'
import { signOutAdawise, useBadges, useCircles, useGoals, usePrefs as _usePrefs, useProfile, useRequests, useSaveMe, useSupporting, useWallet } from '../lib/goalStore' // _usePrefs: kept for the hidden interest-free toggle
import { auth } from '../lib/api'
import { errorText as _errorText, setInterestFree as _setInterestFree } from '../lib/adawise' // _errorText, _setInterestFree: kept for the hidden interest-free toggle
import { EmergencyPocketCard } from '../components/EmergencyPocketCard'
import { useThemeColor } from '../lib/useThemeColor'
import { CircleCard, GoalCard } from './Adawise'

type Icon = ComponentType<{ size?: number; style?: CSSProperties }>

export const ADA_TABS: { to: string; label: string; icon: Icon }[] = [
  { to: '/adawise', label: 'Home', icon: HomeIcon },
  { to: '/adawise/goals', label: 'Goals', icon: FlagIcon },
  { to: '/adawise/circles', label: 'Circles', icon: UsersIcon },
  { to: '/adawise/profile', label: 'Profile', icon: ProfileIcon },
]
export const isAdaTab = (path: string) => ADA_TABS.some((t) => t.to === path)

/** Space to leave under scrolling content so the tab bar doesn't cover it. Driven by
 *  the bar's real measured height (`--ada-tab-h`, published by AdaTabBar) plus a 16px
 *  gap, so it stays correct when the bar grows — e.g. the extra home-indicator
 *  clearance it gains as an installed PWA. The fallback matches the base (non-standalone)
 *  height for the first paint before measurement lands. */
export const TAB_BAR_SPACE = 'pb-[calc(var(--ada-tab-h,84px)+16px)]'

export function AdaTabBar({ inline = false }: { inline?: boolean }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const navRef = useRef<HTMLElement>(null)
  // Publish the bar's *real* rendered height — which already includes its safe-area and
  // the standalone home-indicator clearance — so TAB_BAR_SPACE can pad exactly enough to
  // clear it, instead of a magic number that drifts out of sync with the CSS. useLayoutEffect
  // writes it before paint; a ResizeObserver keeps it current across rotation / chrome changes.
  useLayoutEffect(() => {
    const el = navRef.current
    if (!el) return
    const write = () => document.documentElement.style.setProperty('--ada-tab-h', `${Math.ceil(el.getBoundingClientRect().height)}px`)
    write()
    const ro = new ResizeObserver(write)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <nav
      ref={navRef}
      aria-label="Adawise"
      className={`ada-tab-nav ${inline ? 'shrink-0' : 'fixed inset-x-0 bottom-0'} z-20 rounded-t-[20px] bg-white shadow-[0_-4px_16px_rgba(0,0,0,0.08)]`}
    >
      <div className="flex">
        {ADA_TABS.map(({ to, label, icon: I }) => {
          const active = pathname === to
          return (
            <button
              key={to}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => !active && navigate(to, { replace: true })}
              className={`ada-tab-btn relative flex flex-1 flex-col items-center gap-[4px] ${active ? 'text-ada-dark' : 'text-[#8a96a0]'}`}
            >
              {active && <span className="absolute top-0 h-[3px] w-[28px] rounded-full bg-yellow" />}
              <span className="ada-tab-icon">
                <I style={{ width: 'clamp(22px,2.9dvh,25px)', height: 'clamp(22px,2.9dvh,25px)' }} />
              </span>
              <span className={`ada-tab-lbl ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

/* ---------- what each tab reads (lib/sync.ts refetches these only when stale) ---------- */

const GOALS_TAB_DATA: Resource[] = ['goals', ...(SHOW_SUPPORTING ? (['supporting'] as const) : [])]
const CIRCLES_TAB_DATA: Resource[] = ['circles']
const PROFILE_TAB_DATA: Resource[] = [
  'profile',
  'wallet',
  'goals',
  'badges',
  'saveme',
  ...(SHOW_EMERGENCY ? (['pocket'] as const) : []),
  ...(SHOW_PARTNER_SIDE ? (['supporting'] as const) : []),
]

/* ---------- shared tab layout ---------- */

function TabHeader({ title, subtitle, action, children }: { title: string; subtitle: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <header
      className="ada-card-gradient app-topbar shrink-0 px-4 pb-8 pt-[calc(env(safe-area-inset-top)+20px)] text-white"
      style={{ borderBottomLeftRadius: '50% 22px', borderBottomRightRadius: '50% 22px', '--tp': '20px' } as CSSProperties}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[24px] font-bold leading-tight">{title}</h1>
          <p className="mt-[2px] truncate text-[13.5px] text-white/75">{subtitle}</p>
        </div>
        {action}
      </div>
      {children}
    </header>
  )
}

function CreateButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-[40px] shrink-0 items-center gap-1 rounded-full bg-yellow pl-3 pr-4 text-[14px] font-semibold text-navy active:brightness-110"
    >
      <PlusIcon size={18} />
      {label}
    </button>
  )
}

function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="mt-6 flex h-[46px] items-center gap-2 rounded-[14px] bg-white px-3 text-muted">
      <SearchIcon size={20} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-full w-full min-w-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-[#8a96a0] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="shrink-0 text-[13px] font-semibold text-ada">
          Clear
        </button>
      )}
    </label>
  )
}

function FilterRow<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto px-4 pt-4 pb-3 [scrollbar-width:none]">
      {options.map((o) => (
        <span key={o.id} className="shrink-0">
          <Chip selected={value === o.id} onClick={() => onChange(o.id)}>
            {o.label}
          </Chip>
        </span>
      ))}
    </div>
  )
}

/**
 * Loads what a tab reads: cached data shows at once; only stale data is refetched (switching tabs doesn't refetch).
 * Returns true while that first load is running, for a skeleton when nothing is cached yet.
 */
function useTabData(load: Resource[]) {
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let live = true
    void ensure(load).finally(() => live && setLoading(false))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return loading
}

function TabScreen({ load, children }: { load?: Resource[]; children: ReactNode }) {
  useThemeColor(ADA_DARK)
  useTabData(load ?? [])
  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <main className={`min-h-0 flex-1 overflow-y-auto ${TAB_BAR_SPACE}`}>{children}</main>
      <AdaTabBar />
    </div>
  )
}

const matches = (name: string, q: string) => name.toLowerCase().includes(q.trim().toLowerCase())

/* ---------- Goals tab ---------- */

type GoalFilter = 'all' | GoalType | 'supporting'

export function GoalsTab() {
  const navigate = useNavigate()
  const goals = useGoals()
  const allSupporting = useSupporting()
  const supportingOn = SHOW_SUPPORTING && allSupporting.length > 0
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<GoalFilter>('all')
  const create = () => navigate('/adawise/new-goal')
  // Other people's goals: their own section and filter, never counted in "All" or your totals
  const supporting = supportingOn ? allSupporting.filter((s) => matches(s.goalName, q) || matches(s.person, q)) : []
  const showMine = filter !== 'supporting'
  const showSupporting = (filter === 'all' || filter === 'supporting') && supporting.length > 0

  const count = (f: GoalFilter) => goals.filter((g) => f === 'all' || g.type === f).length
  const shown = goals.filter(
    (g) => matches(g.name, q) && (filter === 'all' || g.type === filter),
  )
  const { total } = totals(goals)
  // First visit with nothing cached: skeleton cards instead of "No goals yet"
  const skeleton = useTabData(GOALS_TAB_DATA) && goals.length === 0 && !supportingOn

  return (
    <TabScreen>
      <TabHeader title="My goals" subtitle={`${goals.length} goal${goals.length === 1 ? '' : 's'} · ${ghs(total)} saved`} action={<CreateButton label="New goal" onClick={create} />}>
        <SearchBar value={q} onChange={setQ} placeholder="Search goals" />
      </TabHeader>
      <FilterRow
        value={filter}
        onChange={setFilter}
        options={[
          { id: 'all', label: `All (${count('all')})` },
          { id: 'goal-locked', label: `${GOAL_TYPE_LABEL['goal-locked']} (${count('goal-locked')})` },
          { id: 'time-locked', label: `${GOAL_TYPE_LABEL['time-locked']} (${count('time-locked')})` },
          { id: 'flexible', label: `${GOAL_TYPE_LABEL.flexible} (${count('flexible')})` },
        ]}
      />
      <div className="flex flex-col gap-3 px-4">
        {skeleton && <CardsSkeleton label="Loading your goals" kind="goal" />}
        {showMine && shown.map((g) => (
          <GoalCard key={g.id} goal={g} money={(n) => ghs(n)} onClick={() => navigate(`/adawise/goal/${g.id}`)} />
        ))}
        {showSupporting}
        {filter === 'supporting' && supporting.length === 0 && (
          <div className={card}>
            <EmptyState icon={<SearchIcon size={28} />} title="No matches" text={`No goals you support match "${q.trim()}".`} />
          </div>
        )}
        {!skeleton && showMine && shown.length === 0 && !(filter === 'all' && showSupporting && goals.length > 0) && (
          <div className={card}>
            {goals.length === 0 ? (
              <EmptyState
                icon={<FlagIcon size={28} />}
                title="No goals yet"
                text="Pick something you're saving for and put a little towards it every week."
                action={{ label: 'Create a goal', onClick: create }}
              />
            ) : q ? (
              <EmptyState icon={<SearchIcon size={28} />} title="No matches" text={`No goals match "${q.trim()}". Try another name.`} />
            ) : (
              <EmptyState icon={<FlagIcon size={28} />} title="Nothing here yet" text="None of your goals are in this group." />
            )}
          </div>
        )}
      </div>
    </TabScreen>
  )
}

/** Placeholder goal / circle cards, shaped like GoalCard and CircleCard */
function CardsSkeleton({ label, kind }: { label: string; kind: 'goal' | 'circle' }) {
  const bar = 'animate-pulse rounded-full bg-[#e6eaec]'
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="rounded-[16px] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between">
            <div className={`${bar} h-[15px] w-[45%]`} />
            <div className={`${bar} h-[18px] w-[64px]`} />
          </div>
          {kind === 'goal' ? (
            <>
              <div className={`${bar} mt-4 h-[8px] w-full`} />
              <div className="mt-3 flex items-center justify-between">
                <div className={`${bar} h-[11px] w-[40%]`} />
                <div className={`${bar} h-[11px] w-[32px]`} />
              </div>
              <div className={`${bar} mt-3 h-[10px] w-[55%]`} />
            </>
          ) : (
            <>
              <div className="mt-4 flex items-center justify-between">
                <div className="flex -space-x-[6px]">
                  {[0, 1, 2].map((j) => (
                    <span key={j} className="size-[30px] animate-pulse rounded-full bg-[#e6eaec] ring-2 ring-white" />
                  ))}
                </div>
                <div className={`${bar} h-[11px] w-[110px]`} />
              </div>
              <div className={`${bar} mt-3 h-[8px] w-full`} />
            </>
          )}
        </div>
      ))}
    </div>
  )
}

/* ---------- Circles tab ---------- */

type CircleFilter = 'all' | Frequency | 'done'

export function CirclesTab() {
  const navigate = useNavigate()
  const circles = useCircles()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<CircleFilter>('all')
  const create = () => navigate('/adawise/new-circle')

  const inGroup = (f: CircleFilter, c: (typeof circles)[number]) => (f === 'all' ? true : f === 'done' ? circleProgress(c) >= 100 : c.frequency === f)
  const count = (f: CircleFilter) => circles.filter((c) => inGroup(f, c)).length
  const shown = circles.filter((c) => matches(c.name, q) && inGroup(filter, c))
  const members = circles.reduce((s, c) => s + c.members.length, 0)
  // First visit with nothing cached: skeleton cards instead of "No circles yet"
  const skeleton = useTabData(CIRCLES_TAB_DATA) && circles.length === 0

  return (
    <TabScreen>
      <TabHeader
        title="My circles"
        subtitle={`${circles.length} WiseCircle${circles.length === 1 ? '' : 's'} · ${members} members`}
        action={<CreateButton label="New circle" onClick={create} />}
      >
        <SearchBar value={q} onChange={setQ} placeholder="Search circles" />
      </TabHeader>
      <FilterRow
        value={filter}
        onChange={setFilter}
        options={[
          { id: 'all', label: `All (${count('all')})` },
          { id: 'daily', label: `Daily (${count('daily')})` },
          { id: 'weekly', label: `Weekly (${count('weekly')})` },
          { id: 'monthly', label: `Monthly (${count('monthly')})` },
          { id: 'done', label: `Completed (${count('done')})` },
        ]}
      />
      <div className="flex flex-col gap-3 px-4">
        {skeleton && <CardsSkeleton label="Loading your circles" kind="circle" />}
        {shown.map((c) => (
          <CircleCard key={c.id} circle={c} onClick={() => navigate(`/adawise/circle/${c.id}`)} />
        ))}
        {!skeleton && shown.length === 0 && (
          <div className={card}>
            {circles.length === 0 ? (
              <EmptyState
                icon={<UsersIcon size={28} />}
                title="No circles yet"
                text="Save together with friends and family. Everyone works towards their own goal."
                action={{ label: 'Create a circle', onClick: create }}
              />
            ) : q ? (
              <EmptyState icon={<SearchIcon size={28} />} title="No matches" text={`No circles match "${q.trim()}". Try another name.`} />
            ) : (
              <EmptyState icon={<UsersIcon size={28} />} title="Nothing here yet" text="None of your circles are in this group." />
            )}
          </div>
        )}
      </div>
    </TabScreen>
  )
}

/* ---------- Profile tab ---------- */

export function ProfileTab() {
  const navigate = useNavigate()
  const goals = useGoals()
  const circles = useCircles()
  const supporting = useSupporting()
  const saveMe = useSaveMe()
  const pending = useRequests().filter((r) => r.status === 'pending').length
  const badges = useBadges()
  const owed = goals.reduce((t, g) => t + (g.credit ? creditLeft(g.credit) : 0), 0)
  const earnedBadges = badges.filter((b) => b.earned).length
  const profile = useProfile()
  const { summary: walletSummary, balance: walletBalance } = useWallet()
  // const prefs = usePrefs() — kept for the hidden interest-free savings toggle
  const name = profile?.name || auth.user()?.name || DEMO_NAME
  // Home's total is re-read after every money move; the profile's only when the app refreshes (same number per the API)
  const total = walletSummary?.total ?? profile?.totalSaved ?? totals(goals).total + walletBalance
  const owedNow = Math.max(owed, profile?.loanOwed ?? 0)
  // "+233241380745" → "241 380 745", the way MoMo shows the number
  const local = (profile?.phone ?? auth.user()?.phone ?? '').replace(/^\+?233/, '')
  const wallet = local.length === 9 ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : DEMO_WALLET
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

  return (
    <TabScreen load={PROFILE_TAB_DATA}>
      <header
        className="ada-card-gradient app-topbar relative shrink-0 px-4 pb-6 pt-[calc(env(safe-area-inset-top)+16px)] text-center text-white"
        style={{ borderBottomLeftRadius: '50% 22px', borderBottomRightRadius: '50% 22px', '--tp': '16px' } as CSSProperties}
      >
        <span className="mx-auto grid size-[60px] place-items-center rounded-full bg-white text-[21px] font-bold text-ada-dark">{initials}</span>
        <h1 className="mt-3 text-[22px] font-bold">{name}</h1>
        <p className="mt-[2px] text-[14px] tracking-[0.04em] text-white/75">MoMo wallet {wallet}</p>
      </header>

      {/* relative z-10: paints over the header (positioned) so the curve doesn't cover the card */}
      <section className="relative z-10 mx-4 -mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[16px] bg-[#eef0f1] shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
        <Stat label="Total saved" value={ghs(total, 0)} />
        <Stat label="WiseBadges" value={String(earnedBadges)} onClick={() => navigate('/adawise/badges')} />
        <Stat label="Goals" value={String(goals.length)} />
        <Stat label="Circles" value={String(profile?.circles ?? circles.length)} />
      </section>

      {SHOW_EMERGENCY && (
        <section className="mx-4 mt-4">
          <EmergencyPocketCard onClick={() => navigate('/adawise/pocket')} />
        </section>
      )}

      <section className="mx-4 mt-4 divide-y divide-[#eef0f1] overflow-hidden rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
        <Row label="WiseBadges" note={`${earnedBadges} of ${badges.length} earned`} onClick={() => navigate('/adawise/badges')} />
        {SHOW_PARTNER_SIDE && (
          <>
            <Row label="Requests for you" note={pending ? `${pending} new` : 'All caught up'} onClick={() => navigate('/adawise/requests')} />
            <Row label="Goals you support" note={`${supporting.length}`} onClick={() => navigate('/adawise/supporting')} />
          </>
        )}
        {SHOW_SAVE_ME_LOAN && <Row label="Save Me loan" note={owedNow > 0 ? `${ghs(owedNow, 0)} to repay` : 'Nothing owed'} onClick={() => navigate('/adawise/loan')} />}
      </section>

      <section className="mx-4 mt-4 divide-y divide-[#eef0f1] overflow-hidden rounded-[16px] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]">
        {/* Hidden for now: interest-free savings toggle
        <_ToggleRow
          title="Interest-free savings"
          desc="New goals won't earn milestone interest. Goals you already have don't change."
          on={_prefs?.interestFree ?? false}
          onChange={(v) =>
            _setInterestFree(v).then(
              () => toast(v ? 'New goals will be interest-free' : 'New goals will earn milestone interest'),
              (e) => toast(_errorText(e)),
            )
          }
          disabled={!_prefs}
        />
        */}
        <Row label="Save Me" note={`${saveMe.left} of ${saveMe.allowed} left this year`} />
        <Row label="User manual" onClick={() => navigate('/adawise/manual')} />
        <Row label="Help & Support" onClick={() => navigate('/adawise/support')} />
        <Row
          label="Back to MoMo"
          onClick={() => {
            // Leaving Adawise signs out of it: the token is revoked and cached Adawise data dropped
            navigate('/home', { replace: true })
            signOutAdawise()
          }}
        />
      </section>
    </TabScreen>
  )
}

function Stat({ label, value, onClick }: { label: string; value: string; onClick?: () => void }) {
  const body = (
    <>
      <p className="text-[12.5px] text-muted">{label}</p>
      <p className="mt-[2px] flex items-center justify-between gap-2 truncate text-[18px] font-bold text-ada-dark">
        {value}
        {onClick && (
          <span className="text-dot">
            <ChevronRight size={16} />
          </span>
        )}
      </p>
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className="bg-white px-4 py-[14px] text-left active:bg-[#f7f9f9]">
      {body}
    </button>
  ) : (
    <div className="bg-white px-4 py-[14px]">{body}</div>
  )
}

function Row({ label, note, onClick }: { label: string; note?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className="text-[15px] font-semibold text-ada-dark">{label}</span>
      <span className="flex shrink-0 items-center gap-2 text-[13px] text-muted">
        {note}
        {onClick && (
          <span className="text-dot">
            <ChevronRight size={18} />
          </span>
        )}
      </span>
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-3 px-4 py-[15px] text-left active:bg-[#f7f9f9]">
      {body}
    </button>
  ) : (
    <div className="flex items-center justify-between gap-3 px-4 py-[15px]">{body}</div>
  )
}
