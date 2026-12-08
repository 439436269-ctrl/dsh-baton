/**
 * Candidate requests for one mounted Host plugin: caching, request coalescing,
 * throttling, the reroll path, and the RPC handlers.
 */

import { candidateKey, parseModelOutput } from './contract.js'
import { readBoolean } from './config.js'
import { createGenerator } from './generate.js'
import { createLearningStore } from './learning.js'
import { detectLanguage } from './prompt.js'

/** Bounded per-session result cache; oldest entry is evicted first. */
const MAX_CACHE_ENTRIES = 32

/** Request modes understood by the endpoint. */
export const MODE_CACHED = 'cached'
export const MODE_VIEW = 'view'
export const MODE_REFRESH = 'refresh'

/**
 * Failure result in the Connection RPC union.
 *
 * @param {string} code stable error code.
 * @param {string} message human-readable reason.
 * @returns {{ ok: false, error: { code: string, message: string, details: Record<string, never> } }} failure.
 */
function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

/**
 * Build the prediction policy bound to one plugin context.
 *
 * @param {object} ctx plugin context.
 * @param {unknown} config effective row configuration.
 * @param {{
 *   generate?: (session: object, signal?: AbortSignal, context?: { attempt?: number, previous?: string }) => Promise<string | null>,
 *   learning?: object,
 *   entryId?: string | null,
 *   version?: string,
 * }} [options] test seams.
 * @returns {{ handle: Function, feedback: Function, prefs: Function }} RPC handlers.
 */
