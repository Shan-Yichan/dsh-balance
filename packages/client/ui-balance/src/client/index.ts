/**
 * Balance sidebar action plugin, browser half. Registers one action into the
 * sidebar shell's footer hole (`sidebar.footer.action`): a fit-content amount
 * pill in wide mode (hidden in the narrow rail), refreshing on click. Data rides the
 * `balance/fetch` Typert Remote (`ctx.remote.balance`). This plugin mounts that
 * generated contribution itself so an opt-in bundle on an unmodified dsh
 * install does not need the core api-remotes assembly to list it.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the sidebar SlotMap merge so the footer hole name resolves.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: pulls the ctx.remote merge through the api-remotes client assembly.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import balanceRemote from '@yc-ai/dsh-llm-balance/remote'
import { BalanceAction, type BalanceActionProps } from './BalanceAction.tsx'
import { en, NS, zh, type BalanceKey } from './locales.ts'

export type { BalanceActionProps }

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Balance action copy. */
    balance: BalanceKey
  }
}

/** Required services for locale registration, Remote mount, and footer-action contribution. */
export const inject = ['slots', 'locale', 'remote']

/**
 * Client plugin body: mount the generated balance Remote, then register the
 * dictionaries and the sidebar footer action. `$mount` installs
 * `remote.balance` as a nested Cordis service; this fiber cannot declare that
 * key in `inject` (it would wait for a namespace it is about to create), so
 * it reads the installed service with `ctx.get` after mount.
 * @param ctx - client root context.
 */
export async function apply(ctx: ClientContext): Promise<void> {
  await ctx.remote.$mount(balanceRemote)
  const namespace = ctx.get('remote.balance') as { fetch: BalanceActionProps['balance'] } | undefined
  if (namespace === undefined) {
    throw new Error('ui-balance: remote.balance missing after $mount')
  }
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-balance: dictionaries')
  ctx.slots.inject(
    'sidebar.footer.action',
    () => ctx.slots.register({
      name: 'sidebar.footer.action',
      id: 'balance',
      // Below the settings seat's own foot affordances; footer actions stack above Settings.
      order: 10,
      locale: NS,
      inject: () => ({ balance: namespace.fetch }),
    }, BalanceAction),
  )
}
