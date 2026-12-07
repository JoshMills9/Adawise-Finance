// A small conversational flow engine, used as an alternative to the step forms for
// creating goals and circles. A flow is a declarative list of steps; each step shows an
// "Ada" message, offers quick-reply buttons (no free typing in the chat itself) and, when
// a value genuinely needs typing — a custom name, an amount, a phone number — opens a sheet.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Avatar, BackPath, Check, Field, PrimaryButton, Sheet, card } from './ada'
import { amountOf, cleanAmount, initials, localPhone, toE164 } from '../lib/format'
import { useContacts, type Contact } from '../lib/goalStore'
import { useVisualViewport } from '../lib/useVisualViewport'
import { AddContact, EditContactSheet } from './contacts'

/* ---------- engine ---------- */

export type ChatApi<D> = {
  d: D
  /** Update the draft without moving on (e.g. while the user is still picking). */
  set: (patch: Partial<D>) => void
  /** Update the draft and advance to the next applicable step. */
  commit: (patch?: Partial<D>) => void
}

export type ChatStep<D> = {
  id: string
  /** Skip this step when it doesn't apply to the current draft. */
  when?: (d: D) => boolean
  /** Ada's side of the conversation. `active` is false once the step has been answered. */
  ask: (d: D, api: ChatApi<D>, active: boolean) => ReactNode
  /** The user's answer, shown as their bubble once the step is done. Return null for none. */
  echo?: (d: D) => ReactNode
  /** The quick replies shown above the input while this step is the current one. */
  replies: (api: ChatApi<D>) => ReactNode
  /** Handle a typed answer. Omit for choice-only steps (the input is disabled). */
  onText?: (text: string, api: ChatApi<D>) => void
  /** Placeholder for the input when `onText` is set. */
  placeholder?: string
  /** Keyboard hint for the input. */
  inputMode?: 'text' | 'decimal'
  /** Hide the text input for this step (pick-only). */
  hideInput?: boolean
  /** Render Ada's message full-width with no avatar — for wide summary cards that the
   *  avatar would otherwise squeeze. Only the step that opts in loses its avatar. */
  fullBleed?: boolean
}

