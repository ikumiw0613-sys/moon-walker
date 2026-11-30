// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { encode } from 'uqr'
import { afterEach, describe, expect, it } from 'vitest'
import { DesktopGuide } from './DesktopGuide'
import { buildQrSvgData, formatDisplayUrl } from './qrCode'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let container: HTMLDivElement | undefined
const initialUrl = window.location.href

function renderDesktopGuide() {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root?.render(<DesktopGuide />))
  return container
}

afterEach(() => {
  if (root) act(() => root?.unmount())
  container?.remove()
  root = undefined
  container = undefined
  window.history.replaceState(null, '', initialUrl)
})

describe('qrCode', () => {
  it('generates distinct SVG QR paths matching uqr output with a 3-module quiet zone', () => {
    const urlA = 'https://moon-walker.vercel.app/'
    const urlB = 'https://preview.example.com/ar?lang=ja#moon'
    const qrA = buildQrSvgData(urlA)
    const qrB = buildQrSvgData(urlB)

    expect(qrA.encodedUrl).toBe(urlA)
    expect(qrB.encodedUrl).toBe(urlB)
    expect(qrA.path).not.toBe(qrB.path)

    const matrix = encode(urlA, { ecc: 'M', border: 3 })
    expect(qrA.size).toBe(matrix.size)
    // Quiet zone (3 modules) is empty white; finder pattern starts at (3, 3).
    expect(matrix.data[0][0]).toBe(false)
    expect(matrix.data[2][2]).toBe(false)
    expect(matrix.data[3][3]).toBe(true)
    expect(matrix.data[3][9]).toBe(true)
    expect(matrix.data[9][3]).toBe(true)
  })

  it('falls back cleanly when a URL exceeds QR capacity', () => {
    const hugeUrl = `https://example.com/moon?data=${'a'.repeat(4000)}`
    const qr = buildQrSvgData(hugeUrl)
    expect(qr.encodedUrl).toBe('https://example.com/moon')
    expect(qr.size).toBeGreaterThan(21)
    expect(qr.path.length).toBeGreaterThan(0)
  })

  it('formats display URLs cleanly without protocol or trailing root slash', () => {
    expect(formatDisplayUrl('https://moon-walker.vercel.app/')).toBe('moon-walker.vercel.app')
    expect(formatDisplayUrl('https://example.com/?check=qr')).toBe('example.com/?check=qr')
    expect(formatDisplayUrl('https://preview.example.com/ar?foo=1#top')).toBe('preview.example.com/ar?foo=1#top')
    expect(formatDisplayUrl('http://localhost:5173/')).toBe('localhost:5173')
  })
})

describe('DesktopGuide dynamic QR code', () => {
  it('encodes the current URL and updates on popstate and hashchange', () => {
    window.history.replaceState(null, '', '/custom-path?mode=test')
    const view = renderDesktopGuide()

    const initialHref = window.location.href
    const qr = view.querySelector<SVGSVGElement>('svg.desktop-guide-qr')!
    const link = view.querySelector<HTMLAnchorElement>('a.desktop-guide-url')!
    const firstPath = qr.querySelector('path')!.getAttribute('d')

    expect(qr.getAttribute('data-qr-url')).toBe(initialHref)
    expect(link.getAttribute('href')).toBe(initialHref)
    expect(link.textContent).toContain('/custom-path?mode=test')

    act(() => {
      window.history.replaceState(null, '', '/another-route?x=2')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    const secondHref = window.location.href
    const secondPath = qr.querySelector('path')!.getAttribute('d')
    expect(qr.getAttribute('data-qr-url')).toBe(secondHref)
    expect(link.getAttribute('href')).toBe(secondHref)
    expect(link.textContent).toContain('/another-route?x=2')
    expect(secondPath).not.toBe(firstPath)

    act(() => {
      window.history.replaceState(null, '', '/another-route?x=2#section')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    const thirdHref = window.location.href
    expect(qr.getAttribute('data-qr-url')).toBe(thirdHref)
    expect(link.getAttribute('href')).toBe(thirdHref)
    expect(qr.querySelector('path')!.getAttribute('d')).not.toBe(secondPath)
  })
})
