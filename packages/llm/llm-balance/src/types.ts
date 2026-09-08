/** One currency row of a balance snapshot. */
export interface BalanceCurrencyView {
  /** Currency code as the provider reports it (`CNY`, `USD`). */
  currency: string
  /** Total available balance, including granted and topped-up portions. */
  totalBalance: string
  /** Total not-expired granted balance. */
  grantedBalance: string
  /** Total topped-up balance. */
  toppedUpBalance: string
}

/** Provider-specific balance information. */
export interface ProviderBalanceInfo {
  /** Provider identifier. */
  provider: string
  /** Human-readable provider name. */
  providerName: string
  /** Whether this provider supports balance API queries. */
  unsupported?: boolean
}

/** Normalized balance response. */
export interface BalanceSnapshot extends Partial<ProviderBalanceInfo> {
  /** Whether the provider reports the account balance sufficient for API calls. */
  isAvailable: boolean
  /** Per-currency rows in provider order; may be empty. */
  currencies: readonly BalanceCurrencyView[]
}
