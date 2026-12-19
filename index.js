/**
 * Exa-backed web search and fetch provider plugin for DeepSeek Harness.
 *
 * Registers both providers into `ctx.web`. The seam keeps provider selection,
 * limits, and tool presentation, so the shipped Web search and fetch page lists
 * Exa beside its built-in providers. The API key lives in the credential store
 * under EXA_API_KEY (or the launch environment), never in plugin config.
 *
 * The bundle is dependency-free on purpose: profile-installed bundles resolve
 * no host modules from pnpm, so it imports only its own `provider.js` and
 * reaches host services through `ctx`.
 *
 * @module dsh-web-exa
 */

import {
  ExaWebProvider,
  EXA_API_KEY_REF,
  EXA_PROVIDER_ID,
  resolveSettings,
} from './provider.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-exa'

/** The web seam this plugin registers into. */
export const inject = ['web']

/** Display name shown in both provider menus. */
export const PROVIDER_TITLE = 'Exa'

/** Provider-picker description shown under Exa's entries. */
export const PROVIDER_DESCRIPTION = {
  en: 'Neural and keyword web search plus clean page text from Exa. Uses your EXA_API_KEY and Exa API credits; that key is managed on this plugin\'s own Configure page.',
}

/** A provider-side failure carrying the web seam's machine-readable code. */
export class ExaError extends Error {
  /**
   * @param {string} message - readable explanation.
   * @param {string} code - seam error code such as WEB_PROVIDER_ERROR.
   * @param {ErrorOptions} [options] - optional cause.
   */
  constructor(message, code, options) {
    super(message, options)
    this.name = 'ExaError'
    this.code = code
  }
}

/**
 * Resolve EXA_API_KEY through the mounted credential service, which already
 * layers the managed store over the launch environment and .env fallbacks.
 * Without a credential service, read the process environment (the launcher
 * materializes its .env layers there).
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @returns {Promise<string | undefined>} the key value, unvalidated.
 */
async function readApiKey(ctx) {
  const credentials = ctx.get('credentials')
  if (credentials !== undefined) {
    const hit = await credentials.resolve(EXA_API_KEY_REF)
    return typeof hit?.value === 'string' ? hit.value : undefined
  }
  const ambient = typeof process === 'undefined' ? undefined : process.env?.[EXA_API_KEY_REF]
  return typeof ambient === 'string' ? ambient : undefined
}

/**
 * Report whether EXA_API_KEY is present without reading its value.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @returns {Promise<boolean>} presence of the key.
 */
async function isApiKeyConfigured(ctx) {
  const credentials = ctx.get('credentials')
  if (credentials !== undefined) {
    const info = await credentials.describe(EXA_API_KEY_REF)
    return info?.configured === true
  }
  const ambient = typeof process === 'undefined' ? undefined : process.env?.[EXA_API_KEY_REF]
  return typeof ambient === 'string' && ambient.trim() !== ''
}

/**
 * Register the Exa search and fetch providers with `ctx.web`.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {object} config - raw row config; validated by {@link resolveSettings}.
 */
export function apply(ctx, config) {
  const settings = resolveSettings(config)
  const provider = new ExaWebProvider({
    settings,
    resolveApiKey: () => readApiKey(ctx),
    isKeyConfigured: () => isApiKeyConfigured(ctx),
    createError: (message, code, options) => new ExaError(message, code, options),
  })

  ctx.web.registerSearchProvider({
    id: EXA_PROVIDER_ID,
    title: PROVIDER_TITLE,
    description: PROVIDER_DESCRIPTION,
    available: () => true,
    ready: () => provider.ready(),
    search: (request, signal) => provider.search(request, signal),
  })

  ctx.web.registerFetchProvider({
    id: EXA_PROVIDER_ID,
    title: PROVIDER_TITLE,
    description: PROVIDER_DESCRIPTION,
    available: () => true,
    ready: () => provider.ready(),
    fetch: (request, signal) => provider.fetch(request, signal),
  })
}
