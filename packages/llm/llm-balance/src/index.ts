/**
 * Multi-provider account balance surface for the harness: a `ctx.balance` service
 * that fetches balance from DeepSeek, Kimi (Moonshot), and other providers.
 * @module @yc-ai/dsh-llm-balance
 */

import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { assertUsableApiKey, LlmError } from '@deepseek-ai/dsh-llm'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { credentialRef, type CredentialRef } from '@deepseek-ai/dsh-credentials'
import { launchEnvironmentOf, type LaunchEnvironmentSnapshot } from '@deepseek-ai/dsh-launch-environment'
// Type-only: pulls the dsh-settings Context merge (`ctx.settings`).
import type {} from '@deepseek-ai/dsh-settings'
import { PUBLIC_BASE_URL } from '@deepseek-ai/dsh-llm-deepseek'
import type {} from '@deepseek-ai/dsh-commands'
import type { BalanceCurrencyView, BalanceSnapshot } from './types.ts'

export type { BalanceCurrencyView, BalanceSnapshot } from './types.ts'

export const name = 'llm-balance'

/** Own user-settings section namespace; the composition entry is the base. */
const NS = 'llm-balance' as const
/** The llm-deepseek provider section, read for endpoint/credential fallbacks. */
const deepseekSettingsNs = 'llm-deepseek' as const
/** Agent default-model section, read to detect the active provider route. */
const defaultModelSettingsNs = 'agent-default-model' as const
/** pi-ai provider catalog section, read to detect Kimi/Qwen routes. */
const piAiSettingsNs = 'llm-pi-ai' as const
const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY'
const BASE_URL_ENV = 'DEEPSEEK_BASE_URL'

/** Provider type for balance queries. */
export type BalanceProvider = 'deepseek' | 'kimi' | 'qwen' | null

/** Plugin config; every field is optional in yml. */
export interface Config {
  /** Credential reference resolved per request; falls back to the `llm-deepseek` section, then `DEEPSEEK_API_KEY`. */
  apiKeyEnv?: string
  /** Endpoint base; falls back to the `llm-deepseek` section, then `$DEEPSEEK_BASE_URL`, then the public API. */
  baseURL?: string
}

export const Config: z<Config> = z.object({
  apiKeyEnv: z.string().role('credential-ref'),
  baseURL: z.string(),
})

/** One fetch's resolved connection facts. */
export interface ResolvedBalanceOptions {
  /** Credential reference to resolve per request. */
  apiKeyEnv: CredentialRef
  /** Endpoint base to hit `{baseURL}/user/balance` against. */
  baseURL: string
}

/** Provider-specific configuration. */
interface ProviderConfig {
  name: string
  defaultBaseURL: string
  baseURLEnv: string
  apiKeyEnv: string
  balanceEndpoint: string
  parseResponse: (raw: unknown) => BalanceSnapshot
}

/** Provider configurations. */
const PROVIDERS: Record<string, ProviderConfig> = {
  deepseek: {
    name: 'DeepSeek',
    defaultBaseURL: 'https://api.deepseek.com',
    baseURLEnv: 'DEEPSEEK_BASE_URL',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    balanceEndpoint: '/user/balance',
    parseResponse: parseDeepSeekBalanceResponse,
  },
  kimi: {
    name: 'Kimi',
    defaultBaseURL: 'https://api.moonshot.cn',
    baseURLEnv: 'KIMI_BASE_URL',
    apiKeyEnv: 'KIMI_CODING_API_KEY',
    balanceEndpoint: '/v1/users/me/balance',
    parseResponse: parseKimiBalanceResponse,
  },
}

/**
 * Detect provider from settings configuration.
 * @param settings - DSH settings snapshot
 * @returns detected provider type
 */
function detectProvider(settings: unknown): BalanceProvider {
  const s = settings as {
    'agent-default-model'?: { provider?: string }
    'llm-pi-ai'?: { providers?: Record<string, unknown> }
  } | undefined

  const defaultProvider = s?.['agent-default-model']?.provider

  // Check for Kimi/Moonshot providers
  if (defaultProvider?.includes('moonshot') || defaultProvider?.includes('kimi') || defaultProvider === 'moonshotai-cn') {
    return 'kimi'
  }
  if (defaultProvider?.includes('qwen') || defaultProvider?.includes('dashscope')) {
    return 'qwen'
  }
  if (defaultProvider?.includes('deepseek')) {
    return 'deepseek'
  }

  // Check if kimi config exists in llm-pi-ai
  const providers = s?.['llm-pi-ai']?.providers
  if (providers) {
    if (providers['moonshotai-cn'] || providers['kimi']) {
      return 'kimi'
    }
    if (providers['qwen-dashscope'] || providers['qwen']) {
      return 'qwen'
    }
  }

  return 'deepseek' // Default fallback
}

/**
 * Get provider configuration.
 * @param provider - provider type
 * @returns provider config or null if unsupported
 */