export function ChatFlow<D>({
  title,
  onExit,
  onUseForm,
  steps,
  d,
  set,
}: {
  title: string
  onExit: () => void
  onUseForm?: () => void
  steps: ChatStep<D>[]
  d: D
  set: (patch: Partial<D>) => void
}) {
  const applicable = useMemo(() => steps.filter((s) => !s.when || s.when(d)), [steps, d])
  // The frontier is the furthest (still-unanswered) question. When the user taps a past answer
  // to change it, `editingId` points at that step; committing the edit keeps every other answer
  // and drops straight back to the frontier.
  // The frontier is the furthest (still-unanswered) question. Tapping a past answer sets
  // `editingId`: the whole conversation stays on screen and only the dock switches to that one
  // question. Committing the change keeps every other answer and returns to the frontier.
  const [frontierId, setFrontierId] = useState(applicable[0]?.id)
  const [editingId, setEditingId] = useState<string | null>(null)
  const frontierIdx = Math.max(0, applicable.findIndex((s) => s.id === frontierId))
  const activeId = editingId ?? frontierId
  const active = applicable.find((s) => s.id === activeId)

  const api: ChatApi<D> = {
    d,
    set,
    commit: (patch) => {
      const next = patch ? { ...d, ...patch } : d
      if (patch) set(patch)
      const list = steps.filter((s) => !s.when || s.when(next))
      if (editingId) {
        setEditingId(null)
        // If the edit changed a branch so the old frontier no longer applies, resume just after
        // the step that was edited; otherwise return to exactly where the user left off.
        if (!list.some((s) => s.id === frontierId)) {
          const here = list.findIndex((s) => s.id === editingId)
          setFrontierId(list[here + 1]?.id ?? frontierId)
        }
      } else {
        const here = list.findIndex((s) => s.id === frontierId)
        setFrontierId(list[here + 1]?.id ?? frontierId)
      }
    },
  }

  // Thinking/typing animation disabled for now — questions appear immediately.
  const thinking = false

  // Scroll only the message thread — never the document — so the fixed header stays put.
  const threadRef = useRef<HTMLDivElement>(null)
  // The scroll anchor. Default behaviour is to scroll to the end (the normal forward flow).
  // While editing a past answer, this ref points at that answer's bubble so the thread holds
  // it — and the question above it — in view instead of snapping back to the bottom. A null
  // `editRef.current` *is* the 'end' anchor, so every existing call site stays correct.
  const editRef = useRef<HTMLDivElement>(null)
  const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const scrollToAnchor = (smooth = true) => {
    const t = threadRef.current
    if (!t) return
    const behavior: ScrollBehavior = smooth && !prefersReduced() ? 'smooth' : 'auto'
    const anchor = editRef.current
    if (!anchor) {
      t.scrollTo({ top: t.scrollHeight, behavior })
      return
    }
    // The thread's client height already excludes the header and the docked composer, and
    // getBoundingClientRect keeps this correct no matter the current scroll offset.
    // Frame the edited answer *with Ada's question above it* (its previous sibling — the
    // wrapper is `display: contents`): the question's top sits just under the header. If the
    // pair is taller than the visible band, keep the answer itself fully on screen instead.
    const band = t.clientHeight
    const gap = 16
    const tTop = t.getBoundingClientRect().top
    const question = anchor.previousElementSibling as HTMLElement | null
    const qTop = (question ?? anchor).getBoundingClientRect().top - tTop
    const aBottom = anchor.getBoundingClientRect().bottom - tTop
    let delta = qTop - gap
    if (aBottom - delta > band - gap) delta = aBottom - (band - gap)
    const top = Math.min(t.scrollHeight - band, Math.max(0, t.scrollTop + delta))
    t.scrollTo({ top, behavior })
  }
  // Keep the anchor in view as the conversation grows, or as an edit opens/closes. On the
  // forward flow this runs synchronously (scroll to the new bottom, exactly as before); when
  // an edit engages we wait for the edited bubble (and the swapped dock) to lay out first.
  useLayoutEffect(() => {
    if (!editingId) {
      scrollToAnchor()
      return
    }
    // Edit mode: the dock swaps to the edited step's controls, which can change its height
    // (and so the thread's). Frame the answer next frame, then once more after the dock's
    // fade settles, and move focus to the answer so it's clearly the one being changed.
    const raf = requestAnimationFrame(() => {
      scrollToAnchor()
      editRef.current?.querySelector('button')?.focus({ preventScroll: true })
    })
    const settle = setTimeout(() => scrollToAnchor(), 260)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(settle)
    }
  }, [frontierId, thinking, editingId])

  // Re-pin to the current anchor. Called only on focus and when the keyboard actually opens
  // (via ChatShell → useVisualViewport) — never from raw scroll/resize noise. Defer a frame
  // (and once more after ~150ms) so it runs after iOS finishes its own animation. In edit
  // mode the keyboard-driven re-pins reuse the viewport hook's two-stage settle, re-running
  // this against the edit anchor until the resize steadies — no extra timer of our own.
  const bumpIntoView = () => {
    requestAnimationFrame(() => scrollToAnchor())
    setTimeout(() => scrollToAnchor(), 150)
  }

  const [text, setText] = useState('')
  useEffect(() => setText(''), [activeId])
  const canSend = !!active?.onText && text.trim().length > 0
  const send = () => {
    if (!canSend) return
    active!.onText!(text.trim(), api)
    setText('')
  }

  return (
    <ChatShell
      title={title}
      onExit={onExit}
      onUseForm={onUseForm}
      threadRef={threadRef}
      onKeyboardOpen={bumpIntoView}
      footer={
        active && (
          <ChatComposer>
            {/* Keep the bar in place while Ada "thinks"; the replies just fade in once the question lands. */}
            <motion.div
              className="pb-1"
              animate={{ opacity: thinking && !editingId ? 0 : 1 }}
              transition={{ duration: 0.2 }}
            >
              {active.replies(api)}
            </motion.div>
            {!active.hideInput && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  send()
                }}
                className="mt-3 flex items-center gap-2"
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onFocus={() => bumpIntoView()}
                  inputMode={active.inputMode === 'decimal' ? 'decimal' : 'text'}
                  placeholder={active.onText ? active.placeholder ?? 'Type your answer' : 'Type or tap a suggestion above'}
                  /* text-base (16px) stops iOS auto-zooming — and the extra layout shift — on focus. */
                  className="h-[48px] min-w-0 flex-1 rounded-full border border-[#d5dedf] bg-[#f4f6f7] px-4 text-base text-ink outline-none transition focus:border-ada focus:bg-white placeholder:text-[#a3adae]"
                />
                <button
                  type="submit"
                  aria-label="Send"
                  disabled={!canSend}
                  className="grid size-[48px] shrink-0 place-items-center rounded-full bg-ada text-white transition active:brightness-110 disabled:bg-[#c5d0d1]"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </button>
              </form>
            )}
          </ChatComposer>
        )
      }
    >
      <div className="flex flex-col gap-3 px-4 py-5">
        {applicable.map((s, i) => {
          if (i > frontierIdx) return null
          const isFrontier = i === frontierIdx
          const answered = i < frontierIdx
          // Hold back the frontier question while Ada "thinks" (never during an edit — the whole
          // conversation stays visible then).
          if (isFrontier && thinking && !editingId) return null
          const editing = s.id === editingId
          return (
            <div key={s.id} className="contents">
              <AdaRow fullBleed={s.fullBleed}>{s.ask(d, api, isFrontier && !editingId)}</AdaRow>
              {answered && s.echo?.(d) ? (
                <MeRow ref={editing ? editRef : null} editing={editing} onEdit={() => setEditingId(s.id)}>
                  {s.echo(d)}
                </MeRow>
              ) : null}
            </div>
          )
        })}
        {thinking && !editingId && (
          <AdaRow>
            <Typing />
          </AdaRow>
        )}
      </div>
    </ChatShell>
  )
}

