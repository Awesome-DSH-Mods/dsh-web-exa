/**
 * Exa transport, response mapping, and validation for the DeepSeek Harness
 * web capability seam (`ctx.web`).
 *
 * This module has no imports beyond the standard runtime so it can be tested
 * without a DSH installation. The Host entry injects the seam's WebError
 * constructor and resolves the EXA_API_KEY credential.
 *
 * Search uses `POST /search` with query-sized highlights. Fetch uses
 * `POST /contents` and returns Exa's Markdown page text.
 */

/** Provider id registered for both the search and fetch capabilities. */
export const EXA_PROVIDER_ID = 'exa'

/** Credential reference resolved for every Exa request. */
export const EXA_API_KEY_REF = 'EXA_API_KEY'

/** Default Exa REST origin; `/search` and `/contents` are appended. */
export const EXA_DEFAULT_BASE_URL = 'https://api.exa.ai'

/** Search modes accepted by the Exa Search API. */
export const EXA_SEARCH_TYPES = Object.freeze([
  'auto',
  'lite',
  'deep-lite',
  'deep',
  'fast',
  'instant',
  'deep-reasoning',
])

/** Text renderings accepted by Exa's `/contents` text options. */
export const EXA_TEXT_VERBOSITY = Object.freeze(['compact', 'standard', 'full'])

/** Exa's documented maximum for `numResults`. */
export const EXA_MAX_RESULTS = 100

/** Default result count when the web tool does not supply one. */
export const EXA_DEFAULT_NUM_RESULTS = 10

/** Default character budget for one fetched page. */
export const EXA_DEFAULT_MAX_BODY_CHARS = 100_000

/** Largest fetch budget accepted, matching the web tool's default output cap. */
export const EXA_MAX_BODY_CHARS = 200_000

/** Default per-request timeout in milliseconds. */
export const EXA_DEFAULT_TIMEOUT_MS = 30_000

/** Largest timeout Node timers accept without coercion. */
export const EXA_MAX_TIMER_MS = 2_147_483_647

/** Maximum target URL length Exa's request schema accepts. */
export const EXA_MAX_URL_LENGTH = 2_048

/** Attribution header sent on every Exa request. */
const USER_AGENT = 'deepseek-harness/dsh-web-exa/0.1.0'

/** Printable, whitespace-free ASCII an HTTP header can carry verbatim. */
const LEGAL_API_KEY = /^[\x21-\x7E]+$/

/** Resolved defaults for every row-config field. */
export const EXA_CONFIG_DEFAULTS = Object.freeze({
  baseURL: EXA_DEFAULT_BASE_URL,
  searchType: 'auto',
  numResults: EXA_DEFAULT_NUM_RESULTS,
  maxBodyChars: EXA_DEFAULT_MAX_BODY_CHARS,
  textVerbosity: 'standard',
  timeoutMs: EXA_DEFAULT_TIMEOUT_MS,
})

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function textOf(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * Validate one integer config field.
 * @param {string} name - field name for diagnostics.
 * @param {unknown} value - candidate value.
 * @param {number} min - inclusive minimum.
 * @param {number} max - inclusive maximum.
 * @returns {number} the validated value.
 */
function requireInteger(name, value, min, max) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`dsh-web-exa: ${name} must be an integer from ${min} to ${max}`)
  }
  return value
}

/**
 * Validate and normalize the Exa API base URL.
 * @param {unknown} value - configured base URL.
 * @returns {string} base URL without trailing slashes.
 */
function validateBaseUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('dsh-web-exa: baseURL must be an absolute http(s) URL')
  }
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('dsh-web-exa: baseURL must be an absolute http(s) URL')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('dsh-web-exa: baseURL must be an absolute http(s) URL')
  }
  if (url.username !== '' || url.password !== '') {
    throw new Error('dsh-web-exa: baseURL must not contain credentials')
  }
  if (url.search !== '' || url.hash !== '') {
    throw new Error('dsh-web-exa: baseURL must not contain a query string or fragment')
  }
  return url.toString().replace(/\/+$/, '')
}

