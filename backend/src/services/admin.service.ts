import { prisma } from '../lib/prisma.js'
import { AppError } from '../lib/errors.js'
import { signToken } from '../lib/jwt.js'
import bcrypt from 'bcryptjs'
import { sendBookingConfirmedEmail, sendBookingRejectedEmail } from './email.service.js'

// Status booking baru untuk DP + Pelunasan flow
export const BookingStatusDP = 'MENUNGGU_PELUNASAN' as const
export const BookingStatusConfirmed = 'TERKONFIRMASI' as const

export async function adminLogin(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase()
  let admin = await prisma.adminUser.findUnique({ where: { email: normalizedEmail } })
  
  // Jika database belum di-seed dan tabel AdminUser masih kosong, auto-create admin default
  if (!admin) {
    const totalAdmins = await prisma.adminUser.count()
    if (totalAdmins === 0 && normalizedEmail === 'admin@campose.id' && password === 'admin123') {
      const passwordHash = await bcrypt.hash('admin123', 12)
      admin = await prisma.adminUser.create({
        data: {
          name: 'Admin Campose',
          email: 'admin@campose.id',
          passwordHash,
          role: 'OWNER',
        },
      })
    } else {
      throw new AppError(401, 'UNAUTHORIZED', 'Email atau password salah')
    }
  }

  const valid = await bcrypt.compare(password, admin.passwordHash)
  if (!valid) throw new AppError(401, 'UNAUTHORIZED', 'Email atau password salah')

  const token = signToken({ adminId: admin.id, role: admin.role })
  return {
    token,
    admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
  }
}

export async function getDashboardStats() {
  // Run sequentially to avoid exhausting the limited PostgreSQL connection pool.
  const totalBookings = await prisma.booking.count()
  const pendingProof = await prisma.payment.count({ where: { status: 'MENUNGGU_KONFIRMASI' } })
  const confirmed = await prisma.booking.count({ where: { status: 'TERKONFIRMASI' } })
  const revenue = await prisma.payment.aggregate({
    where: { status: 'PAID' },
    _sum: { amount: true },
  })

  return {
    totalBookings,
    pendingProof,
    confirmed,
    totalRevenue: revenue._sum.amount ?? 0,
  }
}

export async function listBookings(page = 1, limit = 20, status?: string) {
  const where = status ? { status: status as any } : {}
  // Run sequentially to keep connection usage low on the shared database.
  const items = await prisma.booking.findMany({
    where,
    include: {
      package: true,
      addons: { include: { addon: true } },
      payments: { orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * limit,
    take: limit,
  })
  const total = await prisma.booking.count({ where })
  return { items, total, page, limit, totalPages: Math.ceil(total / limit) }
}

export async function getBookingDetail(code: string) {
  const b = await prisma.booking.findUnique({
    where: { code },
    include: {
      package: true,
      addons: { include: { addon: true } },
      payments: { orderBy: { createdAt: 'desc' } },
    },
  })
  if (!b) throw new AppError(404, 'NOT_FOUND', 'Booking tidak ditemukan')
  return b
}

export async function confirmPayment(paymentId: string, adminNote?: string, emitEvent?: (event: string, data: any) => void) {
  const db = prisma as any
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { booking: true } })
  if (!p) throw new AppError(404, 'NOT_FOUND', 'Pembayaran tidak ditemukan')
  if (p.status !== 'MENUNGGU_KONFIRMASI')
    throw new AppError(409, 'CONFLICT', 'Pembayaran tidak dalam status menunggu konfirmasi')

  const isDP = p.type === 'DP'
  const isPelunasan = p.type === 'PELUNASAN'

  const result = await prisma.$transaction(async (tx) => {
    const txdb = tx as any
    
    // Update payment status
    const paid = await txdb.payment.update({
      where: { id: paymentId },
      data: { status: 'PAID', paidAt: new Date(), adminNote },
    })
    
    // Update booking status berdasarkan type payment
    let bookingStatus = 'TERKONFIRMASI'
    if (isDP) {
      bookingStatus = 'MENUNGGU_PELUNASAN'
    } else if (isPelunasan) {
      bookingStatus = 'TERKONFIRMASI'
    }
    
    const booking = await txdb.booking.update({
      where: { id: p.bookingId },
      data: { 
        status: bookingStatus,
        // Jika ini DP, update dpPaid dan dpPaidAt
        ...(isDP ? { dpPaid: true, dpPaidAt: new Date() } : {}),
      },
      include: {
        package: true,
        addons: { include: { addon: true } },
      },
    })
    
    if (booking.voucherCode) {
      await txdb.voucher.update({
        where: { code: booking.voucherCode },
        data: { used: { increment: 1 } },
      })
    }
    
    return { paid, booking }
  })

  // Kirim email konfirmasi ke customer secara asynchronous (baik DP maupun Pelunasan)
  if (isDP || isPelunasan) {
    sendBookingConfirmedEmail({
      code: result.booking.code,
      customerName: result.booking.customerName,
      email: result.booking.email,
      whatsapp: result.booking.whatsapp,
      eventDate: result.booking.eventDate,
      startTime: result.booking.startTime,
      endTime: result.booking.endTime,
      location: result.booking.location,
      eventName: result.booking.eventName,
      eventType: result.booking.eventType,
      total: result.booking.total,
      paymentType: isDP ? 'DP' : 'PELUNASAN',
      paidAmount: result.paid.amount,
      package: result.booking.package,
      addons: result.booking.addons as any,
      adminNote,
    }).catch((err) => console.error('Gagal mengirim email konfirmasi booking:', err))
  }

  if (emitEvent) {
    emitEvent('payment:confirmed', {
      bookingCode: result.booking.code,
      customerName: result.booking.customerName,
      isDP,
      isPelunasan,
    })
  }

  return result
}

export async function rejectPayment(paymentId: string, adminNote?: string, emitEvent?: (event: string, data: any) => void) {
  const db = prisma as any
  const p = await db.payment.findUnique({ where: { id: paymentId } })
  if (!p) throw new AppError(404, 'NOT_FOUND', 'Pembayaran tidak ditemukan')
  if (p.status !== 'MENUNGGU_KONFIRMASI')
    throw new AppError(409, 'CONFLICT', 'Pembayaran tidak dalam status menunggu konfirmasi')

  const paid = await db.payment.update({
    where: { id: paymentId },
    data: { status: 'DITOLAK', adminNote },
  })

  const booking = await prisma.booking.findUnique({
    where: { id: p.bookingId },
    include: {
      package: true,
      addons: { include: { addon: true } },
    },
  })

  if (booking) {
    // Kirim email penolakan bukti pembayaran ke customer
    sendBookingRejectedEmail({
      code: booking.code,
      customerName: booking.customerName,
      email: booking.email,
      whatsapp: booking.whatsapp,
      eventDate: booking.eventDate,
      startTime: booking.startTime,
      endTime: booking.endTime,
      location: booking.location,
      eventName: booking.eventName,
      eventType: booking.eventType,
      total: booking.total,
      package: booking.package,
      addons: booking.addons as any,
      adminNote,
    }, adminNote).catch((err) => console.error('Gagal mengirim email penolakan booking:', err))
  }

  if (emitEvent && booking) {
    emitEvent('payment:rejected', {
      bookingCode: booking.code,
      customerName: booking.customerName,
      reason: adminNote,
    })
  }

  return paid
}
