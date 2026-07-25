/** Effective-time scrub for demoing the scene at any moment of day.
 *
 * Three sources merge into the instant we render:
 *   1. Wall clock (Date passed into update every frame).
 *   2. URL ?time=HH:MM (optional ?date=YYYY-MM-DD): freezes on that instant,
 *      interpreted in the machine's local timezone (which is the site's tz).
 *   3. Keyboard: '[' shifts −30 min, ']' shifts +30 min, '0' snaps back to
 *      the real wall clock (also drops any frozen URL time).
 *
 * The keyboard shift is a millisecond offset added on top of whatever base
 * source is active. */

const SHIFT_STEP_MS = 30 * 60 * 1000

export class TimeController {
  private frozenBase: Date | null = null
  private shiftMs = 0

  constructor() {
    this.parseUrl()
    window.addEventListener('keydown', this.onKeydown)
  }

  private parseUrl(): void {
    const params = new URLSearchParams(window.location.search)
    const time = params.get('time')
    if (!time) return
    const [hStr, mStr] = time.split(':')
    const hours = Number(hStr)
    const minutes = Number(mStr ?? '0')
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return
    const dateStr = params.get('date')
    // Build the base date in local time; empty date defaults to today.
    const base = dateStr
      ? new Date(`${dateStr}T00:00:00`)
      : new Date()
    if (Number.isNaN(base.getTime())) return
    base.setHours(hours, minutes, 0, 0)
    this.frozenBase = base
  }

  private readonly onKeydown = (event: KeyboardEvent): void => {
    // Ignore when a text field is focused so users can still type freely.
    const target = event.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
    if (event.key === '[') {
      this.shiftMs -= SHIFT_STEP_MS
    } else if (event.key === ']') {
      this.shiftMs += SHIFT_STEP_MS
    } else if (event.key === '0') {
      this.shiftMs = 0
      this.frozenBase = null
    }
  }

  private readonly cachedDate = new Date()
  private cachedSecond = Number.NaN

  effectiveDate(wallNow: Date): Date {
    const ms = (this.frozenBase ?? wallNow).getTime() + this.shiftMs
    // Rebuild the returned Date at most once per second (zero steady-state
    // allocation); every consumer quantizes to seconds or coarser.
    const second = Math.floor(ms / 1000)
    if (second !== this.cachedSecond) {
      this.cachedSecond = second
      this.cachedDate.setTime(ms)
    }
    return this.cachedDate
  }
}
