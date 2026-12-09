import { useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { pathOf } from '../../../shared/contracts/paths'
import { createBridge } from '../../lib/bridge-host'
import { clearOpenFlag, setOpenFlag, type ViewSummary } from '../../lib/views'

/** 枠と画面下部のメニューの間のすき間(px) */
const GAP = 8
/** 枠の高さの下限(小さい画面は画面ごと少しスクロールする) */
const MIN_HEIGHT = 320

/**
 * ビューの枠(基盤 §13): `<iframe sandbox="allow-scripts">` に枠の API の HTML を読み、読み込むたびに MessageChannel のポートを 1 本渡す。
 * ポートは開いたビューと version に結び付けたブリッジ(表 VB)につなぐ。読み込み直す・閉じると前のポートを閉じ、処理中の応答を捨てる。
 * 出している間は端末にフラグを残す(表 VF。ビューが PWA ごと固めたとき、次に開いたアプリが知らせる)。
 * 呼び手は key に id と version を渡す(替わったら枠ごと作り直す)
 */
export function ViewFrame({ view, onConflict }: { view: ViewSummary; onConflict: () => void }) {
  const navigate = useNavigate()
  const frame = useRef<HTMLIFrameElement>(null)
  const current = useRef<{ close: () => void } | null>(null)
  // 処理中の要求の数は、枠が読み込み直しても数え続ける(ビューが読み込み直して上限を逃れない)
  const slots = useRef({ inFlight: 0 })
  // 開いたブリッジから呼ぶので、最新の関数を読む(呼び手が毎回新しい関数を渡しても枠を開き直さない)
  const latest = useRef({ navigate, onConflict })
  useLayoutEffect(() => {
    latest.current = { navigate, onConflict }
  })

  const connect = () => {
    current.current?.close()
    const target = frame.current?.contentWindow
    if (target === null || target === undefined) return
    const channel = new MessageChannel()
    const bridge = createBridge({
      viewId: view.id,
      version: view.version,
      open: (recordId) => void latest.current.navigate(`/r/${recordId}`),
      onConflict: () => latest.current.onConflict(),
    }, slots.current)
    channel.port1.onmessage = (e: MessageEvent<unknown>) =>
      void bridge.handle(e.data).then((reply) => {
        if (reply !== null) channel.port1.postMessage(reply)
      })
    current.current = {
      close: () => {
        bridge.close()
        channel.port1.close()
      },
    }
    // sandbox の枠はオリジンが無い(opaque)ので、宛先は '*'。親の CSP が枠を同じオリジンの外へ移させない(基盤 §13)
    target.postMessage({ type: 'chatpinet-bridge', bridgeVersion: view.bridgeVersion }, '*', [channel.port2])
  }

  // 閉じる(画面を離れる・別のビューか version に替わる = key)と、ポートを閉じる
  useEffect(
    () => () => {
      current.current?.close()
      current.current = null
    },
    [],
  )

  // 開いているフラグ(VF1・VF2): 枠を出すと付け、離れる・裏に回ると消す(表に戻れば付け直す)
  useEffect(() => {
    const raise = () => setOpenFlag(localStorage, { viewId: view.id, name: view.name })
    const onVisibility = () => (document.visibilityState === 'hidden' ? clearOpenFlag(localStorage) : raise())
    raise()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearOpenFlag(localStorage)
    }
  }, [view.id, view.name])

  // 枠の高さ = 枠の頭から画面下部のメニューの上まで(枠の中は枠がスクロールする)
  useLayoutEffect(() => {
    const el = frame.current
    if (el === null) return
    const fit = () => {
      const bottom = document.querySelector('.bottom-tabs')?.getBoundingClientRect().top ?? innerHeight
      el.style.height = `${Math.max(MIN_HEIGHT, Math.floor(bottom - el.getBoundingClientRect().top - GAP))}px`
    }
    fit()
    addEventListener('resize', fit)
    // 画面下部のメニューは自分の行を読み終えてから描かれる(main の隣に足される)
    const main = el.closest('main')
    const watch = new MutationObserver(fit)
    if (main?.parentElement) watch.observe(main.parentElement, { childList: true })
    // 枠の上に「直されました」の知らせが出入りすると枠の頭が動くので、main の大きさが変わったら次の描画で合わせ直す
    // (合わせ直すと main の大きさがまた変わるので、同じ描画の中で直さない = ResizeObserver の繰り返しの警告を出さない)
    let raf = 0
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(fit)
    })
    if (main) resize.observe(main)
    return () => {
      removeEventListener('resize', fit)
      watch.disconnect()
      resize.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <iframe
      ref={frame}
      className="view-frame"
      title={view.name}
      sandbox="allow-scripts"
      src={`${pathOf('GET /api/views/:viewId/frame', { viewId: view.id })}?version=${view.version}`}
      onLoad={connect}
    />
  )
}
