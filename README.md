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

The UI `./client` export is a DSH loader factory: its `.js` file contains a CommonJS factory wrapped in `window.__ModuleLoader__.load(...)`. It is fetched and executed by the DSH client loader, not imported by Node as ordinary ESM.

## License

MIT. The extracted plugin retains the original DeepSeek Harness copyright and license terms; see [LICENSE](LICENSE).
