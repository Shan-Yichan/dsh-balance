import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const CLIENT_PACKAGE = '@yc-ai/dsh-client-ui-balance'
const EXPECTED_PACKAGES = [
  '@yc-ai/dsh-llm-balance',
  CLIENT_PACKAGE,
  '@yc-ai/dsh-balance',
]
const REGISTRY = 'https://registry.npmjs.org/'
const STARTUP_TIMEOUT_MS = 30_000

/** Return whether a Node version satisfies the DSH runtime engine floor. */
export function isSupportedNodeVersion(version) {
  const match = /^v?(\d+)\.(\d+)\./.exec(version)
  if (!match) return false
  const major = Number(match[1])
  const minor = Number(match[2])
  return major === 22 ? minor >= 19 : major >= 24
}

/** Extract the listening URL emitted by the DSH web launcher. */
export function extractServerUrl(output) {
  return /dsh web:\s+(http:\/\/[^\s]+)/.exec(output)?.[1]
}

/** Extract the balance client entry URL from the web boot document. */
export function extractBalanceClientUrl(html) {
  const marker = `"id":"${CLIENT_PACKAGE}"`
  const offset = html.indexOf(marker)
  if (offset < 0) return undefined
  return /"url":"([^"]+)"/.exec(html.slice(offset, offset + 2_000))?.[1]
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!isSupportedNodeVersion(process.version)) {
    throw new Error(`unsupported Node runtime ${process.version}; use ^22.19.0 or >=24.0.0`)
  }
  await stat(join(options.dshRoot, 'package.json'))
  for (const spec of options.packages) {
    if (spec.endsWith('.tgz')) await stat(resolve(spec))
  }

  const home = await mkdtemp(join(tmpdir(), 'dsh-balance-runtime-'))
  try {
    const baseline = await probeBoot(options, home, false)
    await installPackages(options, home)
    const versions = await installedVersions(home)
    for (const [name, version] of Object.entries(versions)) {
      if (version !== options.expectedVersion) {
        throw new Error(`${name}: expected ${options.expectedVersion}, received ${version}`)
      }
    }
    const candidate = await probeBoot(options, home, true)
    process.stdout.write(`${JSON.stringify({
      status: 'PASS',
      node: process.version,
      dshRoot: options.dshRoot,
      expectedVersion: options.expectedVersion,
      packages: versions,
      baseline,
      candidate,
    }, null, 2)}\n`)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

function parseArgs(args) {
  const options = {
    browserExecutable: undefined,
    dshRoot: undefined,
    expectedVersion: undefined,
    packages: [],
  }
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    const value = args[index + 1]
    if (argument === '--') {
      continue
    } else if (argument === '--browser-executable') {
      options.browserExecutable = requiredValue(argument, value)
      index += 1
    } else if (argument === '--dsh-root') {
      options.dshRoot = resolve(requiredValue(argument, value))
      index += 1
    } else if (argument === '--expected-version') {
      options.expectedVersion = requiredValue(argument, value)
      index += 1
    } else if (argument === '--package') {
      options.packages.push(requiredValue(argument, value))
      index += 1
    } else {
      throw new Error(`unknown argument: ${argument}`)
    }
  }
  if (!options.dshRoot) throw new Error('--dsh-root is required')
  if (!options.expectedVersion) throw new Error('--expected-version is required')
  if (options.packages.length === 0) throw new Error('at least one --package is required')
  return options
}

function requiredValue(flag, value) {
  if (!value || value.startsWith('--')) throw new Error(`${flag} requires a value`)
  return value
}

async function installPackages(options, home) {
  await configureLocalTarballOverrides(options, home)
  for (const packageSpec of options.packages) {
    const spec = packageSpec.endsWith('.tgz') ? resolve(packageSpec) : packageSpec
    const result = spawnSync('pnpm', [
      '--dir', options.dshRoot,
      'dsh', 'plugin', '--profile', 'web', 'add', spec,
      `--registry=${REGISTRY}`,
    ], {
      encoding: 'utf8',
      env: { ...process.env, DSH_HOME: home },
      maxBuffer: 10 * 1024 * 1024,
      timeout: 120_000,
    })
    if (result.status !== 0) {
      throw new Error([
        `DSH plugin install failed for ${spec} (${result.status})`,
        'stdout:',
        result.stdout,
        'stderr:',
        result.stderr,
      ].join('\n'))
    }
  }
}

