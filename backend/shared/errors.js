export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export async function withUniqueCheck(fn, duplicateMessage) {
  try {
    return await fn()
  } catch (err) {
    if (err?.code === '23505') throw new HttpError(409, duplicateMessage)
    throw err
  }
}
