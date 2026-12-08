import z from '@deepseek-ai/schemastery'
import { readFileSync } from 'node:fs'
import { registerApi } from './lib/http.js'
import { createBaton } from './lib/predict.js'

/** Running package version, shown in the settings row for identification. */
const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version ?? ''
  } catch {
    return ''
  }
})()

/** Module name; must match the package name and the bundle row name. */
export const name = '@vfvrpq/dsh-baton'

/** Host services this plugin cannot work without. */
export const inject = ['sessions', 'connection', 'webServer', 'llm', 'agentDefaultModel']

/**
 * Tunables. The schema is projected into the Plugin Manager's form, so every
 * field carries a user-facing description and a safe default.
 */
export const Config = z.object({
  enabled: z
    .boolean()
    .volatile()
    .default(true)
    .description('Show three next-step candidates above the composer after an assistant turn. Each batch costs one extra model call; nothing enters the transcript.'),
  provider: z
    .string()
    .default('')
    .description('Provider route for candidates. Leave empty to follow the current session. `provider` and `model` must both be set to take effect.'),
  model: z
    .string()
    .default('')
    .description('Model id for candidates. Leave empty to follow the current session. Tip: a cheap or local model keeps this feature nearly free.'),
  learn: z
    .boolean()
    .default(true)
    .description('Remember the candidates you accept (max 50, local only) and use the most recent two as style examples. No data leaves this machine.'),
})

/**
 * Host half of the baton bundle.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx owning plugin context.
 * @param {unknown} config effective row configuration.
 * @returns {void}
 */
export function apply(ctx, config) {
  const entryId = typeof ctx.fiber?.entry?.options?.id === 'string' ? ctx.fiber.entry.options.id : null
  const baton = createBaton(ctx, config, { entryId, version: VERSION })
  registerApi(ctx, { predict: baton.handle, feedback: baton.feedback, prefs: baton.prefs })
}
