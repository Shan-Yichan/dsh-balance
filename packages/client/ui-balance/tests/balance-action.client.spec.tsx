// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { BalanceSnapshot } from '@yc-ai/dsh-llm-balance/types'
import { BalanceAction, type BalanceActionProps } from '../src/client/BalanceAction.tsx'
import { en } from '../src/client/locales.ts'

const t: BalanceActionProps['t'] = (key, params) => {
  const template = (en as Record<string, string>)[key] ?? key
  if (params === undefined) return template
  let out = template
  for (const name of Object.keys(params)) {
    out = out.replaceAll(`{${name}}`, params[name] as string)
  }
  return out
}

function okResult(snapshot: BalanceSnapshot): RemoteResult<BalanceSnapshot> {
  return { ok: true, value: snapshot }
}

function errorResult(message: string): RemoteResult<BalanceSnapshot> {
  return { ok: false, error: { code: 'internal', message, details: {} } }
}

function balanceWith(fetch: BalanceActionProps['balance']): BalanceActionProps['balance'] {
  return fetch
}

const SNAPSHOT: BalanceSnapshot = {
  isAvailable: true,
  currencies: [{ currency: 'CNY', totalBalance: '110.00', grantedBalance: '10.00', toppedUpBalance: '100.00' }],
}

/** Framework-hook stubs the balance action never reads (ride the standard props share). */
const neverHook = (() => { throw new Error('balance action must not read global hooks') }) as never

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('BalanceAction', () => {
  it('renders the total amount once the fetch settles', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByLabelText('CNY 110.00')).toBeTruthy() })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('re-fetches on refresh click', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByLabelText('CNY 110.00')).toBeTruthy() })
    fireEvent.click(screen.getByLabelText('CNY 110.00'))
    await waitFor(() => { expect(fetch).toHaveBeenCalledTimes(2) })
  })

  it('shows the unconfigured hint when the failure mentions a missing key', async () => {
    const fetch = vi.fn(async () => errorResult('llm-balance: no API key; store DEEPSEEK_API_KEY ...'))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText('Balance unavailable: no API key configured')).toBeTruthy() })
  })

  it('shows the generic failure hint on other errors', async () => {
    const fetch = vi.fn(async () => errorResult('DeepSeek balance request to http://x failed'))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText('Failed to fetch balance')).toBeTruthy() })
  })

  it('re-fetches when an error state is clicked', async () => {
    const fetch = vi.fn(async () => errorResult('DeepSeek balance request to http://x failed'))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText('Failed to fetch balance')).toBeTruthy() })
    fireEvent.click(screen.getByText('Failed to fetch balance'))
    await waitFor(() => { expect(fetch).toHaveBeenCalledTimes(2) })
  })

  it('marks an insufficient account and an empty currency list', async () => {
    const fetch = vi.fn(async () => okResult({ isAvailable: false, currencies: [] }))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByLabelText('Balance insufficient')).toBeTruthy() })
  })

  it('renders the loading state in rail mode without wide chrome', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    render(<BalanceAction wide={false} useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    expect(screen.getByLabelText('Loading balance')).toBeTruthy()
    await waitFor(() => { expect(screen.getByLabelText('CNY 110.00')).toBeTruthy() })
  })
})
