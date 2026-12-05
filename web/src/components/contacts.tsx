// Adding people by name and MoMo number. Everyone added is saved to the user's contacts
// (lib/goalStore.ts) so they can be picked again next time.
import { useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { Field, PrimaryButton, Sheet } from './ada'
import { auth } from '../lib/api'
import { isPhone, toE164 } from '../lib/format'
import { contactStore, type Contact } from '../lib/goalStore'

// Contact Picker API (Chrome / Samsung Internet on Android). Not in TypeScript's DOM types yet.
// It opens the phone's own picker and hands back only the people the user chooses.
type PickedContact = { name?: string[]; tel?: string[] }
type ContactsManager = { select: (props: ('name' | 'tel')[], opts?: { multiple?: boolean }) => Promise<PickedContact[]> }
const phoneContacts = typeof navigator !== 'undefined' ? (navigator as Navigator & { contacts?: ContactsManager }).contacts : undefined
export const canPickPhoneContacts = !!phoneContacts?.select

/** "+233 24 412 3456" / "244123456" → "0244123456", the full 10-digit number the field takes */
export function toField(raw: string) {
  if (isPhone(raw)) return `0${toE164(raw).slice(4)}` // +233 + 9 digits → 0 + 9 digits = 10
  return raw.replace(/\D/g, '').slice(0, 10)
}

/** A full Ghana MoMo number: exactly 10 digits starting with 0 */
export const isMomo10 = (phone: string) => /^0\d{9}$/.test(phone.replace(/\D/g, ''))

export function AddContact({
  onAdd,
  disabled,
  taken = [],
  defaultOpen = false,
  action = 'Add',
  fromPhone = false,
}: {
  onAdd: (c: Contact) => void
  disabled?: boolean
  /** Phone numbers already picked here */
  taken?: string[]
  /** Start with the form showing (e.g. when there are no saved contacts yet) */
  defaultOpen?: boolean
  action?: string
  /** Offer the phone's contact picker where the browser has one */
  fromPhone?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [notGhana, setNotGhana] = useState(false)
  const picker = fromPhone && canPickPhoneContacts && !disabled

  const valid = isMomo10(phone) && isPhone(phone)
  const mine = valid && toE164(phone) === toE164(auth.user()?.phone ?? '')
  const dupe = valid && taken.some((t) => toE164(t) === toE164(phone))
  const problem = mine
    ? "That's your own number"
    : dupe
      ? 'Already added'
      : notGhana
        ? 'Use a Ghana mobile number'
        : phone.replace(/\D/g, '').length > 0 && !isMomo10(phone)
          ? 'Enter a 10-digit MoMo number'
          : ''
  const ok = name.trim().length > 0 && valid && !problem && !disabled

  const add = () => {
    if (!ok) return
    onAdd(contactStore.save({ name, phone }))
    setName('')
    setPhone('')
    setNotGhana(false)
    setOpen(defaultOpen)
  }

  // One person at a time: their details fill the form so they're checked like any other entry
  const pick = async () => {
    try {
      const [c] = (await phoneContacts!.select(['name', 'tel'])) ?? []
      if (!c) return
      const tels = c.tel ?? []
      const tel = tels.find(isPhone) ?? tels[0] ?? ''
      setName((c.name?.[0] ?? '').trim().slice(0, 60))
      setPhone(toField(tel))
      setNotGhana(!!tel && !isPhone(tel))
      setOpen(true)
    } catch {
      // Picker already open or blocked; the form still works
    }
  }

  const pickButton = picker && (
    <button
      type="button"
      onClick={pick}
      className="h-[44px] w-full rounded-[14px] bg-ada-soft text-[14.5px] font-semibold text-ada-dark active:opacity-70"
    >
      Choose from phone contacts
    </button>
  )

  if (!open) {
    return (
      <>
      {pickButton && <div className="mt-3">{pickButton}</div>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="mt-3 h-[44px] w-full rounded-[14px] border-2 border-dashed border-[#c5d0d1] text-[14.5px] font-semibold text-ada disabled:text-[#a3adae]"
      >
        + Add someone new
      </button>
      </>
    )
  }

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-[16px] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.05)]">
      {pickButton}
      <Field label="Name" placeholder="e.g. Ama Mensah" autoComplete="off" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} />
      <Field
        label="MoMo number"
        placeholder="0244123456"
        inputMode="tel"
        value={phone}
        error={!!problem}
        hint={problem || 'Your 10-digit MoMo number, saved for next time'}
        onChange={(e) => {
          setNotGhana(false)
          setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
        }}
      />
      <div className="flex gap-2">
        {!defaultOpen && (
          <button type="button" onClick={() => (setOpen(false), setNotGhana(false))} className="h-[46px] flex-1 rounded-full text-[15px] font-semibold text-muted">
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={!ok}
          onClick={add}
          className="h-[46px] flex-1 rounded-full border-2 border-ada text-[15px] font-semibold text-ada transition disabled:border-[#c5d0d1] disabled:text-[#a3adae]"
        >
          {action}
        </button>
      </div>
    </div>
  )
}

/** Fix the name or number of someone picked while creating a goal or circle (before anything is sent) */
export function EditContactSheet({
  person,
  taken = [],
  title = 'Edit details',
  onSave,
  onClose,
}: {
  /** Who is being edited; null keeps the sheet closed */
  person: Contact | null
  /** Numbers already picked here (the person's own number is ignored) */
  taken?: string[]
  title?: string
  onSave: (updated: Contact) => void
  onClose: () => void
}) {
  const [last, setLast] = useState<Contact | null>(person)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  useEffect(() => {
    if (!person) return
    setLast(person)
    setName(person.name)
    setPhone(toField(person.phone))
  }, [person])

  const p = person ?? last
  const valid = isMomo10(phone) && isPhone(phone)
  const mine = valid && toE164(phone) === toE164(auth.user()?.phone ?? '')
  const dupe = valid && !!p && toE164(phone) !== toE164(p.phone) && taken.some((t) => toE164(t) === toE164(phone))
  const problem = phone.replace(/\D/g, '').length > 0 && !isMomo10(phone) ? 'Enter a 10-digit MoMo number' : mine ? "That's your own number" : dupe ? 'Already added' : ''
  const changed = !!p && (name.trim() !== p.name || (valid && toE164(phone) !== toE164(p.phone)))
  const ok = name.trim().length > 0 && valid && !problem && changed

  const save = () => {
    if (!ok || !p) return
    onSave(contactStore.replace(p.phone, { name, phone }))
    onClose()
  }

  return (
    <Sheet open={person !== null} onClose={onClose} label={title}>
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{title}</h2>
      <p className="mt-1 text-[14px] text-muted">Fix a typo or the wrong number. Nothing is sent until you finish.</p>
      <div className="mt-4 flex flex-col gap-3">
        <Field label="Name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} />
        <Field
          label="MoMo number"
          placeholder="0244123456"
          inputMode="tel"
          value={phone}
          error={!!problem}
          hint={problem || undefined}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
        />
      </div>
      <div className="mt-5">
        <PrimaryButton disabled={!ok} onClick={save}>
          Save changes
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

/** Goal partners only cheer you on; saving side by side is a WiseCircle, where everyone gets their own goal */
export function SaveTogetherLink() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate('/adawise/new-circle')} className="mt-3 w-full rounded-[14px] bg-ada-soft px-4 py-3 text-left active:brightness-95">
      <span className="block text-[14px] font-semibold text-ada-dark">Want to save together?</span>
      <span className="block text-[12.5px] leading-snug text-ada-dark/80">Start a WiseCircle instead. Everyone saves towards their own goal, side by side.</span>
    </button>
  )
}
