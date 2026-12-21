import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shared/styles/global.css'
import App from './app/App.tsx'
import { canAutoUpdateOnLaunch, prepareLaunchUpdate } from './pwa/launchUpdate'
import { registerServiceWorker } from './pwa/registerServiceWorker'

const root = createRoot(document.getElementById('root')!)
const showApp = () => root.render(<StrictMode><App /></StrictMode>)

if (import.meta.env.PROD && canAutoUpdateOnLaunch()) {
  // No interactive observation UI is mounted while activation can reload the page.
  const showLaunchStatus = (message: string) => root.render(
    <main role="status" className="pwa-launch-status">{message}</main>,
  )
  showLaunchStatus('最新版を確認しています…')
  void prepareLaunchUpdate(undefined, undefined, undefined, () => showLaunchStatus('アプリを更新しています…'))
    .then(showApp, showApp)
} else {
  showApp()
  if (import.meta.env.PROD) void registerServiceWorker()
}