/* ---------- shell ---------- */

/**
 * The height-constrained frame shared by every conversational flow (goal, circle,
 * onboarding). A flex column: fixed header, one scrollable thread, and a docked
 * footer — all sized to the *visual* viewport via {@link useVisualViewport}, so the
 * keyboard never clips the header or leaves dead space below the composer. The only
 * scroll container is the thread; the document stays locked while this is mounted.
 */
export function ChatShell({
  title,
  onExit,
  onUseForm,
  threadRef,
  onKeyboardOpen,
  footer,
  children,
}: {
  title: string
  onExit: () => void
  onUseForm?: () => void
  /** The thread element — the single scroll container; flows scroll it, nothing else. */
  threadRef?: RefObject<HTMLDivElement | null>
  /** Fired when the keyboard actually opens, so the flow can re-pin the thread. */
  onKeyboardOpen?: () => void
  /** The docked footer (chips + input). Rendered as a flex sibling below the thread. */
  footer?: ReactNode
  children: ReactNode
}) {
  const shellRef = useRef<HTMLDivElement>(null)
  useVisualViewport(shellRef, onKeyboardOpen)
  return (
    <div
      ref={shellRef}
      /* Size + position live in `.chat-shell` (index.css): position:fixed, anchored to
         the visual viewport via --vv-top / --chat-vh so iOS can't pan the header away. */
      className="chat-shell font-ada flex w-full flex-col overflow-hidden bg-[#f4f6f7]"
    >
      <header className="ada-card-gradient shrink-0 pt-[env(safe-area-inset-top)] text-white">
        <div className="flex h-[60px] items-center justify-between px-2">
          <button type="button" aria-label="Back" onClick={onExit} className="grid size-11 place-items-center rounded-full active:bg-white/10">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <BackPath />
            </svg>
          </button>
          <h1 className="text-[17px] font-semibold">{title}</h1>
          {onUseForm ? (
            <button type="button" onClick={onUseForm} className="h-11 rounded-full px-3 text-[14px] font-semibold text-white/90 active:opacity-60">
              Use form
            </button>
          ) : (
            <span className="size-11" />
          )}
        </div>
      </header>

      {/* The one scroll container. `min-h-0` lets it shrink inside the flex column so it,
          rather than the document, absorbs the overflow; the footer is a sibling below. */}
      <div
        ref={threadRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain bg-cover bg-center bg-no-repeat"
        /* The patterned wallpaper sits on the scroll container itself (default
           background-attachment), so it stays put while messages scroll over it. A flat
           tint is layered on top of it as an overlay so the pattern recedes behind the
           bubbles — raise/lower the alpha to make it fainter/stronger. */
        style={{
          WebkitOverflowScrolling: 'touch',
          backgroundImage: "linear-gradient(rgba(244, 246, 247, 0.7), rgba(244, 246, 247, 0.7)), url('/illustrations/chat-bg.jpg')",
        }}
      >
        <div className="mx-auto flex min-h-full max-w-[560px] flex-col">{children}</div>
      </div>

      {footer}
    </div>
  )
}

/** The docked chips + input panel: a flex sibling below the thread, never `position: fixed`. */
function ChatComposer({ children }: { children: ReactNode }) {
  return (
    <div className="chat-composer shrink-0 border-t border-[#e6ebec] bg-white px-4 pt-3">
      <div className="mx-auto w-full max-w-[560px]">{children}</div>
    </div>
  )
}

/* ---------- message bubbles ---------- */

function AdaMark() {
  return (
    <span className="grid size-[32px] shrink-0 place-items-center self-end overflow-hidden rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.12)] ring-1 ring-[#e6ebec]">
      <img src="/brand/adawise-logo.png" alt="Ada" width={22} height={22} className="size-[22px] object-contain" />
    </span>
  )
}

function AdaRow({ children, fullBleed }: { children: ReactNode; fullBleed?: boolean }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className={fullBleed ? 'flex' : 'flex items-end gap-2'}>
      {!fullBleed && <AdaMark />}
      <div className={fullBleed ? 'min-w-0 w-full' : 'min-w-0 max-w-[85%]'}>{children}</div>
    </motion.div>
  )
}

