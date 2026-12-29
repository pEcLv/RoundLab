import type { Settings } from '../storage/local'
import type { RunInfo } from '../trainer/TrainerStage'

export function Conditions({ settings, info }: { settings: Settings; info: RunInfo }) {
  return (
    <p className="hint conditions">
      本次条件：{settings.calibrated ? '已校准' : '未校准'}，转一圈 {Math.round(360 / settings.degPerCount)} 个计数，水平 FOV{' '}
      {settings.hFovDeg}°，{info.input === 'raw' ? '原始鼠标输入' : '鼠标位移可能带系统加速'}
      {info.frameP95 !== null && `，帧间隔 P95 ${info.frameP95.toFixed(1)} ms`}。只和条件相同的成绩对比。
    </p>
  )
}
