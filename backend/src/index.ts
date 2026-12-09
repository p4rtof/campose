import 'dotenv/config'
const { httpServer } = await import('./app.js')
import { prisma } from './lib/prisma.js'

const port = Number(process.env.PORT ?? 4000)
httpServer.listen(port, () => console.log(`Campose API berjalan di http://localhost:${port}/api/v1`))

// Cron job untuk cancel booking yang DP belum dibayar dalam 15 menit
// Cek setiap 5 menit
setInterval(async () => {
  try {
    const expiredBookings = await prisma.booking.findMany({
      where: {
        status: 'MENUNGGU_PEMBAYARAN',
        dpDeadline: { lte: new Date() },
      },
    })
    
    for (const booking of expiredBookings) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { status: 'DIBATALKAN' },
      })
      console.log(`Booking ${booking.code} dibatalkan (DP tidak dibayar dalam 15 menit)`)
    }
  } catch (err) {
    console.error('Error DP expiration check:', err)
  }
}, 5 * 60 * 1000) // 5 menit
