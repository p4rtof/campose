import { prisma } from '../lib/prisma.js'
import { AppError } from '../lib/errors.js'
import { sendAdminPaymentNotificationEmail } from './email.service.js'
import { sendBookingCreatedEmail } from './email.service.js'

type Method = 'QRIS' | 'VA_BCA' | 'VA_BNI' | 'VA_BRI' | 'VA_MANDIRI' | 'TRANSFER_MANUAL'

// Buat 2 payment records: DP (50%) dan Pelunasan (50%)
export async function createOrGetPayment(code: string, method: Method) {
  const b = await prisma.booking.findUnique({ 
    where: { code }, 
    include: { package: true } 
  })
  if (!b) throw new AppError(404, 'NOT_FOUND', 'Booking tidak ditemukan')
  
  if (b.status !== 'MENUNGGU_PEMBAYARAN') {
    throw new AppError(409, 'CONFLICT', 'Booking ini tidak dalam status menunggu pembayaran')
  }
  if (b.paymentDeadline < new Date()) {
    throw new AppError(409, 'EXPIRED', 'Batas waktu pembayaran sudah lewat')
  }

  const existing = await prisma.payment.findFirst({
    where: {
      bookingId: b.id,
      type: 'DP',
      status: { in: ['PENDING', 'MENUNGGU_KONFIRMASI'] },
    },
  })

  if (existing) return existing

  const dpAmount = b.dpAmount
  const pelunasanAmount = b.total - dpAmount

  const dpPayment = await prisma.payment.create({
    data: {
      bookingId: b.id,
      type: 'DP',
      method,
      amount: dpAmount,
      status: 'PENDING',
      expiresAt: b.dpDeadline || new Date(Date.now() + 15 * 60 * 1000),
    },
  })

  await prisma.payment.create({
    data: {
      bookingId: b.id,
      type: 'PELUNASAN',
      method,
      amount: pelunasanAmount,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })

  return dpPayment
}

export async function uploadPaymentProof(
  paymentId: string,
  proofUrl: string,
  emitEvent?: (event: string, data: any) => void,
) {
  const p = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { booking: { include: { package: true, addons: { include: { addon: true } } } } },
  })
  if (!p) throw new AppError(404, 'NOT_FOUND', 'Pembayaran tidak ditemukan')
  if (!['PENDING', 'DITOLAK'].includes(p.status))
    throw new AppError(409, 'CONFLICT', 'Tidak bisa upload bukti untuk pembayaran ini')

  const isReupload = p.status === 'DITOLAK'
  const isDP = p.type === 'DP'

  const updated = await prisma.payment.update({
    where: { id: paymentId },
    data: {
      status: 'MENUNGGU_KONFIRMASI',
      paymentProofUrl: proofUrl,
      uploadedAt: new Date(),
    },
    include: { booking: { include: { package: true, addons: { include: { addon: true } } } } },
  })

  if (emitEvent) {
    emitEvent('payment:proof_uploaded', {
      paymentId: updated.id,
      bookingCode: updated.booking.code,
      customerName: updated.booking.customerName,
      packageName: updated.booking.package.name,
      amount: updated.amount,
      proofUrl,
      isDP,
    })
  }

  sendAdminPaymentNotificationEmail({
    code: updated.booking.code,
    customerName: updated.booking.customerName,
    email: updated.booking.email,
    whatsapp: updated.booking.whatsapp,
    packageName: updated.booking.package.name,
    addons: updated.booking.addons?.map((a: any) => ({
      name: a.addon?.name || 'Add-on',
      qty: a.qty,
      price: a.price,
    })) ?? [],
    eventDate: updated.booking.eventDate,
    startTime: updated.booking.startTime,
    endTime: updated.booking.endTime,
    location: updated.booking.location,
    method: updated.method,
    total: updated.amount,
    proofUrl,
    isReupload,
    uploadedAt: updated.uploadedAt ?? new Date(),
  }).catch((err) => console.error('Gagal mengirim email notifikasi admin:', err))

  return updated
}

export async function getPaymentByCode(code: string) {
  const b = await prisma.booking.findUnique({ where: { code } })
  if (!b) throw new AppError(404, 'NOT_FOUND', 'Booking tidak ditemukan')

  const payment = await prisma.payment.findFirst({
    where: { bookingId: b.id },
    orderBy: { createdAt: 'desc' },
  })
  return payment
}

export async function getPaymentById(id: string) {
  const p = await prisma.payment.findUnique({ where: { id } })
  if (!p) throw new AppError(404, 'NOT_FOUND', 'Pembayaran tidak ditemukan')
  return p
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@')
  if (!domain) return '***'
  const visible = local.slice(0, Math.min(2, local.length))
  return `${visible}***@${domain}`
}

export async function checkBookingPaymentStatus(code: string) {
  const b = await prisma.booking.findUnique({
    where: { code },
    include: {
      payments: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      package: true,
    },
  })
  if (!b) throw new AppError(404, 'NOT_FOUND', 'Booking tidak ditemukan')
  const payment = b.payments[0]
  return {
    bookingStatus: b.status,
    paymentStatus: payment?.status ?? null,
    paymentId: payment?.id ?? null,
    adminNote: payment?.adminNote ?? null,
    booking: {
      code: b.code,
      customerName: b.customerName,
      email: maskEmail(b.email),
      eventDate: b.eventDate,
      startTime: b.startTime,
      endTime: b.endTime,
      location: b.location,
      total: b.total,
      package: b.package,
    },
  }
}
