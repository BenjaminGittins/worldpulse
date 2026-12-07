import { describe, it, expect, vi, afterEach } from 'vitest'
import { TV_CHANNELS, tvEmbedUrl, tvWatchUrl, tvPopupHtml, startTvPlayer } from '../map-tv'

describe('TV_CHANNELS (live TV news on the map, Dec 7, 2026)', () => {
  it('lists each channel once, with its YouTube channel id and a real place', () => {
    expect(TV_CHANNELS.length).toBeGreaterThanOrEqual(10)
    const ids = TV_CHANNELS.map(c => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    const tubes = TV_CHANNELS.map(c => c.youtube)
    expect(new Set(tubes).size).toBe(tubes.length)
    for (const c of TV_CHANNELS) {
      expect(c.youtube).toMatch(/^UC[\w-]{22}$/)
      expect(c.countryCode).toMatch(/^[A-Z]{2}$/)
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90)
      expect(Math.abs(c.lng)).toBeLessThanOrEqual(180)
      expect(c.name.trim()).not.toBe('')
      expect(c.city.trim()).not.toBe('')
    }
  })

  it("keeps a city's channels apart, so zooming in separates them", () => {
    const spots = TV_CHANNELS.map(c => `${c.lat.toFixed(3)},${c.lng.toFixed(3)}`)
    expect(new Set(spots).size).toBe(spots.length)
  })
})

describe('tvEmbedUrl and tvWatchUrl', () => {
  it("plays the channel's live stream in YouTube's privacy-enhanced player", () => {
    expect(tvEmbedUrl('UCNye-wNBqNL5ZzHSJj3l8Bg')).toBe('https://www.youtube-nocookie.com/embed/live_stream?channel=UCNye-wNBqNL5ZzHSJj3l8Bg&autoplay=1&playsinline=1&rel=0')
    expect(tvWatchUrl('UCNye-wNBqNL5ZzHSJj3l8Bg')).toBe('https://www.youtube.com/channel/UCNye-wNBqNL5ZzHSJj3l8Bg/live')
  })

  it('refuses anything that is not a channel id', () => {
    for (const bad of ['', 'UC123', 'UCNye-wNBqNL5ZzHSJj3l8Bg&x=1', 'javascript:alert(1)', 'UCNye-wNBqNL5ZzHSJj3l8B"']) {
      expect(tvEmbedUrl(bad)).toBeNull()
      expect(tvWatchUrl(bad)).toBeNull()
    }
  })
})

describe('tvPopupHtml', () => {
  const props = { name: 'Al Jazeera English', city: 'Doha', country: 'Qatar', language: 'English', youtube: 'UCNye-wNBqNL5ZzHSJj3l8Bg' }

  it('shows a play button and loads nothing from YouTube until it is pressed', () => {
    const html = tvPopupHtml(props)
    expect(html).toContain('class="wp-tv-play"')
    expect(html).toContain('Watch live')
    expect(html).not.toContain('<iframe')
    expect(html).not.toContain('youtube-nocookie')
    expect(html).toContain('href="https://www.youtube.com/channel/UCNye-wNBqNL5ZzHSJj3l8Bg/live"')
    expect(html).toContain('Doha, Qatar · broadcasts from here')
  })

  it('writes names safely', () => {
    const html = tvPopupHtml({ ...props, name: '<img src=x onerror=alert(1)>', city: '"Doha"' })
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;img src=x')
    expect(html).toContain('&quot;Doha&quot;')
  })

  it('offers no player for a bad channel id', () => {
    const html = tvPopupHtml({ ...props, youtube: 'nope' })
    expect(html).not.toContain('wp-tv-play')
    expect(html).not.toContain('Watch on YouTube')
    expect(html).toContain("This channel can't be played here")
  })
})

describe('startTvPlayer', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  const fakeRoot = () => {
    const children: unknown[] = []
    const frame = { appendChild: (el: unknown) => { children.push(el) }, children }
    const listeners: Record<string, () => void> = {}
    const button = {
      removed: false,
      addEventListener: (ev: string, fn: () => void) => { listeners[ev] = fn },
      removeEventListener: (ev: string) => { delete listeners[ev] },
      remove() { this.removed = true },
    }
    const root = { querySelector: (sel: string) => ({ '.wp-tv-frame': frame, '.wp-tv-play': button } as Record<string, unknown>)[sel] ?? null }
    return { root: root as unknown as HTMLElement, frame, button, listeners }
  }

  it('starts the stream on the press, once, and takes it out when the pop-up closes', () => {
    const made: Array<Record<string, unknown>> = []
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        const el: Record<string, unknown> = { tag, style: {}, removed: false, remove() { el.removed = true } }
        made.push(el)
        return el
      },
    })
    const { root, frame, button, listeners } = fakeRoot()
    const onPlay = vi.fn()
    const stop = startTvPlayer(root, 'UCNye-wNBqNL5ZzHSJj3l8Bg', onPlay)
    expect(made.length).toBe(0)

    listeners.click()
    listeners.click?.()
    expect(made.length).toBe(1)
    expect(made[0].tag).toBe('iframe')
    expect(made[0].src).toBe('https://www.youtube-nocookie.com/embed/live_stream?channel=UCNye-wNBqNL5ZzHSJj3l8Bg&autoplay=1&playsinline=1&rel=0')
    expect(made[0].allow).toContain('autoplay')
    expect(made[0].referrerPolicy).toBe('strict-origin-when-cross-origin')
    expect(frame.children).toEqual([made[0]])
    expect(button.removed).toBe(true)
    expect(onPlay).toHaveBeenCalledTimes(1)

    stop()
    expect(made[0].src).toBe('about:blank')
    expect(made[0].removed).toBe(true)
  })

  it('does nothing without its pop-up or a good channel id', () => {
    expect(() => startTvPlayer(null, 'UCNye-wNBqNL5ZzHSJj3l8Bg')()).not.toThrow()
    const { root, listeners } = fakeRoot()
    startTvPlayer(root, 'nope')
    expect(listeners.click).toBeUndefined()
  })
})