function getProviderConfig(provider: BalanceProvider): ProviderConfig | null {
  if (provider === null) return null
  return PROVIDERS[provider] ?? null
}

/**
 * Resolve raw config to connection facts.
 */
export function resolveBalanceOptions(
  config: Config,
  environment: LaunchEnvironmentSnapshot,
  providerSection: unknown,
): ResolvedBalanceOptions {
  const provider = providerSection as { apiKeyEnv?: string; baseURL?: string } | undefined
  const apiKeyEnv = credentialRef(config.apiKeyEnv ?? provider?.apiKeyEnv ?? DEFAULT_API_KEY_ENV)
  const baseURL = config.baseURL ?? provider?.baseURL ?? environment.get(BASE_URL_ENV)?.value ?? PUBLIC_BASE_URL
  if (baseURL.length === 0) throw new Error('llm-balance: baseURL resolved empty')
  return { apiKeyEnv, baseURL }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Live account balance, resolved per call. */
    balance: BalanceService
  }
}

/**
 * The balance capability. Supports multiple providers (DeepSeek, Kimi, etc.)
 */
export class BalanceService extends TypertRemoteService {
  constructor(
    ctx: Context,
    private readonly options: () => ResolvedBalanceOptions,
  ) {
    super(ctx, 'balance')
  }

  /**
   * Fetch the current account balance for the specified or detected provider.
   * @param provider - optional provider override; auto-detected if not specified
   * @param signal - optional cancellation signal
   * @returns the normalized snapshot with provider info
   */
  @Remote
  async fetch(provider?: string, signal?: AbortSignal): Promise<BalanceSnapshot> {
    const targetProvider = (provider as BalanceProvider) ?? this.detectCurrentProvider()
    const abortSignal = signal

    // Return empty snapshot for unsupported providers (like Qwen)
    if (targetProvider === 'qwen') {
      return {
        isAvailable: false,
        currencies: [],
        provider: 'qwen',
        providerName: '千问 DashScope',
        unsupported: true,
      }
    }

    const config = getProviderConfig(targetProvider)
    if (!config) {
      return {
        isAvailable: false,
        currencies: [],
        provider: targetProvider ?? 'unknown',
        providerName: targetProvider ?? 'unknown',
        unsupported: true,
      }
    }

    // Resolve baseURL: config (from settings) takes priority for testing, then env, then default
    const resolvedOptions = this.options()
    const envBaseURL = launchEnvironmentOf(this.ctx).get(config.baseURLEnv)?.value
    // If config has a custom baseURL (not the default DeepSeek one), use it (for testing)
    const isCustomBaseURL = resolvedOptions.baseURL && resolvedOptions.baseURL !== PUBLIC_BASE_URL
    const baseURL = isCustomBaseURL ? resolvedOptions.baseURL : (envBaseURL ?? config.defaultBaseURL)
    const apiKey = await this.resolveApiKey(credentialRef(config.apiKeyEnv))
    const balanceUrl = `${baseURL}${config.balanceEndpoint}`

    let response: Response
    try {
      response = await fetch(balanceUrl, {
        method: 'GET',
        headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
        ...abortSignal === undefined ? {} : { signal: abortSignal },
      })
    } catch (error: unknown) {
      if (abortSignal?.aborted) throw error
      throw new LlmError(`${config.name} balance request failed`, 'TRANSPORT', { cause: error })
    }

    if (!response.ok) {
      let message = `${config.name} balance error (HTTP ${response.status})`
      try {
        const parsed = await response.json() as { error?: { message?: string } }
        if (parsed.error?.message !== undefined) message = parsed.error.message
      } catch {
        // Ignore parsing error
      }
      throw new LlmError(message, balanceHttpErrorCode(response.status), { status: response.status })
    }

    const snapshot = config.parseResponse(await response.json() as unknown)
    return {
      ...snapshot,
      provider: targetProvider ?? 'unknown',
      providerName: config.name,
    }
  }

  /**
   * Detect the current provider from settings.
   */
  private detectCurrentProvider(): BalanceProvider {
    const settings = this.ctx.get('settings')
    // Without the settings seam every provider is a fallback candidate.
    if (settings === undefined) return 'deepseek'
    const agentDefault = settings.get(defaultModelSettingsNs) as { provider?: string } | undefined
    const piAi = settings.get(piAiSettingsNs) as { providers?: Record<string, unknown> } | undefined
    return detectProvider({
      'agent-default-model': agentDefault,
      'llm-pi-ai': piAi,
    })
  }

  private async resolveApiKey(ref: CredentialRef): Promise<string> {
    const credentials = this.ctx.get('credentials')
    if (credentials !== undefined) {
      const hit = await credentials.resolve(ref)
      if (hit !== undefined) return assertUsableApiKey(hit.value, 'llm-balance', ref)
    } else {
      const ambient = launchEnvironmentOf(this.ctx).get(ref)
      if (ambient !== undefined && ambient.value.length > 0) {
        return assertUsableApiKey(ambient.value, 'llm-balance', ref)
      }
    }
    throw new LlmError(
      `llm-balance: no API key; store ${ref} through the credentials service, or export ${ref} in the launching environment`,
      'MISSING_CREDENTIAL',
    )
  }
}

