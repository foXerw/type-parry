// Ship the exact production bundle as a standalone, network-free file.
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'
const root = resolve('dist')
const load = (path) => readFileSync(resolve(root, '.' + path))
const mime = {
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain;charset=utf-8',
}
function inline(path) {
  const type = mime[extname(path)]
  if (!type) throw Error('Unsupported asset ' + path)
  return 'data:' + type + ';base64,' + load(path).toString('base64')
}
const notices = ['react', 'react-dom', 'scheduler', 'lucide-react'].map((pkg) => [
  pkg,
  'node_modules/' + pkg + '/LICENSE',
])
notices.push(
  ['Barlow Condensed', 'public/art/barlow-OFL.txt'],
  ['Ma Shan Zheng', 'public/art/ma-shan-zheng-OFL.txt'],
)
writeFileSync(
  'dist/notices.txt',
  notices.map(([title, path]) => title + '\n\n' + readFileSync(path, 'utf8')).join('\n\n'),
)
let html = load('/index.html').toString().replace('<html ', '<html data-portable="true" ')
const script = html.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/)
const style = html.match(/<link [^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/)
if (!script || !style) throw Error('Expected one Vite JS and CSS bundle')
const css = load(style[1])
  .toString()
  .replace(/url\(["']?(\/[^"')]+)["']?\)/g, (_, url) => 'url("' + inline(url) + '")')
const js = load(script[1])
  .toString()
  .replace(
    /([`"'])(\/art\/[\w.-]+|\/mark.svg|\/notices.txt)\1/g,
    (_, q, path) => q + inline(path) + q,
  )
  .replace(/<\/script/gi, '<\\/script')
html = html
  .replace('href="/mark.svg"', 'href="' + inline('/mark.svg') + '"')
  .replace(style[0], () => '<style>' + css + '</style>')
  .replace(script[0], () => '<script type="module">' + js + '</script>')
if (/\/(?:assets|art)\/|\/(?:mark\.svg|notices\.txt)/.test(html))
  throw Error('Unresolved asset in portable build')
writeFileSync('dist/type-parry.html', html)
console.log('Offline edition built: dist/type-parry.html')
