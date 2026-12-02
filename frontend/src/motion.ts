const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Everything bound for one rendered page is tied to this signal and released on the next render. */
type Scope = AbortSignal

/**
 * Slider shared by the hero and the case showcase. Slides are moved with a transform, the first slide is
 * cloned at the end so the loop keeps moving forward, and autoplay pauses on hover, focus and hidden tabs.
 */
function bindSlider(root: HTMLElement, scope: Scope) {
  const track = root.querySelector<HTMLElement>('[data-slider-track]')
  if (!track) return
  const slides = Array.from(track.children) as HTMLElement[]
  const count = slides.length
  const panels = root.querySelectorAll<HTMLElement>('[data-slider-panel]')
  const dots = root.querySelectorAll<HTMLButtonElement>('[data-slider-dot]')
  const interval = Number(root.dataset.interval) || 6000
  let index = 0
  let timer = 0

  const markActive = (active: number) => {
    slides.forEach((slide, position) => {
      slide.classList.toggle('is-current', position === active)
      slide.inert = position !== active
    })
    panels.forEach((panel, position) => {
      panel.classList.toggle('is-current', position === active)
      panel.setAttribute('aria-hidden', String(position !== active))
    })
    dots.forEach((dot, position) => {
      dot.classList.toggle('is-current', position === active)
      dot.setAttribute('aria-current', String(position === active))
    })
  }
  markActive(0)
  if (count < 2) return

  const clone = slides[0].cloneNode(true) as HTMLElement
  clone.setAttribute('aria-hidden', 'true')
  clone.inert = true
  track.append(clone)

  const place = (position: number, animate: boolean) => {
    track.style.transition = animate && !reducedMotion() ? '' : 'none'
    track.style.transform = `translate3d(${-position * 100}%, 0, 0)`
  }

  const go = (target: number) => {
    // Coming from the clone: jump back to the identical first slide before moving on.
    if (index === count) {
      index = 0
      place(0, false)
      void track.offsetWidth
    }
    if (target < 0) {
      place(count, false)
      void track.offsetWidth
      index = count - 1
    } else {
      index = target > count ? 1 : target
    }
    place(index, true)
    markActive(index % count)
  }

  const stop = () => window.clearInterval(timer)
  const start = () => {
    stop()
    if (reducedMotion() || document.hidden || root.matches(':hover') || root.matches(':focus-within')) return
    timer = window.setInterval(() => go(index + 1), interval)
  }

  root.querySelector('[data-slider-prev]')?.addEventListener('click', () => { go(index - 1); start() }, { signal: scope })
  root.querySelector('[data-slider-next]')?.addEventListener('click', () => { go(index + 1); start() }, { signal: scope })
  dots.forEach((dot, position) => dot.addEventListener('click', () => { go(position); start() }, { signal: scope }))
  track.addEventListener('transitionend', (event) => {
    if (event.target === track && index === count) {
      index = 0
      place(0, false)
    }
  }, { signal: scope })

  root.addEventListener('mouseenter', stop, { signal: scope })
  root.addEventListener('mouseleave', start, { signal: scope })
  root.addEventListener('focusin', stop, { signal: scope })
  root.addEventListener('focusout', () => window.setTimeout(start), { signal: scope })
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()), { signal: scope })
  root.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') go(index - 1)
    if (event.key === 'ArrowRight') go(index + 1)
  }, { signal: scope })

  let startX = 0
  let startY = 0
  root.addEventListener('touchstart', (event) => {
    startX = event.touches[0].clientX
    startY = event.touches[0].clientY
    stop()
  }, { signal: scope, passive: true })
  root.addEventListener('touchend', (event) => {
    const deltaX = event.changedTouches[0].clientX - startX
    const deltaY = event.changedTouches[0].clientY - startY
    if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY)) go(index + (deltaX < 0 ? 1 : -1))
    start()
  }, { signal: scope, passive: true })

  scope.addEventListener('abort', stop)
  start()
}

/** Sizes each gallery frame from the picture itself, so nothing is cropped and no empty frame shows. */
function bindNaturalFrames(scope: Scope) {
  document.querySelectorAll<HTMLImageElement>('[data-natural] img').forEach((image) => {
    const apply = () => {
      if (!image.naturalWidth || !image.naturalHeight) return
      image.closest<HTMLElement>('[data-natural]')?.style.setProperty('--ratio', String(image.naturalWidth / image.naturalHeight))
    }
    if (image.complete) apply()
    else image.addEventListener('load', apply, { signal: scope, once: true })
  })
}

// Only plain quantities such as "15+" or "500K+" count up; names such as "ISO 9001" stay as they are.
const countable = (raw: string) => raw.match(/^([0-9][0-9,]*)(\D{0,3})$/)

