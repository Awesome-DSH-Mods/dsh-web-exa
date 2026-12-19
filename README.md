# Exa web search and fetch for DeepSeek Harness

Adds **Exa** as a provider for both web capabilities of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`dsh`):

- **Web search** (`web_search`) uses Exa's Search API (`POST /search`) and returns ranked URLs, titles, dates, and query-focused highlights. No auxiliary model call is made by the plugin.
- **Web fetch** (`web_fetch`) uses Exa's Contents API (`POST /contents`) and returns clean Markdown page text, including pages Exa extracts through JavaScript rendering.

The built-in `web_search` and `web_fetch` tools, their schemas, and their result cards stay exactly as DSH ships them. The plugin only registers two providers with `ctx.web`; DSH's own provider selection and readiness checks do the rest.

## Install

```sh
dsh plugin --profile web add github:Awesome-DSH-Mods/dsh-web-exa
```

Replace `web` with your profile name if you use another one. The bundle has no build step and no npm runtime dependencies, so a GitHub install needs no build-script approval. If DSH Web is already running, install from **Plugins → Add plugin** with `https://github.com/Awesome-DSH-Mods/dsh-web-exa` and enable the bundle.

## Set it up

1. Get an API key from [dashboard.exa.ai/api-keys](https://dashboard.exa.ai/api-keys).
2. In **Plugins → Installed plugins**, open **Exa web search and fetch**, paste the key into **Exa API key**, and choose **Save key**. The card stores it as `EXA_API_KEY` in the DSH credential store; it never enters plugin configuration.
3. Open **Plugins → Built-in plugin settings → Web search and fetch**.
   - Set **Web search provider** to **Exa**.
   - Set **Web fetch provider** to **Exa**.
   - Choose **Save**.

Save the key before selecting Exa. While Exa is selected as a provider and `EXA_API_KEY` is unresolved, DSH withholds that web tool (`web_search` or `web_fetch`) for the next request, the same way it does for its own credentialed providers. Saving a key takes effect on the next request without a restart.

The key card shows whether a key is configured and where it came from (`credential store` or `environment`). **Remove key** clears only the credential-store value; if `EXA_API_KEY` is also supplied by the launching environment or a `.env` file, that value remains active and the card says so.

### Without the Web page

Set `EXA_API_KEY` in the launching environment or in `$DSH_HOME/.env`, then select Exa in the profile's own patch:

```yaml
# $DSH_HOME/profiles/web/cordis.patch.yml
- id: web
  name: '@deepseek-ai/dsh-web'
  config:
    searchProvider: exa
    fetchProvider: exa
```

## Configuration

All row fields are optional and validated at activation. Edit them in the installed row's config (`web-exa` in the profile's own patch); ordinary fields restart the plugin when changed.

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `https://api.exa.ai` | Exa REST origin; `/search` and `/contents` are appended. Must be an absolute http(s) URL without embedded credentials, query, or fragment. |
| `searchType` | `auto` | Exa search mode: `auto`, `lite`, `deep-lite`, `deep`, `fast`, `instant`, or `deep-reasoning`. |
| `numResults` | `10` | Default source count when a search request does not ask for one; integer from 1 to 100. The built-in tool's `maxResults` (10 by default) still wins and the seam caps results. |
| `maxBodyChars` | `100000` | Character budget for one fetched page; integer from 1 to 200000. The provider asks Exa for one extra character to detect truncation exactly. |
| `textVerbosity` | `standard` | Exa text rendering for fetched pages: `compact`, `standard`, or `full`. |
| `timeoutMs` | `30000` | Per-request timeout in milliseconds, from 1 to 2147483647. The web tool's own cooperative timeout may cancel earlier. |

Example override:

```yaml
- id: web-exa
  config:
    searchType: auto
    numResults: 10
    maxBodyChars: 100000
```

## Behavior and limits

- **Credentials.** Every request resolves `EXA_API_KEY` through DSH's credential helpers: a mounted credential store first (the card writes there), then the launch environment and its `.env` layers. The key is sent only to Exa's configured API origin in the `x-api-key` header.
- **Search results.** Requests include `contents: { highlights: true }`. Each Exa result maps to the seam's source shape: `url`, optional `title`, the first non-blank highlight as `snippet`, all highlights joined as `summary` (preferred by the web tool when present), and `publishedDate` as `publishedAt`. The provider does not request Exa summaries or return provider-generated answer text, so it adds no Exa LLM-per-page charges beyond the search contents. Results without highlights are kept with their title and URL rather than dropped.
- **Fetch results.** Requests ask Exa for text as Markdown and map `results[].text` to a text body. A successful extraction reports HTTP `200` because Exa's Contents API does not expose the target page's own status code. When Exa reports a failed extraction, the provider returns a non-2xx result with Exa's `httpStatusCode` (or `502` when absent) and a short explanatory body.
- **Truncation.** A fetched page longer than `maxBodyChars` is trimmed to that budget and marked truncated in the web tool's output.
- **Redirects.** HTTP redirects from the Exa API itself are not followed, so the API key is never forwarded to another origin. Exa follows target-page redirects on its own side.
- **Network scope.** Searches and URLs leave the machine for Exa's servers. Exa credentials and credits are required; `lite` and `deep-*` modes have different Exa pricing and latency from `auto`.
- **Coexistence.** This bundle registers provider id `exa` for both capabilities. Do not also install `@deepseek-ai/dsh-web-search-exa` or another provider that claims `exa` in the same profile; the Host rejects duplicate provider ids.

## Files

| File | Role |
|---|---|
| `index.js` | Host entry: Config schema, `ctx.web` provider registration |
| `provider.js` | Pure Exa request building, validation, response mapping, HTTP transport and errors |
| `client.js` | Browser card for saving/removing `EXA_API_KEY` from the plugin's own pages |
| `cordis.patch.yml` | Inserts the `web-exa` Host row |
| `locale/en.json` | Plugin Manager title and description |
| `icon.svg` | Plugin icon |
| `test/` | Unit tests for settings, request building, response mapping, errors, and client registration |
| `scripts/check.mjs` | Package/manifest/asset checks that run without installing DSH |

## Requirements

- DeepSeek Harness `^0.3.0-rc.4` (the version this release targets).
- Node.js `>= 22.19.0`.
- A working Exa API key with credits.

## Development

```sh
npm test
npm run check
```

The tests run with Node's built-in test runner and need no DSH installation or network access; they use a fake `fetch`. Install a local checkout with `plugin_manager → install_bundle` or `dsh plugin --profile web add /absolute/path/to/dsh-web-exa`.

## License

MIT — see `LICENSE`.
