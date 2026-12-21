import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { pathOf } from '../../../shared/contracts/paths'
import { useBackHere } from '../../lib/back'
import { createBridge } from '../../lib/bridge-host'
import { useFitAboveTabs } from '../../lib/fit-above-tabs'
import { clearOpenFlag, setOpenFlag, type ViewSummary } from '../../lib/views'

/** 枠の高さの下限(小さい画面は画面ごと少しスクロールする) */
const MIN_HEIGHT = 320
const frameTop = (el: HTMLElement) => el.getBoundingClientRect().top
const fitFrame = (el: HTMLElement, avail: number) => {
  el.style.height = `${Math.max(MIN_HEIGHT, Math.floor(avail))}px`
}

/**
 * ビューの枠(基盤 §13): `<iframe sandbox="allow-scripts">` に枠の API の HTML を読み、読み込むたびに MessageChannel のポートを 1 本渡す。
 * ポートは開いたビューと version に結び付けたブリッジ(表 VB)につなぐ。読み込み直す・閉じると前のポートを閉じ、処理中の応答を捨てる。
 * 出している間は端末にフラグを残す(表 VF。ビューが PWA ごと固めたとき、次に開いたアプリが知らせる)。
 * 呼び手は key に id と version を渡す(替わったら枠ごと作り直す。onConflict もその枠のものなので、最初の描画のものを使い続ける)
 */
export function ViewFrame({ view, onConflict }: { view: ViewSummary; onConflict: () => void }) {
  // createBrowserRouter の navigate は描画をまたいで同じ
  const navigate = useNavigate()
  // 枠から開いたレコードの画面の戻る(‹)でこのビューへ戻る(枠は key ごとに作り直すので、最初の描画の URL でよい)
  const here = useBackHere()
  const frame = useRef<HTMLIFrameElement>(null)
  const [bridge] = useState(() => createBridge({ viewId: view.id, version: view.version, open: (recordId) => void navigate(`/r/${recordId}`, { state: here }), onConflict }))
  const closePort = useRef<(() => void) | null>(null)

  const connect = () => {
    closePort.current?.()
    const target = frame.current?.contentWindow
    if (target === null || target === undefined) return
    const channel = new MessageChannel()
    const port = bridge.connect()
    channel.port1.onmessage = (e: MessageEvent<unknown>) =>
      void port.handle(e.data).then((reply) => {
        if (reply !== null) channel.port1.postMessage(reply)
      })
    closePort.current = () => {
      port.close()
      channel.port1.close()
    }
    // sandbox の枠はオリジンが無い(opaque)ので、宛先は '*'。親の CSP が枠を同じオリジンの外へ移させない(基盤 §13)
    target.postMessage({ type: 'chatpinet-bridge', bridgeVersion: view.bridgeVersion }, '*', [channel.port2])
  }

  // 閉じる(画面を離れる・別のビューか version に替わる = key)と、ポートを閉じる
  useEffect(() => () => closePort.current?.(), [])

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
  useFitAboveTabs(frame, frameTop, fitFrame)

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