/**
 * Resolve and validate every row-config field.
 * @param {unknown} rawConfig - row config, possibly absent or partial.
 * @returns {Readonly<{ baseURL: string, searchType: string, numResults: number, maxBodyChars: number, textVerbosity: string, timeoutMs: number }>}
 *   the complete validated settings.
 */
export function resolveSettings(rawConfig) {
  const source = isRecord(rawConfig) ? rawConfig : {}
  const value = (key) => source[key] === undefined ? EXA_CONFIG_DEFAULTS[key] : source[key]

  const baseURL = validateBaseUrl(value('baseURL'))
  const searchType = value('searchType')
  if (!EXA_SEARCH_TYPES.includes(searchType)) {
    throw new Error(`dsh-web-exa: searchType must be one of ${EXA_SEARCH_TYPES.join(', ')}`)
  }
  const numResults = requireInteger('numResults', value('numResults'), 1, EXA_MAX_RESULTS)
  const maxBodyChars = requireInteger('maxBodyChars', value('maxBodyChars'), 1, EXA_MAX_BODY_CHARS)
  const textVerbosity = value('textVerbosity')
  if (!EXA_TEXT_VERBOSITY.includes(textVerbosity)) {
    throw new Error(`dsh-web-exa: textVerbosity must be one of ${EXA_TEXT_VERBOSITY.join(', ')}`)
  }
  const timeoutMs = requireInteger('timeoutMs', value('timeoutMs'), 1, EXA_MAX_TIMER_MS)

  return Object.freeze({ baseURL, searchType, numResults, maxBodyChars, textVerbosity, timeoutMs })
}

/**
 * Build the `POST /search` JSON body. `maxResults` from the web tool wins over
 * the configured default, clamped to Exa's 1..100 range.
 * @param {Readonly<object>} settings - resolved settings.
 * @param {{ query: string, maxResults?: number }} request - seam search request.
 * @returns {object} the JSON request body.
 */
export function buildSearchBody(settings, request) {
  let numResults = settings.numResults
  const requested = request.maxResults
  if (requested !== undefined && Number.isFinite(requested)) {
    numResults = Math.min(EXA_MAX_RESULTS, Math.max(1, Math.floor(requested)))
  }
  return {
    query: request.query,
    type: settings.searchType,
    numResults,
    contents: { highlights: true },
  }
}

/**
 * Build the `POST /contents` JSON body. Asking for one character beyond the
 * budget makes truncation detection exact.
 * @param {Readonly<object>} settings - resolved settings.
 * @param {{ url: string }} request - seam fetch request.
 * @returns {object} the JSON request body.
 */
export function buildContentsBody(settings, request) {
  return {
    urls: [request.url],
    text: {
      maxCharacters: settings.maxBodyChars + 1,
      verbosity: settings.textVerbosity,
    },
  }
}

/**
 * Validate one URL before sending it to Exa.
 * Throws an Error carrying a web seam code on the error object.
 * @param {unknown} input - target URL.
 * @returns {string} the original URL.
 */
export function validateFetchUrl(input) {
  const fail = (message, code) => {
    const error = new Error(message)
    error.code = code
    return error
  }
  if (typeof input !== 'string' || input.trim() === '') {
    throw fail('web fetch URL must be a non-empty string', 'WEB_INVALID_URL')
  }
  if (input.length > EXA_MAX_URL_LENGTH) {
    throw fail(`web fetch URL exceeds the maximum length of ${EXA_MAX_URL_LENGTH} characters`, 'WEB_INVALID_URL')
  }
  let url
  try {
    url = new URL(input)
  } catch (error) {
    throw fail(`invalid URL: ${input}`, 'WEB_INVALID_URL')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw fail(`unsupported URL scheme "${url.protocol}" (only http and https are allowed)`, 'WEB_INVALID_URL')
  }
  if (url.username !== '' || url.password !== '') {
    throw fail('credentials in URLs are not allowed', 'WEB_BLOCKED_URL')
  }
  return input
}

