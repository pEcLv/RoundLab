import type { Settings } from '../storage/local'

export function Crosshair({ color, size, gap, thickness }: Settings['crosshair']) {
  const reach = size + gap + 2
  const bars = [
    [gap, -thickness / 2, size, thickness],
    [-gap - size, -thickness / 2, size, thickness],
    [-thickness / 2, gap, thickness, size],
    [-thickness / 2, -gap - size, thickness, size],
  ]
  return (
    <svg
      className="crosshair"
      width={reach * 2}
      height={reach * 2}
      viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`}
      aria-hidden="true"
    >
      {bars.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={color} stroke="#10191c" strokeWidth={1} paintOrder="stroke" />
      ))}
    </svg>
  )
}
