import { cpSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts'
import { buildDossier } from './vendor/makefun-board.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

function verifyDashboard(directory: string) {
  let bytes = 0
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) {
      bytes += verifyDashboard(file)
      continue
    }
    if (!entry.isFile()) throw new Error(`Dashboard asset must be a regular file: ${entry.name}`)
    const contents = readFileSync(file)
    if (/https?:\/\//i.test(contents.toString('utf8'))) throw new Error(`Dashboard asset contains a network URL: ${entry.name}`)
    bytes += contents.byteLength
  }
  return bytes
}

function option(name: string, fallback: string) {
  const key = '--' + name
  const args = process.argv.slice(2)
  const index = args.indexOf(key)
  if (index >= 0) {
    const value = args[index + 1]
    if (!value || value.startsWith('--')) throw new Error(`Supply a value for ${key}`)
    return value
  }
  return args.find(arg => arg.startsWith(key + '='))?.slice(key.length + 1) ?? fallback
}

function run() {
  const location = resolve(option('input', '/input'))
  const input = statSync(location).isDirectory() ? join(location, 'snapshot.json') : location
  const output = resolve(option('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output'))
  const snapshot = parseSnapshot(readFileSync(input, 'utf8'))
  const { board, radar } = buildRadar(snapshot)
  const issue = boardIssue(board, snapshot)
  if (issue) throw new Error(issue)

  const dashboard = join(root, 'dashboard')
  if (verifyDashboard(dashboard) >= 60_000) throw new Error('Dashboard source must stay below 60,000 bytes')
  const screenshots = join(root, 'screenshots')
  const capture = process.argv.includes('--preview')
  if (!capture) {
    const count = readdirSync(screenshots).filter(name => !name.startsWith('.')).length
    if (count < 3 || count > 4) throw new Error('Supply three or four screenshots, or use --preview to capture them')
  }

  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'board.json'), JSON.stringify({ rows: board }) + '\n')
  writeFileSync(join(output, 'data.js'), dataScript(radar))
  cpSync(dashboard, join(output, 'dashboard'), { recursive: true })

  if (!capture) {
    cpSync(screenshots, join(output, 'screenshots'), { recursive: true })
    const dossier = buildDossier(output, {
      text_max_bytes: 65_536,
      screenshots: { max: 4, max_bytes: 512 * 1024 },
      dashboard: { max_files: 400, max_bytes: 4 * 1024 * 1024 },
    })
    if (dossier.byteLength > 1.5 * 1024 * 1024) throw new Error('Dossier exceeds 1.5 MiB')
    const temporary = join(output, `.dossier-${process.pid}.tmp`)
    writeFileSync(temporary, dossier)
    renameSync(temporary, join(output, 'dossier.json'))
  }
  console.log(`radar-3 · ${snapshot.as_of} · ${radar.watchCount} watchlist + ${radar.earlyCount} early of ${radar.earlyPool} · ${radar.live.length} with token evidence`)
  console.log(output)
}

try {
  run()
} catch (error) {
  console.error('radar-3:', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
