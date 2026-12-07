// The WiseCircle-creation flow as a conversation. Fills the same draft the step form uses,
// so NewCircle can offer either and switch between them without losing progress.
import { useState } from 'react'
import {
  AdaCard,
  AmountReplySheet,
  PeopleSheet,
  Reply,
  Replies,
  Say,
  type ChatApi,
  type ChatStep,
} from './chat'
import { FrequencyReplies, MIN_DEPOSIT, typedAmount } from './goalChat'
import { ReviewRow } from './ada'
import { Glyph } from './goalIcons'
import { MAX_CIRCLE_INVITES, MIN_CIRCLE_INVITES, ghs, type Frequency } from '../lib/demoData'
import { FREQUENCIES, addMonths, amountOf, contribution, firstName, longDate, perLabel } from '../lib/format'
import type { Contact } from '../lib/goalStore'

export type CircleDraft = {
  icon: string
  name: string
  target: string
  months: number
  frequency: Frequency
  members: Contact[]
  showAmounts: boolean
  deposit: string
}

const IDEAS = [
  { icon: 'home', name: 'Hostel fund' },
  { icon: 'travel', name: 'Group trip' },
  { icon: 'school', name: 'School fees' },
  { icon: 'party', name: 'Celebration' },
  { icon: 'business', name: 'Business' },
  { icon: 'gift', name: 'Christmas' },
]
const CIRCLE_TARGETS = [200, 500, 1000, 2000]
const PERIODS = [3, 6, 9, 12]

function NameReplies({ api }: { api: ChatApi<CircleDraft> }) {
  return (
    <Replies>
      {IDEAS.slice(0, 3).map((i) => (
        <Reply key={i.name} onClick={() => api.commit({ name: i.name, icon: i.icon })}>
          <Glyph name={i.icon} size={16} className="mr-1 inline-block align-[-2px]" />
          {i.name}
        </Reply>
      ))}
    </Replies>
  )
}

function TargetReplies({ api }: { api: ChatApi<CircleDraft> }) {
  return (
    <Replies>
      {CIRCLE_TARGETS.slice(0, 3).map((n) => (
        <Reply key={n} onClick={() => api.commit({ target: String(n) })}>
          {ghs(n, 0)}
        </Reply>
      ))}
    </Replies>
  )
}

function MemberReplies({ api }: { api: ChatApi<CircleDraft> }) {
  const [sheet, setSheet] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setSheet(true)}
        className="mx-auto block h-[48px] w-full max-w-[340px] rounded-full border-2 border-ada bg-white px-6 text-[15px] font-semibold text-ada transition active:bg-ada-soft"
      >
        {api.d.members.length ? 'Edit members' : 'Invite members'}
      </button>
      <PeopleSheet
        open={sheet}
        title="Invite members"
        subtitle={`Add ${MIN_CIRCLE_INVITES} or ${MAX_CIRCLE_INVITES} people besides you.`}
        action="Done"
        min={MIN_CIRCLE_INVITES}
        max={MAX_CIRCLE_INVITES}
        selected={api.d.members}
        onClose={() => setSheet(false)}
        onDone={(people) => api.commit({ members: people })}
      />
    </>
  )
}

function DepositReplies({ api, onPay }: { api: ChatApi<CircleDraft>; onPay: () => void }) {
  const [sheet, setSheet] = useState(false)
  const target = amountOf(api.d.target)
  const perPeriod = contribution(target, api.d.months, api.d.frequency)
  const deposit = amountOf(api.d.deposit)
  const quick = [...new Set([perPeriod, 50, 100])].filter((n) => n >= MIN_DEPOSIT && n <= target)
  const ok = deposit >= MIN_DEPOSIT && deposit <= target
  return (
    <>
      <Replies>
        {quick.map((n) => (
          <Reply key={n} selected={deposit === n} onClick={() => api.set({ deposit: String(n) })}>
            {ghs(n, 0)}
          </Reply>
        ))}
        <Reply selected={deposit > 0 && !quick.includes(deposit)} onClick={() => setSheet(true)}>
          Enter amount →
        </Reply>
      </Replies>
      <div className="mt-3">
        <button
          type="button"
          disabled={!ok}
          onClick={onPay}
          className="h-[54px] w-full rounded-full bg-ada text-[16px] font-semibold text-white transition active:brightness-110 disabled:bg-[#c5d0d1]"
        >
          {deposit > 0 ? `Create circle & pay ${ghs(deposit)}` : `Pick a first saving (min ${ghs(MIN_DEPOSIT, 0)})`}
        </button>
      </div>
      <AmountReplySheet
        open={sheet}
        title="Your first saving"
        min={MIN_DEPOSIT}
        max={target}
        hint={`Minimum ${ghs(MIN_DEPOSIT, 0)}, from your MoMo wallet`}
        onClose={() => setSheet(false)}
        onSubmit={(n) => api.set({ deposit: String(n) })}
      />
    </>
  )
}