export function createBaton(ctx, config, options = {}) {
  const learning = options.learning ?? createLearningStore({ enabled: () => readBoolean(config, 'learn') })
  const generate = typeof options.generate === 'function' ? options.generate : createGenerator(ctx, config, { learning })
  const entryId = typeof options.entryId === 'string' ? options.entryId : null
  const version = typeof options.version === 'string' ? options.version : ''

  /** sessionId -> { seq, items } */
  const cache = new Map()
  /** sessionId -> Promise<Array<{text: string, kind: string}> | null> */
  const inflight = new Map()
  /** sessionId -> timestamp of the last accepted request */
  const lastRequestAt = new Map()
  /** sessionId -> newest request token, so a superseded generation cannot write the cache */
  const requestTokens = new Map()
  /** sessionId -> { seq, attempt } so a reroll asks for a different batch */
  const attempts = new Map()
  /** sessionId -> last session.seq a request resolved definitively */
  const lastAskedSeq = new Map()

  const debug = (...args) => {
    if (readBoolean(config, 'debug')) console.log('[baton]', ...args)
  }

  /**
   * @param {string} sessionId owning session.
   * @param {number} seq session log offset the result was produced for.
   * @param {Array<{text: string, kind: string}>} items candidates.
   * @returns {void}
   */
  function remember(sessionId, seq, items) {
    cache.delete(sessionId)
    cache.set(sessionId, { seq, items })
    while (cache.size > MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next()
      if (oldest.done === true) break
      cache.delete(oldest.value)
    }
  }

  /**
   * @param {object} session live session.
   * @param {number} seq current log offset.
   * @param {AbortSignal | undefined} signal caller cancellation.
   * @returns {Promise<Array<{text: string, kind: string}> | null>} candidates.
   */
  async function run(session, seq, signal) {
    const previousAttempt = attempts.get(session.id)
    const attempt = previousAttempt !== undefined && previousAttempt.seq === seq ? previousAttempt.attempt + 1 : 1
    attempts.set(session.id, { seq, attempt })

    const cached = cache.get(session.id)
    const previousItems = cached !== undefined && cached.seq === seq ? cached.items : []
    const previous = previousItems[0]?.text

    try {
      const raw = await generate(session, signal, { attempt, previous })
      if (raw === null) return null
      let items = parseModelOutput(raw)
      // A reroll must not hand back any candidate from the batch just shown.
      if (previousItems.length > 0) {
        const blocked = new Set(previousItems.map((item) => candidateKey(item.text)))
        items = items.filter((item) => !blocked.has(candidateKey(item.text)))
      }
      return items.length > 0 ? items : null
    } catch (error) {
      console.warn('[baton] generation failed:', error)
      return null
    }
  }

  /**
   * @param {string} sessionId target session.
   * @param {AbortSignal | undefined} signal caller cancellation.
   * @param {string | undefined} mode request mode.
   * @returns {Promise<{ enabled: boolean, items: Array<{text: string, kind: string}> }>} wire value.
   */
  async function predict(sessionId, signal, mode) {
    if (!readBoolean(config, 'enabled')) {
      debug('disabled', sessionId)
      return { enabled: false, items: [] }
    }
    const session = typeof ctx.sessions?.get === 'function' ? ctx.sessions.get(sessionId) : undefined
    if (session === undefined) {
      debug('no live session', sessionId)
      return { enabled: true, items: [] }
    }

    const seq = session.seq
    const previousAskedSeq = lastAskedSeq.get(sessionId)
    const advanced = previousAskedSeq !== undefined && seq > previousAskedSeq
    const commit = () => lastAskedSeq.set(sessionId, seq)
    const refresh = mode === MODE_REFRESH
    const view = mode === MODE_VIEW

    if (!refresh) {
      const cached = cache.get(sessionId)
      if (cached !== undefined && cached.seq === seq) {
        commit()
        return { enabled: true, items: cached.items }
      }
      if (mode === MODE_CACHED) {
        commit()
        return { enabled: true, items: [] }
      }
      if (view && !advanced) {
        commit()
        return { enabled: true, items: [] }
      }

      const pending = inflight.get(sessionId)
      if (pending !== undefined) {
        const items = await pending
        if (signal?.aborted !== true) commit()
        return { enabled: true, items: items ?? [] }
      }

      const now = Date.now()
      const previous = lastRequestAt.get(sessionId)
      if (previous !== undefined && now - previous < 1500) {
        debug('throttled', sessionId)
        return { enabled: true, items: [] }
      }
    }

    lastRequestAt.set(sessionId, Date.now())
    const token = (requestTokens.get(sessionId) ?? 0) + 1
    requestTokens.set(sessionId, token)

    const promise = run(session, seq, signal)
      .then((items) => {
        if (requestTokens.get(sessionId) === token && items !== null) remember(sessionId, seq, items)
        return items
      })
      .finally(() => {
        if (inflight.get(sessionId) === promise) inflight.delete(sessionId)
      })
    inflight.set(sessionId, promise)

    const items = await promise
    if (signal?.aborted !== true) commit()
    debug('generated', { sessionId, seq, count: items?.length ?? 0, mode: mode ?? 'generate' })
    return { enabled: true, items: items ?? [] }
  }

  /**
   * Connection RPC entry point for candidates. Always returns the result union.
   *
   * @param {unknown} payload request body.
   * @param {AbortSignal | undefined} signal request cancellation.
   * @returns {Promise<object>} result union.
   */
  async function handle(payload, signal) {
    const sessionId = payload !== null && typeof payload === 'object' ? /** @type {Record<string, unknown>} */ (payload).sessionId : undefined
    const mode = payload !== null && typeof payload === 'object' ? /** @type {Record<string, unknown>} */ (payload).mode : undefined
    if (typeof sessionId !== 'string' || sessionId === '') {
      return failure('baton/bad-request', 'predict expects { sessionId: string, mode?: "cached" | "view" | "refresh" }')
    }
    try {
      const value = await predict(sessionId, signal, typeof mode === 'string' ? mode : undefined)
      return { ok: true, value }
    } catch (error) {
      console.warn('[baton] prediction failed:', error)
      return { ok: true, value: { enabled: true, items: [] } }
    }
  }

  /**
   * Record an acceptance or dismissal. Fire-and-forget from the client.
   *
   * @param {unknown} payload feedback body.
   * @returns {Promise<object>} result union.
   */
  async function feedback(payload) {
    const body = payload !== null && typeof payload === 'object' ? /** @type {Record<string, unknown>} */ (payload) : {}
    const action = typeof body.action === 'string' ? body.action : ''
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : ''
    const item = body.item !== null && typeof body.item === 'object' ? /** @type {{text?: unknown, kind?: unknown}} */ (body.item) : undefined

    if (action === 'dismiss') {
      learning.recordDismissed()
      return { ok: true, value: { recorded: true } }
    }
    if (action === 'accept' && item !== undefined && typeof item.text === 'string' && item.text.trim() !== '') {
      const session = typeof ctx.sessions?.get === 'function' && sessionId !== '' ? ctx.sessions.get(sessionId) : undefined
      const messages = typeof session?.deriveMessages === 'function' ? session.deriveMessages() : []
      learning.recordAccepted(
        { text: item.text, kind: typeof item.kind === 'string' ? item.kind : 'next' },
        {
          workspace: typeof session?.header?.cwd === 'string' ? session.header.cwd : '',
          language: detectLanguage(messages),
        },
      )
      return { ok: true, value: { recorded: true } }
    }
    return failure('baton/bad-feedback', 'feedback expects { action: "accept" | "dismiss", sessionId?, item? }')
  }

  /**
   * @returns {Promise<object>} the effective switch and this row's entry id.
   */
  async function prefs() {
    return { ok: true, value: { enabled: readBoolean(config, 'enabled'), entryId, version } }
  }

  return { handle, feedback, prefs }
}
