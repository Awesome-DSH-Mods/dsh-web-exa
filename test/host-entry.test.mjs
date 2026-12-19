import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'

import { apply, ExaError, inject, name, PROVIDER_TITLE } from '../index.js'

async function mockExaServer(t, handler) {
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', chunk => { body += chunk })
    request.on('end', () => {
      const payload = body === '' ? undefined : JSON.parse(body)
      handler(request, response, payload)
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  return `http://127.0.0.1:${server.address().port}`
}

function fakeContext(services = {}) {
  const registered = {}
  const ctx = {
    web: {
      registerSearchProvider(provider) {
        registered.search = provider
        return () => {}
      },
      registerFetchProvider(provider) {
        registered.fetch = provider
        return () => {}
      },
    },
    get(serviceName) {
      return services[serviceName]
    },
  }
  return { ctx, registered }
}

test('host entry registers Exa for both capabilities and completes search and fetch', async (t) => {
  const seen = []
  const baseURL = await mockExaServer(t, (request, response, payload) => {
    seen.push({ url: request.url, headers: request.headers, body: payload })
    response.writeHead(200, { 'content-type': 'application/json' })
    if (request.url === '/search') {
      response.end(JSON.stringify({
        results: [{
          url: 'https://result.example/',
          title: 'Example',
          highlights: ['A useful excerpt'],
          publishedDate: '2026-01-01T00:00:00.000Z',
        }],
      }))
    } else {
      response.end(JSON.stringify({
        results: [{ url: 'https://page.example/', text: '# Heading\n\nBody text' }],
      }))
    }
  })

  const credentials = {
    async resolve(ref) {
      assert.equal(ref, 'EXA_API_KEY')
      return { value: '  integration-key  ' }
    },
    async describe(ref) {
      assert.equal(ref, 'EXA_API_KEY')
      return { configured: true, writable: true, source: 'file' }
    },
  }
  const { ctx, registered } = fakeContext({ credentials })
  assert.equal(name, 'web-exa')
  assert.deepEqual(inject, ['web'])
  apply(ctx, { baseURL: `${baseURL}/`, searchType: 'lite' })

  assert.equal(registered.search.id, 'exa')
  assert.equal(registered.fetch.id, 'exa')
  assert.equal(registered.search.title, PROVIDER_TITLE)
  assert.equal(registered.search.available(), true)
  assert.equal(await registered.search.ready(), true)

  const found = await registered.search.search({ query: 'harness', maxResults: 3 })
  assert.equal(found.sources[0].url, 'https://result.example/')
  assert.equal(found.sources[0].snippet, 'A useful excerpt')
  assert.equal(seen[0].url, '/search')
  assert.equal(seen[0].headers['x-api-key'], 'integration-key')
  assert.equal(seen[0].body.type, 'lite')
  assert.equal(seen[0].body.numResults, 3)

  const page = await registered.fetch.fetch({ url: 'https://page.example/' })
  assert.equal(page.statusCode, 200)
  assert.equal(page.body.kind, 'text')
  assert.equal(page.body.content, '# Heading\n\nBody text')
  assert.equal(seen[1].url, '/contents')
  assert.equal(seen[1].headers['x-api-key'], 'integration-key')
  assert.deepEqual(seen[1].body.urls, ['https://page.example/'])
})

test('host entry reports missing keys with a seam code and falls back to the environment', async (t) => {
  const baseURL = await mockExaServer(t, (request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ results: [] }))
  })

  const configured = {
    async resolve() { return undefined },
    async describe() { return { configured: false, writable: true } },
  }
  const { ctx, registered } = fakeContext({ credentials: configured })
  apply(ctx, { baseURL })
  assert.equal(await registered.search.ready(), false)
  const missing = await registered.search.search({ query: 'anything' }).then(
    () => { throw new Error('search should fail without a key') },
    error => error,
  )
  assert.ok(missing instanceof ExaError)
  assert.equal(missing.code, 'WEB_PROVIDER_CREDENTIAL_MISSING')

  const previous = process.env.EXA_API_KEY
  process.env.EXA_API_KEY = 'environment-key'
  t.after(() => {
    if (previous === undefined) delete process.env.EXA_API_KEY
    else process.env.EXA_API_KEY = previous
  })
  const withoutCredentialsService = fakeContext({})
  apply(withoutCredentialsService.ctx, { baseURL })
  assert.equal(await withoutCredentialsService.registered.search.ready(), true)
  const result = await withoutCredentialsService.registered.search.search({ query: 'environment' })
  assert.deepEqual(result.sources, [])
})
