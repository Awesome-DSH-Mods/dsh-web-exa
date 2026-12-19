/**
 * Browser half of dsh-web-exa.
 *
 * Registers the Exa API key card on the bundle's own Plugins page and on its
 * `web-exa` row page. The key is written to the credential store as
 * EXA_API_KEY through the credentials Remote; the stored value is never
 * returned to this module, only its configured/writable/source state.
 */
window.__ModuleLoader__.load({
  id: 'dsh-web-exa',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    /** Locale namespace for this card's strings. */
    const NS = 'dshWebExa'

    /** Bundle package name and row id, matching package.json and cordis.patch.yml. */
    const PACKAGE_NAME = 'dsh-web-exa'
    const ROW_ID = 'web-exa'

    /** Credential reference shared with the Host half. */
    const API_KEY_REF = 'EXA_API_KEY'

    /** Stable ids for the accessible label and hint. */
    const KEY_INPUT_ID = 'dsh-web-exa-key'
    const KEY_HINT_ID = 'dsh-web-exa-key-hint'

    /** Printable, whitespace-free ASCII an HTTP header can carry verbatim. */
    const LEGAL_API_KEY = /^[\x21-\x7E]+$/

    const EN = {
      summaryConfigured: 'Exa API key configured',
      summaryMissing: 'Exa API key not configured',
      summaryUnknown: 'Exa API key state unavailable',
      loading: 'Checking Exa API key…',
      loadFailed: "Couldn't read the Exa API key state.",
      retry: 'Retry',
      introBefore: 'Exa powers both web_search and web_fetch once you select it in Web search and fetch. Create a key at ',
      introLink: 'dashboard.exa.ai/api-keys',
      introAfter: '. The key is stored in the credential store as EXA_API_KEY.',
      statusConfigured: 'API key configured',
      statusMissing: 'API key not configured',
      sourceStored: 'credential store',
      sourceEnvironment: 'environment',
      sourceProjectEnv: 'project .env',
      sourceUserEnv: 'DSH home .env',
      keyLabel: 'Exa API key',
      keyPlaceholder: 'Paste your Exa API key',
      keyHint: 'The value is sent only to Exa and is never shown again after saving.',
      save: 'Save key',
      saving: 'Saving…',
      remove: 'Remove key',
      removing: 'Removing…',
      emptyKey: 'Enter an Exa API key first.',
      invalidKey: 'The API key contains spaces or characters that cannot be sent in an HTTP header.',
      saved: 'API key saved. Select Exa in Web search and fetch if you have not already.',
      removed: 'API key removed.',
      removedStoredStillEnv: 'Stored key removed. EXA_API_KEY from the environment or a .env file is still active.',
      removedUnknown: 'Stored key removed, but the current key state could not be read. Reload the page to check again.',
      managedOutside: 'EXA_API_KEY is supplied by the environment or a .env file. Change or remove it there.',
      saveFailed: 'Could not save the key.',
      removeFailed: 'Could not remove the key.',
      readOnly: 'This deployment does not allow writing credentials. Set EXA_API_KEY in the environment or a .env file instead.',
      unknownError: 'Unknown error.',
    }

    const CARD_CSS = `
.dwe-card { display: flex; flex-direction: column; gap: 10px; padding: 4px 0; }
.dwe-intro { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
.dwe-link { color: var(--dsw-alias-link); text-decoration: underline; }
.dwe-status-row { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.dwe-dot { width: 7px; height: 7px; border-radius: 999px; flex: 0 0 auto; }
.dwe-dot-on { background: var(--dsw-alias-state-success-primary); }
.dwe-dot-off { background: var(--dsw-alias-state-warn-primary); }
.dwe-status-text { color: var(--dsw-alias-label-primary); }
.dwe-source { color: var(--dsw-alias-label-secondary); }
.dwe-field { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.dwe-label { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dwe-input { box-sizing: border-box; width: 100%; height: 34px; padding: 0 12px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3); font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.dwe-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.dwe-input:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.dwe-input:disabled { color: var(--dsw-alias-label-tertiary); cursor: default; }
@media (pointer: coarse) { .dwe-input { font-size: 16px; } }
.dwe-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dwe-button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; height: 28px; padding: 0 10px; border: none; border-radius: var(--dsw-radius-sm); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; color: var(--dsw-alias-label-primary); background: transparent; }
.dwe-button:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); }
.dwe-button:disabled { cursor: not-allowed; opacity: 0.4; }
.dwe-button-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
@media (hover: hover) { .dwe-button-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); } }
.dwe-button-outline { box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3)); }
@media (hover: hover) { .dwe-button-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); } }
.dwe-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; }
.dwe-notice { margin: 0; font-size: 12px; line-height: 1.5; }
.dwe-notice-error { color: var(--dsw-alias-state-error-primary); }
.dwe-notice-success { color: var(--dsw-alias-state-success-primary); }
.dwe-notice-info { color: var(--dsw-alias-label-secondary); }
`

    function errorText(error) {
      if (typeof error === 'string') return error
      if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
      return ''
    }

    function sourceLabel(source, t) {
      if (source === 'file') return t('sourceStored')
      if (source === 'env') return t('sourceEnvironment')
      if (source === 'project-env') return t('sourceProjectEnv')
      if (source === 'user-env') return t('sourceUserEnv')
      return source
    }

    function noticeClass(kind) {
      if (kind === 'error') return 'dwe-notice dwe-notice-error'
      if (kind === 'success') return 'dwe-notice dwe-notice-success'
      return 'dwe-notice dwe-notice-info'
    }

    /**
     * Exa API key card shown on the bundle page and on its row configuration page.
     * @param {object} props - slot props plus the injected api/subscribe/translate.
     * @returns {object | null} React element.
     */
    function ExaKeyCard(props) {
      const { view, api, subscribe, translate } = props
      const t = translate
      const [status, setStatus] = useState({ phase: 'loading' })
      const [reloadCount, setReloadCount] = useState(0)
      const [draft, setDraft] = useState('')
      const [busy, setBusy] = useState(null)
      const [notice, setNotice] = useState(null)

      useEffect(() => {
        let live = true
        const refresh = async () => {
          const result = await api.describeKey()
          if (!live) return
          if (result.ok) {
            setStatus({
              phase: 'ready',
              configured: result.configured,
              writable: result.writable,
              ...(result.source === undefined ? {} : { source: result.source }),
            })
          } else {
            setStatus({ phase: 'failed', error: result.error })
          }
        }
        void refresh()
        const unsubscribe = subscribe(() => { void refresh() })
        return () => {
          live = false
          unsubscribe()
        }
      }, [api, subscribe, reloadCount])

      const retry = () => {
        setStatus({ phase: 'loading' })
        setNotice(null)
        setReloadCount(count => count + 1)
      }

      const save = async () => {
        if (busy !== null) return
        setNotice(null)
        const value = draft.trim()
        if (value === '') {
          setNotice({ kind: 'error', text: t('emptyKey') })
          return
        }
        if (!LEGAL_API_KEY.test(value)) {
          setNotice({ kind: 'error', text: t('invalidKey') })
          return
        }
        setBusy('saving')
        const result = await api.saveKey(value)
        setBusy(null)
        if (!result.ok) {
          setNotice({ kind: 'error', text: `${t('saveFailed')} ${result.error}` })
          return
        }
        setDraft('')
        setNotice({ kind: 'success', text: t('saved') })
        setReloadCount(count => count + 1)
      }

      const remove = async () => {
        if (busy !== null) return
        setNotice(null)
        setBusy('removing')
        const result = await api.removeKey()
        if (!result.ok) {
          setBusy(null)
          setNotice({ kind: 'error', text: `${t('removeFailed')} ${result.error}` })
          return
        }
        const next = await api.describeKey()
        setBusy(null)
        if (!next.ok) {
          setNotice({ kind: 'info', text: t('removedUnknown') })
        } else if (next.configured) {
          setNotice({ kind: 'success', text: t('removedStoredStillEnv') })
        } else {
          setNotice({ kind: 'success', text: t('removed') })
        }
        setReloadCount(count => count + 1)
      }

      if (view === 'summary') {
        const style = { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' }
        if (status.phase === 'loading') return h('span', { style }, '')
        if (status.phase === 'failed') return h('span', { style }, t('summaryUnknown'))
        return h('span', { style }, status.configured === true ? t('summaryConfigured') : t('summaryMissing'))
      }

      if (status.phase === 'loading') {
        return h(React.Fragment, null,
          h('style', { key: 'dwe-style' }, CARD_CSS),
          h('p', { className: 'dwe-hint', 'aria-busy': 'true' }, t('loading')))
      }

      if (status.phase === 'failed') {
        return h(React.Fragment, null,
          h('style', { key: 'dwe-style' }, CARD_CSS),
          h('div', { className: 'dwe-card' },
            h('p', { className: 'dwe-notice dwe-notice-error', role: 'status' }, `${t('loadFailed')} ${status.error}`),
            h('div', { className: 'dwe-row' },
              h('button', { type: 'button', className: 'dwe-button dwe-button-outline', onClick: retry }, t('retry')))))
      }

      const configured = status.configured === true
      const writable = status.writable !== false
      const disabled = busy !== null || !writable
      const source = status.source === undefined ? undefined : sourceLabel(status.source, t)
      const removable = configured && (status.source === undefined || status.source === 'file')
      const managedOutside = configured && !removable

      return h(React.Fragment, null,
        h('style', { key: 'dwe-style' }, CARD_CSS),
        h('div', { className: 'dwe-card' },
          h('p', { className: 'dwe-intro' },
            t('introBefore'),
            h('a', {
              className: 'dwe-link',
              href: 'https://dashboard.exa.ai/api-keys',
              target: '_blank',
              rel: 'noopener noreferrer',
            }, t('introLink')),
            t('introAfter')),
          h('div', { className: 'dwe-status-row' },
            h('span', {
              className: `dwe-dot ${configured ? 'dwe-dot-on' : 'dwe-dot-off'}`,
              'aria-hidden': 'true',
            }),
            h('span', { className: 'dwe-status-text', role: 'status' }, configured ? t('statusConfigured') : t('statusMissing')),
            configured && source !== undefined ? h('span', { className: 'dwe-source' }, `(${source})`) : null),
          h('div', { className: 'dwe-field' },
            h('label', { className: 'dwe-label', htmlFor: KEY_INPUT_ID }, t('keyLabel')),
            h('input', {
              id: KEY_INPUT_ID,
              className: 'dwe-input',
              type: 'password',
              value: draft,
              placeholder: t('keyPlaceholder'),
              autoComplete: 'off',
              spellCheck: false,
              disabled,
              'aria-describedby': KEY_HINT_ID,
              onChange: event => { setDraft(event.target.value) },
              onKeyDown: event => {
                if (event.key === 'Enter' && !disabled) {
                  event.preventDefault()
                  void save()
                }
              },
            })),
          h('div', { className: 'dwe-row' },
            h('button', {
              type: 'button',
              className: 'dwe-button dwe-button-primary',
              disabled,
              onClick: () => { void save() },
            }, busy === 'saving' ? t('saving') : t('save')),
            h('button', {
              type: 'button',
              className: 'dwe-button dwe-button-outline',
              disabled: disabled || !removable,
              onClick: () => { void remove() },
            }, busy === 'removing' ? t('removing') : t('remove'))),
          h('p', { id: KEY_HINT_ID, className: 'dwe-hint' }, t('keyHint')),
          managedOutside ? h('p', { className: 'dwe-hint' }, t('managedOutside')) : null,
          !writable ? h('p', { className: 'dwe-hint' }, t('readOnly')) : null,
          notice === null
            ? null
            : h('p', {
              role: 'status',
              'aria-live': 'polite',
              className: noticeClass(notice.kind),
            }, notice.text)))
    }

    /**
     * Register the locale, credential-refresh listener, and card slots.
     * @param {object} ctx - Client plugin context.
     */
    function apply(ctx) {
      const credentials = ctx.remote.credentials

      const t = (key) => {
        try {
          const value = ctx.locale.bind(NS)(key)
          if (typeof value === 'string' && value !== '' && value !== key) return value
        } catch {
          // Fall through to the English dictionary.
        }
        return EN[key] ?? key
      }

      ctx.effect(() => ctx.locale.register(NS, { en: EN }), 'dsh-web-exa: locales')

      const api = {
        async describeKey() {
          try {
            const response = await credentials.describe([API_KEY_REF])
            if (!response || response.ok !== true) {
              return { ok: false, error: errorText(response?.error) || t('unknownError') }
            }
            const views = response.value !== null && typeof response.value === 'object' ? response.value : {}
            const view = views[API_KEY_REF] !== null && typeof views[API_KEY_REF] === 'object' ? views[API_KEY_REF] : {}
            return {
              ok: true,
              configured: view.configured === true,
              writable: view.writable !== false,
              ...(typeof view.source === 'string' && view.source !== '' ? { source: view.source } : {}),
            }
          } catch (error) {
            return { ok: false, error: errorText(error) || t('unknownError') }
          }
        },
        async saveKey(value) {
          const key = typeof value === 'string' ? value.trim() : ''
          if (key === '') return { ok: false, error: t('emptyKey') }
          if (!LEGAL_API_KEY.test(key)) return { ok: false, error: t('invalidKey') }
          try {
            const response = await credentials.set(API_KEY_REF, key)
            if (!response || response.ok !== true) {
              return { ok: false, error: errorText(response?.error) || t('unknownError') }
            }
            return { ok: true }
          } catch (error) {
            return { ok: false, error: errorText(error) || t('unknownError') }
          }
        },
        async removeKey() {
          try {
            const response = await credentials.unset(API_KEY_REF)
            if (!response || response.ok !== true) {
              return { ok: false, error: errorText(response?.error) || t('unknownError') }
            }
            return { ok: true }
          } catch (error) {
            return { ok: false, error: errorText(error) || t('unknownError') }
          }
        },
      }

      const listeners = new Set()
      const subscribe = (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }
      const notify = () => {
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch {
            // One stale card listener must not block the others.
          }
        }
      }

      ctx.effect(
        () => ctx.remote.$on('credentials/reference-updated', (ref) => {
          if (ref === API_KEY_REF) notify()
        }),
        'dsh-web-exa: credential invalidations',
      )
      ctx.effect(
        () => ctx.on('connection/reset', notify),
        'dsh-web-exa: reconnect refresh',
      )

      const cardProps = { api, subscribe, translate: t }

      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE_NAME,
        inject: () => cardProps,
      }, ExaKeyCard))

      ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
        name: 'plugins.row.config',
        key: `${PACKAGE_NAME}#${ROW_ID}`,
        inject: () => cardProps,
      }, ExaKeyCard))
    }

    return {
      name: 'dsh-web-exa-client',
      inject: ['slots', 'locale', 'remote', 'remote.credentials'],
      apply,
    }
  },
})
