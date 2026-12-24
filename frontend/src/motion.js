// GSAP runtime: register once; all animations are scoped to React component refs.
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { prefersReducedMotion } from './typewriter'

gsap.registerPlugin(useGSAP)
export { gsap, useGSAP, prefersReducedMotion }

// Use opacity/transform only; do not shift the document layout during reveal.
export function revealInOrder(targets, options = {}) {
  if (!targets.length || prefersReducedMotion()) return
  return gsap.fromTo(targets, { opacity: 0, y: 12 }, {
    opacity: 1, y: 0, duration: .42, ease: 'power2.out', stagger: .075,
    clearProps: 'opacity,transform', ...options,
  })
}
