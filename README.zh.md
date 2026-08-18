# DSH Balance Plugin

[English](README.md) | 中文

这是由社区维护、发布在 `@yc-ai` npm scope 下的 DeepSeek Harness 插件，并非 DeepSeek 官方软件包。

本仓库独立构建和测试三个软件包：

- `@yc-ai/dsh-llm-balance`：Host 余额服务、`/balance` 命令与 `balance/fetch` Typert Remote。
- `@yc-ai/dsh-client-ui-balance`：Web 客户端侧边栏余额入口。
- `@yc-ai/dsh-balance`：安装 Host 与客户端插件的 profile bundle。

## 开发

要求 Node.js `^22.19.0 || >=24.0.0` 与 pnpm `11.7.0`。

```sh
pnpm install
pnpm build
pnpm typecheck
pnpm test
pnpm publint
pnpm run pack
pnpm run scan:artifacts
```

发布候选还必须通过基于 packed tarball 的 clean DSH runtime boot。该门会创建隔离的
`DSH_HOME`，先启动 baseline Web profile，再安装候选包并启动候选，获取其客户端
入口；还可选择在真实 Chromium 浏览器中打开页面：

```sh
pnpm runtime:boot -- \
  --dsh-root /path/to/deepseek-harness \
  --expected-version <version> \
  --package /path/to/dsh-llm-balance.tgz \
  --package /path/to/dsh-client-ui-balance.tgz \
  --package /path/to/dsh-balance.tgz \
  --browser-executable /path/to/Chromium
```

该门会在启动 DSH 前拒绝不受支持的 Node 版本。

UI 的 `./client` export 是 DSH loader factory：扩展名为 `.js` 的文件包含由 `window.__ModuleLoader__.load(...)` 包装的 CommonJS factory。它由 DSH 客户端 loader 获取并执行，不作为普通 ESM 被 Node 导入。

## 许可证

MIT。本仓库保留抽取自 DeepSeek Harness 的原始版权与许可条款，详见 [LICENSE](LICENSE)。
