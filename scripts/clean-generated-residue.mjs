import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
await Promise.all([
  rm(resolve(root, 'packages/llm/llm-balance/lib/typert.remote-client.d.ts.map'), { force: true }),
  rm(resolve(root, 'packages/llm/llm-balance/lib/tsconfig.tsbuildinfo'), { force: true }),
  rm(resolve(root, 'packages/client/ui-balance/lib/tsconfig.tsbuildinfo'), { force: true }),
  rm(resolve(root, 'packages/bundle/balance/lib/tsconfig.tsbuildinfo'), { force: true }),
])
