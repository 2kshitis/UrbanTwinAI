// Motion, hover and haptic feedback for the whole app.
// Everything here works through event delegation and CSS custom properties,
// so no component needs to change to pick it up.

type HapticKind = 'light' | 'medium' | 'success'

const VIBRATION: Record<HapticKind, number | number[]> = {
  light: 8,
  medium: 14,
  success: [10, 40, 12]
}

let iosSwitchLabel: HTMLLabelElement | null = null

/** iPhone Safari has no vibrate API, but toggling a native switch input gives a system haptic. */
function iosHapticLabel(): HTMLLabelElement {
  if (iosSwitchLabel) return iosSwitchLabel
  const label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  label.appendChild(input)
  document.body.appendChild(label)
  iosSwitchLabel = label
  return label
}

/** Short tap feedback on phones. Must run inside a user gesture (a click handler). */
export function haptic(kind: HapticKind = 'light') {
  if (typeof navigator === 'undefined') return
  // Browsers only allow feedback right after a real tap; skip scripted clicks quietly.
  if (navigator.userActivation && !navigator.userActivation.isActive) return
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(VIBRATION[kind])
    return
  }
  if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    iosHapticLabel().click()
  }
}

// ---------- Count-up numbers ----------

/** Headline numbers that count up when they appear and tween when they change. */
export const COUNT_UP_SELECTOR = [
  '.metrics article h2',
  '.traffic-metric strong',
  '.traffic-detail-grid strong',
  '.analytics-metrics h2',
  '.mobility-kpi strong',
  '.energy-metrics strong',
  // Forecast counts must match the selected minute immediately.
  '.explain-kpis strong',
  '.agent-hero-stat strong',
  '.environment-metrics strong'
].join(',')

const NUMBER = /^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/

type Parsed = { prefix: string, value: number, suffix: string, decimals: number, grouping: 'en-IN' | 'en-US' | false }

function parse(text: string): Parsed | null {
  if (text.includes(':')) return null
  const match = NUMBER.exec(text)
  if (!match) return null
  const raw = match[2]
  const value = Number(raw.replace(/,/g, ''))
  if (!Number.isFinite(value)) return null
  const decimals = raw.includes('.') ? raw.split('.')[1].length : 0
  const grouping = !raw.includes(',') ? false : /\d,\d\d,\d{3}/.test(raw) ? 'en-IN' : 'en-US'
  return { prefix: match[1], value, suffix: match[3], decimals, grouping }
}

function format(p: Parsed, value: number): string {
  const number = new Intl.NumberFormat(p.grouping || 'en-US', {
    minimumFractionDigits: p.decimals,
    maximumFractionDigits: p.decimals,
    useGrouping: p.grouping !== false
  }).format(value)
  return p.prefix + number + p.suffix
}

function numberNode(element: Element): Text | null {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (/\d/.test(node.nodeValue ?? '')) return node as Text
  }
  return null
}

type Tween = { written: string, shown: number, target: number, frame: number }

const tweens = new WeakMap<Element, Tween>()
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

function animateNumber(element: Element) {
  const node = numberNode(element)
  if (!node) return
  const text = node.nodeValue ?? ''
  const previous = tweens.get(element)
  if (previous && text === previous.written) return // our own write
  const parsed = parse(text)
  if (!parsed) return
  if (previous) cancelAnimationFrame(previous.frame)
  const from = previous ? previous.shown : 0
  const to = parsed.value
  if (from === to) { tweens.set(element, { written: text, shown: to, target: to, frame: 0 }); return }
  const duration = previous ? 550 : 1100
  const start = performance.now()
  const state: Tween = { written: text, shown: from, target: to, frame: 0 }
  tweens.set(element, state)
  const step = (now: number) => {
    const current = numberNode(element)
    if (!current || current.nodeValue !== state.written) return // React replaced it; a new mutation will restart
    const t = Math.min(1, (now - start) / duration)
    state.shown = from + (to - from) * easeOut(t)
    const next = t >= 1 ? format(parsed, to) : format(parsed, state.shown)
    state.written = next
    current.nodeValue = next
    if (t < 1) state.frame = requestAnimationFrame(step)
    else state.shown = to
  }
  state.written = format(parsed, from)
  node.nodeValue = state.written
  state.frame = requestAnimationFrame(step)
}

