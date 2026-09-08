/**
 * Real-composition guard for the balance surface: llm-balance boots from a
 * test-only cordis.yml through the actual Loader + Include path against
 * deterministic local balance endpoints, and both the `ctx.balance` service
 * and the `/balance` human command answer from the composed tree. A settings
 * provider is composed so the `llm-balance` settings section is live: an
 * external baseURL edit reaches the very next fetch without a restart.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { createScope } from '@deepseek-ai/dsh-scope'
import type { Agent } from '@deepseek-ai/dsh-agent'
import FileSettingsProvider from '@deepseek-ai/dsh-settings-file'
import { settingsNamespace } from '@deepseek-ai/dsh-settings'
import * as BalancePlugin from '@yc-ai/dsh-llm-balance'

let root: string | undefined
let context: Context | undefined
const servers: Server[] = []

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => { resolve() }))))
  vi.unstubAllEnvs()
})

/** Deterministic balance endpoint on an ephemeral port; body per server. */
async function mockBalanceServer(totalBalance: string): Promise<string> {
  const server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({
      is_available: true,
      balance_infos: [{
        currency: 'CNY', total_balance: totalBalance,
        granted_balance: '10.00', topped_up_balance: '100.00',
      }],
    }))
  })
  servers.push(server)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return `http://127.0.0.1:${port}`
}

async function loadComposition(configBaseURL: string): Promise<Context> {
  root = await mkdtemp(join(tmpdir(), 'dsh-llm-balance-composition-'))
  vi.stubEnv('DSH_HOME', root)
  const settingsPath = join(root, 'settings.yaml')
  await writeFile(settingsPath, '# personal settings\n')
  const configPath = join(root, 'cordis.yml')
  await writeFile(configPath, [
    '- id: session',
    "  name: 'test-session-store'",
    '- id: commands',
    "  name: 'test-command-runtime'",
    '- id: settings',
    "  name: '@deepseek-ai/dsh-settings-file'",
    '  config:',
    `    path: ${JSON.stringify(settingsPath)}`,
    '    debounceMs: 10',
    '- id: llm-balance',
    "  name: '@yc-ai/dsh-llm-balance'",
    '  config:',
    `    baseURL: ${JSON.stringify(configBaseURL)}`,
    '',
  ].join('\n'))

  const current = new Context()
  context = current
  current.baseUrl = pathToFileURL(root).href + '/'
  await current.plugin(Loader)
  current.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['test-session-store', SessionStore],
    ['test-command-runtime', CommandRuntime],
    ['@deepseek-ai/dsh-settings-file', FileSettingsProvider],
    ['@yc-ai/dsh-llm-balance', BalancePlugin],
  ])
  current.loader.internal = {
    version: 'v2',
    async import(specifier: string) {
      if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
      return modules.get(specifier)
    },
  } as unknown as NonNullable<typeof current.loader.internal>
  await current.loader.create({
    name: 'cordis:include',
    config: { path: pathToFileURL(configPath).href },
  })
  await current.loader.await()
  return current
}

async function mintAgent(c: Context): Promise<Agent> {
  const session = c.sessions.create(SessionId('balance-command'))
  const agent = { id: session.id, session } as Agent
  await c.plugin(Object.assign((inner: Context) => { createScope(inner, agent) }, { inject: ['commands'] }))
  return agent
}

describe('llm-balance real composition', () => {
  it('serves ctx.balance.fetch from a Loader-booted composition', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    const c = await loadComposition(await mockBalanceServer('110.00'))
    const snapshot = await c.balance.fetch()
    expect(snapshot.isAvailable).toBe(true)
    expect(snapshot.currencies[0]?.totalBalance).toBe('110.00')
  })

  it('dispatches /balance through the command registry', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    const c = await loadComposition(await mockBalanceServer('110.00'))
    const agent = await mintAgent(c)
    const execution = await c.commands.execute(agent, '/balance', new AbortController().signal)
    expect(execution?.result).toMatchObject({
      kind: 'success',
      text: /DeepSeek balance available: CNY 110\.00 \(granted 10\.00, topped up 100\.00\)/,
    })
  })

  it('routes the next fetch to a settings-section baseURL override without a restart', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    const first = await mockBalanceServer('110.00')
    const second = await mockBalanceServer('220.00')
    const c = await loadComposition(first)
    expect((await c.balance.fetch()).currencies[0]?.totalBalance).toBe('110.00')
    await c.settings.update(settingsNamespace('llm-balance'), { baseURL: second })
    expect((await c.balance.fetch()).currencies[0]?.totalBalance).toBe('220.00')
  })

  it('returns the failure text when /balance cannot fetch', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', '')
    const c = await loadComposition(await mockBalanceServer('110.00'))
    const agent = await mintAgent(c)
    const execution = await c.commands.execute(agent, '/balance', new AbortController().signal)
    expect(execution?.result.kind).toBe('error')
    expect(execution?.result.text).toContain('no API key')
  })
})
