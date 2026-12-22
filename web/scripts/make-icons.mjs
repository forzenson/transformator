// Generates the PWA icons in public/ from one hand-written SVG (a target with
// a check mark). Run with `npm run icons` after changing the drawing; the
// output is committed.
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const THEME = '#0a100d'
const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url))

// `pad` shrinks the drawing towards the centre: maskable icons need their
// content inside the middle 80% so launchers can crop them to any shape.
function svg({ rounded = true, pad = 0 } = {}) {
  const s = 1 - pad
  const t = (256 * pad).toFixed(1)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="${THEME}"/>
  <g transform="translate(${t} ${t}) scale(${s})" fill="none" stroke="#beee62" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="256" cy="256" r="150" stroke-width="32"/>
    <circle cx="256" cy="256" r="70" stroke-width="32" opacity="0.55"/>
    <path d="M196 262l44 44 92-100" stroke-width="40"/>
  </g>
</svg>
`
}

const png = (source, size, name) =>
  sharp(Buffer.from(source)).resize(size, size).png().toFile(out(name))

await writeFile(out('favicon.svg'), svg())
await png(svg(), 192, 'pwa-192x192.png')
await png(svg(), 512, 'pwa-512x512.png')
await png(svg({ rounded: false, pad: 0.2 }), 512, 'maskable-512x512.png')
await png(svg({ rounded: false, pad: 0.1 }), 180, 'apple-touch-icon.png')
console.log('icons written to public/')
