import { Component, createElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import type { CollectionSection, LunarCollectionDialogProps } from './LunarCollection'

export type CollectionDialogLoaderFn = () => Promise<{ default: ComponentType<LunarCollectionDialogProps> }>

const defaultLoader: CollectionDialogLoaderFn = () =>
  import('./LunarCollection').then(module => ({ default: module.LunarCollectionDialog }))

function FallbackDialog({ title, close, children }: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="lunar-collection"
      aria-labelledby="lunar-collection-fallback-title"
      onCancel={event => { event.preventDefault(); close() }}
    >
      <header className="lunar-collection-header">
        <h2 id="lunar-collection-fallback-title">{title}</h2>
        <button type="button" onClick={close}>閉じる</button>
      </header>
      <div className="lunar-collection-fallback">{children}</div>
    </dialog>
  )
}

function sectionTitle(section: CollectionSection) {
  if (section === 'constellations') return 'CONSTELLATION COLLECTION'
  if (section === 'landscapes') return 'LANDSCAPE COLLECTION'
  return 'LUNAR COLLECTION'
}

class DialogRenderBoundary extends Component<
  { fallback: (retry: () => void) => ReactNode; onRetry: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  private handleRetry = () => {
    this.setState({ failed: false })
    this.props.onRetry()
  }

  render() {
    if (this.state.failed) return this.props.fallback(this.handleRetry)
    return this.props.children
  }
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; component: ComponentType<LunarCollectionDialogProps> }

export function LazyLunarCollectionDialog({
  loader = defaultLoader,
  ...props
}: LunarCollectionDialogProps & { loader?: CollectionDialogLoaderFn }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const title = sectionTitle(props.initialSection ?? 'records')

  useEffect(() => {
    let cancelled = false
    void loader().then(
      module => { if (!cancelled) setState({ status: 'ready', component: module.default }) },
      () => { if (!cancelled) setState({ status: 'error' }) },
    )
    return () => { cancelled = true }
  }, [loader, attempt])

  function retry() {
    setState({ status: 'loading' })
    setAttempt(count => count + 1)
  }

  function renderError(onRetry: () => void) {
    return (
      <FallbackDialog title={title} close={props.close}>
        <p className="lunar-alert" role="alert">
          コレクション画面を読み込めませんでした。通信状態を確認して再試行するか、ページを再読み込みしてください。
        </p>
        <div className="lunar-buttons">
          <button type="button" onClick={onRetry}>再試行</button>
          <button type="button" onClick={props.close}>閉じる</button>
        </div>
      </FallbackDialog>
    )
  }

  if (state.status === 'loading') {
    return (
      <FallbackDialog title={title} close={props.close}>
        <p role="status">コレクションを読み込んでいます…</p>
      </FallbackDialog>
    )
  }

  if (state.status === 'error') {
    return renderError(retry)
  }

  return (
    <DialogRenderBoundary onRetry={retry} fallback={renderError}>
      {createElement(state.component, props)}
    </DialogRenderBoundary>
  )
}
