// Glide to a section over about 0.7s with an ease-in-out curve. Done by hand rather than with
// behavior: 'smooth', which some browsers (and embedded previews) turn into an instant jump.
export function glideTo(target: HTMLElement) {
  const offset = parseFloat(getComputedStyle(target).scrollMarginBlockStart) || 0
  const start = window.scrollY
  const end = Math.max(0, target.getBoundingClientRect().top + start - offset)
  const distance = end - start
  if (Math.abs(distance) < 2) return () => {}
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo(0, end)
    return () => {}
  }
  const duration = Math.min(1100, 450 + Math.abs(distance) * 0.12)
  const began = performance.now()
  let frame = 0
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
  const step = (now: number) => {
    const t = Math.min(1, (now - began) / duration)
    window.scrollTo(0, start + distance * ease(t))
    if (t < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
  // A wheel or touch from the traveler stops the glide so the page never fights them.
  const stop = () => cancelAnimationFrame(frame)
  window.addEventListener('wheel', stop, { once: true, passive: true })
  window.addEventListener('touchstart', stop, { once: true, passive: true })
  return () => {
    stop()
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchstart', stop)
  }
}

