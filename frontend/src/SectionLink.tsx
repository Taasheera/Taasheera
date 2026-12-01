import type { AnchorHTMLAttributes, MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { glideTo } from './glide'

// A link to a home page section (/#faq …) that glides there instead of jumping. On the home page it
// scrolls in place and records the address; elsewhere it opens the home page, which glides on arrival.
export default function SectionLink({ section, onClick, ...props }: { section: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const target = pathname === '/' ? document.getElementById(section) : null
    if (target) {
      window.history.pushState(window.history.state, '', `/#${section}`)
      glideTo(target)
    } else {
      navigate('/', { state: { section } })
    }
  }
  return <a href={`/#${section}`} {...props} onClick={go} />
}
