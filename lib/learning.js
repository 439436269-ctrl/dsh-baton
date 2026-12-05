/**
 * Local-only learning: remember the candidates this user accepted and offer the
 * most recent ones back as few-shot style examples.
 *
 * Nothing leaves the machine. The store is a small JSON file under
 * `$DSH_HOME/baton/learning.json`, capped at a fixed number of records; every
 * read/write is best-effort so a read-only home never breaks predictions.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Records kept on disk. */
const DEFAULT_LIMIT = 50

/**
 * @returns {string} the on-disk learning file.
 */
export function defaultLearningFile() {
  const home = process.env.DSH_HOME && process.env.DSH_HOME.trim() !== '' ? process.env.DSH_HOME : join(homedir(), '.dsh')
  return join(home, 'baton', 'learning.json')
}

/**
 * Pick style examples for one prediction.
 *
 * Records from the same workspace win; language must match; newest first.
 *
 * @param {readonly {text: string, kind: string, workspace?: string, language?: string}[]} records stored acceptances.
 * @param {{ workspace?: string, language?: string, limit?: number }} query filter.
 * @returns {Array<{text: string, kind: string}>} examples, newest first.
 */
export function pickExamples(records, query = {}) {
  const limit = query.limit ?? 2
  if (!Array.isArray(records) || limit <= 0) return []
  const workspace = typeof query.workspace === 'string' ? query.workspace : ''
  const language = typeof query.language === 'string' ? query.language : ''

  const matching = records.filter((record) => {
    if (record === null || typeof record !== 'object' || typeof record.text !== 'string') return false
    if (language !== '' && record.language !== undefined && record.language !== language) return false
    if (workspace !== '' && record.workspace !== undefined && record.workspace !== workspace) return false
    return true
  })
  return matching.slice(-limit).reverse().map((record) => ({ text: record.text, kind: record.kind }))
}

/**
 * Open the learning store. The store is lazy: it reads once on creation and
 * persists after every mutation.
 *
 * @param {{ file?: string, limit?: number, enabled?: () => boolean }} [options] storage options.
 * @returns {{
 *   recordAccepted: (item: {text: string, kind: string}, meta?: {workspace?: string, language?: string}) => void,
 *   recordDismissed: () => void,
 *   examples: (query?: {workspace?: string, language?: string, limit?: number}) => Array<{text: string, kind: string}>,
 *   snapshot: () => { accepted: number, dismissed: number },
 * }} the store.
 */
export function createLearningStore(options = {}) {
  const file = options.file ?? defaultLearningFile()
  const limit = options.limit ?? DEFAULT_LIMIT
  const enabled = options.enabled ?? (() => true)

  /** @type {{ records: Array<{text: string, kind: string, workspace?: string, language?: string, at: number}>, dismissed: number } | null} */
  let state = null

  function load() {
    if (state !== null) return state
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      const records = Array.isArray(parsed?.records) ? parsed.records : []
      state = {
        records: records
          .filter((record) => record !== null && typeof record === 'object' && typeof record.text === 'string')
          .slice(-limit),
        dismissed: typeof parsed?.dismissed === 'number' ? parsed.dismissed : 0,
      }
    } catch {
      state = { records: [], dismissed: 0 }
    }
    return state
  }

  function save() {
    try {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify(load()))
    } catch {
      // A read-only home must not break predictions.
    }
  }

  return {
    recordAccepted(item, meta = {}) {
      if (!enabled() || item === null || typeof item !== 'object' || typeof item.text !== 'string') return
      const text = item.text.trim()
      if (text === '') return
      const current = load()
      current.records.push({
        text,
        kind: typeof item.kind === 'string' ? item.kind : 'next',
        workspace: typeof meta.workspace === 'string' ? meta.workspace : undefined,
        language: typeof meta.language === 'string' ? meta.language : undefined,
        at: Date.now(),
      })
      if (current.records.length > limit) current.records = current.records.slice(-limit)
      save()
    },
    recordDismissed() {
      if (!enabled()) return
      load().dismissed += 1
      save()
    },
    examples(query = {}) {
      if (!enabled()) return []
      return pickExamples(load().records, query)
    },
    snapshot() {
      const current = load()
      return { accepted: current.records.length, dismissed: current.dismissed }
    },
  }
}
