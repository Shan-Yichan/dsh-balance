/**
 * Balance sidebar action plugin, browser half. Registers one action into the
 * sidebar shell's footer hole (`sidebar.footer.action`): a fit-content amount
 * pill in wide mode (hidden in the narrow rail), refreshing on click. Data rides the
 * `balance/fetch` Typert Remote (`ctx.remote.balance`). This plugin mounts that
 * generated contribution itself so an opt-in bundle on an unmodified dsh
 * install does not need the core api-remotes assembly to list it.
 *
 * Multi-provider support:
 * - The Host side of `balance/fetch` detects the current provider from
 *   settings when none is supplied and reports `unsupported` snapshots for
 *   providers without a balance surface (Qwen/DashScope).
 * - The pill refreshes when the default-model settings section changes
 *   (pushed `settings/document-updated` events), so switching models in the
 *   shell re-queries the balance without client-side polling.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the ctx.remote merge and its fixed Host facts.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: the forwarded `settings/document-updated` event signature this
// plugin subscribes to on `ctx.remote.$on`.
import type {} from '@deepseek-ai/dsh-settings/types'
// Type-only: pulls the ctx.locale Context merge.
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the ctx.slots Context merge.
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: the sidebar footer slot declaration (`sidebar.footer.action`).
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import balanceRemote from '@yc-ai/dsh-llm-balance/remote'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings/types'
import { BalanceAction, type BalanceActionProps } from './BalanceAction.tsx'
import { en, NS, zh, type BalanceKey } from './locales.ts'

export type { BalanceActionProps }

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Balance action copy. */
    balance: BalanceKey
  }
}

/** Settings sections whose change can move the provider balance targets. */
const TRACKED_SETTINGS_NAMESPACES = new Set(['agent-default-model', 'llm-pi-ai'])

/** Required services: locale registration, Remote mount, and footer-action contribution. */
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
      inject: () => ({
        balance: namespace.fetch,
        // Refresh on pushed settings changes that can move the default model
        // between providers (model switch re-runs the Host-side detection).
        onModelChange: (callback: () => void) => {
          const dispose = ctx.remote.$on('settings/document-updated', (ns: SettingsNamespace) => {
            if (TRACKED_SETTINGS_NAMESPACES.has(ns)) callback()
          })
          return () => { void dispose() }
        },
      } as const),
    }, BalanceAction),
  )
}
