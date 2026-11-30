import { onMounted, onUnmounted, type Ref } from 'vue'

export interface ScrollRevealOptions {
  enabled?: boolean
  threshold?: number
  rootMargin?: string
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function revealElement(el: Element) {
  el.setAttribute('data-revealed', 'true')
}

/**
 * Observes one or more elements and sets `data-revealed="true"` once when
 * each enters the viewport. Honors `prefers-reduced-motion: reduce`.
 */
export function useScrollReveal(
  target: Ref<HTMLElement | null> | Ref<HTMLElement[]>,
  options: ScrollRevealOptions = {},
) {
  let observer: IntersectionObserver | undefined

  onMounted(() => {
    if (options.enabled === false) return

    const value = target.value
    const elements = Array.isArray(value) ? value : value ? [value] : []
    if (!elements.length) return

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      for (const el of elements) revealElement(el)
      return
    }

    const remaining = new Set<Element>(elements)

    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting && entry.intersectionRatio <= 0) continue
          revealElement(entry.target)
          observer?.unobserve(entry.target)
          remaining.delete(entry.target)
        }
        if (remaining.size === 0) {
          observer?.disconnect()
          observer = undefined
        }
      },
      {
        threshold: options.threshold ?? 0.12,
        rootMargin: options.rootMargin ?? '0px 0px -40px 0px',
      },
    )

    for (const el of elements) {
      observer.observe(el)
    }
  })

  onUnmounted(() => {
    observer?.disconnect()
    observer = undefined
  })
}
