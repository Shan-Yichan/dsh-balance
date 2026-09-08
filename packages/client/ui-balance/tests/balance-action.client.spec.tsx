// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { BalanceSnapshot } from '@yc-ai/dsh-llm-balance/types'
import { BalanceAction, type BalanceActionProps } from '../src/client/BalanceAction.tsx'
import { en } from '../src/client/locales.ts'
import css from '../src/client/BalanceAction.module.css'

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

/** Expected display format: currency symbol + amount. */
const DISPLAY_AMOUNT = '¥110.00'

/** Framework-hook stubs the balance action never reads (ride the standard props share). */
const neverHook = (() => { throw new Error('balance action must not read global hooks') }) as never

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('BalanceAction', () => {
  it('renders the total amount pill once the fetch settles', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy() })
    expect(fetch).toHaveBeenCalledTimes(1)
    // The amount itself is the refresh affordance: one native button, keyboard
    // reachable, labelled as the refresh action.
    const pill = screen.getByRole('button', { name: 'Refresh balance' })
    expect(pill.tagName).toBe('BUTTON')
    expect(pill.getAttribute('type')).toBe('button')
  })

  it('renders no leading icon and no trailing refresh icon', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    const { container } = render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy() })
    // The primitives fixture renders every icon as `[data-icon]`; the pill
    // must contain none — no balance glyph on the left, no refresh button
    // on the right, nothing svg-ish anywhere.
    expect(container.querySelector('[data-icon]')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
    expect(container.querySelectorAll('button')).toHaveLength(1)
  })

  it('keeps the pill fit-content instead of a full-row selected bed', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    const { container } = render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy() })
    const pill = screen.getByRole('button', { name: 'Refresh balance' })
    // Compare against the same CSS-module map the component consumes, so the
    // exact class list is observable whatever hashing the bundler applies:
    // only `.root` on the pill — no `.rail` circle box exists anymore.
    expect(pill.className).toBe(css.root)
    expect('rail' in css).toBe(false)
    expect('refresh' in css).toBe(false)
    expect(screen.getByText(DISPLAY_AMOUNT).className).toBe(css.amount)
  })

  it('re-fetches on pill click', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy() })
    fireEvent.click(screen.getByRole('button', { name: 'Refresh balance' }))
    await waitFor(() => { expect(fetch).toHaveBeenCalledTimes(2) })
  })

  it('keeps the settled amount visible and blocks duplicate clicks mid-refresh', async () => {
    const deferred: Array<() => void> = []
    const fetch = vi.fn(() => new Promise<RemoteResult<BalanceSnapshot>>(resolve => {
      deferred.push(() => resolve(okResult(SNAPSHOT)))
    }))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(deferred).toHaveLength(1) })
    deferred[0]!()
    await waitFor(() => { expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy() })
    const pill = screen.getByRole('button', { name: 'Refresh balance' })
    expect((pill as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(pill)
    await waitFor(() => { expect(fetch).toHaveBeenCalledTimes(2) })
    // Width-stable refresh: the settled text stays put (no "Refreshing..."
    // swap), the pill dims and refuses duplicate clicks until it settles.
    expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy()
    const inFlight = screen.getByRole('button') as HTMLButtonElement
    expect(inFlight.disabled).toBe(true)
    expect(inFlight.getAttribute('data-fetching')).toBe('true')
    fireEvent.click(inFlight)
    expect(fetch).toHaveBeenCalledTimes(2)
    deferred[1]!()
    await waitFor(() => { expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false) })
    expect(fetch).toHaveBeenCalledTimes(2)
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

  it('re-fetches when an error pill is clicked', async () => {
    const fetch = vi.fn(async () => errorResult('DeepSeek balance request to http://x failed'))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText('Failed to fetch balance')).toBeTruthy() })
    fireEvent.click(screen.getByText('Failed to fetch balance'))
    await waitFor(() => { expect(fetch).toHaveBeenCalledTimes(2) })
  })

  it('marks an insufficient account with the warn amount', async () => {
    const fetch = vi.fn(async () => okResult({ isAvailable: false, currencies: [{ currency: 'CNY', totalBalance: '0.00', grantedBalance: '0.00', toppedUpBalance: '0.00' }] }))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText('¥0.00')).toBeTruthy() })
    expect(screen.getByText('¥0.00').className).toBe(`${css.amount} ${css.warn}`)
  })

  it('labels an empty currency list as insufficient', async () => {
    const fetch = vi.fn(async () => okResult({ isAvailable: false, currencies: [] }))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    await waitFor(() => { expect(screen.getByText('Balance insufficient')).toBeTruthy() })
  })

  it('renders nothing in rail mode and reclaims no icon seat', async () => {
    const fetch = vi.fn(async () => okResult(SNAPSHOT))
    const { container } = render(<BalanceAction wide={false} useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    // The 56px rail is too narrow for the amount text; the pill hides
    // instead of growing an icon. The fetch lifecycle still runs so the
    // balance is warm once the sidebar expands.
    expect(container.firstChild).toBeNull()
    await waitFor(() => { expect(fetch).toHaveBeenCalledTimes(1) })
  })

  it('shows the loading copy only on the initial mount', async () => {
    const deferred: Array<() => void> = []
    const fetch = vi.fn(() => new Promise<RemoteResult<BalanceSnapshot>>(resolve => {
      deferred.push(() => resolve(okResult(SNAPSHOT)))
    }))
    render(<BalanceAction wide useSessions={neverHook} useWorkspaces={neverHook} balance={balanceWith(fetch)} t={t} />)
    const loading = await screen.findByLabelText('Loading balance')
    expect((loading as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText(DISPLAY_AMOUNT)).toBeNull()
    deferred[0]!()
    await waitFor(() => { expect(screen.getByText(DISPLAY_AMOUNT)).toBeTruthy() })
    expect(screen.queryByLabelText('Loading balance')).toBeNull()
  })
})