function ReviewCard({ d }: { d: CircleDraft }) {
  const target = amountOf(d.target)
  const perPeriod = contribution(target, d.months, d.frequency)
  return (
    <AdaCard>
      <div className="flex items-center gap-3 border-b border-[#eef0f1] p-4">
        <span className="grid size-[46px] place-items-center rounded-[14px] bg-ada-soft text-ada">
          <Glyph name={d.icon} size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[18px] font-bold text-ada-dark">{d.name.trim()}</p>
          <p className="text-[14px] text-muted">{d.members.length + 1} members incl. you</p>
        </div>
      </div>
      <ReviewRow label="Target" value={`${ghs(target, 0)} each`} />
      <ReviewRow label="Plan" value={`${ghs(perPeriod, 0)} / ${perLabel(d.frequency)} for ${d.months} months`} />
      <ReviewRow label="Ends" value={longDate(addMonths(d.months))} />
      <ReviewRow label="Members" value={d.members.map((m) => firstName(m.name)).join(', ')} />
      <ReviewRow label="Privacy" value={d.showAmounts ? 'Amounts visible' : '% progress only'} last />
    </AdaCard>
  )
}

export function buildCircleChat({ onPay, userName }: { onPay: () => void; userName?: string }): ChatStep<CircleDraft>[] {
  return [
    {
      id: 'name',
      ask: () => (
      <Say>
        {userName ? `Hey ${userName} 👋, let's start a WiseCircle!` : "Let's start a WiseCircle!"} It's a group where everyone saves together towards their own goals. What are you saving for?
      </Say>
      ),
      echo: (d) => (
        <span className="inline-flex items-center gap-[6px]">
          It's for <Glyph name={d.icon} size={16} className="inline-block align-[-2px]" />
          {d.name}
        </span>
      ),
      replies: (api) => <NameReplies api={api} />,
      onText: (t, api) => api.commit({ name: t.slice(0, 30), icon: 'group' }),
      placeholder: 'Type a circle name',
    },
    {
      id: 'target',
      ask: () => <Say>How much should each member save towards?</Say>,
      echo: (d) => `We each save ${ghs(amountOf(d.target), 0)}`,
      replies: (api) => <TargetReplies api={api} />,
      onText: (t, api) => {
        const n = typedAmount(t)
        if (n >= 10) api.commit({ target: String(n) })
      },
      placeholder: 'Enter an amount in GHS',
      inputMode: 'decimal',
    },
    {
      id: 'period',
      ask: () => <Say>When should the circle reach it?</Say>,
      echo: (d) => `We want to reach it in ${d.months} months`,
      replies: (api) => (
        <Replies center>
          {PERIODS.map((m) => (
            <Reply key={m} ariaLabel={`${m} months`} selected={api.d.months === m} onClick={() => api.commit({ months: m })}>
              {m} mo
            </Reply>
          ))}
        </Replies>
      ),
      hideInput: true,
    },
    {
      id: 'frequency',
      ask: (d) => {
        const perPeriod = contribution(amountOf(d.target), d.months, d.frequency)
        return amountOf(d.target) >= 10 ? (
          <div className="flex flex-col gap-2">
            <Say>How often will members save? Tap to compare, then continue.</Say>
            <AdaCard>
              <div className="ada-card-gradient p-5 text-white">
                <p className="text-[13px] text-white/70">Each member saves</p>
                <p className="mt-1 text-[30px] font-bold leading-tight">
                  {ghs(perPeriod, 0)}
                  <span className="text-[16px] font-medium text-white/70"> / {perLabel(d.frequency)}</span>
                </p>
                <p className="mt-1 text-[13px] text-white/70">Circle ends {longDate(addMonths(d.months))}</p>
              </div>
            </AdaCard>
          </div>
        ) : (
          <Say>How often will members save?</Say>
        )
      },
      echo: (d) => `We'll save ${FREQUENCIES.find((f) => f.id === d.frequency)!.label.toLowerCase()}`,
      replies: (api) => <FrequencyReplies api={api} />,
      hideInput: true,
    },
    {
      id: 'members',
      ask: () => <Say>Who are you saving with? Add the people you'll invite.</Say>,
      echo: (d) => `I'm saving with ${d.members.map((m) => firstName(m.name)).join(', ')}`,
      replies: (api) => <MemberReplies api={api} />,
      hideInput: true,
    },
    {
      id: 'privacy',
      ask: () => <Say>Should members see each other's amounts, or just % progress?</Say>,
      echo: (d) => (d.showAmounts ? 'Show everyone the amounts' : 'Just show % progress'),
      replies: (api) => (
        <Replies>
          <Reply selected={!api.d.showAmounts} onClick={() => api.commit({ showAmounts: false })}>% progress only</Reply>
          <Reply selected={api.d.showAmounts} onClick={() => api.commit({ showAmounts: true })}>Show amounts</Reply>
        </Replies>
      ),
      onText: (t, api) => {
        const s = t.trim().toLowerCase()
        if (s.includes('amount') || s.includes('show')) api.commit({ showAmounts: true })
        else if (s.includes('%') || s.includes('progress') || s.includes('hide') || s.includes('private')) api.commit({ showAmounts: false })
      },
      placeholder: 'amounts or % progress',
    },
    {
      id: 'review',
      fullBleed: true,
      ask: (d) => (
        <div className="flex flex-col gap-2">
          <Say>Here's your circle. Make your first saving to start it.</Say>
          <ReviewCard d={d} />
        </div>
      ),
      replies: (api) => <DepositReplies api={api} onPay={onPay} />,
      hideInput: true,
    },
  ]
}