function MeRow({ children, onEdit, editing, ref }: { children: ReactNode; onEdit?: () => void; editing?: boolean; ref?: Ref<HTMLDivElement> }) {
  return (
    <motion.div ref={ref} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="flex justify-end">
      <button
        type="button"
        onClick={onEdit}
        aria-label="Edit this answer"
        className="group flex max-w-[85%] items-center gap-[6px] text-left transition active:opacity-80"
      >
        <span className={`transition ${editing ? 'text-ada' : 'text-[#9fb0b2] group-hover:text-ada'}`}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </span>
        {/* The ring/offset are box-shadow only — no layout shift, so the scroll target never
            moves out from under itself when edit mode toggles. */}
        <span
          className={`rounded-[18px] rounded-br-[6px] bg-ada px-4 py-[10px] text-[15px] font-medium leading-snug text-white transition ${
            editing ? 'ring-2 ring-ada/40 ring-offset-2 ring-offset-[#f4f6f7]' : ''
          }`}
        >
          {children}
        </span>
      </button>
    </motion.div>
  )
}

/** Animated "Ada is typing" dots, shown while a question is being prepared. */
function Typing() {
  return (
    <div className="inline-flex items-center gap-[6px] rounded-[18px] rounded-bl-[6px] bg-white px-[18px] py-[15px] shadow-[0_2px_10px_rgba(0,0,0,0.05)]">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="block size-[9px] rounded-full bg-ada"
          animate={{ y: [0, -6, 0], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 0.8, repeat: Infinity, repeatType: 'loop', ease: 'easeInOut', delay: i * 0.18 }}
        />
      ))}
    </div>
  )
}

/** Ada's default text bubble. Use for prompts; rich cards can be passed to `ask` directly. */
export function Say({ children }: { children: ReactNode }) {
  return <div className="rounded-[18px] rounded-bl-[6px] bg-white px-4 py-[10px] text-[15px] leading-snug text-ink shadow-[0_2px_10px_rgba(0,0,0,0.05)]">{children}</div>
}

/** The user's answer bubble (for custom-rendered echoes). */
export function Said({ children }: { children: ReactNode }) {
  return <>{children}</>
}

/* ---------- quick replies ---------- */

/** Quick replies sit just above the input and wrap onto as many rows as needed. */
export function Replies({ children, center }: { children: ReactNode; center?: boolean }) {
  return <div className={`flex flex-wrap items-center gap-2 ${center ? 'justify-center' : ''}`}>{children}</div>
}

