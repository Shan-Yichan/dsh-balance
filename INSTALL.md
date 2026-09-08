# DSH Balance 插件安装指南

DeepSeek Harness（DSH）侧边栏余额插件：在侧边栏底部显示一个紧凑的 DeepSeek 账户余额胶囊（如 `CNY 75.82`），点击胶囊即可刷新余额。

本指南面向**使用者**（安装已发布的 npm 包）。如需从源码开发/发布，参见仓库各包的 README。

---

## 前置条件

| 依赖 | 要求 |
| --- | --- |
| DSH（DeepSeek Harness） | 已安装并可启动 web profile（DSH.app 或 dsh-runtime 源码检出均可） |
| Node.js | `^22.19.0 \|\| >=24.0.0`（DSH 运行时引擎要求；Node 23 不支持） |
| npm 登录 | **不需要** —— 插件发布在 npm 公开 registry（`@yc-ai` scope，public） |

---

## 一、安装

一条命令安装 bundle 层，它会自动带上另外两个实现包（`@yc-ai/dsh-client-ui-balance`、`@yc-ai/dsh-llm-balance`）：

```bash
dsh plugin --profile web add @yc-ai/dsh-balance@0.1.0-rc.7
```

> ⚠️ **必须锁定版本 `@0.1.0-rc.7`**。
> 当前 npm 上 `latest` tag 仍是 `0.1.0-rc.5`（旧版 UI），裸包名会装到旧版。
> 也可以写 `@next`（next tag = rc.7），但精确版本更可复现。

如果你的环境里 `dsh` 命令不在 PATH（例如 macOS 上安装的是 DSH.app），直接用内置运行时调用：

```bash
node "/Applications/DSH.app/Contents/Resources/dsh-runtime/lib/bin.js" \
  plugin --profile web add @yc-ai/dsh-balance@0.1.0-rc.7
```

安装成功后会看到类似输出（三个包均为 rc.7）：

```text
+ @yc-ai/dsh-balance 0.1.0-rc.7
  @yc-ai/dsh-client-ui-balance 0.1.0-rc.7
  @yc-ai/dsh-llm-balance 0.1.0-rc.7
```

---

## 二、验证安装

```bash
node -e "console.log(require(require('os').homedir() + '/.dsh/profiles/web/node_modules/@yc-ai/dsh-balance/package.json').version)"
# 期望输出：0.1.0-rc.7
```

然后**刷新（或重启）DSH Web GUI**：侧边栏底部应出现一个小的余额胶囊。胶囊只占自身文本宽度，不带图标，不占满整行；点击胶囊即触发一次余额刷新（刷新期间文本保持不变、胶囊轻微变暗并禁用重复点击）。

侧边栏折叠为窄栏（rail）时胶囊自动隐藏，展开后恢复。

---

## 三、配置 DeepSeek API Key

没有 API Key 时胶囊显示「余额不可用：未配置 API Key」。两种方式任选其一：

1. **DSH Web 的 Models 页面**写入 DeepSeek API Key（写入 credentials 服务，推荐）；
2. 在启动 DSH 的环境中导出环境变量：

   ```bash
   export DEEPSEEK_API_KEY=sk-xxxxxxxx
   ```

配置后点击胶囊刷新，即可看到实际余额（如 `CNY 75.82`）。若余额不足以调用 API，金额文本会变为警告色。

---

## 四、升级与卸载

```bash
# 升级到新版本（示例：rc.8 发布后）
dsh plugin --profile web add @yc-ai/dsh-balance@0.1.0-rc.8

# 卸载
dsh plugin --profile web remove @yc-ai/dsh-balance
```

升级/卸载后同样需要刷新或重启 DSH Web GUI 生效。

---

## 五、常见问题

| 现象 | 原因与处理 |
| --- | --- |
| 装成了旧版 UI | 未锁版本，装到了 `latest`=rc.5。重新 `add @yc-ai/dsh-balance@0.1.0-rc.7` 覆盖 |
| 胶囊显示「未配置 API Key」 | 见第三节，配置 Key 后点击胶囊刷新 |
| 胶囊显示「余额获取失败」 | DeepSeek API 请求失败（Key 无效/网络问题）。点击胶囊可重试 |
| 刷新后侧边栏没变化 | 浏览器缓存或进程未重启：强制刷新页面，仍无效则重启 DSH.app / `dsh web` |
| `dsh: command not found` | 使用第一节中的 `node ".../lib/bin.js"` 方式调用内置运行时 |

---

## 附：插件组成

| 包 | 职责 |
| --- | --- |
| `@yc-ai/dsh-balance` | 可安装的 profile bundle 层（安装入口） |
| `@yc-ai/dsh-llm-balance` | Host 侧：`ctx.balance` 服务、`/balance` 命令、DeepSeek API 请求 |
| `@yc-ai/dsh-client-ui-balance` | 浏览器侧：侧边栏余额胶囊 UI（`sidebar.footer.action` slot） |

当前版本：`0.1.0-rc.7`（npm `next` tag）。
