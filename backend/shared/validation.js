import { HttpError } from './errors.js'

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const clean = (v) => (v ?? '').toString().trim() || null

export function parseId(v) {
  const n = Number(v)
  if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, 'Invalid id')
  return n
}

export function parseName(value, label = 'Name', max = 80) {
  const name = clean(value)
  if (!name) throw new HttpError(400, `${label} is required`)
  return name.slice(0, max)
}

export function parseDateParam(value, label) {
  const d = clean(value)
  if (!d) return null
  if (!DATE_RE.test(d)) throw new HttpError(400, `${label} must be YYYY-MM-DD`)
  return d
}

export function parseFilterList(raw) {
  if (raw == null) return { list: null, includeNone: false }
  const items = (Array.isArray(raw) ? raw : String(raw).split(','))
    .map((v) => v.trim())
    .filter(Boolean)
  if (!items.length) return { list: null, includeNone: false }
  const includeNone = items.includes('__none__')
  const named = items.filter((v) => v !== '__none__')
  return { list: named, includeNone }
}
