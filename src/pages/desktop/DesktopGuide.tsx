import type { Navigate } from '../../app/navigation/AppNavigation'
import './DesktopGuide.css'

const APP_URL = 'https://moon-walker.vercel.app/'

export function DesktopGuide({ navigate }: { navigate?: Navigate }) {
  return <main className="desktop-guide">
    <section className="desktop-guide-card" aria-labelledby="desktop-guide-title">
      <p className="desktop-guide-brand">MOON WALKER</p>
      <h1 id="desktop-guide-title">月を探しにいこう</h1>
      <p className="desktop-guide-copy">
        moon-walkerはスマートフォンで<br className="desktop-guide-break" />月の方向を探すためのアプリです。
        <br />下のQRコードをスマートフォンで読み取って、<br className="desktop-guide-break" />月を探してみてください。
      </p>
      <div className="desktop-guide-qr-frame">
        <img
          className="desktop-guide-qr"
          src="/qrcode_moon-walker.vercel.app.png"
          alt="moon-walkerを開くQRコード"
          width="224"
          height="224"
        />
      </div>
      <p className="desktop-guide-scan">スマートフォンで読み取ってください</p>
      <a className="desktop-guide-url" href={APP_URL}>moon-walker.vercel.app</a>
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
