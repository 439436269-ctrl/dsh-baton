/**
 * Prompt payload construction and the two system prompts.
 *
 * The payload stays small and grounded: the user's task anchor, the language
 * to answer in, the recent human/assistant turns, the tool calls the assistant
 * just made, the reroll attempt, and (when learning is on) two candidates this
 * user accepted before.
 *
 * DSH injects runtime context, skill catalogs and time snapshots as
 * `role: "user"` messages; those must never reach the predictor.
 */

import { readFileSync, statSync } from 'node:fs'
import { CANDIDATE_KINDS } from './contract.js'

/** Longest single message kept from the conversation tail. */
const MAX_MESSAGE_CHARS = 1500
/** Longest original-task excerpt kept for a long session. */
const MAX_TASK_CHARS = 400
/** Tool calls kept from the assistant's last turn. */
const MAX_ACTIONS = 4
/** Longest single tool target kept in one action entry. */
const MAX_TARGET_CHARS = 100
/** Marker between the retained head and tail of one clipped message. */
const CLIP_MARKER = '\n…\n'

/** Sources that describe the Harness, not the human. */
const INJECTED_USER_KINDS = new Set([
  'runtime-context',
  'skill-catalog',
  'time-context',
  'system-prompt',
  'tool-jobs',
  'dsh-session-title-llm',
])

const PROMPT_ZH = new URL('../prompt.zh.txt', import.meta.url)
const PROMPT_EN = new URL('../prompt.en.txt', import.meta.url)

/** @type {{ mtimeMs: number, text: string } | null} */
let zhCache = null
/** @type {{ mtimeMs: number, text: string } | null} */
let enCache = null

/**
 * Keep both ends of a long text: the opening states the goal and the ending
 * carries the decision the predictor must react to.
 *
 * @param {string} text source text.
 * @param {number} limit maximum returned length.
 * @returns {string} the clipped text.
 */
function clipText(text, limit) {
  if (text.length <= limit) return text
  if (limit <= CLIP_MARKER.length + 8) return text.slice(0, limit)
  const head = Math.floor((limit - CLIP_MARKER.length) * 0.25)
  const tail = limit - CLIP_MARKER.length - head
  return `${text.slice(0, head).trimEnd()}${CLIP_MARKER}${text.slice(-tail).trimStart()}`
}

/**
 * @param {unknown} value candidate.
 * @param {number} limit maximum length.
 * @returns {string} one trimmed line.
 */
function oneLine(value, limit) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, limit)
}

/**
 * @param {{ source?: unknown }} message derived message.
 * @returns {boolean} true when the message is Harness-injected context.
 */
function isInjectedUser(message) {
  const source = message.source
  if (source === null || typeof source !== 'object') return false
  const kind = /** @type {{kind?: unknown}} */ (source).kind
  return typeof kind === 'string' && INJECTED_USER_KINDS.has(kind)
}

/**
 * @param {{ content?: unknown }} message model-visible message.
 * @returns {string} plain text, capped.
 */
function messageText(message) {
  const blocks = message !== null && typeof message === 'object' ? message.content : undefined
  if (!Array.isArray(blocks)) return ''
  const parts = []
  for (const block of blocks) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return clipText(parts.join('\n').trim(), MAX_MESSAGE_CHARS)
}

/**
 * Recent human/assistant turns that fit the budget. The last entry must be an
 * assistant reply; the window always starts at a user message.
 *
 * @param {readonly unknown[]} messages model-visible messages, oldest first.
 * @param {number} maxTurns user+assistant pairs to keep.
 * @param {number} maxInputChars character budget for the turns.
 * @returns {Array<{role: 'user'|'assistant', text: string}>} the tail.
 */
export function selectTurns(messages, maxTurns, maxInputChars) {
  if (!Array.isArray(messages) || maxTurns <= 0 || maxInputChars <= 0) return []
  const turns = []
  for (const message of messages) {
    const role = message !== null && typeof message === 'object' ? message.role : undefined
    if (role !== 'user' && role !== 'assistant') continue
    if (role === 'user' && isInjectedUser(/** @type {{source?: unknown}} */ (message))) continue
    const text = messageText(/** @type {{content?: unknown}} */ (message))
    if (text === '') continue
    turns.push({ role, text })
  }
  if (turns.length === 0 || turns[turns.length - 1].role !== 'assistant') return []

  const window = turns.slice(-maxTurns * 2)
  while (window.length > 0 && window[0].role !== 'user') window.shift()
  if (window.length < 2) return []

  let total = window.reduce((sum, turn) => sum + turn.text.length, 0)
  while (window.length > 2 && total > maxInputChars) {
    total -= window[0].text.length
    window.shift()
    if (window.length > 0 && window[0].role !== 'user') {
      total -= window[0].text.length
      window.shift()
    }
  }
  return window
}

