import { useEffect, useState } from 'react'
import { Aperture } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { WA } from '@/data/config'
import { DStatus } from '@/data/schedule'
import { useBooking } from '@/features/booking/booking-state'
import { navigate, usePath } from '@/lib/router'

export type Msg = {
  from: 'bot' | 'me'
  text: string
  act?: { label: string; kind: 'book' | 'wa' | 'photobox' | 'kemitraan'; day?: number; month?: number }
}

export const STATUS_TXT: Record<DStatus, string> = {
  tersedia: 'Tersedia',
  penuh: 'Penuh',
  dibooking: 'Sudah dibooking',
  lewat: 'Sudah lewat',
}

type BackendAction = {
  type: 'BOOK' | 'WHATSAPP' | 'PARTNERSHIP_FORM' | 'NONE'
  label?: string
}

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '')

function mapAction(a?: BackendAction): Msg['act'] {
  if (!a || a.type === 'NONE') return undefined
  if (a.type === 'BOOK') return { label: a.label || 'Booking sekarang', kind: 'book' }
  if (a.type === 'WHATSAPP') return { label: a.label || 'Chat WhatsApp CS', kind: 'wa' }
  if (a.type === 'PARTNERSHIP_FORM') return { label: a.label || 'Isi formulir kemitraan', kind: 'kemitraan' }
  return undefined
}

function formatText(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={idx}>{part.slice(1, -1)}</em>
    }
    return part
  })
}

export function Assistant() {
  const { set } = useBooking()
  const path = usePath()
  const lift = path === '/detail-pesanan'
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      from: 'bot',
      text: 'Halo! Aku Asisten Campose. Mau cek tanggal Photobooth, lihat harga paket, atau cari lokasi Photobox?',
    },
  ])

  const send = async (q: string) => {
    const trimmed = q.trim()
    if (!trimmed || loading) return

    setMsgs((m) => [...m, { from: 'me', text: trimmed }])
    setText('')
    setLoading(true)

    try {
      const res = await fetch(`${API_BASE}/api/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, sessionId }),
      })

      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const json = await res.json()
      const data = json.data ?? json // antisipasi wrapper { data: ... } dari backend

      if (data.sessionId) setSessionId(data.sessionId)

      setMsgs((m) => [
        ...m,
        {
          from: 'bot',
          text: data.reply || 'Maaf, belum ada balasan dari asisten.',
          act: mapAction(data.action),
        },
      ])
    } catch (err) {
      console.error('[Assistant] Gagal menghubungi API chat:', err)
      setMsgs((m) => [
        ...m,
        {
          from: 'bot',
          text: 'Maaf, asisten sedang tidak bisa dihubungi. Coba lagi sebentar atau langsung chat CS kami ya.',
          act: { label: 'Chat WhatsApp CS', kind: 'wa' },
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const act = (a: NonNullable<Msg['act']>) => {
    if (a.kind === 'wa') return void window.open(WA, '_blank')
    if (a.kind === 'photobox') {
      setOpen(false)
      return navigate('/photobox')
    }
    if (a.kind === 'kemitraan') {
      setOpen(false)
      return navigate('/kemitraan')
    }
    if (a.day) set({ day: a.day, month: a.month!, time: null })
    setOpen(false)
    navigate(a.day ? '/detail-pesanan' : '/booking-photobooth')
  }

  useEffect(() => {
    document.getElementById('chat-end')?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs, open, loading])

  return (
    <div className={`fixed right-4 md:right-6 md:bottom-6 z-50 ${lift ? 'bottom-28' : 'bottom-5'}`}>
      {open && (
        <div className="pop fixed inset-x-3 top-20 bottom-24 md:absolute md:inset-auto md:bottom-20 md:right-0 md:w-[380px] md:h-[520px] bg-white rounded-3xl shadow-2xl border border-[#e3edf9] flex flex-col overflow-hidden">
          <div className="bg-brand text-white px-5 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-white grid place-items-center overflow-hidden">
                <Aperture size={36} />
              </span>
              <div>
                <div className="font-semibold leading-tight">Asisten Campose</div>
                <div className="text-xs text-white/80">{loading ? 'Sedang mengetik…' : 'Online · membalas instan'}</div>
              </div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Tutup" className="w-9 h-9 grid place-items-center rounded-full hover:bg-white/15">
              <Icon n="x" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#f6faff]">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.from === 'me' ? 'justify-end' : ''}`}>
                <div
                  className={`max-w-[85%] px-4 py-3 text-sm leading-relaxed rounded-2xl whitespace-pre-line ${
                    m.from === 'me' ? 'bg-brand text-white rounded-br-md' : 'bg-white border border-[#e3edf9] rounded-bl-md'
                  }`}
                >
                  {m.from === 'bot' ? formatText(m.text) : m.text}
                  {m.act && (
                    <button onClick={() => act(m.act!)} className="mt-3 w-full h-10 rounded-full bg-brand text-white font-semibold text-sm hover:bg-royal">
                      {m.act.label}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex">
                <div className="px-4 py-3 text-sm text-gray-500 bg-white border border-[#e3edf9] rounded-2xl rounded-bl-md">
                  Mengetik…
                </div>
              </div>
            )}
            <div id="chat-end" />
          </div>
          <div className="px-4 pt-3 flex flex-wrap gap-2 border-t border-[#e3edf9]">
            {['Cek tanggal Photobooth', 'Harga paket', 'Lokasi Photobox', 'Voucher', 'Hubungi CS'].map((q) => (
              <button
                key={q}
                disabled={loading}
                onClick={() => send(q)}
                className="h-9 px-4 rounded-full border border-brand text-brand text-[13px] font-medium hover:bg-brand hover:text-white transition disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
          <form
            className="p-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              send(text)
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={loading}
              placeholder="Tulis pesan… cth: harga paket 4 jam"
              className="field !h-11 !rounded-full text-sm"
            />
            <button
              disabled={loading}
              className="w-11 h-11 shrink-0 rounded-full bg-brand text-white grid place-items-center hover:bg-royal disabled:opacity-50"
              aria-label="Kirim"
            >
              <Icon n="send" s={18} />
            </button>
          </form>
        </div>
      )}
      <button
        onClick={() => setOpen(!open)}
        aria-label="Asisten AI"
        className="group w-14 h-14 md:w-auto md:h-16 md:pl-5 md:pr-6 justify-center rounded-full bg-brand text-white shadow-[0_14px_30px_-8px_rgba(26,118,210,.8)] flex items-center gap-3 font-semibold hover:bg-royal transition"
      >
        <Icon n="chat" s={26} /> <span className="hidden md:inline text-[15px]">Tanya Asisten</span>
      </button>
    </div>
  )
}