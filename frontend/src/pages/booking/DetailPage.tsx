import type React from 'react'
import { useState, useEffect, type ReactNode } from 'react'
import { io as socketIO } from 'socket.io-client'
import { Icon } from '@/components/Icon'
import { FEATURES } from '@/data/catalog'
import {
  DStatus,
  SLOTS,
  isPastDate,
  isTodayDate,
  isPastSlot,
  isExceedingHours,
} from '@/data/schedule'
import { FlowSteps } from '@/features/booking/FlowSteps'
import { resolved, useBooking } from '@/features/booking/booking-state'
import { DAYS, MONTHS, dateLabel, endTime, fmt } from '@/lib/format'
import { occ } from '@/lib/image'
import { Link, navigate } from '@/lib/router'

const BASE_URL = import.meta.env.VITE_API_URL;

export function VoucherBox() {
  return null
}

const STAT: Record<DStatus, { l: string; cls: string }> = {
  tersedia: { l: 'Tersedia', cls: 'bg-[#e6f2ff] text-brand hover:bg-brand hover:text-white' },
  dibooking: { l: 'Sebagian Terisi', cls: 'bg-[#e6f2ff] text-brand hover:bg-brand hover:text-white' },
  penuh: { l: 'Penuh', cls: 'bg-[#ffe3e3] text-coral line-through cursor-not-allowed opacity-70' },
  lewat: { l: 'Sudah Lewat', cls: 'bg-slate-100 text-slate-300 line-through cursor-not-allowed opacity-40' },
}

const TNC = [
  'Pemesanan dianggap sah setelah bukti pembayaran DP diverifikasi dan di-ACC oleh admin.',
  'Reschedule maksimal 1x dan diajukan paling lambat H-3 sebelum acara, selebihnya dikenakan biaya.',
  'Waktu layanan dihitung sejak photobooth siap digunakan di lokasi acara.',
  'Keterlambatan akses venue akan mengurangi durasi layanan photobooth.',
  'Pelunasan dilakukan sesuai batas waktu yang tertera pada invoice pembayaran.',
  'Dengan melakukan pemesanan, pemesan dianggap telah menyetujui seluruh syarat dan ketentuan yang berlaku.',
]

const Section = ({ n, t, children }: { n: number; t: string; children: React.ReactNode }) => (
  <section className="card p-5 lg:p-9">
    <h2 className="flex items-center gap-4 text-xl lg:text-2xl font-bold pb-5 border-b-2 border-brand/25">
      <span className="w-11 h-11 rounded-full bg-brand text-white grid place-items-center shrink-0">{n}</span>{t}
    </h2>
    <div className="mt-7">{children}</div>
  </section>
)

const Req = () => <span className="text-coral font-bold" aria-hidden> *</span>
const L = ({ t, req, children }: { t: string; req?: boolean; children: React.ReactNode }) => (
  <label className="block text-sm font-medium">{t}{req && <Req />}<div className="mt-1.5">{children}</div></label>
)