const deepseekBalanceWireSchema = z.object({
  is_available: z.boolean(),
  balance_infos: z.array(z.object({
    currency: z.string(),
    total_balance: z.string(),
    granted_balance: z.string(),
    topped_up_balance: z.string(),
  })),
})

/**
 * Parse DeepSeek balance response (exported for backward compatibility).
 * @deprecated Use the provider-specific fetch method instead.
 */
export function parseBalanceResponse(raw: unknown): BalanceSnapshot {
  return parseDeepSeekBalanceResponse(raw)
}

/**
 * Parse DeepSeek balance response.
 */
function parseDeepSeekBalanceResponse(raw: unknown): BalanceSnapshot {
  let parsed: ReturnType<typeof deepseekBalanceWireSchema>
  try {
    parsed = deepseekBalanceWireSchema(raw as Parameters<typeof deepseekBalanceWireSchema>[0])
  } catch (error: unknown) {
    throw new LlmError(
      `DeepSeek balance response did not match expected format: ${error instanceof Error ? error.message : String(error)}`,
      'INVALID_RESPONSE',
      { cause: error },
    )
  }
  return {
    isAvailable: parsed.is_available,
    currencies: parsed.balance_infos.map((info): BalanceCurrencyView => ({
      currency: info.currency,
      totalBalance: info.total_balance,
      grantedBalance: info.granted_balance,
      toppedUpBalance: info.topped_up_balance,
    })),
  }
}

const kimiBalanceWireSchema = z.object({
  code: z.number(),
  status: z.boolean(),
  data: z.object({
    available_balance: z.number(),
    voucher_balance: z.number(),
    cash_balance: z.number(),
  }),
})

/**
 * Parse Kimi (Moonshot) balance response.
 */
function parseKimiBalanceResponse(raw: unknown): BalanceSnapshot {
  let parsed: ReturnType<typeof kimiBalanceWireSchema>
  try {
    parsed = kimiBalanceWireSchema(raw as Parameters<typeof kimiBalanceWireSchema>[0])
  } catch (error: unknown) {
    throw new LlmError(
      `Kimi balance response did not match expected format: ${error instanceof Error ? error.message : String(error)}`,
      'INVALID_RESPONSE',
      { cause: error },
    )
  }

  const data = parsed.data
  const totalBalance = data.available_balance.toFixed(2)
  const voucherBalance = data.voucher_balance.toFixed(2)
  const cashBalance = data.cash_balance.toFixed(2)

  return {
    isAvailable: parsed.status && data.available_balance > 0,
    currencies: [{
      currency: 'CNY',
      totalBalance: String(totalBalance),
      grantedBalance: String(voucherBalance),
      toppedUpBalance: String(cashBalance),
    }],
  }
}

/**
 * Map a balance-endpoint HTTP status to a stable LlmError code.
 */
function balanceHttpErrorCode(status: number): string {
  if (status === 401 || status === 403) return 'AUTH'
  if (status === 429) return 'RATE_LIMIT'
  if (status >= 500) return 'SERVER'
  return `HTTP_${status}`
}

/**
 * Render a snapshot as the `/balance` command result text.
 */
export function formatBalance(snapshot: BalanceSnapshot): string {
  if (snapshot.unsupported) {
    return `${snapshot.providerName} 不支持通过 API 查询余额，请登录控制台查看`
  }
  const state = snapshot.isAvailable ? 'available' : 'unavailable'
  const rows = snapshot.currencies.map(currency =>
    `${currency.currency} ${currency.totalBalance} (granted ${currency.grantedBalance}, topped up ${currency.toppedUpBalance})`)
  const providerLabel = snapshot.providerName ?? 'Balance'
  return rows.length === 0
    ? `${providerLabel} balance ${state}; no currency rows`
    : `${providerLabel} balance ${state}: ${rows.join('; ')}`
}

export function apply(ctx: Context, config: Config): void {
  let current: () => Config = () => config
  ctx.inject(['settings'], (settingsCtx) => {
    settingsCtx.settings.installSection(ctx, NS, Config, config, {
      setSource: (source) => {
        current = source
      },
      onChange: () => {},
    })
  })
  const options = (): ResolvedBalanceOptions =>
    resolveBalanceOptions(current(), launchEnvironmentOf(ctx), ctx.get('settings')?.get(deepseekSettingsNs))
  const service = new BalanceService(ctx, options)

  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.commands.register({
      name: 'balance',
      description: 'Show the current provider account balance',
      handler: async () => {
        try {
          return { kind: 'success', text: formatBalance(await service.fetch()) }
        } catch (error: unknown) {
          return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
        }
      },
    })
  })
}
