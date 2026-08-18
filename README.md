# DSH Balance Plugin

English | [中文](README.zh.md)

Community-maintained DeepSeek Harness plugin published under the `@yc-ai` npm scope. This is not an official DeepSeek package.

This repository independently builds and tests three packages:

- `@yc-ai/dsh-llm-balance`: host balance service, `/balance` command, and `balance/fetch` Typert Remote.
- `@yc-ai/dsh-client-ui-balance`: sidebar balance action for the web client.
- `@yc-ai/dsh-balance`: profile bundle that installs the host and client plugins.

## Development

Requirements: Node.js `^22.19.0 || >=24.0.0` and pnpm `11.7.0`.

```sh
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm publint
pnpm run pack
pnpm run scan:artifacts
```

Release candidates must also pass a clean DSH runtime boot from their packed
tarballs. The gate creates an isolated `DSH_HOME`, boots a baseline web
profile, installs the candidate packages, boots the candidate, fetches its
client entry, and optionally opens it in a real Chromium browser:

```sh
pnpm runtime:boot -- \
  --dsh-root /path/to/deepseek-harness \
  --expected-version <version> \
  --package /path/to/dsh-llm-balance.tgz \
  --package /path/to/dsh-client-ui-balance.tgz \
  --package /path/to/dsh-balance.tgz \
  --browser-executable /path/to/Chromium
```

The gate rejects unsupported Node releases before booting DSH.

The UI `./client` export is a DSH loader factory: its `.js` file contains a CommonJS factory wrapped in `window.__ModuleLoader__.load(...)`. It is fetched and executed by the DSH client loader, not imported by Node as ordinary ESM.

## License

MIT. The extracted plugin retains the original DeepSeek Harness copyright and license terms; see [LICENSE](LICENSE).
