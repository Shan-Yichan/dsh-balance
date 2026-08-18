# @yc-ai/dsh-llm-balance

English | [中文](README.zh.md)

Community-maintained DeepSeek Harness plugin. Published under the `@yc-ai` npm scope. Not an official DeepSeek package.

DeepSeek account balance surface for the harness: a `ctx.balance` service that fetches `GET {baseURL}/user/balance` and a `/balance` human command that renders the snapshot as text. Endpoint and credential resolution follow the `deepseek-official` provider's own seam — the balance service reads the same `llm-deepseek` settings section, then `$DEEPSEEK_BASE_URL`, then the public API — so a deployment behind a custom gateway sees its own gateway's balance.

## Config

```yaml
- id: llm-balance
  name: '@yc-ai/dsh-llm-balance'
  config:
    apiKeyEnv: DEEPSEEK_API_KEY
    baseURL: https://api.deepseek.com
```

Both fields are optional; each resolution falls back to the composed `llm-deepseek` section first, so a user-configured provider endpoint is honored without restating it. Without the credentials seam, the key resolves from the launching environment.

## Service

`ctx.balance.fetch(signal?)` returns a normalized `BalanceSnapshot` (`isAvailable` + per-currency `totalBalance`/`grantedBalance`/`toppedUpBalance`). Failures throw `LlmError` with `MISSING_CREDENTIAL`, `TRANSPORT`, `AUTH`, `INVALID_RESPONSE`, or an `httpErrorCode` mapping for other HTTP statuses. Connection and credential facts re-resolve per call, so a changed key or endpoint reaches the next fetch without a restart.

`BalanceService` extends `TypertRemoteService` and `fetch` carries the `@Remote` marker, so the package also ships a generated `balance/fetch` Remote (exports `./remote`, `./types`, and `./typert`). A browser client calls `ctx.remote.balance.fetch()` through the api-remotes client assembly — no core apiproxy RPC entry is involved. Business failures fold to the carrier's `internal` code with the service's own message text.

The `/balance` command registers only when a command registry is composed (`ctx.commands`), and returns the formatted snapshot or the failure message.

## Model Experience

None, as this package touches no prompt, message, schema, stream, or tool result; the balance is fetched for a human command or the web widget, never placed in a model request.

#### KV Cache effect

The balance fetch is an independent model request? No — it performs no model request at all, so it never contributes request tokens and never invalidates any provider cache reuse.

## Known Limitations and Deferred Work

- **Single provider family** — the service speaks only the DeepSeek `user/balance` wire format and inherits the `deepseek-official` endpoint/key configuration. A second provider's balance surface would need its own adapter; there is no multi-provider balance seam today.
- **No automatic polling** — the web widget refreshes on mount and on click; nothing polls the balance endpoint in the background. A deployment wanting a cadence would add a scheduler consumer.