async function configureLocalTarballOverrides(options, home) {
  const tarballs = options.packages.filter(spec => spec.endsWith('.tgz')).map(spec => resolve(spec))
  if (tarballs.length === 0) return
  const overrides = {}
  for (const tarball of tarballs) {
    const result = spawnSync('tar', ['-xOzf', tarball, 'package/package.json'], { encoding: 'utf8' })
    if (result.status !== 0) throw new Error(`cannot read packed manifest from ${tarball}: ${result.stderr}`)
    const manifest = JSON.parse(result.stdout)
    overrides[manifest.name] = `file:${tarball}`
  }
  const workspacePath = join(home, 'profiles', 'web', 'pnpm-workspace.yaml')
  const workspace = await readFile(workspacePath, 'utf8')
  if (/^overrides:/m.test(workspace)) {
    throw new Error(`temporary profile already defines overrides: ${workspacePath}`)
  }
  const overrideLines = Object.entries(overrides)
    .map(([name, spec]) => `  ${JSON.stringify(name)}: ${JSON.stringify(spec)}`)
    .join('\n')
  await writeFile(workspacePath, `${workspace.trimEnd()}\n\noverrides:\n${overrideLines}\n`)
}

async function installedVersions(home) {
  const profile = join(home, 'profiles', 'web', 'node_modules')
  return Object.fromEntries(await Promise.all(EXPECTED_PACKAGES.map(async name => {
    const manifest = JSON.parse(await readFile(join(profile, ...name.split('/'), 'package.json'), 'utf8'))
    return [name, manifest.version]
  })))
}

async function probeBoot(options, home, expectBalanceClient) {
  const server = await startServer(options.dshRoot, home)
  try {
    const response = await fetch(server.url, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`DSH root returned HTTP ${response.status}`)
    const html = await response.text()
    const result = { url: server.url, status: response.status }
    if (!expectBalanceClient) {
      if (extractBalanceClientUrl(html)) throw new Error('baseline unexpectedly contains the balance client')
      return result
    }

    const clientPath = extractBalanceClientUrl(html)
    if (!clientPath) throw new Error('candidate boot document does not contain the balance client')
    const clientResponse = await fetch(new URL(clientPath, server.url), {
      signal: AbortSignal.timeout(10_000),
    })
    if (!clientResponse.ok) throw new Error(`balance client returned HTTP ${clientResponse.status}`)
    result.balanceClientStatus = clientResponse.status

    if (options.browserExecutable) {
      result.browser = await probeBrowser(options, server.url)
    }
    return result
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\nDSH output:\n${server.output()}`)
  } finally {
    await stopServer(server.child)
  }
}

async function startServer(dshRoot, home) {
  const child = spawn('pnpm', [
    '--dir', dshRoot,
    'dsh', 'web', '--host', '127.0.0.1', '--port', '0',
  ], {
    env: { ...process.env, DSH_HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  const append = chunk => {
    output += chunk.toString()
    if (output.length > 128_000) output = output.slice(-128_000)
  }
  child.stdout.on('data', append)
  child.stderr.on('data', append)

  const url = await new Promise((resolveReady, rejectReady) => {
    let settled = false
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      callback(value)
    }
    const inspect = () => {
      const url = extractServerUrl(output)
      if (url) finish(resolveReady, url)
    }
    child.stdout.on('data', inspect)
    child.stderr.on('data', inspect)
    child.once('exit', (code, signal) => {
      finish(rejectReady, new Error(`DSH exited before listening (code=${code}, signal=${signal}):\n${output}`))
    })
    const timeout = setTimeout(() => {
      finish(rejectReady, new Error(`DSH did not listen within ${STARTUP_TIMEOUT_MS}ms:\n${output}`))
    }, STARTUP_TIMEOUT_MS)
  }).catch(async error => {
    await stopServer(child)
    throw error
  })
  return { child, url, output: () => output }
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGINT')
  const exited = await Promise.race([
    once(child, 'exit').then(() => true),
    new Promise(resolveTimeout => setTimeout(() => resolveTimeout(false), 5_000)),
  ])
  if (!exited) {
    child.kill('SIGKILL')
    await once(child, 'exit')
  }
}

async function probeBrowser(options, url) {
  const playwright = join(options.dshRoot, 'apps', 'web', 'node_modules', 'playwright', 'index.mjs')
  const { chromium } = await import(pathToFileURL(playwright).href)
  const browser = await chromium.launch({
    executablePath: resolve(options.browserExecutable),
    headless: true,
  })
  const failures = []
  const balanceResponses = []
  try {
    const page = await browser.newPage()
    page.on('pageerror', error => failures.push(`pageerror: ${error.message}`))
    page.on('console', message => {
      if (message.type() === 'error') failures.push(`console: ${message.text()}`)
    })
    page.on('requestfailed', request => {
      failures.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`)
    })
    page.on('response', response => {
      if (response.url().includes(CLIENT_PACKAGE)) balanceResponses.push(response.status())
    })
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15_000 })
    await page.waitForTimeout(2_000)
    if (!response?.ok()) failures.push(`document: HTTP ${response?.status() ?? 'unknown'}`)
    if (balanceResponses.length === 0) failures.push('browser did not request the balance client')
    if (balanceResponses.some(status => status !== 200)) {
      failures.push(`balance client statuses: ${balanceResponses.join(', ')}`)
    }
    if (failures.length > 0) throw new Error(failures.join('\n'))
    return {
      title: await page.title(),
      balanceClientStatuses: balanceResponses,
      failures: 0,
    }
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
