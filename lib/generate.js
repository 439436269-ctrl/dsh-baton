/**
 * The one-shot model call behind one batch of candidates.
 *
 * A bare `ctx.llm` call appends no session event, so the output never enters
 * the transcript, the token meter or the context window — but the provider
 * bills it.
 */

import { readBoolean, readString } from './config.js'
import { buildPayload, detectLanguage, loadSystemPrompt } from './prompt.js'

/** Enough room for three short candidates plus the JSON envelope. */
const MAX_OUTPUT_TOKENS = 320
/** Give up on a slow provider rather than show stale chips. */
const DEFAULT_TIMEOUT_MS = 8000

/**
 * Resolve the model route: an explicit pin, else the session's own route, else
 * the app default. Predictions never silently cross providers.
 *
 * @param {object} ctx plugin context.
 * @param {unknown} config effective row configuration.
 * @param {{ requestHeader?: () => ({ config?: { provider?: string, model?: string } } | undefined) }} session live session.
 * @returns {{ provider: string, model: string } | undefined} the route.
 */
export function resolveRoute(ctx, config, session) {
  const pinnedProvider = readString(config, 'provider')
  const pinnedModel = readString(config, 'model')
  if (pinnedProvider !== '' && pinnedModel !== '') return { provider: pinnedProvider, model: pinnedModel }

  const header = typeof session.requestHeader === 'function' ? session.requestHeader() : undefined
  const fromHeader = header === null || header === undefined ? undefined : header.config
  if (fromHeader !== undefined && fromHeader !== null && typeof fromHeader.provider === 'string' && typeof fromHeader.model === 'string') {
    return { provider: fromHeader.provider, model: fromHeader.model }
  }

  const fallback = typeof ctx.agentDefaultModel?.currentSelection === 'function' ? ctx.agentDefaultModel.currentSelection() : undefined
  if (fallback !== undefined && fallback !== null && typeof fallback.provider === 'string' && typeof fallback.model === 'string') {
    return { provider: fallback.provider, model: fallback.model }
  }
  return undefined
}

/**
 * Build the generator bound to one plugin context.
 *
 * @param {object} ctx plugin context with `llm` and `agentDefaultModel`.
 * @param {unknown} config effective row configuration.
 * @param {{ learning?: { examples: (query?: object) => Array<{text: string, kind: string}> } }} [deps] injectable learning store.
 * @returns {(session: object, signal?: AbortSignal, context?: { attempt?: number, previous?: string }) => Promise<string | null>} generator.
 */
export function createGenerator(ctx, config, deps = {}) {
  const learning = deps.learning

  return async function generate(session, signal, context = {}) {
    const route = resolveRoute(ctx, config, session)
    if (route === undefined) return null

    const messages = typeof session.deriveMessages === 'function' ? session.deriveMessages() : []
    const language = detectLanguage(messages)
    const workspace = typeof session.header?.cwd === 'string' ? session.header.cwd : ''

    const examples =
      readBoolean(config, 'learn') && learning !== undefined
        ? learning.examples({ workspace, language, limit: 2 })
        : []

    const payload = buildPayload(messages, {
      maxTurns: 4,
      maxInputChars: 4000,
      includeToolActivity: true,
      attempt: context.attempt ?? 1,
      previous: context.previous,
      examples,
      cwd: workspace,
    })
    if (payload === null) return null

    const timeoutMs = DEFAULT_TIMEOUT_MS
    const deadline = AbortSignal.timeout(timeoutMs)
    const combined = signal === undefined ? deadline : AbortSignal.any([signal, deadline])

    const call = await ctx.llm.prepareCall({ provider: route.provider, model: route.model, maxTokens: MAX_OUTPUT_TOKENS }, combined, (controls, model) => ({
      ...controls,
      reasoningEffort: model.reasoning?.efforts?.[0]?.id,
    }))

    let text = ''
    let finishKind = 'error'
    for await (const chunk of call.stream({
      ...call.config,
      system: loadSystemPrompt(language),
      messages: [{ role: 'user', content: [{ type: 'text', text: JSON.stringify(payload) }] }],
      signal: combined,
      purpose: 'baton',
    })) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish') finishKind = chunk.reason?.kind ?? 'error'
    }

    if (finishKind !== 'stop' && finishKind !== 'max-tokens') return null
    return text
  }
}
