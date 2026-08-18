import { Service, type Context } from '@deepseek-ai/cordis'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'

/** Minimal published-client test face backed by the official SlotCore. */
export class SlotRegistry extends Service {
  private readonly core = new SlotCore()

  constructor(ctx: Context) {
    super(ctx, 'slots')
  }

  register(options: object, component: unknown): () => void {
    const dispose = this.core.register(options as never, component as never)
    this.ctx.effect(() => dispose)
    return dispose
  }

  entries(key: string): readonly unknown[] {
    return this.core.entries(key)
  }

  inject(key: string, callback: () => (() => void)): () => void {
    const ctx = this.ctx
    const disposeController = ctx.effect(() => {
      let active: (() => void) | undefined
      let epoch: number | undefined
      const reconcile = (): void => {
        const nextEpoch = this.core.declarationEpoch(key)
        if (active !== undefined && epoch === nextEpoch) return
        active?.()
        active = undefined
        epoch = undefined
        if (this.core.specDynamic(key) === undefined) return
        active = callback()
        epoch = nextEpoch
      }
      const unsubscribe = this.core.subscribeDeclaration(key, reconcile)
      reconcile()
      return () => {
        unsubscribe()
        active?.()
      }
    })
    return () => { void disposeController() }
  }
}

export type ClientContext = Context & {
  slots: SlotRegistry
  locale: { register: (namespace: string, dictionaries: object) => () => void }
  remote: { $mount: (contribution: object) => Promise<() => Promise<void>> }
}
