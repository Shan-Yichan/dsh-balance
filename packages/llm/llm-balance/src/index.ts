/**
 * DeepSeek account balance surface for the harness: a `ctx.balance` service
 * that fetches `GET {baseURL}/user/balance` through the same credential and
 * endpoint resolution the `deepseek-official` provider uses (own config →
 * the `llm-deepseek` settings section → `$DEEPSEEK_BASE_URL` → the public
 * API), plus a `/balance` human command that renders the snapshot as text.
 * @module @yc-ai/dsh-llm-balance
 */

import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { assertUsableApiKey, LlmError } from '@deepseek-ai/dsh-llm'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { credentialRef, type CredentialRef } from '@deepseek-ai/dsh-credentials'
import { launchEnvironmentOf, type LaunchEnvironmentSnapshot } from '@deepseek-ai/dsh-launch-environment'
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import { PUBLIC_BASE_URL } from '@deepseek-ai/dsh-llm-deepseek'
// Type-only: pulls the commands registry's Context merge for the optional
// /balance child (`ctx.inject(['commands'], ...)`).
import type {} from '@deepseek-ai/dsh-commands'
import type { BalanceCurrencyView, BalanceSnapshot } from './types.ts'

export type { BalanceCurrencyView, BalanceSnapshot } from './types.ts'

export const name = 'llm-balance'

const NS = settingsNamespace('llm-balance')
const deepseekSettingsNs = settingsNamespace('llm-deepseek')
const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY'
const BASE_URL_ENV = 'DEEPSEEK_BASE_URL'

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

/**
 * Resolve raw config to connection facts, falling back to the `llm-deepseek`
 * settings section so a user-configured provider endpoint is honored.
 * @param config - raw plugin config or resolved settings snapshot.
 * @param environment - this run's environment layers.
 * @param providerSection - resolved `llm-deepseek` section value, when composed.
 * @returns validated connection facts plus the credential reference.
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
    /** Live DeepSeek account balance, resolved per call. */
    balance: BalanceService
  }
}

/**
 * The balance capability. One service instance serves every caller; connection
 * and credential facts are re-resolved per `fetch`, so a changed endpoint or
 * key reaches the very next call without a restart. `fetch` is a Typert
 * Remote so the web widget reaches the host without an apiproxy RPC entry.
 */
export class BalanceService extends TypertRemoteService {
  constructor(
    ctx: Context,
    private readonly options: () => ResolvedBalanceOptions,
  ) {
    super(ctx, 'balance')
  }

  /**
   * Fetch the current account balance from `{baseURL}/user/balance`.
   * @param signal - optional cancellation signal; abort maps to the caller.
   * @returns the normalized snapshot.
   * @throws {@link LlmError} with `MISSING_CREDENTIAL`, `TRANSPORT`, `AUTH`,
   * `INVALID_RESPONSE`, or a `httpErrorCode` mapping for other HTTP statuses.
   */
  @Remote
  async fetch(signal?: AbortSignal): Promise<BalanceSnapshot> {
    const { apiKeyEnv, baseURL } = this.options()
    const apiKey = await this.resolveApiKey(apiKeyEnv)
    let response: Response
    try {
      response = await fetch(`${baseURL}/user/balance`, {
        method: 'GET',
        headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
        ...signal === undefined ? {} : { signal },
      })
    } catch (error: unknown) {
      if (signal?.aborted) throw error
      throw new LlmError(`DeepSeek balance request to ${baseURL} failed`, 'TRANSPORT', { cause: error })
    }
    if (!response.ok) {
      let message = `DeepSeek balance error (HTTP ${response.status})`
      try {
        const parsed = await response.json() as { error?: { message?: string } }
        if (parsed.error?.message !== undefined) message = parsed.error.message
      } catch {
        // Only swallow error-body parsing: the HTTP status still identifies the failure.
      }
      throw new LlmError(message, balanceHttpErrorCode(response.status), { status: response.status })
    }
    return parseBalanceResponse(await response.json() as unknown)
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
      `llm-balance: no API key; store ${ref} through the credentials service (the web Models page writes it), or export ${ref} in the launching environment`,
      'MISSING_CREDENTIAL',
    )
  }
}

const balanceWireSchema = z.object({
  is_available: z.boolean(),
  balance_infos: z.array(z.object({
    currency: z.string(),
    total_balance: z.string(),
    granted_balance: z.string(),
    topped_up_balance: z.string(),
  })),
})

/**
 * Map a balance-endpoint HTTP status to a stable LlmError code. The balance
 * endpoint has no quota or context classification, so this is a strict subset
 * of the provider adapter's `httpErrorCode` mapping.
 * @param status - status of a non-2xx provider response.
 * @returns the normalized harness error code.
 */
function balanceHttpErrorCode(status: number): string {
  if (status === 401 || status === 403) return 'AUTH'
  if (status === 429) return 'RATE_LIMIT'
  if (status >= 500) return 'SERVER'
  return `HTTP_${status}`
}

/** Validated wire input of `GET {baseURL}/user/balance`. */
type BalanceWireInput = Exclude<Parameters<typeof balanceWireSchema>[0], null | undefined>

/** Validated wire output of `GET {baseURL}/user/balance`. */
type BalanceWire = ReturnType<typeof balanceWireSchema>

/**
 * Validate and normalize the documented `user/balance` wire format.
 * @param raw - unvalidated provider body (the JSON boundary's unknown).
 * @returns the normalized snapshot.
 * @throws {@link LlmError} `INVALID_RESPONSE` when the body does not match.
 */
export function parseBalanceResponse(raw: unknown): BalanceSnapshot {
  let parsed: BalanceWire
  try {
    parsed = balanceWireSchema(raw as BalanceWireInput)
  } catch (error: unknown) {
    throw new LlmError(
      // v8 ignore next -- schemastery validation throws Error instances only; the non-Error arm is unreachable
      `DeepSeek balance response did not match the documented wire format: ${error instanceof Error ? error.message : String(error)}`,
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

/**
 * Render a snapshot as the `/balance` command result text.
 * @param snapshot - the normalized balance.
 * @returns one-line human text with availability and every currency row.
 */
export function formatBalance(snapshot: BalanceSnapshot): string {
  const state = snapshot.isAvailable ? 'available' : 'unavailable'
  const rows = snapshot.currencies.map(currency =>
    `${currency.currency} ${currency.totalBalance} (granted ${currency.grantedBalance}, topped up ${currency.toppedUpBalance})`)
  return rows.length === 0
    ? `DeepSeek balance ${state}; no currency rows`
    : `DeepSeek balance ${state}: ${rows.join('; ')}`
}

export function apply(ctx: Context, config: Config): void {
  let current: () => Config = () => config
  installSettingsSection(ctx, NS, Config, config, {
    setSource: (source) => {
      current = source
    },
    // Balance re-resolves the section per fetch, so a settings change needs no
    // registration-level refresh.
    onChange: () => {},
  })
  const options = (): ResolvedBalanceOptions =>
    resolveBalanceOptions(current(), launchEnvironmentOf(ctx), ctx.get('settings')?.get(deepseekSettingsNs))
  const service = new BalanceService(ctx, options)

  // The /balance command: the one human-typed path, dispatchable from CLI and
  // the web command row. The child activates only when a command registry is
  // composed.
  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.commands.register({
      name: 'balance',
      description: 'Show the DeepSeek account balance',
      handler: async () => {
        try {
          return { kind: 'success', text: formatBalance(await service.fetch()) }
        } catch (error: unknown) {
          // v8 ignore next -- service.fetch throws LlmError instances only; the non-Error arm is unreachable
          return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
        }
      },
    })
  })
}
