/**
 * People's Daily's provincial channels, read by the headline reader (Dec 5, 2026; Devon, 2:59 PM: "China is the last
 * place that doesn't make the coverage mark"; about 3:45 PM: "Both"; 3:55 PM: "Let them in"). People's Daily's feeds
 * stopped years ago; each channel's sitemap lists its 100 newest article addresses, without headlines. China needs
 * 71 feeds for the Dev Room's bar of 5 per 100 million people.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/redis', () => ({ redis: { get: vi.fn(async () => null), setex: vi.fn(async () => 'OK') } }))
vi.mock('../../lib/postgres', () => ({ db: Object.assign(vi.fn(), { raw: vi.fn() }), pgPool: { query: vi.fn() } }))
vi.mock('../../lib/logger', () => {
  const logger: Record<string, unknown> = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  logger.child = () => logger
  return { logger }
})

const { NEWS_SOURCE_REGISTRY, HOME_PIN_SOURCES, REMOVED_FEED_IDS } = await import('../news-rss')
const { hostGapMs, PAGES_PER_READ, PAGES_PER_DAY } = await import('../page-headlines')

const src = (id: string) => NEWS_SOURCE_REGISTRY.find(s => s.id === id)

// Channel → its capital, as the feed's home
const CHANNELS: Record<string, string> = {
  gd: 'Guangzhou', sd: 'Jinan', js: 'Nanjing', sc: 'Chengdu', he: 'Shijiazhuang', hn: 'Changsha', zj: 'Hangzhou',
  ah: 'Hefei', hb: 'Wuhan', gx: 'Nanning', yn: 'Kunming', jx: 'Nanchang', sn: 'Xi\'an', gz: 'Guiyang',
  sx: 'Taiyuan', hlj: 'Harbin', xj: 'Urumqi', xz: 'Lhasa', gs: 'Lanzhou', nm: 'Hohhot',
  // the military channel, from Beijing (Fujian's sitemap is empty)
  military: 'Beijing',
}

describe('People\'s Daily\'s provincial and military channels (Dec 5)', () => {
  it('reads each channel\'s sitemap from www.people.cn, once, with the headline reader', () => {
    for (const [ch, capital] of Object.entries(CHANNELS)) {
      const s = src(`people-${ch}`)
      expect(s, ch).toBeDefined()
      expect(s!.feedUrl, ch).toBe(`http://www.people.cn/sitemap/cn/${ch}/news_sitemap.xml`)
      expect(s!.headlinesFromPages, ch).toBe(true)
      expect(s, ch).toMatchObject({ countryCode: 'CN', biasLabel: 'state-media', reliability: 0.5, language: 'zh',
        defaultLocation: `${capital}, China` })
      expect(s!.extraTags, ch).toEqual(expect.arrayContaining(['china', 'state-media', 'people-daily']))
      expect(s!.category, ch).toBe(ch === 'military' ? 'security' : 'geopolitics')
      expect(NEWS_SOURCE_REGISTRY.filter(x => x.feedUrl === s!.feedUrl), ch).toHaveLength(1)
      // A story that names no place gets no pin: a provincial channel also runs Beijing's news
      expect(HOME_PIN_SOURCES.has(s!.id), ch).toBe(false)
      expect(REMOVED_FEED_IDS, ch).not.toContain(s!.id)
    }
  })

  it('reads only these with the headline reader, and no People\'s Daily channel without it', () => {
    // The sitemaps it reads (from Dec 7 it also reads China's ministries' latest-news pages, listPage:
    // china-ministries-dec7.test.ts)
    const paged = NEWS_SOURCE_REGISTRY.filter(s => s.headlinesFromPages && !s.listPage).map(s => s.id).sort()
    // and, from Dec 6, four national channels (sources-sweep-dec6b.test.ts); from Dec 7, Science and Technology Daily
    // (china-dec7.test.ts)
    const national = ['politics', 'world', 'finance', 'society']
    expect(paged).toEqual([...[...Object.keys(CHANNELS), ...national].map(ch => `people-${ch}`), 'stdaily'].sort())
    expect(NEWS_SOURCE_REGISTRY.filter(s => /people\.cn\/sitemap/.test(s.feedUrl) && !s.headlinesFromPages)).toEqual([])
  })

  it('waits two minutes between requests to www.people.cn, as its robots.txt asks, and keeps each channel to 30 pages a day', () => {
    expect(hostGapMs('http://www.people.cn/sitemap/cn/gd/news_sitemap.xml')).toBe(120_000)
    expect(PAGES_PER_READ).toBe(3)
    expect(PAGES_PER_DAY).toBe(30)
  })

  it('brings China to the bar: 73 feeds, 5 per 100 million people', () => {
    const china = NEWS_SOURCE_REGISTRY.filter(s => s.countryCode === 'CN')
    // 80 from Dec 6 (sources-sweep-dec6b.test.ts)
    // 81 from Dec 7 (china-dec7.test.ts), 116 with the ministries (china-ministries-dec7.test.ts), 131 with the outlets'
    // own lists (china-lists-dec7.test.ts)
    expect(china).toHaveLength(131)
    // UN estimate for 2025: 1,416 million
    expect(china.length / 14.16).toBeGreaterThanOrEqual(5)
  })
})
