// Emergency pocket: one shared safety fund that fills from each goal's safety slice.
// Its balance and limit, how it works, recent moves, and a way to withdraw.
import { refresh } from '../lib/sync'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ACTIVITY_LIMIT, ADA_DARK, DetailHeader, EmptyState, MoneySheet, PrimaryButton, Ring, SectionTitle, ShowAllToggle, card, goBack } from '../components/ada'
import { LifebuoyIcon } from '../components/icons'
import { PocketCapPicker } from '../components/pocket'
import { useToast } from '../components/ui'
import { errorText, pocketActivity, setPocketBuffer, withdrawFromPocket, type PocketMove } from '../lib/adawise'
import { ghs, shortDate } from '../lib/demoData'
import { usePocket, useSliceChoices } from '../lib/emergency'
import { useGoals } from '../lib/goalStore'
import { useThemeColor } from '../lib/useThemeColor'

export function EmergencyPocket() {
  useThemeColor(ADA_DARK)
  const navigate = useNavigate()
  const [toast, toastNode] = useToast()
  const pocket = usePocket()
  const slices = useSliceChoices()
  const goals = useGoals()
  const [moves, setMoves] = useState<PocketMove[] | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(pocket.cap)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)

  const loadMoves = () =>
    pocketActivity()
      .then(setMoves)
      .catch(() => setMoves((m) => m ?? []))

  useEffect(() => {
    refresh('pocket').catch((e: unknown) => toast(errorText(e)))
    void loadMoves()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleEdit = async () => {
    if (!editing) {
      setDraft(pocket.cap)
      setError('')
      setEditing(true)
      return
    }
    if (draft !== pocket.cap) {
      setSaving(true)
      try {
        await setPocketBuffer(draft)
        toast(`Pocket limit set to ${ghs(draft, 0)}`)
      } catch (e) {
        setError(errorText(e))
        setSaving(false)
        return
      }
      setSaving(false)
    }
    setEditing(false)
  }

  const pct = pocket.cap > 0 ? Math.min(100, Math.round((pocket.balance / pocket.cap) * 100)) : 0
  const goalName = (id?: string) => (id ? goals.find((g) => g.id === id)?.name : undefined)
  const list = moves ?? []

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <main className="min-h-0 flex-1 overflow-y-auto pb-[calc(40px+env(safe-area-inset-bottom))]">
        <DetailHeader title="Emergency pocket" onBack={() => goBack(navigate, '/adawise/profile')}>
          <div className="flex flex-col items-center px-6 pb-[64px] pt-1 text-center">
            <div className="mt-2">
              <Ring value={pct}>
                <div>
                  <p className="text-[34px] font-bold leading-none">{pct}%</p>
                  <p className="mt-1 text-[12.5px] text-white/70">of your limit</p>
                </div>
              </Ring>
            </div>
            <p className="mt-4 text-[26px] font-bold leading-none">{ghs(pocket.balance)}</p>
            <p className="mt-1 text-[14px] text-white/70">of {ghs(pocket.cap, 0)}</p>
          </div>
        </DetailHeader>

        <div className="px-4">
          {/* Limit */}
          <div className={`${card} relative -mt-[44px] p-4`}>
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[15px] font-semibold text-ada-dark">Pocket limit</span>
                <span className="block text-[13px] text-muted">
                  {pocket.full ? 'Full. Payments now go 100% to your goals' : `Stops growing at ${ghs(pocket.cap, 0)}`}
                </span>
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => void toggleEdit()}
                className="h-[36px] shrink-0 rounded-full bg-ada-soft px-4 text-[14px] font-semibold text-ada-dark active:opacity-70 disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Done' : 'Change'}
              </button>
            </div>
            {editing && (
              <div className="mt-3">
                <PocketCapPicker value={draft} onChange={setDraft} balance={pocket.balance} />
              </div>
            )}
            {error && <p className="mt-2 text-[12.5px] text-[#b93535]">{error}</p>}
          </div>

          <div className="mt-3">
            <PrimaryButton disabled={pocket.balance <= 0} onClick={() => setWithdrawing(true)}>
              Withdraw from pocket
            </PrimaryButton>
          </div>

          {/* How it works */}
          <SectionTitle title="How it works" />
          <div className={`${card} p-4`}>
            <ul className="flex flex-col gap-2 text-[14px] leading-snug text-ink">
              <Point>
                Each goal can send a safety slice ({slices.slice(0, -1).join(', ')} or {slices.at(-1)}%) of every payment here. One payment, one schedule.
              </Point>
              <Point>One pocket for all your goals. It stops growing at your limit; after that, 100% goes to your goals.</Point>
              <Point>If life happens, the pocket pays first, instantly. Your goals stay whole.</Point>
            </ul>
          </div>

          {/* Activity */}
          <SectionTitle title="Activity" />
          <div className={`${card} overflow-hidden`}>
            <div className="divide-y divide-[#eef0f1]">
              {moves === null && <p className="px-4 py-4 text-[13.5px] text-muted">Loading…</p>}
              {moves !== null && list.length === 0 && (
                <EmptyState compact icon={<LifebuoyIcon size={24} />} title="Nothing yet" text="Safety slices from your goals and any withdrawals will show up here." />
              )}
              {(showAll ? list : list.slice(0, ACTIVITY_LIMIT)).map((m) => (
                <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-semibold text-ink">
                      {m.kind === 'slice' ? `Safety slice${goalName(m.goalId) ? ` · ${goalName(m.goalId)}` : ''}` : 'Withdrawal'}
                    </p>
                    <p className="text-[12.5px] text-muted">{shortDate(m.date)}</p>
                  </div>
                  <p className={`shrink-0 text-[14.5px] font-bold ${m.kind === 'slice' ? 'text-ada-dark' : 'text-[#b93535]'}`}>
                    {m.kind === 'slice' ? '+' : '−'}
                    {ghs(m.amount)}
                  </p>
                </div>
              ))}
            </div>
            <ShowAllToggle count={list.length} open={showAll} onToggle={() => setShowAll((v) => !v)} />
          </div>
        </div>
      </main>

      <MoneySheet
        open={withdrawing}
        mode="withdraw"
        title="Withdraw"
        to="Emergency pocket"
        max={pocket.balance}
        run={(amt, pin) => withdrawFromPocket(amt, pin)}
        onClose={() => setWithdrawing(false)}
        onDone={(amt) => {
          setWithdrawing(false)
          toast(`${ghs(amt)} sent to your MoMo wallet`)
          void loadMoves()
        }}
      />
      {toastNode}
    </div>
  )
}

function Point({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="mt-[7px] size-[6px] shrink-0 rounded-full bg-ada" />
      <span>{children}</span>
    </li>
  )
}
