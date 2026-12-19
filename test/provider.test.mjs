import assert from 'node:assert/strict'
import test from 'node:test'

import {
  ExaWebProvider,
  EXA_API_KEY_REF,
  EXA_CONFIG_DEFAULTS,
  EXA_DEFAULT_BASE_URL,
  EXA_DEFAULT_MAX_BODY_CHARS,
  EXA_DEFAULT_NUM_RESULTS,
  EXA_DEFAULT_TIMEOUT_MS,
  EXA_MAX_BODY_CHARS,
  EXA_MAX_RESULTS,
  EXA_PROVIDER_ID,
  buildContentsBody,
  buildSearchBody,
  describeError,
  extractErrorDetail,
  formatHttpFailure,
  mapContentsResponse,
  mapSearchResponse,
  resolveSettings,
  validateFetchUrl,
} from '../provider.js'

class TestWebError extends Error {
  constructor(message, code, options) {
    super(message, options)
    this.name = 'TestWebError'
    this.code = code
  }
}

const createError = (message, code, options) => new TestWebError(message, code, options)

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function makeProvider(overrides = {}) {
  const settings = overrides.settings ?? resolveSettings()
  return new ExaWebProvider({
    settings,
    resolveApiKey: overrides.resolveApiKey ?? (async () => 'test-exa-key'),
    isKeyConfigured: overrides.isKeyConfigured ?? (async () => true),
    createError: overrides.createError ?? createError,
    fetchImpl: overrides.fetchImpl,
  })
}

async function rejection(promise) {
  try {
    await promise
  } catch (error) {
    return error
  }
  assert.fail('expected the operation to reject')
}

test('exports the provider identity and defaults', () => {
  assert.equal(EXA_PROVIDER_ID, 'exa')
  assert.equal(EXA_API_KEY_REF, 'EXA_API_KEY')
  assert.equal(EXA_DEFAULT_BASE_URL, 'https://api.exa.ai')
  assert.equal(EXA_DEFAULT_NUM_RESULTS, 10)
  assert.equal(EXA_DEFAULT_MAX_BODY_CHARS, 100000)
  assert.equal(EXA_DEFAULT_TIMEOUT_MS, 30000)
  assert.deepEqual(EXA_CONFIG_DEFAULTS, {
    baseURL: 'https://api.exa.ai',
    searchType: 'auto',
    numResults: 10,
    maxBodyChars: 100000,
    textVerbosity: 'standard',
    timeoutMs: 30000,
  })
})

test('resolveSettings fills defaults from absent, partial, and invalid containers', () => {
  assert.deepEqual(resolveSettings(undefined), EXA_CONFIG_DEFAULTS)
  assert.deepEqual(resolveSettings({}), EXA_CONFIG_DEFAULTS)
  assert.deepEqual(resolveSettings([]), EXA_CONFIG_DEFAULTS)
  assert.deepEqual(resolveSettings('nope'), EXA_CONFIG_DEFAULTS)
  assert.deepEqual(resolveSettings(null), EXA_CONFIG_DEFAULTS)
  assert.deepEqual(resolveSettings({
    baseURL: 'https://exa-proxy.test/api///',
    searchType: 'lite',
    numResults: 25,
    maxBodyChars: 4096,
    textVerbosity: 'full',
    timeoutMs: 1234,
  }), {
    baseURL: 'https://exa-proxy.test/api',
    searchType: 'lite',
    numResults: 25,
    maxBodyChars: 4096,
    textVerbosity: 'full',
    timeoutMs: 1234,
  })
})

test('resolveSettings rejects bad values with readable messages', () => {
  assert.throws(() => resolveSettings({ baseURL: 'not a url' }), /baseURL must be an absolute http\(s\) URL/)
  assert.throws(() => resolveSettings({ baseURL: 'ftp://exa.test' }), /baseURL must be an absolute http\(s\) URL/)
  assert.throws(() => resolveSettings({ baseURL: 'https://user:pass@exa.test' }), /baseURL must not contain credentials/)
  assert.throws(() => resolveSettings({ baseURL: 'https://exa.test/?a=1' }), /baseURL must not contain a query string or fragment/)
  assert.throws(() => resolveSettings({ searchType: 'semantic' }), /searchType must be one of/)
  assert.throws(() => resolveSettings({ numResults: 0 }), /numResults must be an integer from 1 to 100/)
  assert.throws(() => resolveSettings({ numResults: 101 }), /numResults must be an integer from 1 to 100/)
  assert.throws(() => resolveSettings({ numResults: 1.5 }), /numResults must be an integer from 1 to 100/)
  assert.throws(() => resolveSettings({ numResults: '10' }), /numResults must be an integer from 1 to 100/)
  assert.throws(() => resolveSettings({ maxBodyChars: 0 }), /maxBodyChars must be an integer from 1 to 200000/)
  assert.throws(() => resolveSettings({ maxBodyChars: EXA_MAX_BODY_CHARS + 1 }), /maxBodyChars must be an integer from 1 to 200000/)
  assert.throws(() => resolveSettings({ textVerbosity: 'verbose' }), /textVerbosity must be one of/)
  assert.throws(() => resolveSettings({ timeoutMs: 0 }), /timeoutMs must be an integer from 1 to 2147483647/)
})

