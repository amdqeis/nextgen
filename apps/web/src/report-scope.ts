import { jakartaToday } from './api'

export function readReferenceDate(value: unknown) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value)
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value)
      return value
  }
  return jakartaToday()
}

export function readRw(value: unknown): number | '' {
  return typeof value === 'string' && /^(?:[1-9]|1[0-2])$/.test(value)
    ? Number(value)
    : ''
}

export function reportQuery(referenceDate: string, rw: number | '') {
  return { reference_date: referenceDate, rw: rw ? String(rw) : undefined }
}
