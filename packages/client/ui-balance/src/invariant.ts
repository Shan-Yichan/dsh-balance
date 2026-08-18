/**
 * Package-owned invariant companion for `@yc-ai/dsh-client-ui-balance`.
 * @module @yc-ai/dsh-client-ui-balance/invariant
 */

/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@yc-ai/dsh-client-ui-balance'

/** Cordis companion plugin name. */
export const name = 'client-ui-balance-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * No runtime invariant: a pure-consumer plugin registering one presentational
 * component into a host-declared footer slot plus its locale dictionaries —
 * its inject face is a stateless RPC wrapper; it emits no cordis events and
 * owns no cross-plugin mutable state.
 */
const install: InvariantInstaller = () => {}

/**
 * Register this package's invariant companion.
 * @param ctx - Cordis context carrying the invariant service.
 * @returns the installed registration's disposer after setup succeeds.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
/* jscpd:ignore-end */
