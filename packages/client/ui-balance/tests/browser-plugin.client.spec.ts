/**
 * apply wiring on a real cordis Context + SlotRegistry: the balance action
 * mounts the generated `balance/fetch` Remote, then registers into the
 * sidebar-declared footer hole with an inject face wrapping that fetch.
 * Component behavior is covered props-direct in balance-action.client.spec.tsx;
 * no renderer machinery here.
 */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { BalanceAction } from '../src/client/BalanceAction.tsx'
import { apply, inject } from '../src/client/index.ts'

let ctx: Context | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
})

/** Fetch stub installed as the `remote.balance` Cordis service after `$mount`. */
const stubFetch = async () => ({
  ok: false as const,
  error: { code: 'internal', message: 'stub', details: {} },
})

/**
 * A Remote stub whose `$mount` provides the `remote.balance` service — the
 * same nested key the live gateway installs, which a fiber may read only
 * after declaring it in `inject`.
 */
function remoteStub(current: Context): {
  $mount: (contribution: { package: string }) => Promise<() => Promise<void>>
  mounted: string[]
} {
  const remote: {
    $mount: (contribution: { package: string }) => Promise<() => Promise<void>>
    mounted: string[]
  } = {
    mounted: [],
    $mount: async (contribution) => {
      remote.mounted.push(contribution.package)
      current.provide('remote.balance', { fetch: stubFetch })
      return async () => {}
    },
  }
  return remote
}

async function bench() {
  const current = new Context()
  ctx = current
  await current.plugin(SlotRegistry).await()
  const slots = current.get('slots') as SlotRegistry
  // The footer hole exists only while its declaring entry is live.
  slots.register(
    { name: 'root', children: { 'sidebar.footer.action': { kind: 'list', scope: 'root' } } } as never,
    () => null,
  )
  const remote = remoteStub(current)
  current.provide('remote', remote)
  current.provide('locale', new LocaleRuntime(current))
  // Mock settings service
  current.provide('settings', {
    get: (key?: string) => {
      if (key === 'agent-default-model') {
        return { provider: 'deepseek' }
      }
      return undefined
    },
    onChange: undefined,
  })
  return { ctx: current, slots, remote }
}

describe('apply', () => {
  it('declares the services it binds', () => {
    expect(inject).toEqual(['slots', 'locale', 'remote', 'settings'])
  })

  it('mounts the generated balance Remote before registering the footer action', async () => {
    const { ctx: current, remote } = await bench()
    await current.plugin({ inject: [...inject], apply }).await()
    expect(remote.mounted).toEqual(['@yc-ai/dsh-llm-balance'])
  })

  it('waits until a live entry declares the footer hole', async () => {
    const current = new Context()
    ctx = current
    await current.plugin(SlotRegistry).await()
    current.provide('locale', new LocaleRuntime(current))
    current.provide('remote', remoteStub(current))
    current.provide('settings', { get: () => undefined })
    const fiber = current.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(current.slots.entries('sidebar.footer.action')).toHaveLength(0)
    current.slots.register(
      { name: 'root', children: { 'sidebar.footer.action': { kind: 'list', scope: 'root' } } } as never,
      () => null,
    )
    await Promise.resolve()
    expect(current.slots.entries('sidebar.footer.action')).toHaveLength(1)
  })

  it('registers the balance entry with a remote-wrapping inject face', async () => {
    const { ctx: current, slots } = await bench()
    await current.plugin({ inject: [...inject], apply }).await()
    const entry = slots.entries('sidebar.footer.action')[0]
    expect(entry?.component).toBe(BalanceAction)
    expect(entry?.locale).toBe('balance')
    const injected = entry?.inject as (() => { balance: unknown }) | undefined
    expect(typeof injected).toBe('function')
    expect(injected!().balance).toBe(stubFetch)
  })

  it('fails loud when $mount does not install remote.balance', async () => {
    const current = new Context()
    ctx = current
    await current.plugin(SlotRegistry).await()
    current.provide('locale', new LocaleRuntime(current))
    current.provide('settings', { get: () => undefined })
    current.provide('remote', {
      $mount: async () => async () => {},
    })
    await expect(apply(current)).rejects.toThrow(/remote.balance missing after \$mount/)
  })

  it('unregisters the contribution when the plugin fiber disposes', async () => {
    const { ctx: current, slots } = await bench()
    const fiber = current.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(slots.entries('sidebar.footer.action')).toHaveLength(1)
    await fiber.dispose()
    expect(slots.entries('sidebar.footer.action')).toHaveLength(0)
  })
})
