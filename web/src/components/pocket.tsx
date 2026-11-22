// Emergency pocket pieces shared by Home, the goal screen and goal setup: the limit picker and the pocket sheet.
import { useEffect, useState } from 'react'
import { Chip, Field, PrimaryButton, Progress, Sheet } from './ada'
import { errorText, pocketActivity, refreshPocket, setPocketBuffer, type PocketMove } from '../lib/adawise'
import { ghs, shortDate } from '../lib/demoData'
import { EMERGENCY, usePocket, useSliceChoices } from '../lib/emergency'
import { amountOf, cleanAmount } from '../lib/format'
import { useGoals } from '../lib/goalStore'

/** The user picks where their pocket stops growing: a few common amounts, or their own */
export function PocketCapPicker({ value, onChange, balance }: { value: number; onChange: (cap: number) => void; balance: number }) {
  const preset = (EMERGENCY.capOptions as readonly number[]).includes(value)
  const [own, setOwn] = useState(!preset)
  const [text, setText] = useState(preset ? '' : String(value))
  const typed = amountOf(text)
  const tooSmall = own && text !== '' && typed < EMERGENCY.minCap
  const tooBig = own && typed > EMERGENCY.maxCap

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {EMERGENCY.capOptions.map((n) => (
          <Chip
            key={n}
            selected={!own && value === n}
            onClick={() => {
              setOwn(false)
              onChange(n)
            }}
          >
            {ghs(n, 0)}
          </Chip>
        ))}
        <Chip selected={own} onClick={() => setOwn(true)}>
          Other
        </Chip>
      </div>
      {own && (
        <div className="mt-3">
          <Field
            label="Your limit"
            prefix="GHS"
            placeholder="0"
            inputMode="decimal"
            value={text}
            onChange={(e) => {
              const t = cleanAmount(e.target.value)
              setText(t)
              if (amountOf(t) >= EMERGENCY.minCap && amountOf(t) <= EMERGENCY.maxCap) onChange(amountOf(t))
            }}
            error={tooSmall || tooBig}
            hint={tooSmall ? `At least ${ghs(EMERGENCY.minCap, 0)}` : tooBig ? `At most ${ghs(EMERGENCY.maxCap, 0)}` : undefined}
          />
        </div>
      )}
      {balance > value && <p className="mt-2 text-[12.5px] text-muted">You already have {ghs(balance)}. Nothing is taken out; the pocket just stops growing.</p>}
    </div>
  )
}

/** What the pocket is, its limit (the user's choice), recent moves, and a way to withdraw from it */
export function PocketSheet({ open, onClose, onWithdraw }: { open: boolean; onClose: () => void; onWithdraw?: () => void }) {
  const pocket = usePocket()
  const slices = useSliceChoices()
  const goals = useGoals()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(pocket.cap)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [moves, setMoves] = useState<PocketMove[] | null>(null)

  useEffect(() => {
    if (!open) return
    setEditing(false)
    setError('')
    let live = true
    refreshPocket().catch(() => undefined)
    pocketActivity()
      .then((m) => live && setMoves(m))
      .catch(() => live && setMoves(null))
    return () => {
      live = false
    }
  }, [open])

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
      } catch (e) {
        setError(errorText(e))
        setSaving(false)
        return
      }
      setSaving(false)
    }
    setEditing(false)
  }
  const goalName = (id?: string) => (id ? goals.find((g) => g.id === id)?.name : undefined)

  return (
    <Sheet open={open} onClose={onClose} label="Emergency pocket">
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">Emergency pocket</h2>
      <p className="mt-1 text-[14px] text-muted">
        {ghs(pocket.balance)} of your {ghs(pocket.cap, 0)} limit
      </p>
      <Progress value={(pocket.balance / pocket.cap) * 100} />
      <ul className="mt-3 flex flex-col gap-2 text-[14px] leading-relaxed text-ink">
        <li>• Each goal can send a safety slice ({slices.slice(0, -1).join(', ')} or {slices.at(-1)}%) of every payment here. One payment, one schedule.</li>
        <li>• One pocket for all your goals. It stops growing at your limit; after that, 100% goes to your goals.</li>
        <li>• If life happens, the pocket pays first, instantly. Your goals stay whole.</li>
      </ul>

      <div className="mt-4 rounded-[14px] bg-[#f4f6f7] px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-[14.5px] font-semibold text-ada-dark">Pocket limit</span>
            <span className="block text-[12.5px] text-muted">Stops growing at {ghs(pocket.cap, 0)}</span>
          </span>
          <button type="button" disabled={saving} onClick={toggleEdit} className="text-[14px] font-semibold text-ada active:opacity-60 disabled:opacity-50">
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

      {moves && moves.length > 0 && (
        <div className="mt-4">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">Recent</p>
          <ul className="mt-1 divide-y divide-[#eef0f1]">
            {moves.slice(0, 5).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-[13.5px]">
                <span className="min-w-0 truncate text-ink">
                  {m.kind === 'slice' ? `Safety slice${goalName(m.goalId) ? ` · ${goalName(m.goalId)}` : ''}` : 'Withdrawal'}
                  <span className="text-muted"> · {shortDate(m.date)}</span>
                </span>
                <span className={`shrink-0 font-semibold ${m.kind === 'slice' ? 'text-ada-dark' : 'text-[#b93535]'}`}>
                  {m.kind === 'slice' ? '+' : '−'}
                  {ghs(m.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {onWithdraw && (
        <div className="mt-5">
          <PrimaryButton disabled={pocket.balance <= 0} onClick={onWithdraw}>
            Withdraw from pocket
          </PrimaryButton>
        </div>
      )}
    </Sheet>
  )
}
