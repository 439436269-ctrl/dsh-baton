/**
 * Baton's HTTP surface: authenticated same-origin POST endpoints.
 *
 * Registers exact routes on `ctx.webServer`, then applies the Connection
 * host/origin fence and the owner check with `ctx.connection.admit`.
 */

/** Prefix shared by every endpoint. */
export const ROUTE_BASE = '/baton'

/** Exact route for candidate requests. */
export const PREDICT_PATH = `${ROUTE_BASE}/predict`
/** Exact route for acceptance / dismissal records. */
export const FEEDBACK_PATH = `${ROUTE_BASE}/feedback`
/** Exact route for the settings row's read. */
export const PREFS_PATH = `${ROUTE_BASE}/prefs`

/** Header that proves a same-origin scripted call. */
export const CSRF_HEADER = 'x-dsh-baton'

/** Largest accepted request body. */
const MAX_BODY_BYTES = 16 * 1024

/**
 * @param {import('node:http').IncomingMessage} req incoming request.
 * @returns {Headers} a Fetch-shaped header bag.
 */
function headerBag(req) {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) for (const item of value) headers.append(name, item)
    else headers.set(name, value)
  }
  return headers
}

/**
 * @param {import('node:http').ServerResponse} res response.
 * @param {number} status HTTP status.
 * @param {unknown} body JSON body.
 * @returns {void}
 */
function sendJson(res, status, body) {
  if (res.headersSent || res.writableEnded) return
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(payload)
}

/**
 * @param {import('node:http').IncomingMessage} req request body source.
 * @param {number} limit maximum bytes.
 * @returns {Promise<Buffer>} the complete body.
 */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
    req.on('aborted', () => reject(new Error('request aborted')))
  })
}

/**
 * @param {Buffer} buffer raw body.
 * @returns {Record<string, unknown>} decoded object.
 */
function parseJsonObject(buffer) {
  if (buffer.length === 0) return {}
  const parsed = JSON.parse(buffer.toString('utf8'))
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be a JSON object')
  return parsed
}

/**
 * @param {unknown} ctx plugin context.
 * @param {string} name service name.
 * @returns {any} the service, or undefined when it cannot be resolved.
 */
function safeGet(ctx, name) {
  try {
    const get = /** @type {{get?: (key: string) => unknown}} */ (ctx).get
    if (typeof get !== 'function') return undefined
    return get.call(ctx, name)
  } catch {
    return undefined
  }
}

/**
 * List the admission functions this DSH version offers, most specific first.
 *
 * 0.2.2: `ctx.connection.admit`.
 * 0.2.3+: `admit` moved onto the `connection.authentication` sub-service; the
 * old path may still exist but throws when that sub-service is not injected.
 *
 * @param {unknown} ctx plugin context.
 * @returns {Array<(input: { headers: Headers }) => any>} bound admission functions.
 */
export function admitCandidates(ctx) {
  const out = []
  const seen = new Set()

  const push = (owner) => {
    if (owner === null || owner === undefined || seen.has(owner)) return
    seen.add(owner)
    if (typeof owner.admit === 'function') out.push(owner.admit.bind(owner))
  }

  push(safeGet(ctx, 'connection.authentication'))
  const connection = safeGet(ctx, 'connection') ?? (ctx === null || ctx === undefined ? undefined : /** @type {{connection?: unknown}} */ (ctx).connection)
  push(connection)
  if (connection !== null && typeof connection === 'object') {
    try {
      push(/** @type {{authentication?: unknown}} */ (connection).authentication)
    } catch {
      // The sub-service getter throws when this DSH version requires an inject.
    }
  }
  return out
}

/**
 * Admit one request with the first admission function that accepts it.
 *
 * @param {unknown} ctx plugin context.
 * @param {Headers} headers request headers.
 * @returns {any} the admission result.
 * @throws {Error} when no admission function exists or every one rejects.
 */
export function admitRequest(ctx, headers) {
  let lastError
  for (const admit of admitCandidates(ctx)) {
    try {
      return admit({ headers })
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error('connection.admit is unavailable')
}

/**
 * @param {object} ctx plugin context.
 * @param {string} path exact route path.
 * @param {(payload: unknown, signal: AbortSignal | undefined) => Promise<object>} handle endpoint body.
 * @returns {void}
 */
function registerEndpoint(ctx, path, handle) {
  /**
   * @param {import('node:http').IncomingMessage} req request.
   * @param {import('node:http').ServerResponse} res response.
   * @returns {Promise<void>} completion.
   */
  async function serve(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      sendJson(res, 405, { ok: false, error: { code: 'method-not-allowed', message: 'Use POST.' } })
      return
    }

    const headers = headerBag(req)
    let admission
    try {
      admission = admitRequest(ctx, headers)
    } catch {
      sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'The request could not be authenticated.' } })
      return
    }
    if (admission.rejection !== undefined) {
      sendJson(res, admission.rejection, { ok: false, error: { code: 'forbidden', message: 'The request is not trusted.' } })
      return
    }
    if (admission.peer?.principal?.kind !== 'owner') {
      sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: 'Only the owner may use this plugin.' } })
      return
    }
    if (headers.get(CSRF_HEADER) !== '1') {
      sendJson(res, 403, { ok: false, error: { code: 'forbidden', message: `Missing the ${CSRF_HEADER} header.` } })
      return
    }

    let payload
    try {
      payload = parseJsonObject(await readBody(req, MAX_BODY_BYTES))
    } catch (error) {
      sendJson(res, 400, { ok: false, error: { code: 'bad-request', message: String(error?.message ?? error) } })
      return
    }

    // A closed request aborts the model call instead of spending tokens.
    const controller = new AbortController()
    req.on('close', () => controller.abort())

    try {
      const result = await handle(payload, controller.signal)
      sendJson(res, result.ok === true ? 200 : 400, result)
    } catch (error) {
      sendJson(res, 500, { ok: false, error: { code: 'internal', message: String(error?.message ?? error) } })
    }
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path,
        async handler(req, res) {
          try {
            await serve(req, res)
          } catch (error) {
            if (!res.headersSent && !res.writableEnded) {
              sendJson(res, 500, { ok: false, error: { code: 'internal', message: String(error?.message ?? error) } })
            }
          }
        },
      }),
    `baton: route ${path}`,
  )
}

/**
 * Register the three endpoints.
 *
 * @param {object} ctx plugin context.
 * @param {{ predict: Function, feedback: Function, prefs: Function }} handlers.
 * @returns {void}
 */
export function registerApi(ctx, handlers) {
  registerEndpoint(ctx, PREDICT_PATH, handlers.predict)
  registerEndpoint(ctx, FEEDBACK_PATH, handlers.feedback)
  registerEndpoint(ctx, PREFS_PATH, handlers.prefs)
}
