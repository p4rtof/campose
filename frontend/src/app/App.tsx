import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { usePath } from '@/lib/router'
import { BookingCtx, emptyBooking, type Booking } from '@/features/booking/booking-state'
import { Navbar } from '@/components/layout/Navbar'
import { Footer } from '@/components/layout/Footer'
import { Assistant } from '@/features/chat/Assistant'
import { HomePage } from '@/pages/HomePage'
import { FaqPage } from '@/pages/FaqPage'
import { KemitraanPage } from '@/pages/KemitraanPage'
import { PhotoboxPage } from '@/pages/PhotoboxPage'
import { BookingPage } from '@/pages/booking/BookingPage'
import { DetailPage } from '@/pages/booking/DetailPage'
import { InvoicePage } from '@/pages/booking/InvoicePage'
import { PaymentPage } from '@/pages/booking/PaymentPage'
import AdminApp from '@/pages/admin/AdminApp'
import { ADMIN_PRODUCTION_ORIGIN, isAdminHost, stripAdminPrefix } from '@/pages/admin/router'

// Daftar halaman customer
const ROUTES: Record<string, ComponentType> = {
  '/': HomePage,
  '/booking-photobooth': BookingPage,
  '/detail-pesanan': DetailPage,
  '/invoice': InvoicePage,
  '/pembayaran': PaymentPage,
  '/faq': FaqPage,
  '/kemitraan': KemitraanPage,
  '/photobox': PhotoboxPage,
}

export default function App() {
  const path = usePath()
  const [b, setB] = useState<Booking>(emptyBooking)
  const set = useCallback((p: Partial<Booking>) => setB((x) => ({ ...x, ...p })), [])
  
  const adminSubdomain = isAdminHost()
  const isAdminPath = path === '/admin' || path.startsWith('/admin/')

  useEffect(() => {
    if (adminSubdomain || isAdminPath) {
      document.title = 'Campose Admin — Dashboard Manajemen Realtime'
    } else {
      document.title = 'Campose | Self-Service Photobox & Event Photobooth'
    }
  }, [adminSubdomain, isAdminPath])

  useEffect(() => {
    if (typeof window === 'undefined' || adminSubdomain || !isAdminPath) return
    const host = window.location.hostname.toLowerCase()
    if (host === 'campose.web.id' || host === 'www.campose.web.id') {
      const subPath = stripAdminPrefix(path)
      window.location.replace(`${ADMIN_PRODUCTION_ORIGIN}${subPath}${window.location.search}`)
    }
  }, [adminSubdomain, isAdminPath, path])

  // Rute admin: subdomain admin.campose.web.id atau fallback /admin di local/preview
  if (adminSubdomain || isAdminPath) {
    return <AdminApp />
  }

  const Page = ROUTES[path] ?? HomePage

  return (
    <BookingCtx.Provider value={{ b, set }}>
      <Navbar path={path} />
      <main><Page /></main>
      <Footer />
      <Assistant />
    </BookingCtx.Provider>
  )
}
