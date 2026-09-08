import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { LlmError } from '@deepseek-ai/dsh-llm'
import * as BalancePlugin from '@yc-ai/dsh-llm-balance'
import { formatBalance, parseBalanceResponse, resolveBalanceOptions } from '@yc-ai/dsh-llm-balance'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('resolveBalanceOptions', () => {
  it('prefers config, then the provider section, then env, then the public API', () => {
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://env.example')
    expect(resolveBalanceOptions({ baseURL: 'http://config.example' }, { get: () => undefined } as never, undefined))
      .toEqual({ apiKeyEnv: 'DEEPSEEK_API_KEY', baseURL: 'http://config.example' })
    expect(resolveBalanceOptions({}, { get: () => undefined } as never, { baseURL: 'http://section.example' }))
      .toEqual({ apiKeyEnv: 'DEEPSEEK_API_KEY', baseURL: 'http://section.example' })
  })

  it('defaults the key ref to the provider section value, then DEEPSEEK_API_KEY', () => {
    expect(resolveBalanceOptions({}, { get: () => undefined } as never, { apiKeyEnv: 'PROVIDER_KEY' }))
      .toEqual({ apiKeyEnv: 'PROVIDER_KEY', baseURL: 'https://api.deepseek.com' })
  })

  it('rejects an empty resolved baseURL', () => {
    vi.stubEnv('DEEPSEEK_BASE_URL', '')
    expect(() => resolveBalanceOptions({}, { get: () => ({ value: '' }) } as never, undefined)).toThrow(
      /baseURL resolved empty/,
    )
  })
})

describe('parseBalanceResponse', () => {
  it('normalizes the documented wire format', () => {
    expect(parseBalanceResponse({
      is_available: true,
      balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
    })).toEqual({
      isAvailable: true,
      currencies: [{ currency: 'CNY', totalBalance: '110.00', grantedBalance: '10.00', toppedUpBalance: '100.00' }],
    })
  })

  it('rejects a response that does not match the documented wire format', () => {
    expect(() => parseBalanceResponse({ is_available: 'yes' })).toThrow(LlmError)
  })
})

describe('formatBalance', () => {
  it('renders availability and every currency row', () => {
    expect(formatBalance({
      isAvailable: true,
      currencies: [{ currency: 'CNY', totalBalance: '110.00', grantedBalance: '10.00', toppedUpBalance: '100.00' }],
      providerName: 'DeepSeek',
    })).toBe('DeepSeek balance available: CNY 110.00 (granted 10.00, topped up 100.00)')
  })

  it('renders unavailability with an empty currency list', () => {
    expect(formatBalance({ isAvailable: false, currencies: [], providerName: 'DeepSeek' }))
      .toBe('DeepSeek balance unavailable; no currency rows')
  })
})

describe('BalanceService.fetch', () => {
  async function mounted(): Promise<Context> {
    const ctx = new Context()
    await ctx.plugin(BalancePlugin, {})
    return ctx
  }

  it('calls GET {baseURL}/user/balance with the resolved key and normalizes the body', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const url = _url instanceof URL ? _url.href : typeof _url === 'string' ? _url : _url.url
      expect(url).toBe('http://mock.example/user/balance')
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer test-key')
      return new Response(JSON.stringify({
        is_available: true,
        balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = await mounted()
    const snapshot = await ctx.balance.fetch()
    expect(snapshot.isAvailable).toBe(true)
    expect(snapshot.currencies[0]?.totalBalance).toBe('110.00')
  })

  it('maps a 401 to the AUTH code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 })))
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = await mounted()
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'AUTH' })
  })

  it('maps a 500 with a malformed error body to SERVER', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json', { status: 500 })))
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = await mounted()
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'SERVER' })
  })

  it('maps an unclassified status to HTTP_<status>', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 418 })))
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = await mounted()
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'HTTP_418' })
  })

  it('maps a 429 to the RATE_LIMIT code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 429 })))
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = await mounted()
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'RATE_LIMIT' })
  })

  it('resolves the key through the credentials seam when one is composed', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer stored-key')
      return new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
    }))
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => ({ value: 'stored-key', source: 'file' }) } as never)
    await ctx.plugin(BalancePlugin, {})
    const snapshot = await ctx.balance.fetch()
    expect(snapshot.isAvailable).toBe(true)
  })

  it('throws MISSING_CREDENTIAL when the credentials seam resolves nothing', async () => {
    vi.stubGlobal('fetch', vi.fn())
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = new Context()
    ctx.provide('credentials', { resolve: async () => undefined } as never)
    await ctx.plugin(BalancePlugin, {})
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'MISSING_CREDENTIAL' })
  })

  it('maps a throwing fetch to the TRANSPORT code, unless the caller aborted', async () => {
    vi.stubEnv('DEEPSEEK_API_KEY', 'test-key')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const transport = new TypeError('fetch failed')
    vi.stubGlobal('fetch', vi.fn(async () => { throw transport }))
    const ctx = await mounted()
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'TRANSPORT', cause: transport })
    // An aborted caller keeps the original error: cancellation is not a transport fault.
    const aborted = new AbortController()
    aborted.abort()
    await expect(ctx.balance.fetch(undefined, aborted.signal)).rejects.toBe(transport)
  })

  it('throws MISSING_CREDENTIAL when no key resolves', async () => {
    vi.stubGlobal('fetch', vi.fn())
    vi.stubEnv('DEEPSEEK_API_KEY', '')
    vi.stubEnv('DEEPSEEK_BASE_URL', 'http://mock.example')
    const ctx = await mounted()
    await expect(ctx.balance.fetch()).rejects.toMatchObject({ code: 'MISSING_CREDENTIAL' })
  })
})
