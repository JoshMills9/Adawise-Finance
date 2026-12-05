// Emergency pocket limit picker, shared by the pocket screen and goal setup.
import { useState } from 'react'
import { Chip, Field } from './ada'
import { ghs } from '../lib/demoData'
import { EMERGENCY } from '../lib/emergency'
import { amountOf, cleanAmount } from '../lib/format'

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