test('buildSearchBody applies the configured mode and clamps maxResults', () => {
  const settings = resolveSettings({ searchType: 'lite', numResults: 20 })
  assert.deepEqual(buildSearchBody(settings, { query: 'hello' }), {
    query: 'hello',
    type: 'lite',
    numResults: 20,
    contents: { highlights: true },
  })
  assert.equal(buildSearchBody(settings, { query: 'hello', maxResults: 3 }).numResults, 3)
  assert.equal(buildSearchBody(settings, { query: 'hello', maxResults: 500 }).numResults, 100)
  assert.equal(buildSearchBody(settings, { query: 'hello', maxResults: 0 }).numResults, 1)
  assert.equal(buildSearchBody(settings, { query: 'hello', maxResults: 2.9 }).numResults, 2)
  assert.equal(buildSearchBody(settings, { query: 'hello', maxResults: Number.NaN }).numResults, 20)
  assert.equal(buildSearchBody(settings, { query: 'hello', maxResults: Number.POSITIVE_INFINITY }).numResults, 20)
})

test('buildContentsBody asks for one character beyond the budget', () => {
  const settings = resolveSettings({ maxBodyChars: 4096, textVerbosity: 'compact' })
  assert.deepEqual(buildContentsBody(settings, { url: 'https://example.test/page' }), {
    urls: ['https://example.test/page'],
    text: { maxCharacters: 4097, verbosity: 'compact' },
  })
})

test('validateFetchUrl accepts HTTP(S) and rejects other inputs with seam codes', () => {
  assert.equal(validateFetchUrl('https://example.test/page'), 'https://example.test/page')
  assert.equal(validateFetchUrl('http://127.0.0.1:8080/a?b=c'), 'http://127.0.0.1:8080/a?b=c')

  for (const [input, code, pattern] of [
    ['', 'WEB_INVALID_URL', /non-empty string/],
    [null, 'WEB_INVALID_URL', /non-empty string/],
    ['ftp://example.test/file', 'WEB_INVALID_URL', /unsupported URL scheme/],
    ['file:///etc/passwd', 'WEB_INVALID_URL', /unsupported URL scheme/],
    ['not a url', 'WEB_INVALID_URL', /invalid URL/],
    ['https://user:pass@example.test/', 'WEB_BLOCKED_URL', /credentials in URLs/],
    [`https://example.test/${'a'.repeat(2100)}`, 'WEB_INVALID_URL', /maximum length of 2048/],
  ]) {
    let thrown
    try {
      validateFetchUrl(input)
    } catch (error) {
      thrown = error
    }
    assert.ok(thrown, `expected ${String(input)} to be rejected`)
    assert.equal(thrown.code, code)
    assert.match(thrown.message, pattern)
  }
})

test('mapSearchResponse maps fields, joins highlights, keeps title-only sources, and deduplicates URLs', () => {
  const mapped = mapSearchResponse({
    results: [
      null,
      { title: 'missing url', highlights: ['ignored'] },
      {
        url: ' https://a.example/page ',
        title: '  A title  ',
        highlights: [' first highlight ', '', null, 'second highlight'],
        publishedDate: '2026-01-02T03:04:05.000Z',
      },
      { url: 'https://a.example/page', title: 'duplicate' },
      { url: 'https://b.example/page', title: '   ' },
      { url: 'https://c.example/page', highlights: ['  ', ''], summary: '  prose summary  ' },
      { url: 'https://d.example/page', summary: { text: ' nested summary ' } },
    ],
  })
  assert.deepEqual(mapped, {
    sources: [
      {
        url: 'https://a.example/page',
        title: 'A title',
        snippet: 'first highlight',
        summary: 'first highlight\n\nsecond highlight',
        publishedAt: '2026-01-02T03:04:05.000Z',
      },
      { url: 'https://b.example/page' },
      { url: 'https://c.example/page', snippet: 'prose summary', summary: 'prose summary' },
      { url: 'https://d.example/page', snippet: 'nested summary', summary: 'nested summary' },
    ],
    truncated: false,
  })
})

