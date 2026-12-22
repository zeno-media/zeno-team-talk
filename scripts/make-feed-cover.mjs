// Draws public/feed-cover.jpg, the artwork of every fan's podcast feed.
// Usage: node scripts/make-feed-cover.mjs
import sharp from 'sharp'

const blocks = Array.from({ length: 16 }, (_, r) =>
  Array.from({ length: 9 }, (_, c) => `<rect x="${c * 200 - (r % 2) * 100}" y="${r * 100}" width="196" height="96" fill="#eef2ec"/>`).join(''),
).join('')
const pennant = (x, y, s, a, b, rot) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 0L186 46L0 92Z" fill="${a}"/><path d="M0 0L18 4.45V87.55L0 92Z" fill="${b}"/><path d="M25 12L162 46L25 80Z" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.6" stroke-dasharray="5 4"/></g>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1500" viewBox="0 0 1500 1500">
<rect width="1500" height="1500" fill="#d3dbd1"/>${blocks}
<rect y="1130" width="1500" height="90" fill="#0f5a3a"/><rect y="1240" width="1500" height="50" fill="#f6b92b"/><rect y="1330" width="1500" height="170" fill="#d9a566"/>
${pennant(130, 110, 3.9, '#0f5a3a', '#f6b92b', 4)}${pennant(790, 170, 3.3, '#b3261e', '#fff', -5)}
<g font-family="Rockwell, 'Roboto Slab', Georgia, serif" font-weight="800" fill="#16241c" text-anchor="middle"><text x="750" y="800" font-size="270">TEAM</text><text x="750" y="1050" font-size="270">TALK</text></g></svg>`
await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile('public/feed-cover.jpg')