export function DetailPage() {
  const { b, set } = useBooking()
  const [slide, setSlide] = useState(0)
  const [sheet, setSheet] = useState(false)
  const [loading, setLoading] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [waConfirmed, setWaConfirmed] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [voucherInput, setVoucherInput] = useState('')
  const [voucherMsg, setVoucherMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [applyingVoucher, setApplyingVoucher] = useState(false)

  const today = new Date()
  const currentMonth = today.getMonth() + 1
  const currentYear = today.getFullYear()
  const currentDay = today.getDate()

  const selectedYear = b.month < currentMonth ? currentYear + 1 : currentYear

  const first = new Date(selectedYear, b.month - 1, 1).getDay()
  const offset = (first + 6) % 7
  const dim = new Date(selectedYear, b.month, 0).getDate()

  const [dbMonthStatus, setDbMonthStatus] = useState<Record<string, { status: string; busyRanges?: any[] }>>({})
  const [slotsAvailability, setSlotsAvailability] = useState<Record<string, { available: boolean; reason?: string; availableUnits?: number }>>({})
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [dbPackages, setDbPackages] = useState<any[]>([])
  const [dbAddons, setDbAddons] = useState<any[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [terms, setTerms] = useState<string[]>(TNC)
  const [vouchers, setVouchers] = useState<Record<string, number>>({})
  const [blockedDates, setBlockedDates] = useState<Set<string>>(new Set())

  const selectedPkg = dbPackages.find((x) => x.id === b.pkg)
  const addonsList: { id: number; name: string; price: number; unit?: string | null }[] = dbAddons
    .map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      unit: item.unit,
    }))
    .sort((a, b) => {
      // "Tambah waktu" di paling atas
      if (a.name.includes('Tambah waktu')) return -1
      if (b.name.includes('Tambah waktu')) return 1
      return 0
    })

  let r: any = null
  try {
    r = resolved(b, dbPackages, dbAddons, vouchers)
  } catch (err) {
    r = null
  }

  const pkgPrice = selectedPkg?.price ?? 0
  const pkgTitle = selectedPkg?.name || '4 Jam'
  const pkgHours = selectedPkg?.hours ?? 4
  
  // Cari add-on waktu (pastikan pakai nama & harga yang benar)
  const extraTimeAddon = addonsList.find((addon) => addon.name === 'Tambah waktu' && addon.price === 600000)
  const extraHours = extraTimeAddon && b.addons.includes(extraTimeAddon.id) ? b.qty[extraTimeAddon.id] ?? 1 : 0
  const serviceHours = pkgHours + extraHours
  
  // Hitung harga saat ini (tanpa discount) - untuk rekomendasi
  const currentTotalRaw = pkgPrice + extraHours * 600000
  
  // Cari rekomendasi paket yang lebih hemat
  const recommendedPackage = extraTimeAddon && extraHours > 0
    ? [...dbPackages]
        .filter((pkg) => pkg.hours > pkgHours && pkg.hours <= serviceHours)
        .map((pkg) => ({
          pkg,
          extra: serviceHours - pkg.hours,
          total: pkg.price + (serviceHours - pkg.hours) * 600000
        }))
        .filter((opt) => opt.extra >= 0)
        .sort((a, b) => a.total - b.total)[0]
    : undefined
  const recommendedExtraHours = recommendedPackage ? recommendedPackage.extra : 0
  const maxExtraHours = b.time ? Math.max(0, 21 - Number(b.time.slice(0, 2)) - pkgHours) : null
  
  // Clamp extra hours when start time or package changes
  useEffect(() => {
    if (extraTimeAddon && extraHours > 0 && maxExtraHours !== null && extraHours > maxExtraHours) {
      set({ qty: { ...b.qty, [extraTimeAddon.id]: maxExtraHours } })
    }
  }, [b.time, b.pkg, extraTimeAddon, extraHours, maxExtraHours, set])

  const p = selectedPkg ? { ...selectedPkg, price: pkgPrice, title: pkgTitle, hours: serviceHours } : null

  const currentAddonTotal = b.addons.reduce((sum, aId) => {
    const item = addonsList.find((a) => a.id === aId)
    const price = item?.price || 0
    const q = b.qty[aId] ?? 1
    return sum + price * q
  }, 0)
  const subtotal = pkgPrice + currentAddonTotal
  const discount = r?.discount || 0
  const currentTotal = Math.max(0, subtotal - discount)

  const applyVoucher = async () => {
    if (!voucherInput.trim()) {
      setVoucherMsg({ type: 'error', text: 'Masukkan kode voucher' })
      return
    }
    setApplyingVoucher(true)
    setVoucherMsg(null)
    try {
      const res = await fetch(`${BASE_URL}/api/v1/vouchers/${voucherInput.toUpperCase()}`)
      const data = await res.json()
      if (res.ok && data.data) {
        set({ voucher: voucherInput.toUpperCase() })
        setVouchers(prev => ({ ...prev, [voucherInput.toUpperCase()]: data.data.discount }))
        setVoucherMsg({ type: 'success', text: `Voucher berhasil diterapkan! Diskon: Rp${data.data.discount?.toLocaleString('id-ID')}` })
        setVoucherInput('')
      } else {
        setVoucherMsg({ type: 'error', text: data.error?.message || 'Kode voucher tidak valid atau sudah expired' })
      }
    } catch {
      setVoucherMsg({ type: 'error', text: 'Gagal memvalidasi voucher' })
    } finally {
      setApplyingVoucher(false)
    }
  }

  const loadCatalogData = async () => {
    setCatalogLoading(true)
    setCatalogError(null)
    try {
      const [pkgRes, addonRes, termsRes, blockedRes] = await Promise.all([
        fetch(`${BASE_URL}/api/v1/packages`),
        fetch(`${BASE_URL}/api/v1/addons`),
        fetch(`${BASE_URL}/api/v1/terms`),
        fetch(`${BASE_URL}/api/v1/blocked-dates`),
      ])

      if (!pkgRes.ok) throw new Error(`Packages: HTTP ${pkgRes.status}`)
      if (!addonRes.ok) throw new Error(`Addons: HTTP ${addonRes.status}`)

      const pkgData = await pkgRes.json()
      const addonData = await addonRes.json()
      const termsData = await termsRes.json()
      const blockedData = await blockedRes.json()

      if (!pkgData.success || !Array.isArray(pkgData.data) || pkgData.data.length === 0) {
        throw new Error('No packages available')
      }
      if (!addonData.success || !Array.isArray(addonData.data)) {
        throw new Error('Invalid addons data')
      }

      setDbPackages(pkgData.data)
      setDbAddons(addonData.data)
      
      if (termsData.success && Array.isArray(termsData.data) && termsData.data.length > 0) {
        setTerms(termsData.data)
      }

      if (blockedData.success && Array.isArray(blockedData.data)) {
        const blockedDatesArray: string[] = blockedData.data.map((item: any) => {
          const d = new Date(item.date)
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        })
        setBlockedDates(new Set<string>(blockedDatesArray))
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load catalog'
      setCatalogError(msg)
    } finally {
      setCatalogLoading(false)
    }
  }

  useEffect(() => {
    loadCatalogData()
  }, [])

  // Fetch status bulan dari backend
  const fetchMonthAvailability = async (year: number, month: number) => {
    try {
      const monthStr = `${year}-${String(month).padStart(2, '0')}`
      const res = await fetch(`${BASE_URL}/api/v1/availability?month=${monthStr}`)
      const data = await res.json()
      if (res.ok && Array.isArray(data.data)) {
        const map: Record<string, { status: string; busyRanges?: any[] }> = {}
        data.data.forEach((item: any) => {
          map[item.date] = item
        })
        setDbMonthStatus(map)
      }
    } catch (e) {
      console.warn('Gagal memuat status bulan dari database:', e)
    }
  }

  // Fetch slot jam yang tersedia dari backend untuk tanggal & durasi paket terpilih
  const fetchSlotsForDate = async (year: number, month: number, day: number, packageHours: number) => {
    setLoadingSlots(true)
    try {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      const res = await fetch(`${BASE_URL}/api/v1/availability/slots?date=${dateStr}&hours=${packageHours}`)
      const data = await res.json()
      if (res.ok && data.data?.slots) {
        const slotMap: Record<string, { available: boolean; reason?: string; availableUnits?: number }> = {}
        data.data.slots.forEach((s: any) => {
          slotMap[s.start] = { available: s.available, reason: s.reason, availableUnits: s.availableUnits }
        })
        setSlotsAvailability(slotMap)
      }
    } catch (e) {
      console.warn('Gagal memuat ketersediaan slot dari database:', e)
    } finally {
      setLoadingSlots(false)
    }
  }

  useEffect(() => {
    fetchMonthAvailability(selectedYear, b.month)
  }, [selectedYear, b.month])

  useEffect(() => {
    if (b.day) {
      fetchSlotsForDate(selectedYear, b.month, b.day, serviceHours)
    }
  }, [b.day, b.month, selectedYear, serviceHours])

  // Realtime Socket.IO: jika ada perubahan harga / booking / payment, refresh otomatis
  useEffect(() => {
    const socket = socketIO(BASE_URL, { 
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
    })

    socket.on('connect', () => {
      console.log('[DetailPage] Socket.IO connected')
    })
    
    socket.on('connect_error', (err) => {
      console.warn('[DetailPage] Socket.IO connection error:', err.message)
    })

    socket.on('booking:created', () => {
      fetchMonthAvailability(selectedYear, b.month)
      if (b.day) fetchSlotsForDate(selectedYear, b.month, b.day, serviceHours)
    })
    socket.on('payment:confirmed', () => {
      fetchMonthAvailability(selectedYear, b.month)
      if (b.day) fetchSlotsForDate(selectedYear, b.month, b.day, serviceHours)
    })

    socket.on('availability:updated', () => {
      loadCatalogData()
      fetchMonthAvailability(selectedYear, b.month)
    })

    return () => {
      socket.disconnect()
    }
  }, [selectedYear, b.month, b.day, serviceHours])

  // Cek status satu tanggal di kalender
  const getDateStatus = (day: number): DStatus => {
    if (isPastDate(selectedYear, b.month, day)) {
      return 'lewat'
    }

    // Cek H-7 rule (minimal booking 7 hari dari hari ini)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const minDate = new Date(today)
    minDate.setDate(minDate.getDate() + 7)
    
    const selectedDate = new Date(selectedYear, b.month - 1, day)
    selectedDate.setHours(0, 0, 0, 0)
    
    if (selectedDate < minDate) {
      return 'penuh'
    }

    const dateKey = `${selectedYear}-${String(b.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    
    if (blockedDates.has(dateKey)) {
      return 'penuh'
    }

    const dbItem = dbMonthStatus[dateKey]
    if (dbItem) {
      if (dbItem.status === 'PENUH' || dbItem.status === 'LIBUR') return 'penuh'
      if (dbItem.status === 'DIBOOKING') return 'dibooking'
      if (dbItem.status === 'LEWAT') return 'lewat'
    }

    return 'tersedia'
  }

  // Cek ketersediaan slot jam tertentu
  const isSlotAvailable = (slotStr: string): { available: boolean; reason?: string; availableUnits?: number } => {
    if (!b.day) return { available: false, reason: 'Pilih tanggal terlebih dahulu' }

    // 1. Cek jika tanggal kemarin
    if (isPastDate(selectedYear, b.month, b.day)) {
      return { available: false, reason: 'Tanggal sudah berlalu' }
    }

    // 2. Cek jika hari ini & jam sudah lewat
    if (isPastSlot(selectedYear, b.month, b.day, slotStr)) {
      return { available: false, reason: 'Waktu sudah berlalu' }
    }

    // 3. Cek jika durasi melebihi batas jam operasional studio (maks 21.00)
    if (isExceedingHours(slotStr, p?.hours || 2)) {
      return { available: false, reason: 'Melebihi jam operasional (maks 21.00)' }
    }

    // 4. Cek hasil dari database backend
    if (slotsAvailability[slotStr] !== undefined) {
      return slotsAvailability[slotStr]
    }

    return { available: true }
  }

   const ready = b.day && b.time && b.lokasi && b.acara && b.first && b.email && b.wa
   const toggle = (i: number) => set({ addons: b.addons.includes(i) ? b.addons.filter((x) => x !== i) : [...b.addons, i] })
   const missing = [!b.day && 'tanggal', !b.time && 'jam', !(b.acara && b.lokasi) && 'detail event', !(b.first && b.email && b.wa) && 'identitas', !b.agree && 'persetujuan S&K'].filter(Boolean).join(', ')
 
   const validate = () => {
     const e: Record<string, string> = {}
     if (!b.day) e.day = 'Pilih tanggal acara'
     if (!b.time) e.time = 'Pilih jam layanan'
     if (!b.acara) e.acara = 'Nama acara wajib diisi'
     if (!b.lokasi) e.lokasi = 'Lokasi acara wajib diisi'
     if (!b.first) e.first = 'Nama depan wajib diisi'
     if (!b.email) {
       e.email = 'Email wajib diisi'
     } else if (!/\S+@\S+\.\S+/.test(b.email)) {
       e.email = 'Format email tidak valid'
     }
     if (!b.wa) {
       e.wa = 'Nomor WhatsApp wajib diisi'
     } else if (!/^(08|628|\+628)\d{8,13}$/.test(b.wa.replace(/[\s-]/g, ''))) {
       e.wa = 'Format nomor tidak valid (gunakan 08...)'
     }
     if (!b.agree) e.agree = 'Anda harus menyetujui S&K'
     setErrors(e)
     return Object.keys(e).length === 0
   }

   const handleBookingSubmit = async () => {
     if (!validate() || loading) return
     setSubmitError('')
    setLoading(true)

    const cleanWa = b.wa.replace(/[\s-]/g, '')
    const cleanTime = b.time ? (b.time.length === 4 ? `0${b.time}` : b.time) : ''
    
     // packageId is the database ID stored in b.pkg
     const realPackageId = b.pkg || selectedPkg?.id || 2

    // Sesuaikan addonId dengan database backend
    const mappedAddons = b.addons.map((aId) => {
      const found = addonsList.find((item) => item.id === aId)
      return {
        addonId: found?.id || aId,
        qty: b.qty[aId] ?? 1,
      }
    })

    const payload = {
      packageId: realPackageId,
      eventDate: `${selectedYear}-${String(b.month).padStart(2, '0')}-${String(b.day).padStart(2, '0')}`,
      startTime: cleanTime,
      location: b.lokasi,
      eventType: b.jenis || 'Pernikahan',
      eventName: b.acara || null,
      guestCount: b.tamu ? parseInt(b.tamu, 10) : null,
      notes: b.catatan || null,
      customer: {
        name: `${b.first} ${b.last}`.trim(),
        email: b.email,
        whatsapp: cleanWa,
      },
      addons: mappedAddons,
      voucherCode: b.voucher || undefined,
    }

    try {
      const res = await fetch(`${BASE_URL}/api/v1/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const result = await res.json()

      if (res.ok && result.data) {
        const bkToken = result.data.token || ''
        if (bkToken) {
          sessionStorage.setItem(`campose-bk-token-${result.data.code}`, bkToken)
        }
        const tokenQuery = bkToken ? `&token=${encodeURIComponent(bkToken)}` : ''
        navigate(`/invoice?code=${result.data.code}${tokenQuery}`)
      } else {
        setSubmitError(result.error?.message || result.message || 'Gagal membuat booking. Jam mungkin baru saja dipesan oleh orang lain.')
        // Refresh ketersediaan
        if (b.day) fetchSlotsForDate(selectedYear, b.month, b.day, p?.hours || 2)
      }
    } catch (err) {
      console.error(err)
      setSubmitError('Terjadi kesalahan koneksi ke server.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="silk-light py-8 md:py-12 pb-32 md:pb-12">
      <div className="max-w-[1200px] mx-auto px-4 lg:px-0">
        <FlowSteps step={1} />
        <Link to="/booking-photobooth" className="inline-flex items-center gap-2 mt-8 text-sm font-medium text-brand">
          <Icon n="left" s={16} /> Ganti paket
        </Link>

        {catalogLoading && (
          <div className="mt-8 card p-8">
            <div className="flex items-center gap-3">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-brand"></div>
              <p className="text-ink/70">Loading package and add-on data from database...</p>
            </div>
          </div>
        )}

        {catalogError && (
          <div className="mt-8 card p-8 bg-red-50 border-2 border-red-300">
            <p className="text-red-800 font-semibold">Failed to load catalog data</p>
            <p className="text-red-600 text-sm mt-2">{catalogError}</p>
            <button onClick={() => loadCatalogData()} className="btn btn-primary mt-4">
              Retry
            </button>
          </div>
        )}

        {!catalogLoading && !catalogError && !p && (
          <div className="mt-8 card p-8 bg-yellow-50 border-2 border-yellow-300">
            <p className="text-yellow-800 font-semibold">Package not found</p>
            <p className="text-yellow-600 text-sm mt-2">The selected package (ID: {b.pkg}) is not available. Please select another package.</p>
            <Link to="/booking-photobooth" className="btn btn-primary mt-4">
              Choose Package
            </Link>
          </div>
        )}

        {!catalogLoading && !catalogError && p && (
          <>
            <div className="mt-4 card overflow-hidden grid grid-cols-1 lg:grid-cols-2">
              <div className="relative">
                <div key={slide} className="pop grayscale h-full min-h-[240px] md:min-h-[300px]" style={{ ...occ(slide), aspectRatio: 'auto' }} />
                <button aria-label="Foto sebelumnya" onClick={() => setSlide((slide + 2) % 3)} className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 grid place-items-center cursor-pointer"><Icon n="left" /></button>
                <button aria-label="Foto berikutnya" onClick={() => setSlide((slide + 1) % 3)} className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 grid place-items-center cursor-pointer"><Icon n="right" /></button>
                <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-2">
                  {[0, 1, 2].map((i) => <span key={i} className={`h-2 rounded-full transition-all ${i === slide ? 'w-6 bg-white' : 'w-2 bg-white/60'}`} />)}
                </div>
              </div>
              <div className="p-5 md:p-8 lg:p-10">
                <span className="inline-block px-4 py-1 rounded-lg font-extrabold border-[3px]" style={{ borderColor: '#C26AE8' }}>{p.title}</span>
                <h1 className="mt-4 text-3xl font-extrabold uppercase">Paket Photobooth {p.title}</h1>
                <div className="mt-2 text-3xl md:text-4xl font-extrabold text-royal">{fmt(p.price)}</div>
                <ul className="mt-6 space-y-4">
                  {FEATURES.map((f) => (
                    <li key={f.t} className="flex gap-3 text-sm">
                      <Icon n="check" s={18} className="text-brand mt-0.5 shrink-0" />
                      <span><b>{f.t}</b><br /><span className="text-ink/65">{f.d}</span></span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

        {/* Form Pilihan Tanggal & Jam */}
        <div className="mt-8 md:mt-10 space-y-6 md:space-y-8">
          <p className="text-sm text-ink/70"><span className="text-coral font-bold">*</span> wajib diisi</p>
          <Section n={1} t="Pilih Tanggal & Jam">
            <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-8 lg:gap-10">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-xl">{MONTHS[b.month]} {selectedYear}</h3>
                  <div className="flex gap-2">
                    <button
                      disabled={b.month === currentMonth && selectedYear === currentYear}
                      onClick={() => set({ month: b.month === 1 ? 12 : b.month - 1, day: null, time: null })}
                      className="w-11 h-11 rounded-full border border-[#d6e4f5] grid place-items-center disabled:opacity-30 cursor-pointer"
                    >
                      <Icon n="left" s={18} />
                    </button>
                    <button
                      disabled={b.month === (currentMonth + 5) % 12 + 1}
                      onClick={() => set({ month: b.month === 12 ? 1 : b.month + 1, day: null, time: null })}
                      className="w-11 h-11 rounded-full border border-[#d6e4f5] grid place-items-center disabled:opacity-30 cursor-pointer"
                    >
                      <Icon n="right" s={18} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-ink/50 mb-2">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d}>{DAYS[d].slice(0, 3)}</div>)}
                </div>

                <div className="grid grid-cols-7 gap-1.5 md:gap-2">
                  {Array.from({ length: offset }).map((_, i) => <div key={'e' + i} />)}
                  {Array.from({ length: dim }).map((_, i) => {
                    const d = i + 1
                    const st = getDateStatus(d)
                    const on = b.day === d
                    const isSelectable = st === 'tersedia' || st === 'dibooking'

                    return (
                      <button
                        key={d}
                        disabled={!isSelectable}
                        onClick={() => {
                          set({ day: d, time: null })
                        }}
                        title={STAT[st].l}
                        aria-pressed={on}
                        className={`h-11 md:h-14 rounded-xl text-sm md:text-base font-semibold transition ${
                          on
                            ? '!bg-brand !text-white ring-4 ring-brand/30 shadow-md font-bold'
                            : st === 'dibooking'
                              ? '!bg-amber-100 !text-amber-900 border border-amber-300 hover:!bg-amber-200 cursor-pointer'
                              : STAT[st].cls
                        }`}
                      >
                        {d}
                      </button>
                    )
                  })}
                </div>

                <div className="mt-5 flex flex-wrap gap-5 text-xs text-ink/70">
                  {(Object.keys(STAT) as DStatus[]).map((k) => (
                    <span key={k} className="flex items-center gap-2">
                      <i
                        className={`w-3 h-3 rounded ${
                          k === 'tersedia'
                            ? 'bg-brand'
                            : k === 'dibooking'
                              ? 'bg-amber-400'
                              : k === 'penuh'
                                ? 'bg-coral'
                                : 'bg-[#c3c7d0]'
                        }`}
                      />
                      {k === 'dibooking' ? 'Sisa 1 Slot (Ada Booking)' : STAT[k].l}
                    </span>
                  ))}
                </div>
              </div>

              {/* Slot Jam */}
              <div className="rounded-2xl bg-[#f6faff] p-4 md:p-6 border border-[#d6e4f5]">
                <h3 className="font-bold text-lg">Jam Tersedia ({p?.title})</h3>
                <div className="mt-3 rounded-xl bg-white border border-[#d6e4f5] p-4 text-sm">
                  <div className="flex items-center gap-2 text-ink/60"><Icon n="cal" s={16} /> Tanggal terpilih<Req /></div>
                  <div className="font-semibold mt-0.5">{b.day ? dateLabel(b.month, b.day) : 'Belum dipilih'}</div>
                  {errors.day && <p className="mt-1 text-xs text-red-600">{errors.day}</p>}
                  <div className="flex items-center gap-2 text-ink/60 mt-3"><Icon n="clock" s={16} /> Jam terpilih<Req /></div>
                  <div className="font-semibold mt-0.5 text-brand">
                    {b.time ? `${b.time} – ${endTime(b.time, p?.hours || 2)} WIB (${p?.hours || 2} jam)` : 'Belum dipilih'}
                  </div>
                  {errors.time && <p className="mt-1 text-xs text-red-600">{errors.time}</p>}
                </div>

                {b.day ? (
                  <div>
                    {loadingSlots ? (
                      <div className="py-8 text-center text-xs text-ink/50">Memuat jam yang tersedia dari database...</div>
                    ) : (
                      <>
                        <div className="pop mt-5 grid grid-cols-3 gap-2.5">
                          {SLOTS.map((s) => {
                            const slotCheck = isSlotAvailable(s)
                            const isAvailable = slotCheck.available
                            const isSelected = b.time === s

                            return (
                              <button
                                key={s}
                                type="button"
                                data-on={isSelected}
                                disabled={!isAvailable}
                                onClick={() => {
                                  set({ time: s })
                                  setWaConfirmed(false)
                                }}
                                title={isAvailable ? `Pilih jam ${s}` : slotCheck.reason || 'Tidak tersedia'}
                                className={`chip !px-0 flex flex-col items-center justify-center h-12 transition ${
                                  !isAvailable
                                    ? '!bg-slate-100 !text-slate-400 !border-slate-200 line-through cursor-not-allowed opacity-50'
                                    : isSelected
                                      ? '!bg-brand !text-white !border-brand shadow-sm font-bold'
                                      : slotCheck.availableUnits === 1
                                        ? '!bg-amber-50 !text-amber-900 !border-amber-300 hover:!border-amber-500'
                                        : 'hover:border-brand hover:text-brand'
                                }`}
                              >
                                <span className="text-sm font-semibold">{s}</span>
                              </button>
                            )
                          })}
                        </div>
                        {b.time && slotsAvailability[b.time]?.availableUnits === 1 && (
                          <div className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-sm space-y-3">
                            <div>
                              <b>⚠️ Tersisa 1 Slot</b> — Pada jam ini sudah ada 1 pesanan lain. Mohon konfirmasi ke Admin via WhatsApp terlebih dahulu untuk memastikan lokasi & operator memungkinkan untuk 2 acara bersamaan.
                            </div>
                            <a
                              href={`https://wa.me/6282124778747?text=${encodeURIComponent(
                                `Halo Admin Campose, saya ingin menanyakan ketersediaan slot untuk tanggal ${b.day} ${MONTHS[b.month - 1]} ${selectedYear} jam ${b.time}–${endTime(b.time, p?.hours || 2)} WIB${b.lokasi ? ` di lokasi ${b.lokasi}` : ''}. Apakah memungkinkan untuk 2 acara bersamaan di jam tersebut?`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                            >
                              <Icon n="chat" s={15} />
                              Konfirmasi Ketersediaan via WhatsApp Admin
                            </a>
                            <label className="flex items-start gap-2.5 pt-2 border-t border-amber-200/80 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={waConfirmed}
                                onChange={(e) => setWaConfirmed(e.target.checked)}
                                className="mt-0.5 size-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                              />
                              <span className="text-xs font-medium text-amber-950">
                                Saya sudah konfirmasi via WhatsApp dan Admin menyetujui ketersediaan slot ini.
                              </span>
                            </label>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-ink/55">Pilih tanggal di kalender untuk melihat jam yang tersedia.</p>
                )}
              </div>
            </div>
          </Section>

          {/* Section Detail Event */}
          <Section n={2} t="Detail Event">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <L t="Nama Acara" req>
                <input className="field" placeholder="cth: Pernikahan Nadia & Raka" value={b.acara} onChange={(e) => set({ acara: e.target.value })} />
                {errors.acara && <p className="mt-1 text-xs text-red-600">{errors.acara}</p>}
              </L>
              <L t="Jenis Acara">
                <select className="field" value={b.jenis} onChange={(e) => set({ jenis: e.target.value })}>
                  <option value="">Pilih jenis acara</option>
                  {['Wedding', 'Corporate', 'Campus', 'School', 'Birthday', 'Festival', 'Lainnya'].map((j) => <option key={j}>{j}</option>)}
                </select>
              </L>
              <div className="md:col-span-2">
                <L t="Lokasi / Alamat Event" req>
                  <input className="field" placeholder="Nama venue, alamat lengkap, kota" value={b.lokasi} onChange={(e) => set({ lokasi: e.target.value })} />
                  {errors.lokasi && <p className="mt-1 text-xs text-red-600">{errors.lokasi}</p>}
                </L>
              </div>
              <L t="Perkiraan Jumlah Tamu">
                <input type="number" min={1} className="field" placeholder="cth: 200" value={b.tamu} onChange={(e) => set({ tamu: e.target.value })} />
              </L>
              <L t="Catatan">
                <textarea rows={1} className="field" placeholder="Tema, jam setup, kebutuhan khusus…" value={b.catatan} onChange={(e) => set({ catatan: e.target.value })} />
              </L>
            </div>
          </Section>

          {/* Section Identitas Pemesan */}
          <Section n={3} t="Identitas Pemesan">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <L t="Nama Depan" req>
                <input className="field" value={b.first} onChange={(e) => set({ first: e.target.value })} />
                {errors.first && <p className="mt-1 text-xs text-red-600">{errors.first}</p>}
              </L>
              <L t="Nama Belakang"><input className="field" value={b.last} onChange={(e) => set({ last: e.target.value })} /></L>
              <L t="Email" req>
                <input type="email" className="field" value={b.email} onChange={(e) => set({ email: e.target.value })} />
                {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
              </L>
              <L t="Nomor WhatsApp" req>
                <input className="field" placeholder="08..." value={b.wa} onChange={(e) => set({ wa: e.target.value })} />
                {errors.wa && <p className="mt-1 text-xs text-red-600">{errors.wa}</p>}
              </L>
              <div className="md:col-span-2"><L t="Nama Instansi / Organisasi (opsional)"><input className="field" value={b.instansi} onChange={(e) => set({ instansi: e.target.value })} /></L></div>
            </div>
          </Section>

          {/* Section Add On & Submit */}
          <Section n={4} t="Pilih Add On & Booking">
            <div className="grid md:grid-cols-2 gap-3">
              {addonsList.map((addon) => {
                const id = addon.id
                const on = b.addons.includes(id)
                const per = Boolean(addon.unit || addon.name.includes('(per'))
                const q = b.qty[id] ?? 1
                return (
                  <div key={id} className={`flex items-center gap-3 rounded-2xl border-2 px-5 py-4 transition ${on ? 'border-brand bg-[#eef5fd]' : 'border-[#d6e4f5] bg-white hover:border-brand/60'}`}>
                    <label className="flex items-center gap-4 flex-1 cursor-pointer">
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(id)} />
                      <span className={`w-6 h-6 rounded-md grid place-items-center border-2 shrink-0 ${on ? 'bg-brand border-brand text-white' : 'border-[#b8cbe3] bg-white'}`}>{on && <Icon n="check" s={14} />}</span>
                      <span className="flex-1 font-medium text-sm leading-snug">
                        {addon.name}
                        {addon.unit && <span className="text-xs text-ink/50 ml-1">({addon.unit})</span>}
                        <span className="block font-bold text-royal">{fmt(addon.price)}</span>
                      </span>
                    </label>
                    {on && per && (
                      <span className="flex items-center gap-2" aria-label="Jumlah">
                        <button aria-label="Kurangi" onClick={() => set({ qty: { ...b.qty, [id]: Math.max(1, q - 1) } })} className="w-8 h-8 rounded-full border border-brand text-brand grid place-items-center"><Icon n="minus" s={14} /></button>
                        <b className="w-5 text-center">{q}</b>
                        <button
                          aria-label="Tambah"
                          disabled={addon.name === 'Tambahan Waktu Photobooth' && maxExtraHours !== null && q >= maxExtraHours}
                          onClick={() => set({ qty: { ...b.qty, [id]: q + 1 } })}
                          className="w-8 h-8 rounded-full bg-brand text-white grid place-items-center disabled:opacity-40"
                        ><Icon n="plus" s={14} /></button>
                      </span>
                    )}
                  </div>
                )
              })}
            </div>

            {recommendedPackage && recommendedPackage.total < currentTotalRaw && (
              <div className="mt-4 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
                <p className="font-bold text-amber-900">Rekomendasi durasi lebih praktis</p>
                <p className="mt-1 text-sm text-amber-800">
                  Untuk durasi {serviceHours} jam, pilih Paket {recommendedPackage.pkg.hours} Jam + {recommendedExtraHours} jam tambahan.
                </p>
                <p className="text-xs text-amber-700 mt-1">
                  Lebih hemat Rp{(currentTotalRaw - recommendedPackage.total).toLocaleString('id-ID')}
                </p>
                <button
                  type="button"
                  className="mt-3 rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white"
                  onClick={() => set({ pkg: recommendedPackage.pkg.id, qty: { ...b.qty, [extraTimeAddon!.id]: recommendedExtraHours } })}
                >
                  Gunakan rekomendasi ini
                </button>
              </div>
            )}

            <div className="mt-6 p-5 rounded-2xl border-2 border-[#d6e4f5] bg-white">
              <label className="block text-sm font-medium mb-3">Punya Kode Voucher?</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                  placeholder="Masukkan kode voucher"
                  className="flex-1 px-4 py-2 border border-[#d6e4f5] rounded-xl focus:outline-none focus:ring-2 focus:ring-brand/30"
                  disabled={applyingVoucher}
                  onKeyDown={(e) => e.key === 'Enter' && applyVoucher()}
                />
                <button
                  onClick={applyVoucher}
                  disabled={applyingVoucher || !voucherInput.trim()}
                  className="px-6 py-2 bg-brand text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50"
                >
                  {applyingVoucher ? 'Cek...' : 'Terapkan'}
                </button>
              </div>
              {voucherMsg && (
                <p className={`mt-2 text-sm font-medium ${voucherMsg.type === 'success' ? 'text-[#16a34a]' : 'text-red-600'}`}>
                  {voucherMsg.text}
                </p>
              )}
              {b.voucher && (
                <p className="mt-2 text-sm text-[#16a34a] font-semibold">
                  ✓ Voucher aktif: <b>{b.voucher}</b>
                </p>
              )}
            </div>

            <div className="hidden md:block mt-8 rounded-2xl bg-[#F3F6FB] p-7">
              <h3 className="eyebrow mb-4">Ringkasan Pesanan</h3>
              <div className="flex justify-between py-2 text-sm"><span className="text-ink/60">Harga Paket Photobooth {pkgTitle}</span><b>{fmt(pkgPrice)}</b></div>
              <div className="flex justify-between py-2 text-sm"><span className="text-ink/60">Total Add On ({b.addons.length})</span><b>{fmt(currentAddonTotal)}</b></div>
              {r.discount > 0 && <div className="flex justify-between py-2 text-sm text-[#16a34a] font-semibold"><span>Diskon Voucher ({r.voucher})</span><b>-{fmt(r.discount)}</b></div>}
              <div className="mt-4 pt-4 border-t-2 border-dashed border-[#bcd5f2] flex justify-between items-end"><span className="font-extrabold uppercase tracking-wider">Total Harga</span><span className="text-4xl font-extrabold text-royal">{fmt(currentTotal)}</span></div>
            </div>

            <div className="mt-8 rounded-2xl bg-white border border-[#e3edf9] border-t-[6px] border-t-brand shadow-sm p-5 md:p-7 lg:p-9">
              <h3 className="text-center text-xl font-extrabold uppercase tracking-[.14em]">Syarat dan Ketentuan</h3>
              <hr className="my-5 border-[#e3edf9]" />
              <ol className="space-y-3 text-sm leading-relaxed text-ink/80 list-decimal list-outside pl-5 marker:font-bold marker:text-brand">
                {terms.map((t, idx) => <li key={idx} className="pl-2">{t}</li>)}
              </ol>
            </div>

            <label className="mt-6 flex items-center gap-3 cursor-pointer font-medium">
              <input type="checkbox" className="sr-only" checked={b.agree} onChange={(e) => set({ agree: e.target.checked })} />
              <span className={`w-6 h-6 rounded-md grid place-items-center border-2 shrink-0 ${b.agree ? 'bg-brand border-brand text-white' : 'border-[#b8cbe3] bg-white'}`}>{b.agree && <Icon n="check" s={14} />}</span>
              Saya menyetujui syarat dan ketentuan yang berlaku
            </label>
            {errors.agree && <p className="mt-2 text-sm text-red-600 font-bold">{errors.agree}</p>}
            {submitError && (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <span className="mt-0.5 shrink-0 font-bold">⚠️</span>
                <div className="flex-1">{submitError}</div>
                <button type="button" onClick={() => setSubmitError('')} className="text-red-500 hover:text-red-700 font-bold cursor-pointer">✕</button>
              </div>
            )}
            <button disabled={loading || !b.agree || (Boolean(b.time) && slotsAvailability[b.time!]?.availableUnits === 1 && !waConfirmed)} onClick={handleBookingSubmit} className="hidden md:flex btn btn-primary w-full mt-6 !h-16 text-lg justify-center items-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
              {loading ? 'Memproses...' : 'Booking Sekarang'}
            </button>
            {Object.keys(errors).length > 0 && <p className="hidden md:block mt-3 text-xs text-red-600 text-center font-semibold">Mohon perbaiki kesalahan di atas sebelum melanjutkan.</p>}
          </Section>
        </div>
            </>
        )}
      </div>

      {/* Mobile Sticky Bar */}
      {!catalogLoading && !catalogError && p && (
        <>
          <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#d6e4f5] shadow-[0_-10px_30px_-12px_rgba(26,118,210,.35)] px-4 pt-3 pb-4">
            <button onClick={() => setSheet(true)} className="w-full flex items-center justify-between text-left min-h-[44px]" aria-label="Lihat rincian pesanan">
              <span><span className="block text-xs text-ink/55">Total Harga · lihat rincian</span><span className="text-xl font-extrabold text-royal">{fmt(currentTotal)}</span></span>
              <span className="w-9 h-9 rounded-full bg-[#e6f2ff] text-brand grid place-items-center"><Icon n="down" s={18} className="rotate-180" /></span>
            </button>
            <button onClick={() => (Object.keys(errors).length === 0 && ready && b.agree ? handleBookingSubmit() : setSheet(true))} disabled={loading || !b.agree || Object.keys(errors).length > 0 || !ready} className={`btn btn-primary mt-2 !h-12 w-full ${Object.keys(errors).length === 0 && ready && b.agree ? '' : 'opacity-70 cursor-not-allowed'}`}>
              {loading ? 'Memproses...' : 'Booking Sekarang'}
            </button>
          </div>

          {sheet && (
            <div className="md:hidden fixed inset-0 z-50 bg-black/50 flex items-end" onClick={() => setSheet(false)}>
              <div className="pop w-full max-h-[85vh] overflow-y-auto bg-white rounded-t-3xl p-5 pb-8" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between"><h3 className="text-lg font-extrabold uppercase tracking-wide">Ringkasan Pesanan</h3><button aria-label="Tutup" onClick={() => setSheet(false)} className="w-10 h-10 grid place-items-center rounded-full bg-[#F3F6FB]"><Icon n="x" s={18} /></button></div>
                <dl className="mt-4 space-y-3 text-sm">
                  {[['Paket', `Photobooth ${pkgTitle}`], ['Tanggal', b.day ? dateLabel(b.month, b.day) : '—'], ['Jam', b.time ? `${b.time} – ${endTime(b.time, serviceHours)} WIB` : '—'], ['Lokasi', b.lokasi || '—']].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4"><dt className="text-ink/55">{k}</dt><dd className="font-semibold text-right break-words min-w-0">{v}</dd></div>
                  ))}
                </dl>
                <div className="my-4 border-t-2 border-dashed border-[#d6e4f5]" />
                <div className="flex justify-between text-sm py-1"><span className="text-ink/60">Harga Paket</span><b>{fmt(pkgPrice)}</b></div>
                <div className="flex justify-between text-sm py-1"><span className="text-ink/60">Total Add On ({b.addons.length})</span><b>{fmt(currentAddonTotal)}</b></div>
                {r && r.discount > 0 && <div className="flex justify-between text-sm py-1 text-[#16a34a] font-semibold"><span>Diskon Voucher ({r.voucher})</span><b>-{fmt(r.discount)}</b></div>}
                <div className="mt-4 pt-4 border-t-2 border-dashed border-[#d6e4f5] flex justify-between items-end"><span className="font-extrabold uppercase text-sm tracking-wider">Total Harga</span><span className="text-3xl font-extrabold text-royal">{fmt(currentTotal)}</span></div>
                {Object.keys(errors).length > 0 && <p className="mt-4 text-sm text-red-600 font-bold">Mohon perbaiki kesalahan di atas.</p>}
                {(!ready || !b.agree) && Object.keys(errors).length === 0 && <p className="mt-4 text-xs text-coral font-medium">Lengkapi dulu: {missing}.</p>}
                <button disabled={loading || !b.agree || Object.keys(errors).length > 0 || !ready} onClick={handleBookingSubmit} className="btn btn-primary mt-4 !h-12 w-full disabled:opacity-50 disabled:cursor-not-allowed">
                  {loading ? 'Memproses...' : 'Booking Sekarang'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
