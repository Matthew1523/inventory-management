import multer from 'multer'

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

export function errorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    err = Object.assign(
      new Error(err.code === 'LIMIT_FILE_SIZE' ? 'Image is larger than 8 MB' : err.message),
      { status: 400 }
    )
  }
  const status = err.status ?? (String(err.code).startsWith('22') ? 400 : 500)
  if (status === 500) console.error(err)
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : err.message })
}
