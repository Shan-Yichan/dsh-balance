import { useCallback, useEffect, useState, type JSX } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { BalanceSnapshot } from '@yc-ai/dsh-llm-balance/types'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { NS } from './locales.ts'
import css from './BalanceAction.module.css'

/** Full props for the sidebar footer balance action. */
export type BalanceActionProps =
  PropsRuntime<'sidebar.footer.action'> & PropsLocale<typeof NS> & {
    /** Host balance Remote face (the injected `ctx.remote.balance.fetch`). */
    balance: (signal?: AbortSignal) => Promise<RemoteResult<BalanceSnapshot>>
  }

type BalanceState =
  | { kind: 'loading' }
  | { kind: 'ok'; isAvailable: boolean; amount: string }
  | { kind: 'error'; hint: string }

/** Settled presentations an in-flight refresh keeps showing (no width jump). */
type SettledState = Exclude<BalanceState, { kind: 'loading' }>

/**
 * The sidebar's balance pill: one fit-content amount chip in the footer row.
 * The pill claims only its own text width — no icons, no full-row hover bed —
 * and clicking it refreshes through the same `balance/fetch` Remote. The
 * folded 56px rail is too narrow for the amount text, so the pill hides
 * there instead of growing an icon again.
 */
export function BalanceAction({ wide, balance, t }: BalanceActionProps): JSX.Element | null {
  const [state, setState] = useState<BalanceState>({ kind: 'loading' })
  // Last settled presentation: a refresh keeps rendering it (disabled, dimmed)
  // so the pill text and width stay stable while the Remote is in flight.
  const [settled, setSettled] = useState<SettledState | null>(null)

  const refresh = useCallback(async () => {
    setState({ kind: 'loading' })
    const result = await balance()
    if (!result.ok) {
      // Business failures fold to the carrier's internal code; the host's
      // own text carries the fix ("no API key ...").
      const isMissing = result.error.message.includes('no API key')
      const hint = isMissing ? t('unconfigured') : t('failed')
      setState({ kind: 'error', hint })
      setSettled({ kind: 'error', hint })
      return
    }
    const first = result.value.currencies[0]
    const next: SettledState = {
      kind: 'ok',
      isAvailable: result.value.isAvailable,
      amount: first === undefined
        ? t('unavailable')
        : t('label', { currency: first.currency, amount: first.totalBalance }),
    }
    setState(next)
    setSettled(next)
  }, [balance, t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Rail mode: hooks above still run (the fetch/cache lifecycle is shared),
  // but nothing renders — the pill must not reclaim an icon seat.
  if (!wide) return null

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
