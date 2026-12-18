import { useEffect, useState, useRef } from 'react'
import { Aperture } from '@/components/Brand'
import { Icon } from '@/components/Icon'
import { WA } from '@/data/config'
import { FlowSteps } from '@/features/booking/FlowSteps'
import { useCountdown } from '@/features/booking/booking-state'
import { fmt, dateLabel, endTime } from '@/lib/format'
import { Link } from '@/lib/router'

type PaymentStatus = 'PENDING' | 'MENUNGGU_KONFIRMASI' | 'PAID' | 'DITOLAK' | null
type PaymentType = 'DP' | 'PELUNASAN'

export function PaymentPage() {
  const [toast, setToast] = useState('')
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [booking, setBooking] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [payments, setPayments] = useState<any[]>([])
  
  const queryParams = new URLSearchParams(window.location.search)
  const invoiceCode = queryParams.get('code') || 'CMP-0001'
  const urlToken = queryParams.get('token') || ''
  const token = urlToken || sessionStorage.getItem(`campose-bk-token-${invoiceCode}`) || ''
  const qs = token ? `?token=${encodeURIComponent(token)}` : ''
  const BASE_URL = import.meta.env.VITE_API_URL

  const dpPayment = payments.find(p => p.type === 'DP')
  const pelunasanPayment = payments.find(p => p.type === 'PELUNASAN')
  
  const activePayment = dpPayment?.status !== 'PAID' ? dpPayment : pelunasanPayment
  const activeType = activePayment?.type as PaymentType || 'DP'
  const isDP = activeType === 'DP'
  
  const deadlineSeconds = isDP
    ? (booking?.dpDeadline
        ? Math.max(0, Math.floor((new Date(booking.dpDeadline).getTime() - Date.now()) / 1000))
        : 15 * 60)
    : 24 * 3600 - 60
  const cd = useCountdown(deadlineSeconds)

  useEffect(() => {
    if (urlToken) {
      sessionStorage.setItem(`campose-bk-token-${invoiceCode}`, urlToken)
    }
    const init = async () => {
      try {
        const bookingRes = await fetch(`${BASE_URL}/api/v1/bookings/${invoiceCode}${qs}`)
        if (bookingRes.status === 403 || bookingRes.status === 404) {
          setLoading(false)
          return
        }
        const bookingData = await bookingRes.json()
        if (bookingRes.ok && bookingData.data) {
          setBooking(bookingData.data)
        }

        const paymentsRes = await fetch(`${BASE_URL}/api/v1/bookings/${invoiceCode}/payments/list${qs}`)
        if (paymentsRes.ok) {
          const paymentsData = await paymentsRes.json()
          setPayments(paymentsData.data || [])
        }
      } catch (e) {
        console.error('Init error:', e)
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [invoiceCode, qs, urlToken])

  const hasBooking = Boolean(booking)
  useEffect(() => {
    if (!hasBooking) return
    const poll = async () => {
      try {
        const res = await fetch(`${BASE_URL}/api/v1/bookings/${invoiceCode}/payments/list${qs}`)
        if (res.ok) {
          const data = await res.json()
          setPayments(data.data || [])
        }
      } catch (e) { }
    }
    const interval = setInterval(poll, 5000)
    return () => clearInterval(interval)
  }, [invoiceCode, qs, hasBooking])

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (activePayment?.status === 'MENUNGGU_KONFIRMASI') {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [activePayment?.status])

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 3000)
      return () => clearTimeout(t)
    }
  }, [toast])

  const copy = (v: string, label: string) => {
    navigator.clipboard?.writeText(v.replace(/\s/g, ''))
    setToast(`Nomor ${label} disalin!`)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  const handleUpload = async () => {
    if (!file || !activePayment?.id) return
    setUploading(true)
    try {
      const form = new FormData()
      form.append('proof', file)
      const res = await fetch(`${BASE_URL}/api/v1/payments/${activePayment.id}/upload-proof${qs}`, {
        method: 'POST',
        body: form,
      })
      const data = await res.json()
      if (res.ok) {
        setToast('Bukti pembayaran berhasil diunggah! Menunggu konfirmasi admin.')
        setPreview(null)
        setFile(null)
        setPayments(payments.map(p => 
          p.id === activePayment.id ? { ...p, status: 'MENUNGGU_KONFIRMASI' } : p
        ))
      } else {
        setToast(data.error?.message || 'Gagal mengunggah bukti.')
      }
    } catch {
      setToast('Terjadi kesalahan. Coba lagi.')
    } finally {
      setUploading(false)
    }
  }

  if (loading) return (
    <div className="min-h-screen grid place-items-center bg-white">
      <div className="text-center">
        <Icon n="clock" s={40} className="animate-spin text-brand mx-auto" />
        <p className="mt-4 text-ink/60 font-medium">Memuat data pembayaran...</p>
      </div>
    </div>
  )

  if (!booking) return (
    <div className="min-h-screen grid place-items-center bg-white">
      <div className="text-center max-w-md px-6">
        <h1 className="text-2xl font-bold text-ink">Booking Tidak Ditemukan</h1>
        <p className="mt-2 text-ink/60">Maaf, data pesanan dengan kode #{invoiceCode} tidak ditemukan di sistem kami.</p>
        <Link to="/" className="btn btn-primary mt-6">Kembali ke Beranda</Link>
      </div>
    </div>
  )

  const dateStr = dateLabel(new Date(booking.eventDate).getMonth() + 1, new Date(booking.eventDate).getDate())
  const rangeStr = `${booking.startTime} – ${booking.endTime} WIB`
  
  const dpAmount = dpPayment?.amount || booking.dpAmount
  const pelunasanAmount = pelunasanPayment?.amount || (booking.total - dpAmount)

  if (booking.status === 'TERKONFIRMASI') {
    return (
      <section className="silk-light py-8 md:py-12 md:min-h-[900px]">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8">
          <FlowSteps step={4} />
          <div className="pop mt-8 md:mt-10 max-w-[720px] mx-auto card p-6 md:p-12 text-center">
            <span className="w-24 h-24 rounded-full bg-[#e3f7ec] text-[#1fa463] grid place-items-center mx-auto">
              <Icon n="check" s={48} />
            </span>
            <h1 className="mt-6 text-[28px] md:text-4xl font-extrabold uppercase">
              Pembayaran <span className="text-royal">Dikonfirmasi</span>
            </h1>
            <p className="mt-3 text-ink/70">
              Terima kasih, {booking.customerName.split(' ')[0]}! Booking kamu sudah dikonfirmasi oleh admin. Detail dikirim ke {booking.email}.
            </p>
            <div className="mt-8 ticket bg-[#f6faff] rounded-2xl p-5 md:p-6 text-left grid grid-cols-1 md:grid-cols-2 gap-y-1 md:gap-y-3 text-sm break-words">
              <span className="text-ink/55">Nama Customer</span>
              <b className="md:text-right mb-2 md:mb-0">{booking.customerName}</b>
              <span className="text-ink/55">Email</span>
              <b className="md:text-right mb-2 md:mb-0">{booking.email}</b>
              <span className="text-ink/55">Invoice</span>
              <b className="md:text-right mb-2 md:mb-0">#{invoiceCode} · LUNAS</b>
              <span className="text-ink/55">Paket</span>
              <b className="md:text-right mb-2 md:mb-0">Photobooth {booking.package.name}</b>
              <span className="text-ink/55">Jadwal</span>
              <b className="md:text-right mb-2 md:mb-0">{dateStr}, {rangeStr}</b>
              <span className="text-ink/55">Lokasi</span>
              <b className="md:text-right mb-2 md:mb-0">{booking.location}</b>
              <span className="text-ink/55">Total dibayar</span>
              <b className="md:text-right text-royal mb-2 md:mb-0">{fmt(booking.total)}</b>
            </div>
            <div className="mt-8 flex flex-col md:flex-row gap-3 md:gap-4 justify-center">
              <a href={WA} target="_blank" rel="noreferrer" className="btn btn-primary !h-14">
                <Icon n="chat" s={18} /> Chat WhatsApp CS
              </a>
            </div>
            <Link to="/" className="inline-block mt-6 text-sm text-brand font-medium underline">
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      </section>
    )
  }

  if (activePayment?.status === 'MENUNGGU_KONFIRMASI') {
    return (
      <section className="silk-light py-8 md:py-12 md:min-h-[900px]">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8">
          <FlowSteps step={3} />
          <div className="mt-8 md:mt-10 max-w-[600px] mx-auto card p-6 md:p-12 text-center">
            <span className="w-20 h-20 rounded-full bg-[#FFF4D6] text-[#9a6700] grid place-items-center mx-auto">
              <Icon n="clock" s={40} />
            </span>
            <h1 className="mt-6 text-2xl md:text-3xl font-extrabold uppercase">
              Menunggu <span className="text-royal">Konfirmasi Admin</span>
            </h1>
            <p className="mt-3 text-ink/70 text-sm">
              Bukti pembayaran {isDP ? 'DP 50%' : 'pelunasan'} kamu sudah kami terima dan sedang diverifikasi oleh tim kami.
              Biasanya proses ini membutuhkan waktu <b>1×24 jam</b>.
            </p>
            <div className="mt-6 p-4 rounded-2xl bg-[#FFF4D6] text-[#9a6700] text-sm space-y-2">
              <div><b>Customer:</b> {booking.customerName}</div>
              <div><b>Email:</b> {booking.email}</div>
              <div><b>Invoice:</b> #{invoiceCode} &nbsp;·&nbsp; <b>Jumlah:</b> {fmt(activePayment.amount)}</div>
            </div>
            <p className="mt-6 text-xs text-ink/50">Halaman ini akan otomatis ter-update saat admin mengkonfirmasi.</p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <i className="w-2 h-2 rounded-full bg-[#f5a524] animate-pulse" />
              <span className="text-sm text-ink/60">Memantau status pembayaran...</span>
            </div>
            <a href={WA} target="_blank" rel="noreferrer" className="btn btn-outline !h-12 mt-8 inline-flex">
              <Icon n="chat" s={18} /> Hubungi CS via WhatsApp
            </a>
          </div>
        </div>
      </section>
    )
  }

  const isRejected = activePayment?.status === 'DITOLAK'

  return (
    <section className="silk-light py-8 md:py-12 md:min-h-[900px]">
      <div className="max-w-[1280px] mx-auto px-5 md:px-8">
        <FlowSteps step={3} />

        {isRejected && (
          <div className="mt-6 max-w-[1100px] mx-auto p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm">
            <b>⚠️ Bukti pembayaran ditolak.</b>{activePayment?.adminNote ? ` Alasan: ${activePayment.adminNote}` : ''} Silakan upload ulang bukti yang benar.
          </div>
        )}

        <div className="mt-6 md:mt-8 grid grid-cols-1 md:grid-cols-[1fr_380px] gap-6 md:gap-8 items-start max-w-[1100px] mx-auto">
          <div className="space-y-5">
            {isDP && dpPayment?.status === 'PENDING' && (
              <div className="card p-5 md:p-6 bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-300">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg md:text-xl font-bold text-amber-900 flex items-center gap-2">
                      <Icon n="clock" s={24} />
                      Waktu Pembayaran DP Tersisa
                    </h3>
                    <p className="text-sm text-amber-800 mt-1">Booking akan otomatis dibatalkan jika DP tidak masuk dalam 15 menit</p>
                  </div>
                  <div className="text-center bg-white px-4 py-3 rounded-xl border-2 border-amber-400 shadow-sm">
                    <p className="text-3xl md:text-4xl font-extrabold text-amber-900 tabular-nums font-mono">{cd.m}:{cd.s}</p>
                    <p className="text-xs text-amber-700 mt-1 font-semibold">menit</p>
                  </div>
                </div>
              </div>
            )}
            
            <div className="card p-5 md:p-8">
              <h1 className="text-[28px] md:text-3xl font-extrabold uppercase">
                Pembayaran <span className="text-royal">{isDP ? 'DP 50%' : 'Pelunasan'}</span>
              </h1>
              
              <div className="mt-6 space-y-4 text-center">
                <p className="text-sm text-ink/60">Scan QRIS berikut lalu upload screenshot/bukti pembayaran:</p>
                <div className="inline-flex p-4 rounded-3xl border-2 border-[#d6e4f5] relative">
                  <Aperture size={120} />
                  <span className="text-xs text-ink/50 mt-2 block">QRIS Campose</span>
                </div>
                
                <div className="mt-5 p-4 rounded-2xl bg-blue-50 border-2 border-blue-300 text-center">
                  <p className="text-xs text-ink/60 mb-2">Nominal yang harus ditransfer sekarang:</p>
                  <div className="flex items-center justify-center gap-3">
                    <p className="text-2xl md:text-3xl font-extrabold text-brand">{fmt(activePayment?.amount || (isDP ? dpAmount : pelunasanAmount))}</p>
                    <button 
                      onClick={() => {
                        const amount = activePayment?.amount || (isDP ? dpAmount : pelunasanAmount)
                        navigator.clipboard?.writeText(amount.toString())
                        setToast('Nominal disalin ke clipboard!')
                      }}
                      className="btn btn-outline !h-10 !px-3 !text-xs"
                    >
                      <Icon n="copy" s={14} /> Salin
                    </button>
                  </div>
                  <p className="text-xs text-ink/60 mt-2">{isDP ? '(DP 50%)' : '(Sisa Pelunasan)'}</p>
                </div>
              </div>
            </div>

            <div className="card p-5 md:p-8">
              <h2 className="text-xl font-extrabold uppercase">Upload <span className="text-royal">Bukti Pembayaran</span></h2>
              <p className="mt-2 text-sm text-ink/60">
                Setelah transfer {fmt(activePayment?.amount || (isDP ? dpAmount : pelunasanAmount))}, upload screenshot/foto bukti pembayaran kamu (max 5MB, format JPG/PNG).
              </p>
              <div
                className="mt-5 border-2 border-dashed border-[#b8cbe3] rounded-2xl p-6 text-center cursor-pointer hover:border-brand transition"
                onClick={() => fileRef.current?.click()}
              >
                {preview ? (
                  <div className="space-y-3">
                    <img src={preview} alt="Preview bukti" className="max-h-48 mx-auto rounded-xl object-contain" />
                    <p className="text-sm text-ink/60">{file?.name}</p>
                    <button className="text-xs text-brand underline" onClick={(e) => { e.stopPropagation(); setPreview(null); setFile(null) }}>Ganti foto</button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Icon n="download" s={32} className="mx-auto text-brand opacity-60 rotate-180" />
                    <p className="text-sm font-medium text-brand">Klik untuk pilih file</p>
                    <p className="text-xs text-ink/50">JPG, PNG, WEBP · Maks 5MB</p>
                  </div>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />

              <button
                onClick={handleUpload}
                disabled={!file || uploading || !activePayment?.id}
                className="btn btn-primary w-full mt-5 !h-14 font-bold text-base justify-center items-center"
              >
                {uploading ? 'Mengunggah...' : 'Kirim Bukti Pembayaran'}
              </button>
              {!activePayment?.id && <p className="text-xs text-ink/50 text-center mt-2">Menghubungkan ke server...</p>}
            </div>
          </div>

          <aside className="card p-5 md:p-7 md:sticky md:top-28">
            <span className="inline-flex items-center gap-2 bg-[#FFF4D6] text-[#9a6700] text-sm font-semibold px-4 py-2 rounded-full">
              <i className="w-2 h-2 rounded-full bg-[#f5a524] animate-pulse" />{isDP ? 'Menunggu DP' : 'Menunggu Pelunasan'}
            </span>
            <dl className="mt-6 space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-ink/55">Nama</dt><dd className="font-semibold text-right">{booking.customerName}</dd></div>
              <div className="flex justify-between"><dt className="text-ink/55">Email</dt><dd className="font-semibold text-right break-all text-xs">{booking.email}</dd></div>
              <div className="flex justify-between"><dt className="text-ink/55">Invoice</dt><dd className="font-semibold">#{invoiceCode}</dd></div>
              <div className="flex justify-between"><dt className="text-ink/55">Paket</dt><dd className="font-semibold">Photobooth {booking.package.name}</dd></div>
              <div className="flex justify-between"><dt className="text-ink/55">Jadwal</dt><dd className="font-semibold text-right text-xs">{dateStr}<br />{rangeStr}</dd></div>
            </dl>
            <div className="my-5 border-t-2 border-dashed border-[#d6e4f5]" />
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink/55">Total Harga</dt>
                <dd className="font-semibold">{fmt(booking.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink/55">DP 50%</dt>
                <dd className="font-semibold">{fmt(dpAmount)}</dd>
              </div>
              <div className="flex justify-between items-start">
                <dt className="text-ink/55">Sisa Pelunasan</dt>
                <dd className="font-semibold text-right">
                  <div>{fmt(pelunasanAmount)}</div>
                  <div className="text-xs text-ink/50 font-normal mt-0.5">(Dibayar setelah DP dikonfirmasi admin)</div>
                </dd>
              </div>
            </dl>
            <div className="mt-5 pt-5 border-t-2 border-[#d6e4f5]">
              <div className="text-center">
                <p className="text-xs font-bold uppercase tracking-wider text-ink/60 mb-2">BAYAR SEKARANG</p>
                <p className="text-3xl md:text-4xl font-extrabold text-royal">{fmt(activePayment?.amount || (isDP ? dpAmount : pelunasanAmount))}</p>
                <p className="text-sm text-ink/60 mt-1">{isDP ? 'DP 50%' : 'Sisa Pelunasan'}</p>
              </div>
            </div>
            {isDP && dpPayment?.status === 'PENDING' && (
              <div className="mt-6 p-4 rounded-xl bg-[#f6faff] text-xs text-ink/60 space-y-1">
                <p>⏱ Batas waktu pembayaran DP:</p>
                <p className="text-2xl font-extrabold text-ink tabular-nums">{cd.h}:{cd.m}:{cd.s}</p>
              </div>
            )}
            {dpPayment?.status === 'PAID' && (
              <div className="mt-6 p-4 rounded-xl bg-green-50 border border-green-200 text-green-700 text-xs space-y-1">
                <p className="font-semibold">✓ DP Sudah Dikonfirmasi</p>
                <p>Silakan lanjut ke pembayaran Sisa Pelunasan.</p>
              </div>
            )}
          </aside>
        </div>
      </div>
      {toast && <div className="pop fixed top-24 left-1/2 -translate-x-1/2 bg-brand text-white px-6 py-3 rounded-full text-sm shadow-xl z-50 text-center w-max max-w-[90vw]">{toast}</div>}
    </section>
  )
}