function summaryTextOf(value) {
  if (typeof value === 'string') return textOf(value)
  if (isRecord(value)) return textOf(value.text)
  return undefined
}

/**
 * Map an Exa `/search` response to the seam's search result.
 * @param {unknown} payload - parsed JSON response.
 * @returns {{ sources: Array<object>, truncated: boolean }} normalized result.
 */
export function mapSearchResponse(payload) {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    throw new Error('response does not contain a results array')
  }
  const seen = new Set()
  const sources = []
  for (const item of payload.results) {
    if (!isRecord(item)) continue
    const url = textOf(item.url)
    if (url === undefined || seen.has(url)) continue
    seen.add(url)

    const highlights = Array.isArray(item.highlights)
      ? item.highlights.map(textOf).filter(highlight => highlight !== undefined)
      : []
    const summary = summaryTextOf(item.summary)
    const snippet = highlights[0] ?? summary
    const summaryText = summary ?? (highlights.length > 0 ? highlights.join('\n\n') : undefined)
    const title = textOf(item.title)
    const publishedAt = textOf(item.publishedDate)

    sources.push({
      url,
      ...title === undefined ? {} : { title },
      ...snippet === undefined ? {} : { snippet },
      ...summaryText === undefined ? {} : { summary: summaryText },
      ...publishedAt === undefined ? {} : { publishedAt },
    })
  }
  return { sources, truncated: false }
}

/**
 * Map an Exa `/contents` response to the seam's fetch result.
 * Failed extractions become non-2xx results carrying Exa's tag/HTTP status,
 * or 502 when Exa gives neither.
 * @param {unknown} payload - parsed JSON response.
 * @param {string} requestedUrl - URL the fetch asked for.
 * @param {number} maxBodyChars - character budget requested from Exa.
 * @returns {{ url: string, statusCode: number, body: { kind: 'text', content: string }, truncated: boolean }} normalized result.
 */
export function mapContentsResponse(payload, requestedUrl, maxBodyChars) {
  if (!isRecord(payload) || !Array.isArray(payload.results)) {
    throw new Error('response does not contain a results array')
  }
  const hit = payload.results.find(item => isRecord(item) && typeof item.text === 'string' && item.text.trim() !== '')
  if (hit !== undefined) {
    const text = hit.text
    const truncated = text.length > maxBodyChars
    return {
      url: textOf(hit.url) ?? requestedUrl,
      statusCode: 200,
      body: { kind: 'text', content: truncated ? text.slice(0, maxBodyChars) : text },
      truncated,
    }
  }

  const statuses = Array.isArray(payload.statuses) ? payload.statuses.filter(isRecord) : []
  const failed = statuses.find(entry => entry.status === 'error')
    ?? statuses.find(entry => entry.id === requestedUrl && entry.status !== 'success')
  const detail = isRecord(failed?.error) ? failed.error : undefined
  const tag = textOf(detail?.tag)
  const upstream = typeof detail?.httpStatusCode === 'number'
    && Number.isInteger(detail.httpStatusCode)
    && detail.httpStatusCode >= 100
    && detail.httpStatusCode <= 599
    ? detail.httpStatusCode
    : undefined
  const statusCode = upstream ?? 502
  const parts = []
  if (tag !== undefined) parts.push(tag)
  if (upstream !== undefined) parts.push(`HTTP ${upstream}`)
  const content = parts.length > 0
    ? `Exa could not retrieve this URL (${parts.join(', ')}).`
    : `Exa returned no content for this URL (HTTP ${statusCode}).`
  return {
    url: requestedUrl,
    statusCode,
    body: { kind: 'text', content },
    truncated: false,
  }
}

/**
 * Render an Error plus its cause as one readable line.
 * @param {unknown} error - caught failure.
 * @returns {string} readable message.
 */