test('mapSearchResponse tolerates an empty result list and rejects malformed payloads', () => {
  assert.deepEqual(mapSearchResponse({ results: [] }), { sources: [], truncated: false })
  assert.throws(() => mapSearchResponse({}), /results array/)
  assert.throws(() => mapSearchResponse({ results: null }), /results array/)
  assert.throws(() => mapSearchResponse(null), /results array/)
})

test('mapContentsResponse returns bounded text and detects truncation exactly', () => {
  const payload = {
    results: [{ id: 'requested', url: 'https://final.example/page', text: 'abcdef' }],
  }
  assert.deepEqual(mapContentsResponse(payload, 'https://requested.example/page', 5), {
    url: 'https://final.example/page',
    statusCode: 200,
    body: { kind: 'text', content: 'abcde' },
    truncated: true,
  })
  assert.deepEqual(mapContentsResponse(payload, 'https://requested.example/page', 6), {
    url: 'https://final.example/page',
    statusCode: 200,
    body: { kind: 'text', content: 'abcdef' },
    truncated: false,
  })
  assert.deepEqual(mapContentsResponse({
    results: [{ text: 'abcdef' }],
  }, 'https://requested.example/page', 10), {
    url: 'https://requested.example/page',
    statusCode: 200,
    body: { kind: 'text', content: 'abcdef' },
    truncated: false,
  })
})

test('mapContentsResponse turns extraction failures into non-2xx fetch results', () => {
  assert.deepEqual(mapContentsResponse({
    results: [],
    statuses: [{
      id: 'https://missing.example/page',
      status: 'error',
      error: { tag: 'CRAWL_FAILED', httpStatusCode: 404 },
    }],
  }, 'https://missing.example/page', 100), {
    url: 'https://missing.example/page',
    statusCode: 404,
    body: { kind: 'text', content: 'Exa could not retrieve this URL (CRAWL_FAILED, HTTP 404).' },
    truncated: false,
  })

  assert.deepEqual(mapContentsResponse({
    results: [{ text: '   ' }],
    statuses: [{ id: 'https://x.example/', status: 'error', error: { tag: 'NO_CONTENT' } }],
  }, 'https://x.example/', 100), {
    url: 'https://x.example/',
    statusCode: 502,
    body: { kind: 'text', content: 'Exa could not retrieve this URL (NO_CONTENT).' },
    truncated: false,
  })

  assert.deepEqual(mapContentsResponse({ results: [], statuses: [] }, 'https://x.example/', 100), {
    url: 'https://x.example/',
    statusCode: 502,
    body: { kind: 'text', content: 'Exa returned no content for this URL (HTTP 502).' },
    truncated: false,
  })

  assert.throws(() => mapContentsResponse({}, 'https://x.example/', 100), /results array/)
  assert.throws(() => mapContentsResponse(null, 'https://x.example/', 100), /results array/)
})

test('HTTP detail extraction and failure wording stay bounded and useful', () => {
  assert.equal(extractErrorDetail(''), '')
  assert.equal(extractErrorDetail('  invalid   key  '), 'invalid key')
  assert.equal(extractErrorDetail(JSON.stringify({ error: 'Invalid API key', tag: 'INVALID_API_KEY' })), 'Invalid API key — INVALID_API_KEY')
  assert.equal(extractErrorDetail(JSON.stringify({ error: { message: 'Too many requests', tag: 'RATE_LIMITED' } })), 'Too many requests — RATE_LIMITED')
  assert.equal(extractErrorDetail(JSON.stringify({ message: 'Plain failure' })), 'Plain failure')
  assert.equal(extractErrorDetail('x'.repeat(700)).length, 500)

  assert.match(formatHttpFailure(401, 'Invalid API key', 'search'), /Exa rejected the API key.*EXA_API_KEY/)
  assert.match(formatHttpFailure(402, '', 'fetch'), /credits or spending budget/)
  assert.match(formatHttpFailure(403, 'FEATURE_DISABLED', 'fetch'), /refused the fetch request.*FEATURE_DISABLED/)
  assert.match(formatHttpFailure(429, '', 'search'), /rate limit exceeded/)
  assert.equal(formatHttpFailure(500, 'boom', 'search'), 'Exa search failed (HTTP 500: boom).')
  assert.match(describeError(new Error('outer', { cause: new Error('inner') })), /outer \(inner\)/)
  assert.equal(describeError('plain'), 'plain')
})

