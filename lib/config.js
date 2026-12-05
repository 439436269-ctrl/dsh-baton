/**
 * Effective configuration for the Baton rows.
 *
 * `apply()` may receive plain values or live schema refs (`.get()`), so every
 * read goes through `readConfig`. The DEFAULTS mirror the schema so the module
 * also behaves when called directly (tests, diagnostics).
 */

export const DEFAULTS = Object.freeze({
  enabled: true,
  provider: '',
  model: '',
  learn: true,
  debug: false,
})

/**
 * @param {unknown} value raw config value.
 * @returns {unknown} unwrapped value, or undefined when the ref is empty.
 */
export function readRaw(value) {
  if (value !== null && typeof value === 'object' && typeof (/** @type {{get?: unknown}} */ (value).get) === 'function') {
    return /** @type {{get: () => unknown}} */ (value).get()
  }
  return value
}

/**
 * @param {unknown} config effective row configuration.
 * @param {keyof typeof DEFAULTS} key field name.
 * @returns {unknown} the value, or the DEFAULTS entry when absent.
 */
export function readConfig(config, key) {
  const raw = config === null || config === undefined ? undefined : /** @type {Record<string, unknown>} */ (config)[key]
  const value = readRaw(raw)
  return value === undefined || value === null ? DEFAULTS[key] : value
}

/**
 * @param {unknown} config effective row configuration.
 * @param {keyof typeof DEFAULTS} key field name.
 * @returns {string} a trimmed string value.
 */
export function readString(config, key) {
  const value = readConfig(config, key)
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * @param {unknown} config effective row configuration.
 * @param {keyof typeof DEFAULTS} key field name.
 * @returns {boolean} a boolean value; anything else falls back to the default.
 */
export function readBoolean(config, key) {
  const value = readConfig(config, key)
  return typeof value === 'boolean' ? value : DEFAULTS[key] === true
}
