import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const dir = dirname(fileURLToPath(import.meta.url))
const target = process.env.API_PROXY_TARGET

if (!target) {
  console.error('Error: API_PROXY_TARGET is not set. Set it before running the build.')
  process.exit(1)
}

const template = readFileSync(join(dir, '../vercel.template.json'), 'utf8')
const output = template.replaceAll('{{API_PROXY_TARGET}}', target)
writeFileSync(join(dir, '../vercel.json'), output)
console.log(`vercel.json written (target: ${target})`)
