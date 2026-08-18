import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { validatePackedManifest, validateTarballEntries } from '../scripts/check-pack.mjs'
import {
  extractBalanceClientUrl,
  extractServerUrl,
  isSupportedNodeVersion,
} from '../scripts/check-runtime-boot.mjs'
import { scanTarget, scanText } from '../scripts/scan-artifacts.mjs'

test('runtime boot gate rejects Node 23 and accepts supported DSH engines', () => {
  assert.equal(isSupportedNodeVersion('v22.19.0'), true)
  assert.equal(isSupportedNodeVersion('v23.6.0'), false)
  assert.equal(isSupportedNodeVersion('v24.0.0'), true)
})

test('runtime boot gate extracts the listening URL', () => {
  assert.equal(
    extractServerUrl('dsh web: http://127.0.0.1:54321\n'),
    'http://127.0.0.1:54321',
  )
})

test('runtime boot gate extracts only the balance client entry', () => {
  const html = [
    '<script>window.__DSH_BOOT__ = {"entries":[',
    '{"id":"other","url":"/plugins/other/client.js"},',
    '{"id":"@yc-ai/dsh-client-ui-balance","url":"/plugins/@yc-ai/dsh-client-ui-balance/client.js?rev=abc"}',
    ']}</script>',
  ].join('')
  assert.equal(
    extractBalanceClientUrl(html),
    '/plugins/@yc-ai/dsh-client-ui-balance/client.js?rev=abc',
  )
  assert.equal(extractBalanceClientUrl('<html></html>'), undefined)
})

test('packed bundle manifest accepts exactly the two concrete internal dependencies', () => {
  const findings = validatePackedManifest({
    name: '@yc-ai/dsh-balance',
    version: '0.1.0-rc.6',
    dependencies: {
      '@yc-ai/dsh-llm-balance': '^0.1.0-rc.6',
      '@yc-ai/dsh-client-ui-balance': '^0.1.0-rc.6',
    },
  })
  assert.deepEqual(findings, [])
})

test('packed bundle manifest rejects workspace protocols and extra dependencies', () => {
  const findings = validatePackedManifest({
    name: '@yc-ai/dsh-balance',
    version: '0.1.0-rc.6',
    dependencies: {
      '@yc-ai/dsh-llm-balance': 'workspace:^',
      '@yc-ai/dsh-client-ui-balance': '^0.1.0-rc.6',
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