/** Watches a container and animates headline numbers as they appear or change. */
export function watchNumbers(root: HTMLElement): () => void {
  root.querySelectorAll(COUNT_UP_SELECTOR).forEach(animateNumber)
  const observer = new MutationObserver(mutations => {
    const pending = new Set<Element>()
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        const host = mutation.target.parentElement?.closest(COUNT_UP_SELECTOR)
        if (host) pending.add(host)
        continue
      }
      const target = mutation.target instanceof Element ? mutation.target : null
      const host = target?.closest(COUNT_UP_SELECTOR)
      if (host) pending.add(host)
      mutation.addedNodes.forEach(node => {
        if (!(node instanceof Element)) return
        if (node.matches(COUNT_UP_SELECTOR)) pending.add(node)
        node.querySelectorAll(COUNT_UP_SELECTOR).forEach(el => pending.add(el))
      })
    }
    pending.forEach(animateNumber)
  })
  observer.observe(root, { subtree: true, childList: true, characterData: true })
  return () => observer.disconnect()
}

// ---------- Hover spotlight + press ripple + haptics ----------

/** Surfaces that get a soft light following the cursor. */
export const SPOTLIGHT_SELECTOR = '.workspace-cards > button, .metrics article, .accent-options button, .traffic-metric, .mobility-kpi, .energy-metrics article, .analytics-metrics article'

/** Controls that show a ripple from the press point. */
const RIPPLE_SELECTOR = '.workspace-cards > button, .pill-button, .chip-row button, .city-atlas-copy button, .segmented button, .traffic-tabs button, .accent-options button, .related-panel .workspace-launcher button, .analytics-export, .energy-controls button, #agentic fieldset button, #explainability button'

const TAPPABLE = 'button, a[href], [role="switch"], [role="option"], summary, input[type="checkbox"], input[type="radio"]'

type FeedbackOptions = { haptics: () => boolean, motion: () => boolean }

export function installInteractionFeedback(root: HTMLElement, options: FeedbackOptions): () => void {
  const onMove = (event: PointerEvent) => {
    if (!options.motion() || event.pointerType === 'touch') return
    const surface = (event.target as Element | null)?.closest?.(SPOTLIGHT_SELECTOR) as HTMLElement | null
    if (!surface) return
    const box = surface.getBoundingClientRect()
    surface.style.setProperty('--mx', `${event.clientX - box.left}px`)
    surface.style.setProperty('--my', `${event.clientY - box.top}px`)
  }

  const onDown = (event: PointerEvent) => {
    if (!options.motion()) return
    const control = (event.target as Element | null)?.closest?.(RIPPLE_SELECTOR) as HTMLElement | null
    if (!control || (control as HTMLButtonElement).disabled) return
    const box = control.getBoundingClientRect()
    control.style.setProperty('--rx', `${event.clientX - box.left}px`)
    control.style.setProperty('--ry', `${event.clientY - box.top}px`)
    control.style.setProperty('--rs', `${Math.hypot(box.width, box.height) * 2}px`)
    control.classList.remove('is-rippling')
    void control.offsetWidth // restart the animation
    control.classList.add('is-rippling')
  }

  const onEnd = (event: AnimationEvent) => {
    if (event.animationName === 'ut-ripple') (event.target as HTMLElement).classList.remove('is-rippling')
  }

  const onClick = (event: MouseEvent) => {
    if (!options.haptics()) return
    const control = (event.target as Element | null)?.closest?.(TAPPABLE) as HTMLElement | null
    if (!control || (control as HTMLButtonElement).disabled) return
    const strong = control.matches('[role="switch"], .accent-options button, .pill-button.primary')
    haptic(strong ? 'medium' : 'light')
  }

  root.addEventListener('pointermove', onMove, { passive: true })
  root.addEventListener('pointerdown', onDown, { passive: true })
  root.addEventListener('animationend', onEnd)
  root.addEventListener('click', onClick)
  return () => {
    root.removeEventListener('pointermove', onMove)
    root.removeEventListener('pointerdown', onDown)
    root.removeEventListener('animationend', onEnd)
    root.removeEventListener('click', onClick)
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
