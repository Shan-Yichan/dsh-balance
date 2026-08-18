import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { apply } from '../src/index.ts'

let ctx: Context | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
})

describe('ui-balance node plugin', () => {
  it('mounts with no host-side behavior and no tools', async () => {
    ctx = new Context()
    await ctx.plugin({ apply }).await()
    // The pure-UI plugin must not register anything on the host context.
    expect(ctx.get('balance')).toBeUndefined()
  })
})