export function describeError(error) {
  if (error instanceof Error) {
    const cause = error.cause
    if (cause instanceof Error && cause.message !== '' && cause.message !== error.message) {
      return `${error.message} (${cause.message})`
    }
    return error.message
  }
  return String(error)
}

/**
 * Pull a bounded human-readable detail out of an Exa error response body.
 * @param {string} raw - response text.
 * @returns {string} detail or empty string.
 */
export function extractErrorDetail(raw) {
  const text = raw.trim()
  if (text === '') return ''
  try {
    const parsed = JSON.parse(text)
    if (isRecord(parsed)) {
      const pieces = []
      const error = parsed.error
      if (typeof error === 'string' && error.trim() !== '') pieces.push(error.trim())
      else if (isRecord(error)) {
        const message = textOf(error.message)
        const tag = textOf(error.tag)
        if (message !== undefined) pieces.push(message)
        if (tag !== undefined && !pieces.includes(tag)) pieces.push(tag)
      }
      const message = textOf(parsed.message)
      if (message !== undefined && !pieces.includes(message)) pieces.push(message)
      const tag = textOf(parsed.tag)
      if (tag !== undefined && !pieces.includes(tag)) pieces.push(tag)
      if (pieces.length > 0) return pieces.join(' — ').slice(0, 500)
    }
  } catch {
    // Fall through to the plain-text detail.
  }
  return text.replace(/\s+/g, ' ').slice(0, 500)
}

/**
 * Human-readable HTTP failure text for one Exa API operation.
 * @param {number} status - HTTP status code.
 * @param {string} detail - extracted detail.
 * @param {'search' | 'fetch'} operation - operation label.
 * @returns {string} actionable message.
 */
export function formatHttpFailure(status, detail, operation) {
  const suffix = detail === '' ? '' : `: ${detail}`
  if (status === 401) {
    return `Exa rejected the API key (HTTP 401${suffix}). Check EXA_API_KEY on the Exa web search and fetch plugin page or in the environment.`
  }
  if (status === 402) {
    return `Exa credits or spending budget are exhausted (HTTP 402${suffix}). Check billing at dashboard.exa.ai.`
  }
  if (status === 403) {
    return `Exa refused the ${operation} request (HTTP 403${suffix}). Check that the API key can use this endpoint.`
  }
  if (status === 429) {
    return `Exa rate limit exceeded (HTTP 429${suffix}). Retry later or check your Exa plan.`
  }
  return `Exa ${operation} failed (HTTP ${status}${suffix}).`
}

/**
 * Shared Exa provider for both web capabilities.
 */
export class ExaWebProvider {
  /**
   * @param {object} options - provider dependencies.
   * @param {Readonly<object>} options.settings - resolved settings from {@link resolveSettings}.
   * @param {() => Promise<string | undefined>} options.resolveApiKey - current API key lookup.
   * @param {() => Promise<boolean>} options.isKeyConfigured - presence check for readiness.
   * @param {(message: string, code: string, options?: ErrorOptions) => Error} options.createError - seam error factory.
   * @param {typeof fetch} [options.fetchImpl] - fetch implementation for requests.
   */
  constructor(options) {
    this.settings = options.settings
    this.resolveApiKey = options.resolveApiKey
    this.isKeyConfigured = options.isKeyConfigured
    this.createError = options.createError
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch
  }

  /** @returns {Promise<boolean>} whether a key is present for this request. */
  async ready() {
    try {
      return await this.isKeyConfigured()
    } catch {
      return false
    }
  }

