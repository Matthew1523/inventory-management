import 'dotenv/config'
import crypto from 'node:crypto'
import multer from 'multer'
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'

const s3Client = new S3Client({
  forcePathStyle: true,
  region: process.env.REGION,
  endpoint: process.env.SUPABASE_STORAGE_S3_ENDPOINT,
  credentials: {
    accessKeyId: process.env.SUPABASE_ACCESS_ID_KEY,
    secretAccessKey: process.env.SUPABASE_STORAGE_S3_SECRET_KEY
  }
})

const BUCKET = 'item-img'

function publicUrlFor(key) {
  const base = process.env.SUPABASE_DATABASE_URL?.replace(/\/$/, '')
  return base ? `${base}/storage/v1/object/public/${BUCKET}/${key}` : null
}

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) return cb(null, true)
    const err = new Error('Only image files are allowed')
    err.status = 400
    cb(err)
  }
})

export async function uploadImage(file) {
  const ext = (file.originalname?.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'jpg'
  const key = `${Date.now()}-${crypto.randomUUID()}.${ext}`

  await s3Client.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype || 'image/jpeg'
    })
  )

  return {
    public_id: key,
    secure_url: publicUrlFor(key)
  }
}

export async function deleteImage(publicId) {
  if (!publicId) return
  await s3Client.send(
    new DeleteObjectCommand({
      Bucket: BUCKET,
      Key: publicId
    })
  )
}
