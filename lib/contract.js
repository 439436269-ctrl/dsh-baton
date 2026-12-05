/**
 * Baton's JSON contract.
 *
 * Two boundaries share this module:
 *
 * 1. Model output -> candidates. The model is asked for
 *    `{"items":[{"text":"…","kind":"verify|next|fix"}]}`; whatever arrives is
 *    parsed, cleaned and capped here before it reaches the wire.
 * 2. Host -> client wire. `validateWire` is the client-side guard: a cached or
 *    older Host response must never render an over-long or malformed chip.
 *
 * Both sides import the same rules so there is exactly one definition of
 * "a usable candidate".
 */

/** The three moves a candidate can represent, in display order. */
export const CANDIDATE_KINDS = Object.freeze(['verify', 'next', 'fix'])

/** Hard limits applied to every candidate. */
export const LIMITS = Object.freeze({
  maxCandidates: 3,
  maxChars: 60,
  minChars: 2,
})

/**
 * Whole-message placeholders that fit any turn and therefore predict nothing.
 * Matching ignores punctuation and whitespace; the list is deliberately short.
 */
const PLACEHOLDERS = [
  '继续',
  '好的',
  '好',
  '谢谢',
  '嗯',
  '下一步',
  '然后呢',
  '还有呢',
  'ok',
  'okay',
  'continue',
  'goon',
  'next',
  'nextstep',
  'thanks',
]

/** Strip markdown wrappers, leading list markers and surrounding quotes. */
const LEADING_MARKER = /^[\s>*#+\-•·]+/
const LEADING_INDEX = /^\d+[.、)）]\s*/
const EDGE_QUOTES = /^["'`“”‘’「」『』]+|["'`“”‘’「」『』]+$/g
const WHITESPACE = /\s+/g

/**
 * Canonical form used only for duplicate detection.
 *
 * @param {string} text normalized candidate text.
 * @returns {string} lowercase text without punctuation or spaces.
 */
function canonical(text) {
  return text.toLowerCase().replace(/[\s。，、．.!！?？:：;；,、"'"'`“”‘’「」『』()（）[\]【】]/g, '')
}

/**
 * Public duplicate key for one candidate string.
 *
 * @param {string} text candidate text.
 * @returns {string} lowercase text without punctuation or spaces.
 */
export function candidateKey(text) {
  return canonical(normalizeText(text))
}

/**
 * Whether a whole message is a content-free placeholder.
 *
 * @param {string} text normalized candidate text.
 * @returns {boolean} true when the text carries no information.
 */
export function isPlaceholder(text) {
  const bare = canonical(text)
  return PLACEHOLDERS.includes(bare)
}

/**
 * Normalize one candidate string into what the user would type.
 *
 * @param {unknown} value raw field from the model.
 * @returns {string} single-line text, or an empty string when unusable.
 */
export function normalizeText(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\r?\n+/g, ' ')
    .replace(LEADING_MARKER, '')
    .replace(LEADING_INDEX, '')
    .replace(WHITESPACE, ' ')
    .trim()
    .replace(EDGE_QUOTES, '')
    .trim()
}

/**
 * Try to read a JSON value out of raw model output.
 *
 * Models occasionally wrap JSON in a fenced block or prefix it with prose. The
 * parser is intentionally forgiving about the wrapper and strict about the
 * payload.
 *
 * @param {string} raw model output.
 * @returns {unknown} parsed value, or undefined when no JSON was found.
 */
export function extractJson(raw) {
  const unfenced = raw.replace(/```(?:json)?/gi, '').trim()
  const objectStart = unfenced.indexOf('{')
  const objectEnd = unfenced.lastIndexOf('}')
  const arrayStart = unfenced.indexOf('[')
  const arrayEnd = unfenced.lastIndexOf(']')

  const candidates = []
  if (objectStart !== -1 && objectEnd > objectStart) candidates.push(unfenced.slice(objectStart, objectEnd + 1))
  if (arrayStart !== -1 && arrayEnd > arrayStart) candidates.push(unfenced.slice(arrayStart, arrayEnd + 1))

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      // Try the next shape.
    }
  }
  return undefined
}

/**
 * Clean a raw list of items into at most three usable candidates.
 *
 * Rules, in order: object shape, text length, placeholder rejection, kind
 * fallback, exact duplicate rejection, cap.
 *
 * @param {readonly unknown[]} items raw list.
 * @returns {Array<{text: string, kind: 'verify'|'next'|'fix'}>} candidates.
 */
export function sanitizeItems(items) {
  if (!Array.isArray(items)) return []
  const out = []
  const seen = new Set()

  for (const item of items) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const text = normalizeText(/** @type {{text?: unknown}} */ (item).text)
    if (text.length < LIMITS.minChars || text.length > LIMITS.maxChars) continue
    if (isPlaceholder(text)) continue

    const key = canonical(text)
    if (seen.has(key)) continue
    seen.add(key)

    const rawKind = /** @type {{kind?: unknown}} */ (item).kind
    const kind = CANDIDATE_KINDS.includes(/** @type {string} */ (rawKind)) ? rawKind : 'next'
    out.push({ text, kind })
    if (out.length >= LIMITS.maxCandidates) break
  }
  return out
}

/**
 * Parse raw model output into candidates.
 *
 * Accepts both `{"items":[…]}` and a bare array; anything else yields an empty
 * list, which the Host treats as "nothing to show" rather than an error.
 *
 * @param {string} raw model output.
 * @returns {Array<{text: string, kind: 'verify'|'next'|'fix'}>} candidates.
 */
export function parseModelOutput(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return []
  const parsed = extractJson(raw)
  if (parsed === undefined || parsed === null) return []
  if (Array.isArray(parsed)) return sanitizeItems(parsed)
  if (typeof parsed !== 'object') return []
  return sanitizeItems(/** @type {{items?: unknown}} */ (parsed).items)
}

/**
 * Guard one Host response before it is rendered.
 *
 * @param {unknown} value decoded `result.value` from `/baton/predict`.
 * @returns {{ enabled: boolean, items: Array<{text: string, kind: 'verify'|'next'|'fix'}> }} wire value.
 */
export function validateWire(value) {
  if (value === null || typeof value !== 'object') return { enabled: false, items: [] }
  const record = /** @type {{enabled?: unknown, items?: unknown}} */ (value)
  return {
    enabled: record.enabled === true,
    items: sanitizeItems(record.items),
  }
}

/**
 * The empty wire value.
 *
 * @returns {{ enabled: boolean, items: Array<{text: string, kind: 'verify'|'next'|'fix'}> }} nothing to show.
 */
export function emptyWire() {
  return { enabled: true, items: [] }
}