test('search sends the documented request and returns mapped sources', async () => {
  const calls = []
  const settings = resolveSettings({ baseURL: 'https://exa-proxy.test/api/', searchType: 'auto' })
  const provider = makeProvider({
    settings,
    resolveApiKey: async () => '  secret-key  ',
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return jsonResponse({
        results: [{
          url: 'https://result.example/',
          title: 'Result',
          highlights: ['highlight one', 'highlight two'],
          publishedDate: '2026-02-03T00:00:00.000Z',
        }],
      })
    },
  })

  const result = await provider.search({ query: 'latest harness release', maxResults: 4 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://exa-proxy.test/api/search')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.redirect, 'manual')
  assert.equal(calls[0].init.headers['x-api-key'], 'secret-key')
  assert.equal(calls[0].init.headers['content-type'], 'application/json')
  assert.equal(calls[0].init.headers.accept, 'application/json')
  assert.match(calls[0].init.headers['user-agent'], /dsh-web-exa/)
  assert.ok(calls[0].init.signal instanceof AbortSignal)
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    query: 'latest harness release',
    type: 'auto',
    numResults: 4,
    contents: { highlights: true },
  })
  assert.deepEqual(result, {
    sources: [{
      url: 'https://result.example/',
      title: 'Result',
      snippet: 'highlight one',
      summary: 'highlight one\n\nhighlight two',
      publishedAt: '2026-02-03T00:00:00.000Z',
    }],
    truncated: false,
  })
})

test('search fails cleanly without an API key before any network request', async () => {
  let called = false
  const provider = makeProvider({
    resolveApiKey: async () => '   ',
    fetchImpl: async () => {
      called = true
      return jsonResponse({ results: [] })
    },
  })
  const error = await rejection(provider.search({ query: 'q' }))
  assert.equal(called, false)
  assert.equal(error.code, 'WEB_PROVIDER_CREDENTIAL_MISSING')
  assert.match(error.message, /EXA_API_KEY/)
})

test('credential read failures and malformed key values surface as provider errors', async () => {
  const readFailure = makeProvider({
    resolveApiKey: async () => { throw new Error('store offline') },
  })
  const readError = await rejection(readFailure.search({ query: 'q' }))
  assert.equal(readError.code, 'WEB_PROVIDER_ERROR')
  assert.match(readError.message, /Could not read the Exa API key credential: store offline/)

  const malformed = makeProvider({
    resolveApiKey: async () => 'line one\nline two',
  })
  const malformedError = await rejection(malformed.search({ query: 'q' }))
  assert.equal(malformedError.code, 'WEB_PROVIDER_ERROR')
  assert.match(malformedError.message, /spaces or characters that cannot be sent in an HTTP header/)

  const internalSpace = makeProvider({
    resolveApiKey: async () => 'exa key with spaces',
  })
  const spaceError = await rejection(internalSpace.search({ query: 'q' }))
  assert.equal(spaceError.code, 'WEB_PROVIDER_ERROR')
  assert.match(spaceError.message, /cannot be sent in an HTTP header/)
})

test('search maps HTTP failures with actionable guidance', async () => {
  const unauthorized = makeProvider({
    fetchImpl: async () => jsonResponse({ error: 'Invalid API key', tag: 'INVALID_API_KEY' }, 401),
  })
  const authError = await rejection(unauthorized.search({ query: 'q' }))
  assert.equal(authError.code, 'WEB_PROVIDER_ERROR')
  assert.match(authError.message, /HTTP 401: Invalid API key — INVALID_API_KEY/)
  assert.match(authError.message, /EXA_API_KEY/)

  const limited = makeProvider({
    fetchImpl: async () => new Response('slow down', { status: 429 }),
  })
  const limitedError = await rejection(limited.search({ query: 'q' }))
  assert.match(limitedError.message, /HTTP 429: slow down/)
})

test('search refuses redirects, invalid JSON, and unexpected payload shapes', async () => {
  const redirect = makeProvider({
    fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.test/' } }),
  })
  const redirectError = await rejection(redirect.search({ query: 'q' }))
  assert.equal(redirectError.code, 'WEB_PROVIDER_ERROR')
  assert.match(redirectError.message, /redirect \(HTTP 302\)/)

  const invalidJson = makeProvider({
    fetchImpl: async () => new Response('not json', { status: 200, headers: { 'content-type': 'application/json' } }),
  })
  const jsonError = await rejection(invalidJson.search({ query: 'q' }))
  assert.equal(jsonError.code, 'WEB_PROVIDER_ERROR')
  assert.match(jsonError.message, /unreadable search response/)

  const malformed = makeProvider({
    fetchImpl: async () => jsonResponse({ results: 'nope' }),
  })
  const shapeError = await rejection(malformed.search({ query: 'q' }))
  assert.equal(shapeError.code, 'WEB_PROVIDER_ERROR')
  assert.match(shapeError.message, /unexpected search response: response does not contain a results array/)
})

