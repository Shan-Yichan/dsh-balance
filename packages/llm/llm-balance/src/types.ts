/** One currency row of a DeepSeek balance snapshot. */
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

/** Normalized `GET {baseURL}/user/balance` response. */
export interface BalanceSnapshot {
  /** Whether the provider reports the account balance sufficient for API calls. */
  isAvailable: boolean
  /** Per-currency rows in provider order; may be empty. */
  currencies: readonly BalanceCurrencyView[]
}
