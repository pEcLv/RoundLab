import { useState } from 'react'
import { fovFromHorizontal } from '../domain/angle'
import { importChallenge, MAX_CHALLENGE_BYTES } from '../domain/challenge'
import type { Drill } from '../domain/schema'
import type { Settings } from '../storage/local'
import { drillTitle } from '../ui/format'

export function ChallengePage({ settings, onStart }: { settings: Settings; onStart: (d: Drill) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [drill, setDrill] = useState<Drill | null>(null)

  const check = (value: string) => {
    const r = importChallenge(value, fovFromHorizontal(settings.hFovDeg))
    setDrill(r.ok ? r.drill : null)
    setError(r.ok ? '' : r.message)
  }

  return (
    <div className="narrow">
      <h1>打开挑战</h1>
      <p>挑战文件只包含一个转枪角度和靶子大小，没有玩家、地图或比赛信息。练完后可以在成绩页导出自己的。</p>
      <div className="row">
        <label className="button file">
          选择挑战文件
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              // 先看大小再读，避免把无关的大文件整份读进来
              const value = f.size > MAX_CHALLENGE_BYTES ? null : await f.text()
              setText(value ?? '')
              if (value === null) {
                setDrill(null)
                setError('文件超过 16 KB，不是挑战文件。')
              } else check(value)
            }}
          />
        </label>
      </div>
      <label className="paste">
        或粘贴内容
        <textarea
          rows={8}
          value={text}
          spellCheck={false}
          onChange={(e) => {
            // 内容变了，上一次的检查结果就不再对应它
            setText(e.target.value)
            setDrill(null)
            setError('')
          }}
        />
      </label>
      <button disabled={!text.trim()} onClick={() => check(text)}>
        检查内容
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      {drill && (
        <div className="challenge" role="status">
          <p className="angle">{drillTitle(drill)}</p>
          <p>靶半径 {drill.radiusDeg}°，共十次，每次限时 2 秒。</p>
          <button className="primary" onClick={() => onStart(drill)}>
            开始挑战
          </button>
        </div>
      )}
    </div>
  )
}
