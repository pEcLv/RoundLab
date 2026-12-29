import { lazy, Suspense, useEffect, useState } from 'react'
import { newSeed } from './domain/random'
import type { Launch } from './pages/DrillPage'
import { ChallengePage } from './pages/ChallengePage'
import { HistoryPage } from './pages/HistoryPage'
import { HomePage } from './pages/HomePage'
import { ImportPage } from './pages/ImportPage'
import { ReplayPage } from './pages/ReplayPage'
import { SettingsPage } from './pages/SettingsPage'
import { useMatch } from './review/useMatch'
import { loadSettings, saveSettings, type Settings } from './storage/local'
import { currentRoute, goTo } from './ui/route'

// 训练页带有 three.js，用到时再载入，首页与回放不受影响。
const WarmupPage = lazy(() => import('./pages/WarmupPage').then((m) => ({ default: m.WarmupPage })))
const DrillPage = lazy(() => import('./pages/DrillPage').then((m) => ({ default: m.DrillPage })))
// 解析实验只在开发服务器里提供，生产构建不包含解析器。
const ParserLab = import.meta.env.DEV ? lazy(() => import('./pages/ParserLabPage')) : null

const onImportPage = () => currentRoute() === 'import'
const openReplay = () => goTo('replay')
/** 训练时不显示提示条，免得画面跳动。 */
const TRAINING = ['warmup', 'drill']

const NAV = [
  ['warmup', '热身'],
  ['replay', '复盘'],
  ['history', '成绩'],
  ['settings', '校准与设置'],
] as const

export function App() {
  const [route, setRoute] = useState(currentRoute)
  const [settings, setSettings] = useState(loadSettings)
  const review = useMatch(onImportPage, openReplay)
  const [launch, setLaunch] = useState<Launch | null>(null)

  useEffect(() => {
    const change = () => {
      setRoute(currentRoute())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])

  const updateSettings = (s: Settings) => {
    setSettings(s)
    saveSettings(s)
  }

  const ready = review.status.at === 'ready' ? review.status.match : null

  const start = (l: Launch) => {
    setLaunch(l)
    goTo('drill')
  }

  const page = () => {
    switch (route) {
      case 'warmup':
        return <WarmupPage settings={settings} />
      case 'replay':
        return (
          <ReplayPage
            match={review.match}
            state={review.replay}
            clips={review.clips}
            settings={settings}
            onState={review.setReplay}
            onLoadClip={review.loadClip}
            onExample={review.showExample}
            onSettings={updateSettings}
            onLaunch={start}
          />
        )
      case 'drill':
        return <DrillPage launch={launch} settings={settings} />
      case 'history':
        return <HistoryPage onStart={(d) => start({ drill: { ...d, seed: newSeed() }, back: { route: 'history', label: '回到成绩' } })} />
      case 'challenge':
        return <ChallengePage settings={settings} onStart={(drill) => start({ drill, back: { route: 'challenge', label: '换一个挑战' } })} />
      case 'settings':
        return <SettingsPage settings={settings} onChange={updateSettings} />
      case 'import':
        return <ImportPage status={review.status} onOpen={review.open} onCancel={review.cancel} />
      case 'lab':
        if (ParserLab) return <ParserLab />
    }
    return <HomePage settings={settings} onExample={review.showExample} />
  }

  return (
    <>
      <header className="top">
        <a className="brand" href="#/">
          RoundLab
        </a>
        <nav aria-label="主导航">
          {NAV.map(([id, label]) => (
            <a key={id} href={`#/${id}`} aria-current={route === id ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
      </header>
      {ready && !TRAINING.includes(route) && (
        <div className="notice ready" role="status">
          <span>录像已读完。</span>
          <button onClick={() => review.accept(ready)}>打开录像</button>
        </div>
      )}
      <main key={route} data-route={route || 'home'}>
        <Suspense fallback={<p>载入中</p>}>{page()}</Suspense>
      </main>
      <footer>
        独立项目，与 Valve 及任何参考产品无隶属关系。练习结果不预测实战胜负。{' '}
        <a href="./LICENSE.txt">许可证</a> <a href="./THIRD_PARTY_NOTICES.txt">第三方许可</a>
      </footer>
    </>
  )
}
