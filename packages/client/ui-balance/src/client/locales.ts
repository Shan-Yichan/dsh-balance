/** `balance` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'balance'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'aria': 'DeepSeek 账户余额',
  'label': '{currency} {amount}',
  'refresh': '刷新余额',
  'loading': '余额加载中',
  'unconfigured': '余额不可用：未配置 API Key',
  'failed': '余额获取失败',
  'unavailable': '余额不足',
} as const

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<BalanceKey, string> = {
  'aria': 'DeepSeek account balance',
  'label': '{currency} {amount}',
  'refresh': 'Refresh balance',
  'loading': 'Loading balance',
  'unconfigured': 'Balance unavailable: no API key configured',
  'failed': 'Failed to fetch balance',
  'unavailable': 'Balance insufficient',
}

/** Key domain of the `balance` namespace (zh is the source of truth). */
export type BalanceKey = keyof typeof zh
