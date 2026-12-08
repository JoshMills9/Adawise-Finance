// Help & Support: reach the Adawise team over email, phone or WhatsApp.
import { useNavigate } from 'react-router-dom'
import { ADA_DARK, DetailHeader, card, goBack, type Icon } from '../components/ada'
import { AirtimeIcon, ChevronRight, LifebuoyIcon, MailIcon, WhatsAppIcon } from '../components/icons'
import { useThemeColor } from '../lib/useThemeColor'

// TODO: replace with the real Adawise support details.
const SUPPORT_EMAIL = 'support@theadawiseapp.com'
const SUPPORT_PHONE = '+233241380745'
const SUPPORT_WHATSAPP = '+233241380745' // international format, no spaces
const SUPPORT_SUBJECT = 'Adawise support request'

export function Support() {
  useThemeColor(ADA_DARK)
  const navigate = useNavigate()

  const email = () => {
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_SUBJECT)}`
  }
  const phone = () => {
    window.location.href = `tel:${SUPPORT_PHONE}`
  }
  const whatsapp = () => {
    const number = SUPPORT_WHATSAPP.replace(/[^0-9]/g, '')
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(SUPPORT_SUBJECT)}`, '_blank', 'noopener')
  }

  return (
    <div className="font-ada relative flex h-full flex-col bg-[#f4f6f7]">
      <main className="min-h-0 flex-1 overflow-y-auto pb-[calc(40px+env(safe-area-inset-bottom))]">
        <DetailHeader title="Help & Support" onBack={() => goBack(navigate, '/adawise/profile')}>
          <div className="flex flex-col items-center px-6 pb-10 pt-2 text-center">
            <span className="grid size-[76px] place-items-center rounded-full bg-white/10 ring-1 ring-white/20">
              <LifebuoyIcon size={44} />
            </span>
            <p className="mt-3 text-[20px] font-bold leading-tight">We're here to help</p>
            <p className="mt-2 text-[14px] text-white/75">Reach the Adawise team and we'll get back to you.</p>
          </div>
        </DetailHeader>

        <section className={`mx-4 mt-5 divide-y divide-[#eef0f1] overflow-hidden ${card}`}>
          <ContactRow
            icon={MailIcon}
            title="Email us"
            desc={SUPPORT_EMAIL}
            onClick={email}
          />
          <ContactRow
            icon={AirtimeIcon}
            title="Call us"
            desc={SUPPORT_PHONE}
            onClick={phone}
          />
          <ContactRow
            icon={WhatsAppIcon}
            title="Chat on WhatsApp"
            desc={SUPPORT_WHATSAPP}
            onClick={whatsapp}
          />
        </section>
      </main>
    </div>
  )
}

function ContactRow({ icon: I, title, desc, onClick }: { icon: Icon; title: string; desc: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-[15px] text-left active:bg-[#f7f9f9]">
      <span className="grid size-[40px] shrink-0 place-items-center rounded-full bg-ada-soft text-ada">
        <I size={21} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ada-dark">{title}</span>
        <span className="block truncate text-[13px] text-muted">{desc}</span>
      </span>
      <span className="text-dot">
        <ChevronRight size={18} />
      </span>
    </button>
  )
}
