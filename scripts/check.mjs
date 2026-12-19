/**
 * Bundle checks that do not require installing DSH: manifest exports, locale
 * metadata, patch, icon, theme-token discipline, and client dictionary keys.
 */
import { readFile, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const require = (condition, message) => {
  if (!condition) failures.push(message)
}

const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
require(manifest.name === 'dsh-web-exa', 'package.json name must be dsh-web-exa')
require(typeof manifest.version === 'string' && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(manifest.version), 'package.json must have a SemVer version')
require(manifest.type === 'module', 'package.json must declare type: module')
require(manifest.main === './index.js', 'package.json main must be ./index.js')
require(manifest.exports?.['.'] === './index.js', 'exports "." must target ./index.js')
require(manifest.exports?.['./client'] === './client.js', 'exports "./client" must target ./client.js')
require(manifest.exports?.['./icon'] === './icon.svg', 'exports "./icon" must target ./icon.svg')
require(manifest.exports?.['./locale/*.json'] === './locale/*.json', 'exports must include locale JSON files')
require(manifest.dsh?.bundle?.patch === './cordis.patch.yml', 'dsh.bundle.patch must name cordis.patch.yml')
require(manifest.dsh?.client?.platform === 'web', 'dsh.client.platform must be web')
require(manifest.dsh?.client?.immediately === true, 'dsh.client.immediately must be true')
require(Array.isArray(manifest.dsh?.client?.inject) && manifest.dsh.client.inject.length > 0, 'dsh.client.inject must list the UI packages it extends')
require(manifest.engines?.dsh === '^0.3.0-rc.4', 'engines.dsh must target the verified ^0.3.0-rc.4 line')
require(manifest.engines?.node === '>=22.19.0', 'engines.node must declare >=22.19.0')
require(manifest.peerDependencies?.['@deepseek-ai/dsh-web'] !== undefined, 'peerDependencies must declare @deepseek-ai/dsh-web')
require(manifest.peerDependencies?.['@deepseek-ai/dsh-credentials'] !== undefined, 'peerDependencies must declare @deepseek-ai/dsh-credentials')
require(manifest.peerDependencies?.['@deepseek-ai/schemastery'] !== undefined, 'peerDependencies must declare @deepseek-ai/schemastery')
require(manifest.dependencies === undefined, 'package.json should have no runtime npm dependencies')

const listedFiles = manifest.files ?? []
for (const expected of ['index.js', 'provider.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'README.md', 'LICENSE']) {
  require(listedFiles.includes(expected), `files must include ${expected}`)
}

for (const [file, minimum] of [
  ['index.js', 1],
  ['provider.js', 1],
  ['client.js', 1],
  ['cordis.patch.yml', 1],
  ['icon.svg', 1],
  ['README.md', 200],
  ['LICENSE', 200],
]) {
  const info = await stat(resolve(root, file))
  require(info.isFile() && info.size >= minimum, `${file} must be a non-empty file`)
}

const patch = await readFile(resolve(root, 'cordis.patch.yml'), 'utf8')
require(patch.includes('id: web-exa'), 'cordis.patch.yml must declare the web-exa row')
require(patch.includes('name: dsh-web-exa'), 'cordis.patch.yml must insert package dsh-web-exa')
require(!/^\s*-\s+id:\s+web\s*$/m.test(patch), 'bundle patch must not redefine the web row')

const icon = await readFile(resolve(root, 'icon.svg'), 'utf8')
require(/^<svg\b/.test(icon.trim()), 'icon.svg must be standalone SVG')
require(/width="36" height="36" viewBox="0 0 36 36"/.test(icon), 'icon.svg must use the 36x36 plugin icon geometry')
require(Buffer.byteLength(icon) < 256 * 1024, 'icon.svg must stay under 256 KiB')
require(!/<script\b|on\w+=|foreignObject|<style\b|<text\b|<image\b/i.test(icon), 'icon.svg must not contain scripts, handlers, text, foreignObject, images, or styles')

const locale = JSON.parse(await readFile(resolve(root, 'locale', 'en.json'), 'utf8'))
require(typeof locale.meta?.title === 'string' && locale.meta.title.length > 0, 'locale/en.json meta.title is required')
require(typeof locale.meta?.description === 'string' && locale.meta.description.length > 40, 'locale/en.json meta.description is required')
require(!JSON.stringify(locale).includes('template'), 'locale/en.json must not keep template copy')

const provider = await readFile(resolve(root, 'provider.js'), 'utf8')
require(!/from\s+['"]@deepseek-ai\//.test(provider), 'provider.js must remain host-free for standalone tests')
require(!/console\.(log|warn|error)/.test(provider), 'provider.js must not log')

const host = await readFile(resolve(root, 'index.js'), 'utf8')
require(host.includes("from '@deepseek-ai/dsh-web'"), 'index.js must use the host WebError')
require(host.includes("from '@deepseek-ai/dsh-credentials'"), 'index.js must resolve credentials through the host seam')
require(host.includes('registerSearchProvider'), 'index.js must register a search provider')
require(host.includes('registerFetchProvider'), 'index.js must register a fetch provider')

const client = await readFile(resolve(root, 'client.js'), 'utf8')
require(!/#[0-9a-fA-F]{3,8}\b/.test(client), 'client.js must not hard-code hex colors')
require(!/\brgba?\s*\(|\bhsla?\s*\(/.test(client), 'client.js must not hard-code rgb/hsl colors')
require(!/document\.body|document\.head|createElement\(['"]div['"]\)/.test(client), 'client.js must not write DOM outside React slots')
require(!/@deepseek-ai\//.test(client), 'client.js must not import Harness Client packages')
require(!/\brequire\(['"](?!react['"])/.test(client), 'client.js may only require React from the module table')
require(client.includes("name: 'plugins.bundle.config'") && client.includes("key: PACKAGE_NAME"), 'client.js must register the bundle config card')
require(client.includes("name: 'plugins.row.config'") && client.includes('`${PACKAGE_NAME}#${ROW_ID}`'), 'client.js must register the row config card')

const en = evaluateDictionary(client, 'EN')
const usedKeys = new Set()
for (const match of client.matchAll(/(?<![A-Za-z0-9_$])t\('([A-Za-z0-9_.-]+)'/g)) usedKeys.add(match[1])
for (const key of usedKeys) {
  require(Object.hasOwn(en, key), `static client key ${key} is missing from the English dictionary`)
}
for (const key of Object.keys(en)) {
  require(usedKeys.has(key), `client dictionary key ${key} is not used`)
}

if (failures.length > 0) {
  console.error(`check failed:\n- ${failures.join('\n- ')}`)
  process.exitCode = 1
} else {
  console.log(`check passed: ${Object.keys(en).length} UI strings, ${usedKeys.size} static keys checked`)
}

function evaluateDictionary(source, binding) {
  const start = source.indexOf(`const ${binding} = {`)
  if (start < 0) throw new Error(`missing dictionary ${binding}`)
  const end = source.indexOf('\n    }\n', start)
  if (end < 0) throw new Error(`unterminated dictionary ${binding}`)
  const objectSource = source.slice(start + `const ${binding} = `.length, end + 6)
  return Function(`"use strict"; return (${objectSource})`)()
}
