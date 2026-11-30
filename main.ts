import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boardIssue, buildRadar, parseSnapshot } from './lib/model.ts'
import { buildDossier } from './vendor/makefun-board.ts'

const root = fileURLToPath(new URL('.', import.meta.url))
const args = process.argv.slice(2)

function option(name: string, fallback: string) {
  const index = args.indexOf(name)
  if (index < 0) return args.find(arg => arg.startsWith(name + '='))?.slice(name.length + 1) ?? fallback
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}`)
  return value
}

function dashboardSize(path: string): number {
  return readdirSync(path, { withFileTypes: true }).reduce((sum, entry) => {
    const child = join(path, entry.name)
    if (entry.isDirectory()) return sum + dashboardSize(child)
    if (!entry.isFile()) throw new Error(`Unexpected dashboard member ${entry.name}`)
    const contents = readFileSync(child)
    if (/https?:\/\//i.test(contents.toString())) throw new Error(`Network address in ${entry.name}`)
    return sum + contents.length
  }, 0)
}

function run() {
  const input = resolve(option('--input', '/input/snapshot.json'))
  const output = resolve(option('--output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output'))
  const snapshot = parseSnapshot(readFileSync(statSync(input).isDirectory() ? join(input, 'snapshot.json') : input, 'utf8'))
  const radar = buildRadar(snapshot)
  const issue = boardIssue(radar.board, snapshot)
  if (issue) throw new Error(issue)
  const dashboard = join(root, 'dashboard')
  const screenshots = join(root, 'screenshots')
  const bytes = dashboardSize(dashboard)
  if (bytes >= 60_000) throw new Error('Dashboard source exceeds 60,000 bytes')
  const preview = args.includes('--preview')
  if (!preview) {
    const names = readdirSync(screenshots).filter(name => !name.startsWith('.'))
    if (names.length < 3 || names.length > 4 || names.some(name => !name.endsWith('.png'))) {
      throw new Error('Expected three or four PNG screenshots')
    }
  }
  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'board.json'), JSON.stringify({ rows: radar.board }) + '\n')
  const data = JSON.stringify(radar).replace(/</g, '\\u003c')
  writeFileSync(join(output, 'data.js'), 'globalThis.TOKEN_RADAR = ' + data + ';\n')
  cpSync(dashboard, join(output, 'dashboard'), { recursive: true })
  if (!preview) {
    cpSync(screenshots, join(output, 'screenshots'), { recursive: true })
    const dossier = buildDossier(output, {
      text_max_bytes: 65_536,
      screenshots: { max: 4, max_bytes: 512 * 1024 },
      dashboard: { max_files: 400, max_bytes: 4 * 1024 * 1024 },
    })
    if (dossier.length > 1.5 * 1024 * 1024) throw new Error('Dossier exceeds 1.5 MiB')
    const staged = join(output, '.dossier.tmp')
    writeFileSync(staged, dossier)
    renameSync(staged, join(output, 'dossier.json'))
  }
  console.log(JSON.stringify({ asOf: radar.asOf, rows: radar.board.length, dashboardBytes: bytes, diagnostic: radar.diagnostic }, null, 2))
}

try {
  run()
} catch (error) {
  console.error('radar-4', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
