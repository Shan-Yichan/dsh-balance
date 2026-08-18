import type { Context } from '@deepseek-ai/cordis'

/** Dictionary lifecycle face needed by the browser plugin composition test. */
export class LocaleRuntime {
  constructor(_ctx: Context) {}

  register(_namespace: string, _dictionaries: object): () => void {
    return () => {}
  }
}