export function Reply({ onClick, selected, children, ariaLabel, className }: { onClick: () => void; selected?: boolean; children: ReactNode; ariaLabel?: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`inline-flex h-[42px] items-center gap-1 rounded-full border px-[18px] text-[14.5px] font-semibold leading-none transition active:scale-[0.97] ${
        selected ? 'border-ada bg-ada text-white' : 'border-[#cfe2de] bg-white text-ada-dark active:bg-ada-soft'
      } ${className ?? ''}`}
    >
      {children}
    </button>
  )
}

/** Stacked full-width replies, for longer choices (e.g. goal types). */
export function ReplyStack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2">{children}</div>
}

/* ---------- input sheets (the fallback for genuine free text) ---------- */

export function TextReplySheet({
  open,
  title,
  label,
  placeholder,
  maxLength,
  initial = '',
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  label: string
  placeholder?: string
  maxLength?: number
  initial?: string
  onClose: () => void
  onSubmit: (value: string) => void
}) {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    if (open) setValue(initial)
  }, [open, initial])
  const ok = value.trim().length >= 2
  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{title}</h2>
      <div className="mt-4">
        <Field label={label} placeholder={placeholder} maxLength={maxLength} value={value} autoFocus onChange={(e) => setValue(e.target.value)} />
      </div>
      <div className="mt-5">
        <PrimaryButton disabled={!ok} onClick={() => ok && (onSubmit(value.trim()), onClose())}>
          Use this
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

export function AmountReplySheet({
  open,
  title,
  min = 10,
  max,
  hint,
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  min?: number
  max?: number
  hint?: string
  onClose: () => void
  onSubmit: (value: number) => void
}) {
  const [value, setValue] = useState('')
  useEffect(() => {
    if (open) setValue('')
  }, [open])
  const amt = amountOf(value)
  const tooMuch = max !== undefined && amt > max
  const ok = amt >= min && !tooMuch
  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{title}</h2>
      <div className="mt-4">
        <Field
          label="Amount"
          placeholder="0.00"
          inputMode="decimal"
          prefix="GHS"
          value={value}
          autoFocus
          error={tooMuch}
          hint={tooMuch ? "Can't be more than your target" : hint ?? `Minimum GHS ${min}`}
          onChange={(e) => setValue(cleanAmount(e.target.value))}
        />
      </div>
      <div className="mt-5">
        <PrimaryButton disabled={!ok} onClick={() => ok && (onSubmit(amt), onClose())}>
          Use this amount
        </PrimaryButton>
      </div>
    </Sheet>
  )
}

/** A light wrapper so rich cards (summaries, reviews) sit neatly as an Ada message. */
export function AdaCard({ children }: { children: ReactNode }) {
  return <div className={`${card} overflow-hidden`}>{children}</div>
}

/** Asked when the user leaves a half-finished goal/circle: keep editing or discard. */
export function DiscardSheet({
  open,
  title,
  text,
  onKeep,
  onDiscard,
}: {
  open: boolean
  title: string
  text: string
  onKeep: () => void
  onDiscard: () => void
}) {
  return (
    <Sheet open={open} onClose={onKeep} label={title}>
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{title}</h2>
      <p className="mt-1 text-[14px] leading-relaxed text-muted">{text}</p>
      <div className="mt-5 flex flex-col gap-2">
        <PrimaryButton onClick={onKeep}>Keep going</PrimaryButton>
        <button type="button" onClick={onDiscard} className="h-[50px] w-full rounded-full text-[15px] font-semibold text-[#d03b3b] active:bg-[#fdeaea]">
          Leave
        </button>
      </div>
    </Sheet>
  )
}

