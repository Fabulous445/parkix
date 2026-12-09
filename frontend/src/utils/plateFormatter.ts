/**
 * Utility for formatting and parsing Russian vehicle license plates according to GOST R 50577.
 * Standard Type 1 format: [1 Letter] [3 Digits] [2 Letters] [2-3 Region Digits] (e.g. А 777 МР 97).
 * Only 12 Cyrillic letters with Latin homoglyphs are allowed: А, В, Е, К, М, Н, О, Р, С, Т, У, Х.
 */

export const LATIN_TO_CYRILLIC_MAP: Record<string, string> = {
  A: 'А',
  B: 'В',
  E: 'Е',
  K: 'К',
  M: 'М',
  H: 'Н',
  O: 'О',
  P: 'Р',
  C: 'С',
  T: 'Т',
  Y: 'У',
  X: 'Х',
}

/**
 * Normalizes input characters by converting Latin homoglyphs to Cyrillic uppercase.
 */
export function normalizeGostChars(input: string): string {
  if (!input) return ''
  return input
    .toUpperCase()
    .split('')
    .map((ch) => LATIN_TO_CYRILLIC_MAP[ch] || ch)
    .join('')
}

/**
 * Formats user input strictly according to GOST R 50577 Type 1 plate mask:
 * Slot 1: 1 Letter (А, В, Е, К, М, Н, О, Р, С, Т, У, Х)
 * Slots 2-4: 3 Digits (0-9)
 * Slots 5-6: 2 Letters (А, В, Е, К, М, Н, О, Р, С, Т, У, Х)
 * Slots 7-9: 2 to 3 Digits (Region: 0-9)
 *
 * Automatically inserts spaces between segments. Rejects invalid characters
 * for each slot (e.g. typing letters where digits are expected, or typing digits first).
 */
export function formatGostPlate(input: string): string {
  if (!input) return ''

  const rawChars = input.split('').map((ch) => {
    const up = ch.toUpperCase()
    return LATIN_TO_CYRILLIC_MAP[up] || up
  })

  let p1Letter = ''
  let p2Digits = ''
  let p3Letters = ''
  let p4Region = ''

  for (const ch of rawChars) {
    if (/\s/.test(ch)) continue

    const isLetter = /[АВЕКМНОРСТУХ]/.test(ch)
    const isDigit = /\d/.test(ch)

    if (!p1Letter) {
      if (isLetter) p1Letter = ch
      continue
    }

    if (p2Digits.length < 3) {
      if (isDigit) p2Digits += ch
      continue
    }

    if (p3Letters.length < 2) {
      if (isLetter) p3Letters += ch
      continue
    }

    if (p4Region.length < 3) {
      if (isDigit) p4Region += ch
      continue
    }
  }

  if (!p1Letter) return ''

  let res = p1Letter
  if (p2Digits) res += ' ' + p2Digits
  if (p3Letters) res += ' ' + p3Letters
  if (p4Region) res += ' ' + p4Region

  return res
}

export interface ParsedGostPlate {
  main: string
  region: string
}

/**
 * Parses a license plate string into main series and region code for the GOST plate mockup.
 * Ensures series letters never leak into the region box (e.g. "А 777 МР97" -> main: "А 777 МР", region: "97").
 * Shows '--' in the region box when region digits have not been entered yet.
 */
export function parseGostPlate(plateStr: string): ParsedGostPlate {
  const formatted = formatGostPlate(plateStr)
  if (!formatted) {
    return { main: 'А 777 АА', region: '77' }
  }

  const parts = formatted.split(/\s+/).filter(Boolean)

  if (parts.length === 4) {
    return {
      main: `${parts[0]} ${parts[1]} ${parts[2]}`,
      region: parts[3],
    }
  }

  if (parts.length === 3) {
    return {
      main: `${parts[0]} ${parts[1]} ${parts[2]}`,
      region: '--',
    }
  }

  if (parts.length === 2) {
    return {
      main: `${parts[0]} ${parts[1]}`,
      region: '--',
    }
  }

  if (parts.length === 1) {
    return {
      main: parts[0],
      region: '--',
    }
  }

  return { main: formatted, region: '--' }
}
