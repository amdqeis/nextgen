export interface AgeRange {
  min: number
  max: number
}

export const DEFAULT_AGE_RANGES: readonly AgeRange[] = [
  { min: 0, max: 2 },
  { min: 3, max: 6 },
  { min: 7, max: 10 },
]

export const MAX_CUSTOM_AGE = 24

export type CustomAgeRangeParseResult =
  | { ok: true; range: AgeRange | null; canonical: string }
  | { ok: false; message: string }

const RANGE_RE = /^(\d+)\s*[-–]\s*(\d+)$/
const SINGLE_AGE_RE = /^(\d+)$/

export function formatAgeRangeLabel(range: AgeRange): string {
  return range.min === range.max ? String(range.min) : `${range.min}–${range.max}`
}

/**
 * Parse a single optional custom age-range string (e.g. "4-8", "4 – 8", or "5").
 * Supports exact whole-year bounds 0..24 only because the API groups 25+ into one bucket.
 */
export function parseCustomAgeRange(raw: string): CustomAgeRangeParseResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: true, range: null, canonical: '' }
  }

  if (/[.,]/.test(trimmed)) {
    return {
      ok: false,
      message: 'Gunakan bilangan bulat tahun tanpa desimal (contoh: 4–8).',
    }
  }

  if (trimmed.includes('+')) {
    return {
      ok: false,
      message: 'Gunakan usia 0–24 tahun. Data usia 25 tahun ke atas digabung.',
    }
  }

  if (/^\s*-/.test(trimmed) || /[-–]\s*-/.test(trimmed)) {
    return {
      ok: false,
      message: 'Gunakan bilangan bulat 0–24 tahun tanpa angka negatif.',
    }
  }

  let min: number
  let max: number
  const rangeMatch = RANGE_RE.exec(trimmed)
  if (rangeMatch) {
    min = Number(rangeMatch[1])
    max = Number(rangeMatch[2])
  } else {
    const singleMatch = SINGLE_AGE_RE.exec(trimmed)
    if (!singleMatch) {
      return {
        ok: false,
        message: 'Format rentang tidak valid. Gunakan contoh 4–8 (usia 0–24 tahun).',
      }
    }
    min = Number(singleMatch[1])
    max = min
  }

  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
    return {
      ok: false,
      message: 'Format rentang tidak valid. Gunakan contoh 4–8 (usia 0–24 tahun).',
    }
  }

  if (min > MAX_CUSTOM_AGE || max > MAX_CUSTOM_AGE) {
    return {
      ok: false,
      message: 'Gunakan usia 0–24 tahun. Data usia 25 tahun ke atas digabung.',
    }
  }

  if (min > max) {
    return {
      ok: false,
      message: `Usia minimal (${min}) tidak boleh lebih besar dari usia maksimal (${max}).`,
    }
  }

  const range = { min, max }
  return {
    ok: true,
    range,
    canonical: formatAgeRangeLabel(range),
  }
}

export function countAgeRange(
  groups: ReadonlyArray<{ age: number; total: number }>,
  range: AgeRange,
): number {
  let total = 0
  for (const item of groups) {
    if (item.age >= range.min && item.age <= range.max) {
      total += item.total
    }
  }
  return total
}

export function aggregateAgeDistribution(
  groups: ReadonlyArray<{ age: number; total: number }>,
  ranges: ReadonlyArray<AgeRange>,
) {
  return ranges.map((range) => {
    const total = countAgeRange(groups, range)
    const label = formatAgeRangeLabel(range)
    return {
      key: `${range.min}-${range.max}`,
      label,
      total,
      ariaLabel: `Usia ${label} tahun: ${total} anak`,
    }
  })
}