/** A centred pop-up dialog (used for choices that deserve more room than a quick reply). */
export function Modal({ open, onClose, label, title, children }: { open: boolean; onClose: () => void; label: string; title?: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const sc = document.querySelector<HTMLElement>('[data-scroll-root]')
    if (!sc) return
    sc.style.overflow = 'hidden'
    return () => {
      sc.style.overflow = ''
    }
  }, [open])

  const shell = document.getElementById('app-shell')
  const content = (
    <AnimatePresence>
      {open && (
        <div className="absolute inset-0 z-50 grid place-items-center p-5">
          <motion.div className="absolute inset-0 bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="font-ada relative max-h-[85%] w-full max-w-[400px] overflow-y-auto rounded-[24px] bg-white p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)]"
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            {title && (
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 className="text-[20px] font-bold text-ada-dark">{title}</h2>
                <button type="button" aria-label="Close" onClick={onClose} className="-mr-1 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-muted active:bg-[#eef2f4]">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
  return shell ? createPortal(content, shell) : content
}

/* ---------- people picker (partners / circle members) ---------- */

export function PeopleSheet({
  open,
  title,
  subtitle,
  action,
  min = 1,
  max,
  selected,
  onClose,
  onDone,
}: {
  open: boolean
  title: string
  subtitle: string
  /** Label on the confirm button. */
  action: string
  /** How many people must be chosen before confirming. */
  min?: number
  /** How many people can be chosen in total. */
  max: number
  selected: Contact[]
  onClose: () => void
  onDone: (people: Contact[]) => void
}) {
  const contacts = useContacts()
  const [list, setList] = useState<Contact[]>(selected)
  const [editing, setEditing] = useState<Contact | null>(null)
  useEffect(() => {
    if (open) setList(selected)
  }, [open, selected])

  const full = list.length >= max
  const has = (phone: string) => list.some((p) => toE164(p.phone) === toE164(phone))
  const add = (c: Contact) => !full && !has(c.phone) && setList((l) => [...l, c])
  const remove = (phone: string) => setList((l) => l.filter((p) => toE164(p.phone) !== toE164(phone)))
  const toggle = (c: Contact) => (has(c.phone) ? remove(c.phone) : add(c))

  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <h2 className="mt-4 text-[20px] font-bold text-ada-dark">{title}</h2>
      <p className="mt-1 text-[14px] text-muted">{subtitle}</p>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-[14px] font-semibold text-ada-dark">{contacts.length ? 'Your contacts' : 'Add someone'}</p>
        <span className={`rounded-full px-2 py-[2px] text-[12px] font-semibold ${full ? 'bg-ada text-white' : 'bg-[#e6ebec] text-muted'}`}>
          {list.length} of {max}
        </span>
      </div>

      {contacts.length > 0 && (
        <div className={`${card} mt-2 divide-y divide-[#eef0f1] overflow-hidden`}>
          {contacts.map((c) => {
            const on = has(c.phone)
            const blocked = full && !on
            return (
              <button
                key={c.phone}
                type="button"
                aria-pressed={on}
                disabled={blocked}
                onClick={() => toggle(c)}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${blocked ? 'opacity-40' : ''}`}
              >
                <Avatar initials={initials(c.name)} size={38} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">{c.name}</span>
                  <span className="block text-[13px] text-muted">{localPhone(c.phone)}</span>
                </span>
                <Check on={on} />
              </button>
            )
          })}
        </div>
      )}

      {!full && (
        <AddContact
          key={contacts.length === 0 ? 'first' : 'more'}
          defaultOpen={contacts.length === 0}
          taken={list.map((p) => p.phone)}
          action="Add"
          fromPhone
          onAdd={add}
        />
      )}

      {list.length > 0 && (
        <>
          <p className="mt-6 text-[14px] font-semibold text-ada-dark">Selected</p>
          <div className={`${card} mt-2 divide-y divide-[#eef0f1] overflow-hidden`}>
            {list.map((p) => (
              <div key={p.phone} className="flex items-center gap-3 px-4 py-3">
                <Avatar initials={initials(p.name)} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink">{p.name}</span>
                  <span className="block text-[12.5px] text-muted">{localPhone(p.phone)}</span>
                </span>
                <button type="button" onClick={() => setEditing(p)} className="h-8 rounded-full px-3 text-[13px] font-semibold text-ada active:bg-ada-soft">
                  Edit
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => remove(p.phone)}
                  className="grid size-8 place-items-center rounded-full text-muted active:bg-[#eef2f4]"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <EditContactSheet
        person={editing}
        taken={list.map((p) => p.phone)}
        title="Edit details"
        onSave={(u) => editing && setList((l) => l.map((x) => (toE164(x.phone) === toE164(editing.phone) ? u : x)))}
        onClose={() => setEditing(null)}
      />

      <div className="mt-5">
        <PrimaryButton disabled={list.length < min} onClick={() => (onDone(list), onClose())}>
          {list.length < min ? `Add ${min - list.length} more` : action}
        </PrimaryButton>
      </div>
    </Sheet>
  )
}
