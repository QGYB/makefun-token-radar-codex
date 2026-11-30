import { createHash } from 'node:crypto'
import { constants, readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join } from 'node:path'

export const DOSSIER_SCHEMA = 'makefun/dossier/v1'
export const DOSSIER_MAX_BYTES = 4 * 1024 * 1024
export const DOSSIER_MAX_IMAGES = 8
export const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/
export const TEXT_FILE = /\.(html|css|js|json|mjs|svg|md|txt)$/

export interface DossierCaps {
  text_max_bytes: number
  screenshots?: { max: number; max_bytes: number }
  dashboard?: { max_files: number; max_bytes: number }
}

export class DossierError extends Error {
  override name = 'DossierError'
}

const length = Buffer.byteLength
function localFile(path: string, cap: number) {
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > cap) throw new DossierError(`Invalid dossier input: ${path}`)
  const bytes = readFileSync(path, { flag: constants.O_RDONLY | constants.O_NOFOLLOW })
  if (bytes.length > cap) throw new DossierError(`Dossier input exceeds cap: ${path}`)
  return bytes
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  if (value === null || typeof value === 'string' || typeof value === 'boolean'
      || (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value)
  if (typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    const record = value as Record<string, unknown>
    return '{' + Object.keys(record).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(record[key])).join(',') + '}'
  }
  throw new TypeError('Unsupported canonical JSON value')
}

function scan(root: string, prefix = ''): { path: string; size: number }[] {
  if (!lstatSync(root).isDirectory()) throw new DossierError(`Invalid dossier directory: ${root}`)
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const path = prefix + entry.name
    const absolute = join(root, entry.name)
    if (entry.isDirectory() && !entry.name.startsWith('.')) return scan(absolute, path + '/')
    if (entry.isFile() && PLAIN_NAME.test(entry.name)) return [{ path, size: lstatSync(absolute).size }]
    throw new DossierError(`Invalid dashboard member: ${path}`)
  })
}

function positive(value: number) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new DossierError('Invalid dossier cap')
  return value
}

// Serialize the makefun/dossier/v1 wire format in the order required by the scorer.
export function buildDossier(dir: string, caps: DossierCaps): Uint8Array {
  const max = positive(caps.text_max_bytes)
  const root = join(dir, 'dashboard')
  const files = scan(root).sort((a, b) => a.path < b.path ? -1 : 1)
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (caps.dashboard && (files.length > positive(caps.dashboard.max_files) || total > positive(caps.dashboard.max_bytes))) {
    throw new DossierError('Dashboard files exceed cap')
  }
  const shotDir = join(dir, 'screenshots')
  const names = readdirSync(shotDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith('.')).map(entry => entry.name).sort()
  const countCap = Math.min(DOSSIER_MAX_IMAGES, positive(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES))
  const shotCap = Math.min(DOSSIER_MAX_BYTES, positive(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES))
  if (!names.length || names.length > countCap) throw new DossierError('Screenshot count exceeds cap')
  const images = names.map(name => {
    if (!PLAIN_NAME.test(name)) throw new DossierError(`Invalid screenshot name: ${name}`)
    const bytes = localFile(join(shotDir, name), shotCap)
    let media_type = 'image/jpeg'
    if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') media_type = 'image/png'
    else if (bytes.subarray(0, 3).toString('hex') !== 'ffd8ff') throw new DossierError(`Invalid screenshot: ${name}`)
    return { name, media_type, sha256: createHash('sha256').update(bytes).digest('hex'), base64: bytes.toString('base64') }
  })

  let out = ['## Dashboard', '', `Files: ${files.length} (${total} bytes)`,
    ...files.map(file => `- ${file.path} (${file.size} bytes)`), '', '## Source', '', ''].join('\n')
  const cut = (n: number, size: number) => `[Cut at ${max} bytes: ${n} file${n === 1 ? '' : 's'} and ${size} bytes left out.]\n`
  if (length(out + cut(0, 0)) > max) throw new DossierError('Dashboard index exceeds text cap')
  const shown = files.filter(file => TEXT_FILE.test(file.path)).map(file => {
    const bytes = localFile(join(root, file.path), DOSSIER_MAX_BYTES)
    const text = new TextDecoder().decode(bytes)
    const lines = bytes.length ? text.replace(/\n$/, '').split('\n') : []
    const heading = `### ${file.path}\n\n${bytes.length} bytes, ${lines.length} line${lines.length === 1 ? '' : 's'}\n\n`
    const fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map(run => run.length + 1)))
    const language = file.path.split('.').at(-1)!.replace(/^mjs$/, 'js')
    return { bytes, text, lines, heading, open: fence + language + '\n', close: fence + '\n\n' }
  })
  let remaining = shown.reduce((sum, file) => sum + file.bytes.length, 0)
  for (const [i, file] of shown.entries()) {
    remaining -= file.bytes.length
    const count = shown.length - i - 1
    const whole = file.heading + (file.bytes.length ? file.open + file.text + (file.text.endsWith('\n') ? '' : '\n') + file.close : '')
    if (length(out + whole + (count ? cut(count, remaining) : '')) <= max) {
      out += whole
      continue
    }
    let best = ''
    let prefixBytes = 0
    let raw = 0
    let kept = 0
    for (let n = 1; n < file.lines.length; n++) {
      prefixBytes += length(file.lines[n - 1]) + 1
      raw = file.bytes.indexOf(10, raw) + 1
      const note = `[${file.lines.length - n} of this file's ${file.lines.length} lines not shown.]\n`
      const tail = note + cut(count, remaining + file.bytes.length - raw)
      if (prefixBytes + length(out + file.heading + file.open + file.close + tail) <= max) {
        kept = n
        best = tail
      }
    }
    out += kept
      ? file.heading + file.open + file.lines.slice(0, kept).join('\n') + '\n' + file.close + best
      : cut(count + 1, remaining + file.bytes.length)
    break
  }
  if (length(out) > max) throw new DossierError('Dashboard text exceeds cap')
  const dossier = Buffer.from(canonicalJson({ schema: DOSSIER_SCHEMA, cover: 0, images, text: out.replace(/\n+$/, '\n') }))
  if (dossier.length > DOSSIER_MAX_BYTES) throw new DossierError('Dossier exceeds wire size limit')
  return dossier
}