  /**
   * Run one search through Exa's `/search` endpoint.
   * @param {{ query: string, maxResults?: number }} request - seam search request.
   * @param {AbortSignal} [signal] - caller cancellation.
   * @returns {Promise<{ sources: Array<object>, truncated: boolean }>} normalized result.
   */
  async search(request, signal) {
    const apiKey = await this.#apiKey()
    const payload = await this.#post('/search', buildSearchBody(this.settings, request), apiKey, signal, 'search')
    try {
      return mapSearchResponse(payload)
    } catch (error) {
      throw this.#error(`Exa returned an unexpected search response: ${describeError(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }

  /**
   * Fetch one URL through Exa's `/contents` endpoint.
   * @param {{ url: string }} request - seam fetch request.
   * @param {AbortSignal} [signal] - caller cancellation.
   * @returns {Promise<{ url: string, statusCode: number, body: { kind: 'text', content: string }, truncated: boolean }>} normalized result.
   */
  async fetch(request, signal) {
    try {
      validateFetchUrl(request.url)
    } catch (error) {
      throw this.#error(describeError(error), typeof error.code === 'string' ? error.code : 'WEB_PROVIDER_ERROR', { cause: error })
    }
    const apiKey = await this.#apiKey()
    const payload = await this.#post('/contents', buildContentsBody(this.settings, request), apiKey, signal, 'fetch')
    try {
      return mapContentsResponse(payload, request.url, this.settings.maxBodyChars)
    } catch (error) {
      throw this.#error(`Exa returned an unexpected fetch response: ${describeError(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }

  async #apiKey() {
    let raw
    try {
      raw = await this.resolveApiKey()
    } catch (error) {
      throw this.#error(`Could not read the Exa API key credential: ${describeError(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
    const apiKey = typeof raw === 'string' ? raw.trim() : ''
    if (apiKey === '') {
      throw this.#error(
        'Exa API key is not configured. Save EXA_API_KEY on the Exa web search and fetch plugin page, or set it in the environment.',
        'WEB_PROVIDER_CREDENTIAL_MISSING',
      )
    }
    if (!LEGAL_API_KEY.test(apiKey)) {
      throw this.#error('The configured Exa API key contains spaces or characters that cannot be sent in an HTTP header.', 'WEB_PROVIDER_ERROR')
    }
    return apiKey
  }

  #error(message, code, options) {
    return this.createError(message, code, options)
  }

  async #post(path, body, apiKey, callerSignal, operation) {
    const timeoutSignal = AbortSignal.timeout(this.settings.timeoutMs)
    const signal = callerSignal === undefined ? timeoutSignal : AbortSignal.any([callerSignal, timeoutSignal])
    const url = `${this.settings.baseURL}${path}`

    const abortOrTimeout = (error) => {
      if (callerSignal?.aborted === true) {
        return this.#error(`Exa ${operation} aborted`, 'WEB_ABORTED', { cause: error })
      }
      if (timeoutSignal.aborted || error?.name === 'TimeoutError') {
        return this.#error(`Exa ${operation} timed out after ${this.settings.timeoutMs} ms`, 'WEB_PROVIDER_ERROR', { cause: error })
      }
      return undefined
    }

    let response
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'accept': 'application/json',
          'content-type': 'application/json',
          'user-agent': USER_AGENT,
          'x-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal,
      })
    } catch (error) {
      throw abortOrTimeout(error)
        ?? this.#error(`Exa ${operation} request failed: ${describeError(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }

    if (response.status >= 300 && response.status < 400) {
      try {
        await response.body?.cancel()
      } catch {
        // Releasing an already-broken body is best effort.
      }
      throw this.#error(
        `Exa ${operation} API responded with a redirect (HTTP ${response.status}); redirects are not followed, so the API key is never sent to another origin.`,
        'WEB_PROVIDER_ERROR',
      )
    }

    if (!response.ok) {
      let detail = ''
      try {
        detail = extractErrorDetail(await response.text())
      } catch (error) {
        const mapped = abortOrTimeout(error)
        if (mapped !== undefined) throw mapped
      }
      throw this.#error(formatHttpFailure(response.status, detail, operation), 'WEB_PROVIDER_ERROR')
    }

    try {
      return await response.json()
    } catch (error) {
      throw abortOrTimeout(error)
        ?? this.#error(`Exa returned an unreadable ${operation} response: ${describeError(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }
}
