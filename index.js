/**
 * Exa-backed web search and fetch provider plugin for DeepSeek Harness.
 *
 * Registers both providers into `ctx.web`. The seam keeps provider selection,
 * limits, and tool presentation, so the shipped Web search and fetch page lists
 * Exa beside its built-in providers. The API key lives in the credential store
 * under EXA_API_KEY (or the launch environment), never in plugin config.
 *
 * @module dsh-web-exa
 */

import z from '@deepseek-ai/schemastery'
import { WebError } from '@deepseek-ai/dsh-web'
import { credentialRef, credentialRefConfigured, resolveCredentialRef } from '@deepseek-ai/dsh-credentials'
import {
  ExaWebProvider,
  EXA_API_KEY_REF,
  EXA_CONFIG_DEFAULTS,
  EXA_DEFAULT_BASE_URL,
  EXA_MAX_BODY_CHARS,
  EXA_MAX_RESULTS,
  EXA_MAX_TIMER_MS,
  EXA_PROVIDER_ID,
  EXA_SEARCH_TYPES,
  EXA_TEXT_VERBOSITY,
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
  en: 'Neural and keyword web search plus clean page text from Exa. Uses your EXA_API_KEY and Exa API credits; that key is managed on this plugin\'s own page.',
}

/** Row configuration schema, applied by the Loader before {@link apply}. */
export const Config = z.object({
  baseURL: z.string().default(EXA_DEFAULT_BASE_URL),
  searchType: z.union(EXA_SEARCH_TYPES).default(EXA_CONFIG_DEFAULTS.searchType),
  numResults: z.number().step(1).min(1).max(EXA_MAX_RESULTS).default(EXA_CONFIG_DEFAULTS.numResults),
  maxBodyChars: z.number().step(1).min(1).max(EXA_MAX_BODY_CHARS).default(EXA_CONFIG_DEFAULTS.maxBodyChars),
  textVerbosity: z.union(EXA_TEXT_VERBOSITY).default(EXA_CONFIG_DEFAULTS.textVerbosity),
  timeoutMs: z.number().step(1).min(1).max(EXA_MAX_TIMER_MS).default(EXA_CONFIG_DEFAULTS.timeoutMs),
})

/**
 * Register the Exa search and fetch providers with `ctx.web`.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {object} config - validated row config.
 */
export function apply(ctx, config) {
  const settings = resolveSettings(config)
  const keyRef = credentialRef(EXA_API_KEY_REF)
  const provider = new ExaWebProvider({
    settings,
    resolveApiKey: () => resolveCredentialRef(ctx, keyRef),
    isKeyConfigured: () => credentialRefConfigured(ctx, keyRef),
    createError: (message, code, options) => new WebError(message, code, options),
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
