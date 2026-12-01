import { readFile, writeFile } from 'node:fs/promises'

const tokenFile = new URL('../apps/web/tokens/silver-mist.tokens.json', import.meta.url)
const cssFile = new URL('../apps/web/src/tokens.css', import.meta.url)
const tokens = JSON.parse(await readFile(tokenFile, 'utf8'))

function cssValue(token) {
  const value = token.$value
  if (token.$type === 'color') return value.hex
  if (token.$type === 'cubicBezier') return `cubic-bezier(${value.join(', ')})`
  return `${value.value}${value.unit}`
}

const semantic = Object.entries(tokens.semantic).map(([key, token]) => {
  const reference = token.$value.match(/^\{primitive\.([a-z0-9-]+)\}$/)?.[1]
  const primitive = tokens.primitive[reference]
  if (!primitive || primitive.$type !== token.$type) {
    throw new Error(`Invalid primitive reference for ${key}`)
  }
  return `  --${key}: ${cssValue(primitive)};`
})

const css = `/* Generated from apps/web/tokens/silver-mist.tokens.json. */\n:root {\n${semantic.join('\n')}\n}\n`
if (process.argv.includes('--check')) {
  if (css !== await readFile(cssFile, 'utf8')) throw new Error('Run npm run generate:tokens')
} else {
  await writeFile(cssFile, css)
}