/**
 * Drop the shared shell prefix so the action list reads as `pnpm test`.
 *
 * @param {string} command raw command line.
 * @param {string} cwd session working directory.
 * @returns {string} the leading meaningful command.
 */
function cleanCommand(command, cwd) {
  let text = command.trim()
  if (cwd !== '') text = text.split(cwd).join('.')
  text = text.replace(/^(?:(?:cd\s+[^;&|]+|sleep\s+\d+(?:\.\d+)?|export\s+[^;&|]+)\s*(?:&&|;)\s*)+/g, '')
  const first = text.split(/\s*(?:&&|;|\|\|?)\s*/)[0]
  const cleaned = first.replace(/\s+\d?>&\d+$/, '').replace(/\s+>\s*\S+.*$/, '')
  return oneLine(cleaned === '' ? text : cleaned, MAX_TARGET_CHARS)
}

/**
 * @param {string} value raw path.
 * @param {string} cwd session working directory.
 * @returns {string} a short path.
 */
function cleanPath(value, cwd) {
  const inside = cwd !== '' && (value === cwd || value.startsWith(`${cwd}/`))
  return oneLine(inside ? `.${value.slice(cwd.length)}` : value, MAX_TARGET_CHARS)
}

/**
 * @param {unknown} raw serialized tool arguments.
 * @param {string} cwd session working directory.
 * @returns {string} a short, single-line target.
 */
function toolTarget(raw, cwd = '') {
  if (typeof raw !== 'string' || raw === '') return ''
  try {
    const parsed = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const key of ['command', 'cmd', 'file_path', 'path', 'pattern', 'query', 'url', 'description', 'prompt']) {
        const value = /** @type {Record<string, unknown>} */ (parsed)[key]
        if (typeof value !== 'string' || value === '') continue
        if (key === 'command' || key === 'cmd') return cleanCommand(value, cwd)
        if (key === 'file_path' || key === 'path') return cleanPath(value, cwd)
        return oneLine(value, MAX_TARGET_CHARS)
      }
    }
  } catch {
    // Not JSON: fall through to the raw text.
  }
  return oneLine(raw, MAX_TARGET_CHARS)
}

/**
 * Summarize the tool calls after the latest human message. Only name, target
 * and outcome are kept, never output.
 *
 * @param {readonly unknown[]} messages model-visible messages.
 * @param {number} maxActions how many calls to keep.
 * @param {string} cwd session working directory.
 * @returns {Array<{name: string, target: string, status: 'ok'|'error'}>} actions.
 */
export function extractActions(messages, maxActions = MAX_ACTIONS, cwd = '') {
  if (!Array.isArray(messages) || maxActions <= 0) return []
  let start = 0
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message !== null && typeof message === 'object' && message.role === 'user' && !isInjectedUser(message)) {
      start = index + 1
      break
    }
  }

  const actions = []
  const byKey = new Map()
  const byCallId = new Map()
  for (let index = start; index < messages.length; index += 1) {
    const message = messages[index]
    if (message === null || typeof message !== 'object') continue
    if (message.role === 'assistant' && Array.isArray(message.content)) {
      for (const block of message.content) {
        if (block === null || typeof block !== 'object' || block.type !== 'tool-call') continue
        const name = typeof block.name === 'string' && block.name !== '' ? block.name : 'tool'
        const target = toolTarget(block.arguments, cwd)
        const key = `${name}\u0000${target}`
        let action = byKey.get(key)
        if (action === undefined) {
          action = { name, target, status: 'ok' }
          byKey.set(key, action)
          actions.push(action)
        }
        if (typeof block.id === 'string' && block.id !== '') byCallId.set(block.id, action)
      }
    } else if (message.role === 'tool') {
      const action = typeof message.toolCallId === 'string' ? byCallId.get(message.toolCallId) : undefined
      if (action !== undefined && message.isError === true) action.status = 'error'
    }
  }
  return actions.slice(-maxActions)
}

