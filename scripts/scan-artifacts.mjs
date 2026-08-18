import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const RULES = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['github-token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/],
  ['npm-token', /\bnpm_[A-Za-z0-9]{20,}\b/],
  ['jwt-token', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/i],
  ['api-key', /\bsk-[A-Za-z0-9_-]{12,}\b/],
  ['source-repository-path', /\/Users\/[^/\s"']+\/ai_tools\/deepseek-harness(?:\/[^\s"']*)?/],
  ['personal-path', /\/(?:Users|home)\/[^/\s"']+(?:\/[^\s"']*)?/],
  ['private-path', /\/private\/(?:var|tmp|home)(?:\/[^\s"']*)?/],
]
const TEXT_EXTENSIONS = new Set([
  '', '.css', '.d.ts', '.js', '.json', '.md', '.mjs', '.ts', '.tsx', '.txt', '.yaml', '.yml',
])
const SKIP_DIRECTORIES = new Set(['.git', 'node_modules', 'coverage', '.vitest', '.cache'])

/** Return redacted finding metadata; matched values are never retained. */
export function scanText(file, text) {
  const findings = []
  const lines = text.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line === undefined) continue
    let hasSpecificSecretFinding = false
    for (const [type, pattern] of RULES) {
      if (pattern.test(line)) {
        findings.push({ file, line: index + 1, type })
        if (type.endsWith('token') || type === 'api-key' || type === 'private-key') {
          hasSpecificSecretFinding = true
        }
      }
    }
    const assignment = /\b(?:api_?key|token|secret|password|private_?key)\b\s*[:=]\s*['"]([^'"]+)['"]/i.exec(line)
    if (assignment && !hasSpecificSecretFinding && !isSafeConfigurationValue(assignment[1])) {
      findings.push({ file, line: index + 1, type: 'hardcoded-secret-like-value' })
    }
  }
  return findings
}

async function main() {
  const targets = process.argv.slice(2)
  if (targets.length === 0) throw new Error('usage: scan-artifacts.mjs <path> [...]')
  const findings = []
  for (const target of targets) findings.push(...await scanTarget(resolve(target)))
  if (findings.length > 0) {
    process.stderr.write(`${JSON.stringify({ status: 'FAIL', findings }, null, 2)}\n`)
    process.exitCode = 1
    return
  }
  process.stdout.write(`${JSON.stringify({ status: 'PASS', scanned: targets.length, findings: 0 })}\n`)
}

export async function scanTarget(target) {
  if (target.endsWith('.tgz')) return scanTarball(target)
  return scanPath(target, target)
}

async function scanTarball(tarball) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-balance-scan-'))
  try {
    const result = spawnSync('tar', ['-xzf', tarball, '-C', directory], { encoding: 'utf8' })
    if (result.status !== 0) throw new Error(`cannot extract ${tarball}: ${result.stderr}`)
    return await scanPath(directory, directory)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function scanPath(path, root) {
  const entries = await readdir(path, { withFileTypes: true })
  const findings = []
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory() && SKIP_DIRECTORIES.has(entry.name)) continue
    const fullPath = join(path, entry.name)
    if (entry.isDirectory()) {
      findings.push(...await scanPath(fullPath, root))
      continue
    }
    if (!entry.isFile() || !TEXT_EXTENSIONS.has(extname(entry.name))) continue
    const file = relative(root, fullPath) || entry.name
    if (file === 'scripts/scan-artifacts.mjs') continue
    findings.push(...scanText(file, await readFile(fullPath, 'utf8')))
  }
  return findings
}

function isSafeConfigurationValue(value) {
  return /^\$\{[^}]+\}$/.test(value)
    || /^\$?\{?[A-Z][A-Z0-9_]*\}?$/.test(value)
    || /^(?:example|placeholder|redacted|test|dummy|none|undefined)$/i.test(value)
    || value.includes('process.env')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
