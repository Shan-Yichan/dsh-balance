import { useCallback, useEffect, useState, type JSX } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { BalanceSnapshot } from '@yc-ai/dsh-llm-balance/types'
import {
  IconDataOutline16, IconLoadingOutline16, IconRefreshOutline14, IconWarningOutline16,
} from '@deepseek-ai/dsh-client-ui-primitives'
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

/** The sidebar's persistent balance action: amount text (wide) or icon (rail), with refresh. */
export function BalanceAction({ wide, balance, t }: BalanceActionProps): JSX.Element {
  const [state, setState] = useState<BalanceState>({ kind: 'loading' })

  const refresh = useCallback(async () => {
    setState({ kind: 'loading' })
    const result = await balance()
    if (!result.ok) {
      // Business failures fold to the carrier's internal code; the host's
      // own text carries the fix ("no API key ...").
      const isMissing = result.error.message.includes('no API key')
      const hint = isMissing ? t('unconfigured') : t('failed')
      setState({ kind: 'error', hint })
      return
    }
    const first = result.value.currencies[0]
    setState({
      kind: 'ok',
      isAvailable: result.value.isAvailable,
      amount: first === undefined
        ? t('unavailable')
        : t('label', { currency: first.currency, amount: first.totalBalance }),
    })
  }, [balance, t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const className = wide ? css.root : `${css.root} ${css.rail}`
  if (state.kind === 'loading') {
    return (
      <button type="button" className={className} disabled aria-label={t('loading')}>
        <IconLoadingOutline16 size={wide ? 16 : 18} />
        {wide && <span>{t('loading')}</span>}
      </button>
    )
  }
  if (state.kind === 'error') {
    return (
      <button type="button" className={className} title={state.hint} aria-label={state.hint} onClick={() => void refresh()}>
        <IconWarningOutline16 size={wide ? 16 : 18} />
        {wide && <span>{state.hint}</span>}
      </button>
    )
  }
  return (
    <button type="button" className={className} aria-label={state.amount} onClick={() => void refresh()}>
      <IconDataOutline16 size={wide ? 16 : 18} className={state.isAvailable ? undefined : css.warn} />
      {wide && <span className={css.amount}>{state.amount}</span>}
      {wide && <IconRefreshOutline14 className={css.refresh} />}
    </button>
  )
}
