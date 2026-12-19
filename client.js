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

    const EN = {
      summaryConfigured: 'Exa API key configured',
      summaryMissing: 'Exa API key not configured',
      summaryUnknown: 'Exa API key state unavailable',
      loading: 'Checking Exa API key…',
      loadFailed: "Couldn't read the Exa API key state.",
      retry: 'Retry',
      intro: 'Exa powers both web_search and web_fetch once you select it in Web search and fetch. Create a key at dashboard.exa.ai/api-keys; it is stored in the credential store as EXA_API_KEY.',
      statusConfigured: 'API key configured',
      statusMissing: 'API key not configured',
      sourceStored: 'credential store',
      sourceEnvironment: 'environment',
      keyLabel: 'Exa API key',
      keyPlaceholder: 'Paste your Exa API key',
      keyHint: 'The value is sent only to Exa and is never shown again after saving.',
      save: 'Save key',
      saving: 'Saving…',
      remove: 'Remove key',
      removing: 'Removing…',
      emptyKey: 'Enter an Exa API key first.',
      saved: 'API key saved. Select Exa in Web search and fetch if you have not already.',
      removed: 'API key removed.',
      removedStoredStillEnv: 'Stored key removed. EXA_API_KEY from the environment or a .env file is still active.',
      saveFailed: 'Could not save the key.',
      removeFailed: 'Could not remove the key.',
      readOnly: 'This deployment does not allow writing credentials.',
      unknownError: 'Unknown error.',
    }

    const styles = {
      card: {
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        padding: '4px 0',
      },
      intro: {
        margin: 0,
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
        lineHeight: 1.6,
      },
      statusRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '12px',
      },
      dot: {
        width: '7px',
        height: '7px',
        borderRadius: '999px',
        flex: '0 0 auto',
      },
      statusText: {
        color: 'var(--dsw-alias-label-primary)',
      },
      sourceText: {
        color: 'var(--dsw-alias-label-secondary)',
      },
      field: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        width: '100%',
      },
      label: {
        fontSize: '12px',
        fontWeight: 600,
        color: 'var(--dsw-alias-label-primary)',
      },
      input: {
        width: '100%',
        boxSizing: 'border-box',
        padding: '7px 9px',
        borderRadius: '7px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: '13px',
      },
      row: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flexWrap: 'wrap',
      },
      button: {
        padding: '7px 12px',
        borderRadius: '7px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-2)',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: '13px',
        cursor: 'pointer',
      },
      primaryButton: {
        padding: '7px 12px',
        borderRadius: '7px',
        border: '1px solid var(--dsw-alias-brand-primary)',
        background: 'var(--dsw-alias-brand-primary)',
        color: 'var(--dsw-alias-bg-base)',
        font: 'inherit',
        fontSize: '13px',
        fontWeight: 600,
        cursor: 'pointer',
      },
      disabledButton: {
        opacity: 0.55,
        cursor: 'default',
      },
      hint: {
        margin: 0,
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '11px',
        lineHeight: 1.5,
      },
      notice: {
        margin: 0,
        fontSize: '12px',
        lineHeight: 1.5,
      },
      summary: {
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '12px',
      },
    }

    function errorText(error) {
      if (typeof error === 'string') return error
      if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
      return ''
    }

    function sourceLabel(source, t) {
      if (source === 'file') return t('sourceStored')
      if (source === 'env') return t('sourceEnvironment')
      return source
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

      const save = async () => {
        if (busy !== null) return
        setNotice(null)
        const value = draft.trim()
        if (value === '') {
          setNotice({ kind: 'error', text: t('emptyKey') })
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
        if (next.ok && next.configured) {
          setNotice({ kind: 'success', text: t('removedStoredStillEnv') })
        } else {
          setNotice({ kind: 'success', text: t('removed') })
        }
        setReloadCount(count => count + 1)
      }

      if (view === 'summary') {
        if (status.phase === 'loading') return h('span', { style: styles.summary }, '')
        if (status.phase === 'failed') return h('span', { style: styles.summary }, t('summaryUnknown'))
        return h('span', { style: styles.summary }, status.configured === true ? t('summaryConfigured') : t('summaryMissing'))
      }

      if (status.phase === 'loading') {
        return h('p', { style: styles.hint }, t('loading'))
      }

      if (status.phase === 'failed') {
        return h('div', { style: styles.card },
          h('p', {
            style: { ...styles.notice, color: 'var(--dsw-alias-state-error-primary)' },
            role: 'status',
          }, `${t('loadFailed')} ${status.error}`),
          h('div', { style: styles.row },
            h('button', {
              type: 'button',
              style: styles.button,
              onClick: () => { setReloadCount(count => count + 1) },
            }, t('retry'))))
      }

      const configured = status.configured === true
      const writable = status.writable !== false
      const disabled = busy !== null || !writable
      const source = status.source === undefined ? undefined : sourceLabel(status.source, t)

      return h('div', { style: styles.card },
        h('p', { style: styles.intro }, t('intro')),
        h('div', { style: styles.statusRow },
          h('span', {
            style: {
              ...styles.dot,
              background: configured ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-idle-primary)',
            },
            'aria-hidden': 'true',
          }),
          h('span', { style: styles.statusText, role: 'status' }, configured ? t('statusConfigured') : t('statusMissing')),
          configured && source !== undefined ? h('span', { style: styles.sourceText }, `(${source})`) : null),
        h('div', { style: styles.field },
          h('label', { style: styles.label, htmlFor: KEY_INPUT_ID }, t('keyLabel')),
          h('input', {
            id: KEY_INPUT_ID,
            type: 'password',
            style: styles.input,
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
        h('div', { style: styles.row },
          h('button', {
            type: 'button',
            style: { ...styles.primaryButton, ...(disabled ? styles.disabledButton : {}) },
            disabled,
            onClick: () => { void save() },
          }, busy === 'saving' ? t('saving') : t('save')),
          h('button', {
            type: 'button',
            style: { ...styles.button, ...(disabled || !configured ? styles.disabledButton : {}) },
            disabled: disabled || !configured,
            onClick: () => { void remove() },
          }, busy === 'removing' ? t('removing') : t('remove'))),
        h('p', { id: KEY_HINT_ID, style: styles.hint }, t('keyHint')),
        !writable ? h('p', { style: styles.hint }, t('readOnly')) : null,
        notice === null
          ? null
          : h('p', {
            role: 'status',
            'aria-live': 'polite',
            style: {
              ...styles.notice,
              color: notice.kind === 'error'
                ? 'var(--dsw-alias-state-error-primary)'
                : 'var(--dsw-alias-state-success-primary)',
            },
          }, notice.text))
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

      ctx.effect(
        () => ctx.remote.$on('credentials/reference-updated', (ref) => {
          if (ref !== API_KEY_REF) return
          for (const listener of [...listeners]) {
            try {
              listener()
            } catch {
              // One stale card listener must not block the others.
            }
          }
        }),
        'dsh-web-exa: credential invalidations',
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