test('search maps caller cancellation to WEB_ABORTED', async () => {
  const controller = new AbortController()
  controller.abort()
  const provider = makeProvider({
    fetchImpl: async (_url, init) => {
      throw init.signal.reason ?? new DOMException('aborted', 'AbortError')
    },
  })
  const error = await rejection(provider.search({ query: 'q' }, controller.signal))
  assert.equal(error.code, 'WEB_ABORTED')
  assert.equal(error.message, 'Exa search aborted')
})

test('search times out and reports the configured timeout', async () => {
  const provider = makeProvider({
    settings: resolveSettings({ timeoutMs: 15 }),
    fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
      // Node's AbortSignal.timeout timer is unref'ed: without another live
      // handle the test process can exit before the timeout fires.
      const keepAlive = setTimeout(() => {}, 1000)
      const finish = (reason) => {
        clearTimeout(keepAlive)
        reject(reason)
      }
      if (init.signal.aborted) {
        finish(init.signal.reason)
        return
      }
      init.signal.addEventListener('abort', () => { finish(init.signal.reason) }, { once: true })
    }),
  })
  const error = await rejection(provider.search({ query: 'q' }))
  assert.equal(error.code, 'WEB_PROVIDER_ERROR')
  assert.equal(error.message, 'Exa search timed out after 15 ms')
})

test('fetch sends the documented /contents request and honors the budget', async () => {
  const calls = []
  const settings = resolveSettings({ maxBodyChars: 5, textVerbosity: 'compact', baseURL: 'https://exa.test' })
  const provider = makeProvider({
    settings,
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return jsonResponse({
        results: [{ url: 'https://final.example/page', text: 'abcdef' }],
      })
    },
  })
  const result = await provider.fetch({ url: 'https://requested.example/page' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://exa.test/contents')
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    urls: ['https://requested.example/page'],
    text: { maxCharacters: 6, verbosity: 'compact' },
  })
  assert.deepEqual(result, {
    url: 'https://final.example/page',
    statusCode: 200,
    body: { kind: 'text', content: 'abcde' },
    truncated: true,
  })
})

test('fetch validates the URL before resolving the key and maps extraction failures', async () => {
  let keyReads = 0
  const provider = makeProvider({
    resolveApiKey: async () => {
      keyReads++
      return 'key'
    },
    fetchImpl: async () => jsonResponse({
      results: [],
      statuses: [{ id: 'https://missing.example/', status: 'error', error: { tag: 'NOT_FOUND', httpStatusCode: 404 } }],
    }),
  })
  const invalid = await rejection(provider.fetch({ url: 'ftp://missing.example/' }))
  assert.equal(invalid.code, 'WEB_INVALID_URL')
  assert.equal(keyReads, 0)

  const missing = await provider.fetch({ url: 'https://missing.example/' })
  assert.deepEqual(missing, {
    url: 'https://missing.example/',
    statusCode: 404,
    body: { kind: 'text', content: 'Exa could not retrieve this URL (NOT_FOUND, HTTP 404).' },
    truncated: false,
  })
})

test('fetch wraps malformed responses and keyless calls in provider errors', async () => {
  const malformed = makeProvider({
    fetchImpl: async () => jsonResponse({ results: {} }),
  })
  const malformedError = await rejection(malformed.fetch({ url: 'https://example.test/' }))
  assert.equal(malformedError.code, 'WEB_PROVIDER_ERROR')
  assert.match(malformedError.message, /unexpected fetch response/)

  const keyless = makeProvider({
    resolveApiKey: async () => undefined,
    fetchImpl: async () => jsonResponse({ results: [] }),
  })
  const keylessError = await rejection(keyless.fetch({ url: 'https://example.test/' }))
  assert.equal(keylessError.code, 'WEB_PROVIDER_CREDENTIAL_MISSING')
})

test('ready reflects credential presence and treats read failures as not ready', async () => {
  assert.equal(await makeProvider({ isKeyConfigured: async () => true }).ready(), true)
  assert.equal(await makeProvider({ isKeyConfigured: async () => false }).ready(), false)
  assert.equal(await makeProvider({
    isKeyConfigured: async () => { throw new Error('store offline') },
  }).ready(), false)
})
