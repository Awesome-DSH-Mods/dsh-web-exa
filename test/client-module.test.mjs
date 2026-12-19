import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')

/** Normalize values created inside the vm realm for strict deep comparison. */
function plain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadClient() {
  const holder = { entry: undefined }
  const window = {
    __ModuleLoader__: {
      load(entry) {
        holder.entry = entry
      },
    },
  }
  vm.runInNewContext(source, { window }, { filename: 'client.js' })
  assert.ok(holder.entry, 'client.js must call window.__ModuleLoader__.load')
  return holder.entry
}

function fakeReact() {
  return {
    createElement(type, props, ...children) {
      return { type, props, children }
    },
    useState(initial) {
      return [initial, () => {}]
    },
    useEffect() {},
  }
}

function createClientFixture(credentialsImpl) {
  const entry = loadClient()
  const module = entry.factory((name) => {
    assert.equal(name, 'react')
    return fakeReact()
  })

  const registrations = []
  const localeDictionaries = {}
  const effects = []
  let referenceListener
  let referenceListenerRemoved = false
  let connectionResetListener

  const credentials = credentialsImpl ?? {
    async describe() { return { ok: true, value: {} } },
    async set() { return { ok: true } },
    async unset() { return { ok: true } },
  }

  const ctx = {
    remote: {
      credentials,
      $on(event, listener) {
        assert.equal(event, 'credentials/reference-updated')
        referenceListener = listener
        return () => {
          referenceListenerRemoved = true
          referenceListener = undefined
        }
      },
    },
    on(event, listener) {
      assert.equal(event, 'connection/reset')
      connectionResetListener = listener
      return () => {
        connectionResetListener = undefined
      }
    },
    locale: {
      register(namespace, dictionaries) {
        assert.equal(namespace, 'dshWebExa')
        Object.assign(localeDictionaries, dictionaries.en)
        return () => {}
      },
      bind(namespace) {
        assert.equal(namespace, 'dshWebExa')
        return key => localeDictionaries[key] ?? key
      },
    },
    effect(fn, label) {
      effects.push({ label, value: fn() })
      return () => {}
    },
    slots: {
      inject(name, callback) {
        const value = callback()
        return () => {}
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }

  return {
    entry,
    module,
    ctx,
    credentials,
    registrations,
    localeDictionaries,
    effects,
    getReferenceListener() { return referenceListener },
    wasReferenceListenerRemoved() { return referenceListenerRemoved },
    getConnectionResetListener() { return connectionResetListener },
  }
}

test('loads as one lazy client module with the expected id and injections', () => {
  const fixture = createClientFixture()
  assert.equal(fixture.entry.id, 'dsh-web-exa')
  assert.equal(fixture.module.name, 'dsh-web-exa-client')
  assert.deepEqual(plain(fixture.module.inject), ['slots', 'locale', 'remote', 'remote.credentials'])
  assert.equal(typeof fixture.module.apply, 'function')
})

test('registers the key card on the bundle page and the web-exa row page', () => {
  const fixture = createClientFixture()
  fixture.module.apply(fixture.ctx)

  assert.equal(fixture.registrations.length, 2)
  const keys = fixture.registrations.map(({ options }) => `${options.name}:${options.key}`)
  assert.deepEqual(keys, [
    'plugins.bundle.config:dsh-web-exa',
    'plugins.row.config:dsh-web-exa#web-exa',
  ])
  for (const { options, component } of fixture.registrations) {
    assert.equal(typeof options.inject, 'function')
    assert.equal(typeof component, 'function')
    const injected = options.inject()
    assert.equal(typeof injected.api.describeKey, 'function')
    assert.equal(typeof injected.api.saveKey, 'function')
    assert.equal(typeof injected.api.removeKey, 'function')
    assert.equal(typeof injected.subscribe, 'function')
    assert.equal(typeof injected.translate, 'function')
  }
})

test('registers English UI copy and listens for EXA_API_KEY invalidation', () => {
  const fixture = createClientFixture()
  fixture.module.apply(fixture.ctx)

  assert.equal(fixture.localeDictionaries.save, 'Save key')
  assert.equal(fixture.localeDictionaries.emptyKey, 'Enter an Exa API key first.')
  assert.ok(fixture.effects.some(effect => effect.label === 'dsh-web-exa: credential invalidations'))
  assert.ok(fixture.effects.some(effect => effect.label === 'dsh-web-exa: reconnect refresh'))
  const listener = fixture.getReferenceListener()
  assert.equal(typeof listener, 'function')
  assert.equal(typeof fixture.getConnectionResetListener(), 'function')
})

test('describes the credential without exposing a value', async () => {
  const calls = []
  const fixture = createClientFixture({
    async describe(refs) {
      calls.push(refs)
      return {
        ok: true,
        value: {
          EXA_API_KEY: { configured: true, writable: true, source: 'file', masked: 'exa-…abcd' },
        },
      }
    },
    async set() { return { ok: true } },
    async unset() { return { ok: true } },
  })
  fixture.module.apply(fixture.ctx)
  const injected = fixture.registrations[0].options.inject()
  const result = await injected.api.describeKey()
  assert.deepEqual(plain(calls), [['EXA_API_KEY']])
  assert.deepEqual(plain(result), { ok: true, configured: true, writable: true, source: 'file' })
  assert.equal('masked' in result, false)
})

test('saveKey trims input, rejects blanks, and surfaces remote failures', async () => {
  const writes = []
  let nextSet = { ok: true }
  const fixture = createClientFixture({
    async describe() { return { ok: true, value: {} } },
    async set(ref, value) {
      writes.push([ref, value])
      return nextSet
    },
    async unset() { return { ok: true } },
  })
  fixture.module.apply(fixture.ctx)
  const injected = fixture.registrations[0].options.inject()

  assert.deepEqual(plain(await injected.api.saveKey('   ')), { ok: false, error: 'Enter an Exa API key first.' })
  assert.equal(writes.length, 0)

  assert.deepEqual(plain(await injected.api.saveKey('  exa-secret  ')), { ok: true })
  assert.deepEqual(writes, [['EXA_API_KEY', 'exa-secret']])

  const invalid = await injected.api.saveKey('exa key with spaces')
  assert.deepEqual(plain(invalid), {
    ok: false,
    error: 'The API key contains spaces or characters that cannot be sent in an HTTP header.',
  })
  assert.deepEqual(writes, [['EXA_API_KEY', 'exa-secret']])

  nextSet = { ok: false, error: 'disk full' }
  assert.deepEqual(plain(await injected.api.saveKey('another')), { ok: false, error: 'disk full' })
})

test('removeKey unsets EXA_API_KEY and reports errors', async () => {
  const calls = []
  let nextUnset = { ok: true }
  const fixture = createClientFixture({
    async describe() { return { ok: true, value: {} } },
    async set() { return { ok: true } },
    async unset(ref) {
      calls.push(ref)
      return nextUnset
    },
  })
  fixture.module.apply(fixture.ctx)
  const injected = fixture.registrations[0].options.inject()
  assert.deepEqual(plain(await injected.api.removeKey()), { ok: true })
  assert.deepEqual(calls, ['EXA_API_KEY'])
  nextUnset = { ok: false, error: 'read only' }
  assert.deepEqual(plain(await injected.api.removeKey()), { ok: false, error: 'read only' })
})

test('subscriptions are notified only for EXA_API_KEY updates and can unsubscribe', () => {
  const fixture = createClientFixture()
  fixture.module.apply(fixture.ctx)
  const injected = fixture.registrations[0].options.inject()
  const calls = []
  const unsubscribe = injected.subscribe(() => { calls.push('refreshed') })

  const listener = fixture.getReferenceListener()
  listener('OTHER_KEY')
  assert.deepEqual(calls, [])
  listener('EXA_API_KEY')
  assert.deepEqual(calls, ['refreshed'])
  unsubscribe()
  listener('EXA_API_KEY')
  assert.deepEqual(calls, ['refreshed'])

  const second = injected.subscribe(() => { calls.push('reset') })
  fixture.getConnectionResetListener()()
  assert.deepEqual(calls, ['refreshed', 'reset'])
  second()
})