/**
 * @param {readonly unknown[]} messages model-visible messages.
 * @returns {string} the first human message, clipped.
 */
function taskAnchor(messages) {
  for (const message of messages) {
    if (message === null || typeof message !== 'object' || /** @type {{role?: unknown}} */ (message).role !== 'user') continue
    if (isInjectedUser(/** @type {{source?: unknown}} */ (message))) continue
    const text = messageText(/** @type {{content?: unknown}} */ (message))
    if (text !== '') return clipText(text, MAX_TASK_CHARS)
  }
  return ''
}

/**
 * Name the conversation language from the latest human messages.
 *
 * @param {readonly unknown[]} messages model-visible messages.
 * @returns {'Chinese'|'English'} language name.
 */
export function detectLanguage(messages) {
  const sample = []
  for (let index = messages.length - 1; index >= 0 && sample.length < 3; index -= 1) {
    const message = messages[index]
    if (message === null || typeof message !== 'object' || message.role !== 'user') continue
    if (isInjectedUser(/** @type {{source?: unknown}} */ (message))) continue
    sample.push(messageText(/** @type {{content?: unknown}} */ (message)))
  }
  const text = sample.join('\n')
  return /[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? 'Chinese' : 'English'
}

/**
 * Read the system prompt for a language, refreshing when the file changes.
 *
 * @param {'Chinese'|'English'} language conversation language.
 * @returns {string} the system prompt.
 */
export function loadSystemPrompt(language) {
  const url = language === 'Chinese' ? PROMPT_ZH : PROMPT_EN
  const cache = language === 'Chinese' ? zhCache : enCache
  try {
    const stat = statSync(url)
    if (cache === null || stat.mtimeMs !== cache.mtimeMs) {
      const text = readFileSync(url, 'utf8').trim()
      const next = { mtimeMs: stat.mtimeMs, text }
      if (language === 'Chinese') zhCache = next
      else enCache = next
      return text
    }
    return cache.text
  } catch {
    return ''
  }
}

/**
 * Build the JSON payload sent as the single user message.
 *
 * @param {readonly unknown[]} messages model-visible messages.
 * @param {{
 *   maxTurns?: number,
 *   maxInputChars?: number,
 *   includeToolActivity?: boolean,
 *   attempt?: number,
 *   previous?: string,
 *   examples?: Array<{text: string, kind: string}>,
 *   cwd?: string,
 * }} [options] request options.
 * @returns {{
 *   language: 'Chinese'|'English',
 *   task?: string,
 *   turns: Array<{role: 'user'|'assistant', text: string}>,
 *   actions?: Array<{name: string, target: string, status: 'ok'|'error'}>,
 *   examples?: Array<{text: string, kind: string}>,
 *   attempt: number,
 *   previous?: string,
 * } | null} payload, or null when the turn is not ready.
 */
export function buildPayload(messages, options = {}) {
  const language = detectLanguage(messages)
  const turns = selectTurns(messages, options.maxTurns ?? 4, options.maxInputChars ?? 4000)
  if (turns.length === 0) return null

  /** @type {Record<string, unknown>} */
  const payload = { language, turns, attempt: options.attempt ?? 1 }

  const task = taskAnchor(messages)
  if (task !== '' && task.length >= 8 && !turns.some((turn) => turn.role === 'user' && turn.text.startsWith(task))) {
    payload.task = task
  }

  if (options.includeToolActivity !== false) {
    const actions = extractActions(messages, MAX_ACTIONS, options.cwd ?? '')
    if (actions.length > 0) payload.actions = actions
  }

  if (Array.isArray(options.examples) && options.examples.length > 0) {
    payload.examples = options.examples
      .filter((item) => item !== null && typeof item === 'object' && typeof item.text === 'string')
      .slice(0, 2)
      .map((item) => ({
        text: oneLine(item.text, 80),
        kind: CANDIDATE_KINDS.includes(item.kind) ? item.kind : 'next',
      }))
  }

  const previous = oneLine(options.previous, 120)
  if (previous !== '') payload.previous = previous

  return payload
}
