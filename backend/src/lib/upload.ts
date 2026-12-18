import multer from 'multer'
import path from 'path'
import WebSocket from 'ws'
import { createClient } from '@supabase/supabase-js'

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // max 5MB
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']
    if (allowed.includes(file.mimetype)) {
      cb(null, true)
    } else {
      cb(new Error('Hanya file gambar (JPEG/PNG/WEBP) yang diizinkan'))
    }
  },
}).single('proof')

export async function uploadProofToSupabase(file: Express.Multer.File, paymentId: string): Promise<string> {
  const supabaseUrl = process.env.SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const bucket = process.env.SUPABASE_BUCKET || 'payments'

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Konfigurasi SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum diisi di .env')
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    realtime: {
      transport: WebSocket as unknown as typeof globalThis.WebSocket,
    },
  })
  const ext = path.extname(file.originalname) || '.jpg'
  const filePath = `payment-proofs/${paymentId}-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`

  const { error } = await supabase.storage
    .from(bucket)
    .upload(filePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    })

  if (error) {
    throw new Error(`Gagal mengunggah bukti ke Supabase Storage: ${error.message}`)
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath)
  return data.publicUrl
}
