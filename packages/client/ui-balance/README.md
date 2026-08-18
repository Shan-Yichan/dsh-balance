# @yc-ai/dsh-client-ui-balance

English | [中文](README.zh.md)

Community-maintained DeepSeek Harness plugin. Published under the `@yc-ai` npm scope. Not an official DeepSeek package.

Sidebar balance action for the dsh web GUI: one action in the sidebar footer (`sidebar.footer.action`) that shows the DeepSeek account balance as a compact, fit-content amount pill — no icons, and it claims only its own text width so sibling footer UI keeps the rest of the row — and refreshes on click. The folded 56px rail is too narrow for the amount text, so the pill hides there. The data rides the `balance/fetch` Typert Remote; this plugin mounts the generated `@yc-ai/dsh-llm-balance/remote` contribution on `ctx.remote`, so a profile that stacks the opt-in balance bundle does not need the core api-remotes assembly to list that namespace. The widget holds no state beyond its local fetch lifecycle.

The amount text turns warning-colored when the provider reports the balance insufficient for API calls, and the label explains a missing API key (`MISSING_CREDENTIAL`) versus a transient failure. While a refresh is in flight the pill keeps the settled text (disabled, slightly dimmed) so its width never jumps.

The `./client` export is a CommonJS-shaped factory artifact for the DSH browser `__ModuleLoader__`, not a normal Node.js CommonJS entry. Its package remains ESM; consumers should let the DSH loader evaluate this browser artifact.

## Model Experience

None, as this package renders the host-computed `balance/fetch` value for a human and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

The widget performs no model request, so it contributes no request tokens and never invalidates any provider cache reuse.

## Known Limitations and Deferred Work

- **Amount only in the footer** — the action shows the total balance per currency; granted and topped-up splits are not rendered in the web UI (the `/balance` command text carries them). A detail popover would be a future addition.
- **No automatic polling** — refresh happens on mount and on click; nothing polls the balance endpoint in the background.