function animateCounter(element: HTMLElement, delay: number) {
  const raw = element.dataset.countValue || ''
  const match = countable(raw)
  if (!match || reducedMotion()) return
  const target = Number(match[1].replaceAll(',', ''))
  const startedAt = performance.now() + delay
  const step = (now: number) => {
    const progress = Math.max(0, Math.min((now - startedAt) / 1600, 1))
    const value = Math.round(target * (1 - Math.pow(1 - progress, 3)))
    element.textContent = progress < 1 ? `${value.toLocaleString('en-US')}${match[2]}` : raw
    if (progress < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

const REVEAL_VARIANTS: Array<[string, string]> = [
  ['.section-head, .page-hero__stack, .cta-banner, .quality-flow, .faq-list, .case-slider', 'up'],
  ['.split__media, .video-frame, .inquiry-copy, .contact-card, .product-detail__gallery', 'left'],
  ['.split__content, .video-copy, .inquiry-card, .product-detail__info', 'right'],
  ['.natural-item, .certificate-card', 'zoom'],
  ['.product-card, .value-card, .download-card, .testimonial-card, .timeline-item, .stat-card, .legal-card, .sidebar-card, .step-card, .metrics__inner > div', 'up']
]

function bindReveal(scope: Scope) {
  if (reducedMotion() || !('IntersectionObserver' in window)) return
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return
      const element = entry.target as HTMLElement
      element.classList.add('is-visible')
      observer.unobserve(element)
      // Drop the reveal transition once finished so it does not slow down hover effects.
      window.setTimeout(() => element.classList.remove('reveal', 'is-visible'), 1300)
    })
  }, { threshold: 0, rootMargin: '0px 0px -8% 0px' })

  REVEAL_VARIANTS.forEach(([selector, variant]) => {
    document.querySelectorAll<HTMLElement>(`main :is(${selector})`).forEach((element) => {
      const siblings = element.parentElement ? Array.from(element.parentElement.children) : []
      element.classList.add('reveal')
      element.dataset.reveal = variant
      element.style.setProperty('--reveal-delay', `${(siblings.indexOf(element) % 4) * 90}ms`)
      observer.observe(element)
    })
  })
  scope.addEventListener('abort', () => observer.disconnect())
}

/**
 * Counters start from zero and count up once on screen. The figures right under the hero are on screen as
 * soon as a wide window loads, so the count waits for the page to settle and follows the card's reveal;
 * otherwise it would finish unseen while the banner is still loading and only phones would show it.
 */
function bindCounters(scope: Scope) {
  const counters = document.querySelectorAll<HTMLElement>('[data-count-value]')
  if (!('IntersectionObserver' in window) || reducedMotion()) return
  counters.forEach((element) => {
    const match = countable(element.dataset.countValue || '')
    if (match) element.textContent = `0${match[2]}`
  })
  const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return
    const element = entry.target as HTMLElement
    const card = element.parentElement
    const siblings = card?.parentElement ? Array.from(card.parentElement.children) : []
    const stagger = (Math.max(siblings.indexOf(card as Element), 0) % 4) * 90
    animateCounter(element, 350 + stagger)
    observer.unobserve(element)
  }), { threshold: 0.15 })
  const start = () => counters.forEach((element) => observer.observe(element))
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { signal: scope, once: true })
  scope.addEventListener('abort', () => observer.disconnect())
}

/** Scroll-linked effects: header state, reading progress, hero parallax and the timeline connector. */
function bindScroll(scope: Scope) {
  const header = document.querySelector<HTMLElement>('.site-header')
  const progress = document.querySelector<HTMLElement>('.scroll-progress')
  const toTop = document.querySelector<HTMLElement>('.to-top')
  const parallax = document.querySelector<HTMLElement>('[data-parallax]')
  const timeline = document.querySelector<HTMLElement>('.timeline')
  const nodes = timeline ? Array.from(timeline.querySelectorAll<HTMLElement>('.timeline-item')) : []
  let queued = false

  const update = () => {
    queued = false
    const y = window.scrollY
    const range = document.documentElement.scrollHeight - window.innerHeight
    header?.classList.toggle('is-scrolled', y > 12)
    toTop?.classList.toggle('is-visible', y > 700)
    progress?.style.setProperty('transform', `scaleX(${range > 0 ? Math.min(y / range, 1) : 0})`)
    if (parallax && !reducedMotion() && y < window.innerHeight * 1.2) parallax.style.transform = `translate3d(0, ${y * 0.18}px, 0)`
    if (timeline) {
      const box = timeline.getBoundingClientRect()
      const reached = window.innerHeight * 0.72 - box.top
      timeline.style.setProperty('--line-progress', String(Math.max(0, Math.min(reached / box.height, 1))))
      nodes.forEach((node) => node.classList.toggle('is-reached', node.getBoundingClientRect().top < window.innerHeight * 0.72))
    }
  }
  const schedule = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(update)
  }
  window.addEventListener('scroll', schedule, { signal: scope, passive: true })
  window.addEventListener('resize', schedule, { signal: scope })
  update()
}

export function bindMotion(scope: Scope) {
  document.querySelectorAll<HTMLElement>('[data-slider]').forEach((slider) => bindSlider(slider, scope))
  bindNaturalFrames(scope)
  bindReveal(scope)
  bindCounters(scope)
  bindScroll(scope)
}
