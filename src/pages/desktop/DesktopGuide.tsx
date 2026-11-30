import { useMemo, useSyncExternalStore } from 'react'
import type { Navigate } from '../../app/navigation/AppNavigation'
import { buildQrSvgData, formatDisplayUrl } from './qrCode'
import './DesktopGuide.css'

const FALLBACK_URL = 'https://moon-walker.vercel.app/'

function subscribeLocation(onStoreChange: () => void) {
  window.addEventListener('popstate', onStoreChange)
  window.addEventListener('hashchange', onStoreChange)
  return () => {
    window.removeEventListener('popstate', onStoreChange)
    window.removeEventListener('hashchange', onStoreChange)
  }
}

function getCurrentUrl(): string {
  return window.location.href
}

export function DesktopGuide({ navigate }: { navigate?: Navigate }) {
  const currentUrl = useSyncExternalStore(subscribeLocation, getCurrentUrl, () => FALLBACK_URL)
  const qr = useMemo(() => buildQrSvgData(currentUrl), [currentUrl])
  const displayUrl = formatDisplayUrl(currentUrl)

  return <main className="desktop-guide">
    <section className="desktop-guide-card" aria-labelledby="desktop-guide-title">
      <p className="desktop-guide-brand">MOON WALKER</p>
      <h1 id="desktop-guide-title">月を探しにいこう</h1>
      <p className="desktop-guide-copy">
        moon-walkerはスマートフォンで<br className="desktop-guide-break" />月の方向を探すためのアプリです。
        <br />下のQRコードをスマートフォンで読み取って、<br className="desktop-guide-break" />月を探してみてください。
      </p>
      <div className="desktop-guide-qr-frame">
        <svg
          className="desktop-guide-qr"
          role="img"
          aria-label="moon-walkerを開くQRコード"
          data-qr-url={qr.encodedUrl}
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          width="224"
          height="224"
          shapeRendering="crispEdges"
        >
          <rect width={qr.size} height={qr.size} fill="#fff" />
          <path d={qr.path} fill="#000" />
        </svg>
      </div>
      <p className="desktop-guide-scan">スマートフォンで読み取ってください</p>
      <a className="desktop-guide-url" href={currentUrl}>{displayUrl}</a>
      <div className="desktop-guide-experience">
        <p className="desktop-guide-experience-copy">
          PCブラウザでもドラッグ操作で星空や12星座、風景を体験できます。
        </p>
        <button
          type="button"
          className="desktop-guide-experience-btn"
          onClick={() => navigate?.('/experience')}
        >
          PCで体験する
        </button>
        <p className="desktop-guide-experience-note">※ 観測記録とLP獲得はスマートフォン観測のみ対応</p>
      </div>
    </section>
  </main>
}
