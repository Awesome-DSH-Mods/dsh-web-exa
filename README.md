# Exa web search and fetch for DeepSeek Harness

Adds **Exa** as a provider for both web capabilities of [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`dsh`): `web_search` uses Exa's Search API (`POST /search`) and `web_fetch` uses Exa's Contents API (`POST /contents`) for clean Markdown page text. The built-in tools, schemas, and result cards stay unchanged; the plugin only registers with `ctx.web`.

## Install

```sh
dsh plugin --profile web add github:Awesome-DSH-Mods/dsh-web-exa
```

Or install `https://github.com/Awesome-DSH-Mods/dsh-web-exa` from **Plugins → Add plugin**. No build step or build-script approval is needed.

## Set up

1. Create an API key at [dashboard.exa.ai/api-keys](https://dashboard.exa.ai/api-keys).
2. In **Plugins → Installed plugins**, open **Exa web search and fetch** and choose **Configure** on the `web-exa` row. Paste the key under **Exa API key** and choose **Save key**. It is stored as `EXA_API_KEY` in the DSH credential store, never in plugin configuration.
3. In **Plugins → Built-in plugin settings → Web search and fetch**, set **Web search provider** and **Web fetch provider** to **Exa**, then **Save**.

Save the key before selecting Exa: while a selected provider has no usable credential, DSH withholds that web tool for the next request. A saved key reaches the next request without a restart. Without the Web UI, set `EXA_API_KEY` in the launch environment or `$DSH_HOME/.env`, then select Exa in your profile's own patch:

```yaml
- id: web
  config:
    searchProvider: exa
    fetchProvider: exa
```

The key card shows whether a key is configured and its source (`credential store`, `environment`, `project .env`, or `DSH home .env`). **Remove key** clears only a stored key; environment and `.env` values remain active and are changed where they live.

## Options

Row fields are optional, validated at activation, and set in the `web-exa` row config of the profile's own patch (an ordinary edit restarts the plugin):

| Field | Default | Meaning |
|---|---|---|
| `baseURL` | `https://api.exa.ai` | Exa REST origin; `/search` and `/contents` are appended. |
| `searchType` | `auto` | `auto`, `lite`, `deep-lite`, `deep`, `fast`, `instant`, or `deep-reasoning`. |
| `numResults` | `10` | Default source count, 1–100; the web tool's `maxResults` still wins. |
| `maxBodyChars` | `100000` | Fetched-page character budget, 1–200000; longer pages are marked truncated. |
| `textVerbosity` | `standard` | Exa text rendering: `compact`, `standard`, or `full`. |
| `timeoutMs` | `30000` | Per-request timeout in milliseconds. |

## Behavior and limits

- **Credentials.** Both capabilities resolve `EXA_API_KEY` through DSH's credential helpers (credential store first, then the launch environment and `.env` layers) and send it only to the configured Exa origin in the `x-api-key` header.
- **Search.** Requests `contents: { highlights: true }`. Each result maps to `url`, optional `title`, first highlight as `snippet`, joined highlights as `summary`, and `publishedDate` as `publishedAt`. Results without highlights are kept with title and URL. No Exa summary or generated answer is requested.
- **Fetch.** Maps Exa's `results[].text` to a text body with HTTP `200` on successful extraction; Exa does not expose the target page's own status. Failed extractions become non-2xx results with Exa's status code (or `502`) and a short explanation.
- **Safety.** Redirects from the Exa API are not followed. Searches and URLs leave the machine for Exa, which requires credentials and spends Exa credits. Avoid installing another plugin that registers provider id `exa` in the same profile.

## Files and development

`index.js` registers the Host providers; `provider.js` holds validation, request building, mapping, and transport; `client.js` adds the key card; `cordis.patch.yml`, `locale/en.json`, and `icon.svg` provide the bundle row and display metadata. Run `npm test` and `npm run check` with Node `>= 22.19.0`; tests need no DSH install or network. Requires DSH `^0.3.0-rc.4`. MIT licensed.
