import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { validatePackedManifest, validateTarballEntries } from '../scripts/check-pack.mjs'
import { scanTarget, scanText } from '../scripts/scan-artifacts.mjs'

test('packed bundle manifest accepts exactly the two concrete internal dependencies', () => {
  const findings = validatePackedManifest({
    name: '@yc-ai/dsh-balance',
    version: '0.1.0-rc.5',
    dependencies: {
      '@yc-ai/dsh-llm-balance': '^0.1.0-rc.5',
      '@yc-ai/dsh-client-ui-balance': '^0.1.0-rc.5',
    },
  })
  assert.deepEqual(findings, [])
})

test('packed bundle manifest rejects workspace protocols and extra dependencies', () => {
  const findings = validatePackedManifest({
    name: '@yc-ai/dsh-balance',
    version: '0.1.0-rc.5',
    dependencies: {
      '@yc-ai/dsh-llm-balance': 'workspace:^',
      '@yc-ai/dsh-client-ui-balance': '^0.1.0-rc.5',
      leftpad: '1.0.0',
    },
  })
  assert.equal(findings.length, 2)
})

test('tarball entry validation rejects source maps and local residue', () => {
  assert.deepEqual(validateTarballEntries([
    'package/package.json',
    'package/lib/index.js',
    'package/lib/client.js.map',
    'package/node_modules/example/index.js',
  ]), [
    'forbidden tarball entry: package/lib/client.js.map',
    'forbidden tarball entry: package/node_modules/example/index.js',
  ])
})

test('artifact scanner reports types without returning matched secret text', () => {
  const fakeToken = ['ghp', 'abcdefghijklmnopqrstuvwxyz0123456789'].join('_')
  const fakePath = ['/', 'Users', 'example', 'private', 'project'].join('/')
  const findings = scanText('fixture.js', [
    `const token = "${fakeToken}"`,
    `const home = "${fakePath}"`,
  ].join('\n'))
  assert.deepEqual(findings.map(finding => finding.type), ['github-token', 'personal-path'])
  assert.equal(JSON.stringify(findings).includes(fakeToken), false)
})

test('artifact scanner ignores normal environment-variable reads', () => {
  assert.deepEqual(scanText('fixture.js', 'const apiKey = process.env.DEEPSEEK_API_KEY'), [])
})

test('tarball scanning finishes before its temporary extraction is removed', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-balance-scan-test-'))
  try {
    const packageDirectory = join(directory, 'package')
    const tarball = join(directory, 'fixture.tgz')
    await mkdir(packageDirectory)
    await writeFile(join(packageDirectory, 'index.js'), 'export const clean = true\n')
    const packed = spawnSync('tar', ['-czf', tarball, '-C', directory, 'package'], { encoding: 'utf8' })
    assert.equal(packed.status, 0, packed.stderr)
    assert.deepEqual(await scanTarget(tarball), [])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
