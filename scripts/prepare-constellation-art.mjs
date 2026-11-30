import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { join, resolve } from 'node:path'

const SRC_DIR = resolve('scripts/constellation-art-src')
const OUT_DIR = resolve('public/sky-dome/constellations')
const DEFS_PATH = resolve('src/pages/prototypes/sky-dome/constellationArtDefinitions.json')
const CHROME = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const LAYERS = ['outline', 'fill', 'glow']

async function launchChrome(userDataDir) {
  const proc = spawn(CHROME, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] })

  const wsUrl = await new Promise((resolveUrl, reject) => {
    let stderr = ''
    const timer = setTimeout(() => reject(new Error(`Chrome startup timeout: ${stderr}`)), 15000)
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString()
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)
      if (match) {
        clearTimeout(timer)
        resolveUrl(match[1])
      }
    })
    proc.on('exit', code => {
      clearTimeout(timer)
      reject(new Error(`Chrome exited early (${code}): ${stderr}`))
    })
  })
  return { proc, wsUrl }
}

async function rasterizeLayer(ws, svgText, size, activeLayer) {
  let id = 0
  const pending = new Map()
  const onMsg = event => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    }
  }
  ws.addEventListener('message', onMsg)
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const cid = ++id
    pending.set(cid, { resolve: res, reject: rej })
    ws.send(JSON.stringify(sessionId ? { id: cid, method, params, sessionId } : { id: cid, method, params }))
  })
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    await send('Page.enable', {}, sessionId)
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false }, sessionId)
    await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId)
    const hideCss = LAYERS
      .filter(layer => layer !== activeLayer)
      .map(layer => `#layer-${layer}{display:none}`)
      .join('')
    const html = `<!doctype html><html><head><style>body{margin:0;padding:0;background:transparent;overflow:hidden}${hideCss}</style></head><body>${svgText}</body></html>`
    const { frameTree } = await send('Page.getFrameTree', {}, sessionId)
    await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId)
    await new Promise(r => setTimeout(r, 120))
    const { data } = await send('Page.captureScreenshot', { format: 'png', omitBackground: true }, sessionId)
    await send('Target.closeTarget', { targetId })
    return Buffer.from(data, 'base64')
  } finally {
    ws.removeEventListener('message', onMsg)
  }
}

async function main() {
  const defs = JSON.parse(await readFile(DEFS_PATH, 'utf8'))
  await mkdir(OUT_DIR, { recursive: true })
  const tempDir = join(tmpdir(), `mw-art-${Date.now()}`)
  const userDataDir = join(tempDir, 'chrome')
  await mkdir(tempDir, { recursive: true })
  const { proc, wsUrl } = await launchChrome(userDataDir)
  const ws = new WebSocket(wsUrl)
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true })
    ws.addEventListener('error', rej, { once: true })
  })
  try {
    for (const [id, entry] of Object.entries(defs)) {
      const svgPath = join(SRC_DIR, `${id}.svg`)
      const svgText = await readFile(svgPath, 'utf8')
      const layerPaths = {}
      for (const layer of LAYERS) {
        const pngBytes = await rasterizeLayer(ws, svgText, entry.size, layer)
        const pngPath = join(tempDir, `${id}-${layer}.png`)
        await writeFile(pngPath, pngBytes)
        layerPaths[layer] = pngPath
      }
      const webpPath = join(OUT_DIR, `${id}.webp`)
      // Pack 3 independent linear masks into lossless RGBA WebP:
      //   R = crisp outline & interior line art
      //   G = delicate inner fill (clipped inner-rim shading)
      //   B = tight outer contour glow
      //   A = 255 (keeps exact unpremultiplied RGB channels in WebGL)
      execFileSync('python', [
        '-c',
        `from PIL import Image
r = Image.open(r'''${layerPaths.outline}''').convert('RGBA').getchannel('A')
g = Image.open(r'''${layerPaths.fill}''').convert('RGBA').getchannel('A')
b = Image.open(r'''${layerPaths.glow}''').convert('RGBA').getchannel('A')
a = Image.new('L', r.size, 255)
Image.merge('RGBA', (r, g, b, a)).save(r'''${webpPath}''', 'WEBP', lossless=True, method=6)`,
      ])
      const webp = await readFile(webpPath)
      console.log(`${id}: ${entry.size}x${entry.size} 3-layer lossless WebP (${webp.byteLength} bytes)`)
    }
  } finally {
    ws.close()
    proc.kill()
    await new Promise(r => setTimeout(r, 300))
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
