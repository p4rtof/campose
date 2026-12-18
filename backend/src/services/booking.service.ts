import { prisma } from '../lib/prisma.js'
import { AppError } from '../lib/errors.js'
import { dayRange, hourOf, toTime } from '../lib/time.js'
import { quote } from './pricing.service.js'
import { busyRanges, isFree, getAvailableUnits } from './availability.service.js'
import type { BookingBody } from '../schemas/booking.schema.js'

const PAYMENT_WINDOW_HOURS = 24
const MIN_BOOKING_DAYS = 7 // H-7 rule

export async function createBooking(input: BookingBody, isAdminOverrideH7 = false) {
  const q = await quote(input)
  const start = hourOf(input.startTime)

  // Validasi H-7 (booking minimal 7 hari sebelum acara)
  // Exception: jika admin override (OWNER role buat manual booking)
  if (!isAdminOverrideH7) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const minDate = new Date(today)
    minDate.setDate(minDate.getDate() + MIN_BOOKING_DAYS)
    const eventDate = new Date(input.eventDate)
    eventDate.setHours(0, 0, 0, 0)
    if (eventDate < minDate) {
      throw new AppError(400, 'TOO_EARLY', `Booking minimal ${MIN_BOOKING_DAYS} hari sebelum acara. Harap pilih tanggal lebih dari H-${MIN_BOOKING_DAYS}.`)
    }
  }

  // Cek available units
  const availableUnits = await getAvailableUnits(input.eventDate, q.pkg.hours)
  if (availableUnits <= 0) {
    const activeCount = 2 - availableUnits
    if (activeCount >= 2) {
      throw new AppError(409, 'CAPACITY_FULL', 'Mohon maaf, kapasitas penuh untuk jam tersebut. Silakan pilih jam lain.')
    }
  }

  console.log('Creating booking with addons:', q.items)

  return prisma.$transaction(
    async (tx) => {
      const busy = await busyRanges(input.eventDate, tx)
      const overlappingCount = busy.filter(
        (b) => start < b.end + 1 && start + q.pkg.hours > b.start - 1,
      ).length
      if (overlappingCount >= 2) {
        throw new AppError(409, 'SLOT_TAKEN', 'Kapasitas pada jam tersebut sudah penuh (2 unit terpakai). Silakan pilih jam lain.')
      }
      const override = await tx.availability.findUnique({ where: { date: dayRange(input.eventDate) } })
      if (override?.status === 'PENUH') throw new AppError(409, 'SLOT_TAKEN', 'Tanggal tersebut sudah penuh.')
      if (override?.status === 'LIBUR') throw new AppError(400, 'DATE_BLOCKED', 'Tanggal tersebut merupakan hari libur dan tidak dapat dibooking.')

      const year = new Date().getFullYear()
      const count = await tx.booking.count({ where: { code: { startsWith: `CMP-${year}-` } } })
      const code = `CMP-${year}-${String(count + 1).padStart(4, '0')}`

        const booking = await tx.booking.create({
          data: {
            code,
            packageId: q.pkg.id,
            eventDate: dayRange(input.eventDate),
            startTime: input.startTime,
            endTime: toTime(start + q.pkg.hours),
            location: input.location,
            eventType: input.eventType,
            eventName: input.eventName ?? null,
            guestCount: input.guestCount ?? null,
            organization: input.organization ?? null,
            notes: input.notes ?? null,
            customerName: input.customer.name,
            email: input.customer.email,
            whatsapp: input.customer.whatsapp,
            voucherCode: q.voucherCode,
            subtotal: q.subtotal,
            discount: q.discount,
            total: q.total,
            dpAmount: Math.round(q.total * 0.5),  // 50% dari total (paket + addons)
            dpDeadline: new Date(Date.now() + 15 * 60 * 1000),  // 15 menit dari sekarang
            paymentDeadline: new Date(Date.now() + PAYMENT_WINDOW_HOURS * 3600_000),
            addons: { create: q.items.map((i) => ({ addonId: i.addonId, qty: i.qty, price: i.price })) },
          },
          include: { package: true, addons: { include: { addon: true } } },
        })
        
        // Auto-create 2 payment records: DP (50%) dan Pelunasan (50%)
        const dpAmount = booking.dpAmount
        const pelunasanAmount = booking.total - dpAmount
        
        await tx.payment.create({
          data: {
            bookingId: booking.id,
            type: 'DP',
            method: 'QRIS',
            amount: dpAmount,
            status: 'PENDING',
            expiresAt: booking.dpDeadline || new Date(Date.now() + 15 * 60 * 1000),
          },
        })
        
        await tx.payment.create({
          data: {
            bookingId: booking.id,
            type: 'PELUNASAN',
            method: 'QRIS',
            amount: pelunasanAmount,
            status: 'PENDING',
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),  // 7 hari
          },
        })
        
        console.log('Created booking with addons:', booking.addons)
        console.log('Auto-created DP + Pelunasan payment records')
        return booking
    },
    { isolationLevel: 'Serializable' },
  )
}

export async function getBooking(code: string) {
  const b = await prisma.booking.findUnique({
    where: { code },
    include: { package: true, addons: { include: { addon: true } }, payments: true },
  })
  if (!b) throw new AppError(404, 'NOT_FOUND', 'Booking tidak ditemukan')
  return b
}
