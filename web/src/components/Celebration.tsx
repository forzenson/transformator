import { createPortal } from 'react-dom'

const colors = ['bg-lime', 'bg-aqua', 'bg-white', 'bg-crimson', 'bg-teal']
/** Spread by the golden angle: even, yet without a visible pattern. */
const pieces = Array.from({ length: 28 }, (_, i) => {
  const angle = i * 2.4
  const far = 90 + ((i * 37) % 100)
  return {
    color: colors[i % colors.length]!,
    style: {
      '--x': `${Math.round(Math.cos(angle) * far)}px`,
      '--y': `${Math.round(Math.sin(angle) * far)}px`,
      '--turn': `${(i * 83) % 360}deg`,
    } as React.CSSProperties,
  }
})

/** A short burst of confetti over the screen; it takes no taps and is not there with less motion. */
export function Celebration() {
  return createPortal(
    <div
      aria-hidden="true"
      data-testid="celebration"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden"
    >
      {pieces.map((p, i) => (
        <span
          key={i}
          style={p.style}
          className={`absolute top-[38%] left-1/2 h-4 w-2.5 animate-burst rounded-xs outline-1 outline-onyx/30 ${p.color}`}
        />
      ))}
    </div>,
    document.body,
  )
}
