import { useCallback, useEffect, useRef, useState } from 'react'
import type { Drill } from '../domain/schema'
import { clearResults, groupResults, listResults, type ResultGroup } from '../storage/history'
import { drillTitle, ms, percent } from '../ui/format'

const RECENT = 8
const when = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

export function HistoryPage({ onStart }: { onStart: (d: Drill) => void }) {
  const [groups, setGroups] = useState<ResultGroup[] | null>(null)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const alive = useRef(true)
  const load = useCallback(async () => {
    const { results, readable } = await listResults()
    if (!alive.current) return
    setGroups(groupResults(results))
    if (!readable) setError('读不到浏览器里保存的成绩，这里只有这次打开后的。可以刷新页面再试。')
  }, [])
  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
    }
  }, [load])
  const clear = async () => {
    setError('')
    setAsking(false)
    try {
      await clearResults()
    } catch {
      setError('没能清空浏览器里保存的成绩。请再试一次，或在浏览器设置里清除本站数据。')
    }
    await load()
  }
  const alert = error && <p className="error" role="alert">{error}</p>

  if (!groups) return <p>载入中</p>
  if (groups.length === 0)
    return (
      <div className="narrow">
        <h1>成绩</h1>
        {alert}
        <p>还没有成绩。完成一次热身或十次转枪后会出现在这里。</p>
        <a className="button primary" href="#/warmup">
          开始 60 秒热身
        </a>
      </div>
    )

  return (
    <div className="history">
      <h1>成绩</h1>
      <p>练习内容、校准、FOV 和鼠标输入方式都相同的成绩才放在一起。所有成绩只存在这台电脑上。</p>
      {alert}
      {groups.map((g) => (
        <section key={g.key}>
          <div className="group-head">
            <h2>{g.drill ? drillTitle(g.drill) : '60 秒热身'}</h2>
            {g.drill && <button onClick={() => onStart(g.drill!)}>再练这个角度</button>}
          </div>
          <p className="hint">
            {g.drill && `靶半径 ${g.drill.radiusDeg}°，`}转一圈 {Math.round(360 / g.conditions.degPerCount)} 个计数，水平 FOV {g.conditions.hFovDeg}°，
            {g.conditions.input === 'raw' ? '原始鼠标输入' : '鼠标位移可能带系统加速'}
            {!g.drill && '。每次靶位可能不同，准确率只作参考'}
          </p>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th scope="col">时间</th>
                  <th scope="col">{g.drill ? '首发命中率' : '准确率'}</th>
                  <th scope="col">命中</th>
                  <th scope="col">{g.drill ? '命中耗时中位数' : '开枪'}</th>
                </tr>
              </thead>
              <tbody>
                {g.results.slice(0, RECENT).map((r) => (
                  <tr key={r.at}>
                    <th scope="row">{when.format(r.at)}</th>
                    <td>{percent(r.summary.mode === 'angle' ? r.summary.hitRate : r.summary.accuracy)}</td>
                    <td>{r.summary.hits}</td>
                    <td>{r.summary.mode === 'angle' ? ms(r.summary.medianHitMs) : r.summary.shots}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {g.results.length > RECENT && <p className="hint">共 {g.results.length} 组，这里显示最近 {RECENT} 组。</p>}
        </section>
      ))}
      <section>
        <h2>清空成绩</h2>
        {asking ? (
          <div className="row">
            <span>清空后不能恢复。</span>
            <button className="danger" onClick={clear}>
              确认清空
            </button>
            <button onClick={() => setAsking(false)}>保留</button>
          </div>
        ) : (
          <button onClick={() => setAsking(true)}>清空所有成绩</button>
        )}
      </section>
    </div>
  )
}
