import { prisma } from '../lib/prisma.js'
import { AppError } from '../lib/errors.js'

type Intent = 'TANYA_HARGA' | 'TANYA_JADWAL' | 'BOOKING' | 'KEMITRAAN' | 'KELUHAN' | 'LAINNYA'
type Action = { type: 'BOOK' | 'WHATSAPP' | 'PARTNERSHIP_FORM' | 'NONE'; label?: string }
type Result = { reply: string; intent: Intent; confidence: number; action: Action }

type AiChatResponse = {
  reply: string
  intent?: string
  confidence?: number
  latencyMs?: number
  sources?: string[]
}

const AI_URL = process.env.AI_SERVICE_URL?.replace(/\/$/, '')
const headers = {
  'Content-Type': 'application/json',
  'X-Internal-Key': process.env.AI_INTERNAL_KEY ?? '',
}

async function callAi<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${AI_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000), // 25 detik (Gemini + RAG butuh ~5-10 detik)
  })
  if (res.status === 429) {
    throw new AppError(503, 'AI_QUOTA_EXCEEDED', 'Asisten sedang sibuk. Coba lagi sebentar atau hubungi CS lewat WhatsApp.')
  }
  if (!res.ok) {
    throw new AppError(502, 'AI_SERVICE_ERROR', 'Asisten sedang bermasalah. Hubungi CS lewat WhatsApp.')
  }
  return (await res.json()) as T
}

// Mapping intent dari ai-service (Python) ke format Intent backend/frontend
function mapAiIntent(raw?: string): Intent {
  const s = (raw ?? '').toLowerCase()
  if (s.includes('harga') || s.includes('paket') || s.includes('produk') || s.includes('fasilitas')) return 'TANYA_HARGA'
  if (s.includes('jadwal') || s.includes('tanggal') || s.includes('ketersediaan') || s.includes('slot')) return 'TANYA_JADWAL'
  if (s.includes('booking') || s.includes('pesan') || s.includes('bayar') || s.includes('sewa')) return 'BOOKING'
  if (s.includes('mitra') || s.includes('franchise')) return 'KEMITRAAN'
  if (s.includes('keluhan') || s.includes('komplain') || s.includes('refund')) return 'KELUHAN'
  return 'LAINNYA'
}

// Tentukan tombol aksi di frontend berdasarkan intent
function actionForIntent(intent: Intent): Action {
  switch (intent) {
    case 'TANYA_HARGA':
      return { type: 'BOOK', label: 'Booking sekarang' }
    case 'TANYA_JADWAL':
      return { type: 'BOOK', label: 'Cek jadwal' }
    case 'BOOKING':
      return { type: 'BOOK', label: 'Mulai booking' }
    case 'KEMITRAAN':
      return { type: 'PARTNERSHIP_FORM', label: 'Isi formulir' }
    case 'KELUHAN':
      return { type: 'WHATSAPP', label: 'Chat WhatsApp CS' }
    default:
      return { type: 'NONE' }
  }
}

// Cadangan sederhana jika layanan AI sedang mati/error
function keywordIntent(t: string): Intent {
  const l = t.toLowerCase()
  if (/(harga|paket|biaya|tarif)/.test(l)) return 'TANYA_HARGA'
  if (/(tanggal|jadwal|kosong|tersedia)/.test(l)) return 'TANYA_JADWAL'
  if (/(booking|pesan|sewa)/.test(l)) return 'BOOKING'
  if (/(franchise|kemitraan|mitra)/.test(l)) return 'KEMITRAAN'
  if (/(komplain|kecewa|keluhan|refund)/.test(l)) return 'KELUHAN'
  return 'LAINNYA'
}

async function fallbackReply(intent: Intent): Promise<Omit<Result, 'intent' | 'confidence'>> {
  const wa: Action = { type: 'WHATSAPP', label: 'Chat WhatsApp CS' }
  switch (intent) {
    case 'TANYA_HARGA': {
      const pk = await prisma.package.findMany({ where: { isActive: true }, orderBy: { hours: 'asc' } })
      const list = pk.map((p) => `${p.name} Rp${p.price.toLocaleString('id-ID')}`).join(', ')
      return { reply: `Harga paket Photobooth: ${list}.`, action: actionForIntent(intent) }
    }
    case 'TANYA_JADWAL':
      return { reply: 'Sebutkan tanggal yang ingin dicek, atau lihat kalender di halaman booking.', action: actionForIntent(intent) }
    case 'BOOKING':
      return { reply: 'Untuk memesan, pilih paket, tanggal, dan jam di halaman booking.', action: actionForIntent(intent) }
    case 'KEMITRAAN':
      return { reply: 'Campose terbuka untuk kemitraan franchise. Isi formulir kemitraan dan tim kami akan menghubungi kamu.', action: actionForIntent(intent) }
    default:
      return { reply: 'Maaf, aku belum bisa membantu itu. Hubungi CS kami lewat WhatsApp ya.', action: wa }
  }
}

export async function handleChat(message: string, sessionId?: string) {
  const session = sessionId
    ? await prisma.chatSession.upsert({ where: { id: sessionId }, update: {}, create: { id: sessionId } })
    : await prisma.chatSession.create({ data: {} })

  let result: Result

  if (AI_URL) {
    try {
      const history = await prisma.chatMessage.findMany({
        where: { sessionId: session.id },
        orderBy: { id: 'desc' },
        take: 6,
      })

      const aiRes = await callAi<AiChatResponse>('/api/v1/chat', {
        message,
        sessionId: session.id,
        history: history.reverse().map((h) => ({
          role: h.role === 'bot' ? 'assistant' : 'user',
          content: h.content,
        })),
      })

      const mappedIntent = mapAiIntent(aiRes.intent)
      result = {
        reply: aiRes.reply,
        intent: mappedIntent,
        confidence: aiRes.confidence ?? 1,
        action: actionForIntent(mappedIntent),
      }
    } catch (err) {
      console.error('[chat.service] AI service gagal diakses, pakai fallback:', err)
      const intent = keywordIntent(message)
      result = { ...(await fallbackReply(intent)), intent, confidence: 1 }
    }
  } else {
    const intent = keywordIntent(message)
    result = { ...(await fallbackReply(intent)), intent, confidence: 1 }
  }

  await prisma.chatMessage.createMany({
    data: [
      { sessionId: session.id, role: 'user', content: message, intent: result.intent, confidence: result.confidence },
      { sessionId: session.id, role: 'bot', content: result.reply },
    ],
  })

  return { sessionId: session.id, ...result }
}