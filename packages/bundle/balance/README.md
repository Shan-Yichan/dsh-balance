# @yc-ai/dsh-balance

English | [中文](README.zh.md)

Community-maintained DeepSeek Harness plugin. Published under the `@yc-ai` npm scope. Not an official DeepSeek package.

The DeepSeek account-balance surface as an installable profile bundle: the `ctx.balance` service and `/balance` human command from [`@yc-ai/dsh-llm-balance`](../../llm/llm-balance), plus the sidebar balance widget from [`@yc-ai/dsh-client-ui-balance`](../../client/ui-balance). The bundle mounts both rows through the `balance/fetch` Typert Remote, so it needs no core apiproxy entry — a profile that stacks this bundle gets the whole surface.

## Installing

On a stock `dsh` that already ships the Typert Remote client (`ctx.remote.$mount`), add the three packed tarballs to the web profile — the two implementation packages first, then this bundle, so pnpm can resolve the bundle's workspace-rewritten dependencies from the local files rather than the registry:

```sh
dsh plugin --profile web add ./yc-ai-dsh-llm-balance-<version>.tgz
dsh plugin --profile web add ./yc-ai-dsh-client-ui-balance-<version>.tgz
dsh plugin --profile web add ./yc-ai-dsh-balance-<version>.tgz
```

Restart `dsh --profile web` and hard-refresh the browser. The sidebar footer shows the balance action and `/balance` works in any session. The balance follows the profile's own `llm-deepseek` endpoint and key configuration. The core api-remotes assembly does not need a patched rebuild.

In this repository, listing the bundle in a profile's `dsh.profile.bundles` and running `pnpm install` is equivalent:

```json
{
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@yc-ai/dsh-balance"
      ]
    }
  }
}
```

## Model Experience

None, as this package is a static patch-list carrier; it mounts rows whose owning packages register no prompt, message, schema, stream, or tool result.

#### KV Cache effect

The bundle mounts no model request, so it contributes no request tokens and never invalidates any provider cache reuse.

## Known Limitations and Deferred Work

- **One profile step per install** — a profile that wants the balance surface must list this bundle explicitly; base no longer ships it by default.
