import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const generated = [
  'packages/llm/llm-balance/lib',
  'packages/client/ui-balance/lib',
  'packages/bundle/balance/lib',
  'packages/llm/llm-balance/tsconfig.tsbuildinfo',
  'packages/client/ui-balance/tsconfig.tsbuildinfo',
  'packages/bundle/balance/tsconfig.tsbuildinfo',
  'packages/llm/llm-balance/src/types.d.ts',
  'packages/llm/llm-balance/src/types.js',
  'yc-ai-dsh-balance-workspace-0.1.0-rc.6.tgz',
]

await Promise.all(generated.map(path => rm(resolve(root, path), { recursive: true, force: true })))
