import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { BalanceSnapshot } from '@yc-ai/dsh-llm-balance/types'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { NS } from './locales.ts'
import css from './BalanceAction.module.css'

/** Full props for the sidebar footer balance action. */
export type BalanceActionProps =
  PropsRuntime<'sidebar.footer.action'> & PropsLocale<typeof NS> & {
    /** Host balance Remote face (the injected `ctx.remote.balance.fetch`). */
    balance: (provider?: string, signal?: AbortSignal) => Promise<RemoteResult<BalanceSnapshot>>
    /** Optional: current model provider from settings. */
    currentProvider?: string | undefined
    /** Optional: subscribe to model changes. */
    onModelChange?: ((callback: () => void) => (() => void) | void) | undefined
    /** Optional: function to detect current provider (for polling). */
    detectProvider?: () => string | undefined
  }

type BalanceState =
  | { kind: 'loading' }
  | { kind: 'ok'; isAvailable: boolean; amount: string; provider?: string | undefined }
  | { kind: 'error'; hint: string }
  | { kind: 'unsupported' }

/** Settled presentations an in-flight refresh keeps showing (no width jump). */
type SettledState = Exclude<BalanceState, { kind: 'loading' }>

/** Currency code to symbol mapping. */
const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: 'JP¥',
  KRW: '₩',
}

/**
 * Convert currency code to symbol.
 * @param code - ISO currency code
 * @returns currency symbol or original code if unknown
 */
function currencySymbol(code: string): string {
  return CURRENCY_SYMBOLS[code.toUpperCase()] ?? code
}

/**
 * The sidebar's balance pill: one fit-content amount chip in the footer row.
 * The pill claims only its own text width — no icons, no full-row hover bed —
 * and clicking it refreshes through the same `balance/fetch` Remote. The
 * folded 56px rail is too narrow for the amount text, so the pill hides
 * there instead of growing an icon again.
 * 
 * Supports multi-provider balance display:
 * - Auto-detects current provider from settings
 * - Shows balance for supported providers (DeepSeek, Kimi)
 * - Hides for unsupported providers (Qwen/DashScope)
 * - Refreshes when model provider changes
 * 
 * Displays currency symbols (¥, $) instead of codes (CNY, USD).
 */
export function BalanceAction({ wide, balance, t, currentProvider, onModelChange, detectProvider }: BalanceActionProps): JSX.Element | null {
  const [state, setState] = useState<BalanceState>({ kind: 'loading' })
  // Last settled presentation: a refresh keeps rendering it (disabled, dimmed)
  // so the pill text and width stay stable while the Remote is in flight.
  const [settled, setSettled] = useState<SettledState | null>(null)
  // Track the actual provider being used for balance queries
  const [activeProvider, setActiveProvider] = useState<string | undefined>(currentProvider)
  // Ref to store interval ID for polling
  const pollIntervalRef = useRef<number | null>(null)

  const refresh = useCallback(async (providerOverride?: string) => {
    const providerToUse = providerOverride ?? activeProvider
    setState({ kind: 'loading' })
    const result = await balance(providerToUse)
    if (!result.ok) {
      // Business failures fold to the carrier's internal code; the host's
      // own text carries the fix ("no API key ...").
      const isMissing = result.error.message.includes('no API key')
      const hint = isMissing ? t('unconfigured') : t('failed')
      setState({ kind: 'error', hint })
      setSettled({ kind: 'error', hint })
      return
    }

    // Check if provider is unsupported (e.g., Qwen)
    if (result.value.unsupported) {
      setState({ kind: 'unsupported' })
      setSettled({ kind: 'unsupported' })
      return
    }

    const first = result.value.currencies[0]
    const symbol = first === undefined ? '' : currencySymbol(first.currency)
    const next: SettledState = {
      kind: 'ok',
      isAvailable: result.value.isAvailable,
      amount: first === undefined
        ? t('unavailable')
        : t('label', { symbol, amount: first.totalBalance }),
      provider: (result.value.provider ?? providerToUse) || undefined,
    }
    setState(next)
    setSettled(next)
  }, [balance, t, activeProvider])

  // Initial fetch
  useEffect(() => {
    void refresh()
  }, [refresh])

  // Poll for provider changes every 2 seconds
  useEffect(() => {
    if (!detectProvider) return
    
    const checkProviderChange = () => {
      const newProvider = detectProvider()
      if (newProvider !== activeProvider) {
        setActiveProvider(newProvider)
        void refresh(newProvider)
      }
    }
    
    // Check immediately
    checkProviderChange()
    
    // Then poll every 2 seconds
    pollIntervalRef.current = window.setInterval(checkProviderChange, 2000)
    
    return () => {
      if (pollIntervalRef.current !== null) {
        window.clearInterval(pollIntervalRef.current)
        pollIntervalRef.current = null
      }
    }
  }, [detectProvider, activeProvider, refresh])

  // Subscribe to model changes if callback provided
  useEffect(() => {
    if (!onModelChange) return
    const unsubscribe = onModelChange(() => {
      void refresh()
    })
    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      }
    }
  }, [onModelChange, refresh])

  // Rail mode: hooks above still run (the fetch/cache lifecycle is shared),
  // but nothing renders — the pill must not reclaim an icon seat.
  if (!wide) return null

  // For unsupported providers, don't show anything
  if (settled?.kind === 'unsupported') {
    return null
  }

  const fetching = state.kind === 'loading'
  if (settled === null) {
    // Initial load only: a compact disabled pill with the loading copy.
    return (
      <button type="button" className={css.root} disabled aria-label={t('loading')}>
        <span className={css.amount}>{t('loading')}</span>
      </button>
    )
  }
  if (settled.kind === 'error') {
    return (
      <button
        type="button"
        className={css.root}
        title={settled.hint}
        aria-label={settled.hint}
        onClick={() => void refresh()}
        disabled={fetching}
        data-fetching={fetching || undefined}
      >
        <span className={css.amount}>{settled.hint}</span>
      </button>
    )
  }
  return (
    <button
      type="button"
      className={css.root}
      title={settled.amount}
      aria-label={t('refresh')}
      onClick={() => void refresh()}
      disabled={fetching}
      data-fetching={fetching || undefined}
    >
      <span className={settled.isAvailable ? css.amount : `${css.amount} ${css.warn}`}>
        {settled.amount}
      </span>
    </button>
  )
}
