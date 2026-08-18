import { mkdir, mkdtemp, readdir, rm, stat, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const VERSION = '0.1.0-rc.5'
const PACKAGES = [
  ['packages/llm/llm-balance', '@yc-ai/dsh-llm-balance'],
  ['packages/client/ui-balance', '@yc-ai/dsh-client-ui-balance'],
  ['packages/bundle/balance', '@yc-ai/dsh-balance'],
]
const BUNDLE_DEPENDENCIES = new Set([
  '@yc-ai/dsh-client-ui-balance',
  '@yc-ai/dsh-llm-balance',
])

/** Validate publication-time dependency rewriting and bundle composition. */
export function validatePackedManifest(manifest) {
  const findings = []
  for (const section of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, range] of Object.entries(manifest[section] ?? {})) {
      if (String(range).startsWith('workspace:')) findings.push(`${section}.${name} retains workspace protocol`)
    }
  }
  if (manifest.name === '@yc-ai/dsh-balance') {
    const names = Object.keys(manifest.dependencies ?? {})
    const missingOrExtra = names.length !== BUNDLE_DEPENDENCIES.size
      || names.some(name => !BUNDLE_DEPENDENCIES.has(name))
    if (missingOrExtra) findings.push('bundle runtime dependencies are not exactly the two balance implementations')
  }
  return findings
}

/** Reject files that must never ship in npm artifacts. */
export function validateTarballEntries(entries) {
  const forbidden = [
    /(^|\/)node_modules\//,
    /\.map$/,
    /(^|\/)\.env(?:\.|$)/,
    /(^|\/)(?:coverage|\.vitest|\.cache|tmp|temp)(?:\/|$)/i,
    /\.(?:log|tmp|swp|tsbuildinfo)$/i,
  ]
  return entries
    .filter(entry => forbidden.some(pattern => pattern.test(entry)))
    .map(entry => `forbidden tarball entry: ${entry}`)
}

async function main() {
  const outputArgument = process.argv.indexOf('--output')
  const ownedTemporary = outputArgument < 0
  const output = ownedTemporary
    ? await mkdtemp(join(tmpdir(), 'dsh-balance-pack-'))
    : resolve(process.argv[outputArgument + 1] ?? '')
  if (!output) throw new Error('--output requires a directory')
  if (!ownedTemporary && process.argv.includes('--clean')) await cleanPackOutput(output)

  try {
    const results = []
    for (const [directory, expectedName] of PACKAGES) {
      const before = new Set(await existingTarballs(output))
      run('pnpm', ['pack', '--pack-destination', output], join(ROOT, directory))
      const after = await existingTarballs(output)
      const tarball = after.find(file => !before.has(file))
      if (!tarball) throw new Error(`pnpm pack did not create a tarball for ${expectedName}`)
      const fullPath = join(output, tarball)
      const entries = commandOutput('tar', ['-tzf', fullPath]).trim().split('\n').filter(Boolean)
      const manifest = JSON.parse(commandOutput('tar', ['-xOzf', fullPath, 'package/package.json']))
      const findings = [
        ...validateTarballEntries(entries),
        ...validatePackedManifest(manifest),
      ]
      if (manifest.name !== expectedName) findings.push(`unexpected package name: ${manifest.name}`)
      if (manifest.version !== VERSION) findings.push(`unexpected version: ${manifest.version}`)
      for (const target of exportTargets(manifest.exports)) {
        const entry = `package/${target.replace(/^\.\//, '')}`
        if (!entries.includes(entry)) findings.push(`export target missing from tarball: ${target}`)
      }
      if (findings.length > 0) throw new Error(`${expectedName}:\n${findings.join('\n')}`)
      const metadata = await stat(fullPath)
      results.push({ package: expectedName, tarball: basename(fullPath), bytes: metadata.size, files: entries.length })
    }
    process.stdout.write(`${JSON.stringify({ status: 'PASS', output, packages: results }, null, 2)}\n`)
  } finally {
    if (ownedTemporary) await rm(output, { recursive: true, force: true })
  }
}

async function cleanPackOutput(directory) {
  await mkdir(directory, { recursive: true })
  const entries = await readdir(directory, { withFileTypes: true })
  const unexpected = entries.filter(entry => !entry.isFile() || !entry.name.endsWith('.tgz'))
  if (unexpected.length > 0) {
    throw new Error(`refusing to clean pack output with non-tarball entries: ${unexpected.map(entry => entry.name).join(', ')}`)
  }
  await Promise.all(entries.map(entry => unlink(join(directory, entry.name))))
}

function exportTargets(exportsValue) {
  const targets = []
  const visit = value => {
    if (typeof value === 'string') {
      targets.push(value)
      return
    }
    if (value && typeof value === 'object') for (const child of Object.values(value)) visit(child)
  }
  visit(exportsValue)
  return targets
}

async function existingTarballs(directory) {
  try {
    return (await readdir(directory)).filter(file => file.endsWith('.tgz'))
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new Error(`pack output directory does not exist: ${directory}`)
    throw error
  }
}

function run(command, args, cwd = ROOT) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}): ${result.stderr || result.stdout}`)
}

function commandOutput(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}): ${result.stderr}`)
  return result.stdout
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
