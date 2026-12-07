/**
 * India and China, Dec 6, 2026 (Devon, 2:42 PM ET: "Try to add at least 5 more sources each in India and China"). All
 * in config/feeds/news-feeds.json. Each outlet's terms were read in its own language, its robots.txt, TDM reservation,
 * the reader's own request and its posting rate checked; the ones that failed are below.
 *
 * India 101 → 126 (52 outlets checked): six national outlets in English (Deccan Chronicle, The Hans India, The Statesman, Outlook, Republic
 * World, The Federal), the English papers of states read thinnest (Jammu and Kashmir, Meghalaya, Nagaland, Goa,
 * Mysuru, the Northeast, Odisha, Assam, Telangana), four specialists (Down To Earth and Mongabay India in English,
 * LiveLaw and Bar & Bench on the courts), and Telugu, Tamil and Malayalam (Mana Telangana, Nakkheeran, News7 Tamil,
 * MediaOne). Prameya's and Pragativadi's feeds and Pratidin Time's are their English sites, so they are read as English.
 *
 * China 73 → 78, all desks of outlets read already: no new mainland outlet passes. China has been searched hardest
 * of all (about 320 outlets and desks checked in the rounds since Nov 19, 68 of them today, most with no feed the reader
 * can use). Then 80 (Devon, 5:20 PM: "Add cnBeta and Solidot to the Chinese sources, we're really lacking there"): the
 * two technology sites left out on Dec 4 for rewriting other outlets' reports come in as aggregators at 0.55, as
 * Eastmoney; their terms pass (Solidot's allow personal, non-commercial use; cnBeta's ask only for credit). DW's Chinese desk is
 * counted as China, as VOA's and the NYT's are (Dec 4 left it out for a 403 that was the workspace's: DW's English
 * feeds answer the workspace 403 too, and the server read this desk at once), and four of People's Daily's national
 * channels (politics, world, finance, society) join its provincial ones in the headline reader, two minutes apart on
 * www.people.cn as its robots.txt asks; each stored its first three reports between 21:10 and 21:16 UTC.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/redis', () => ({ redis: { get: vi.fn(async () => null), setex: vi.fn(async () => 'OK') } }))
vi.mock('../../lib/postgres', () => ({ db: Object.assign(vi.fn(), { raw: vi.fn() }), pgPool: { query: vi.fn() } }))
vi.mock('../../lib/logger', () => {
  const logger: Record<string, unknown> = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  logger.child = () => logger
  return { logger }
})

const { NEWS_SOURCE_REGISTRY, HOME_PIN_SOURCES, REMOVED_FEED_IDS, FEED_FILE } = await import('../news-rss')
const { LOCAL_NAMES } = await import('../../pipeline/local-names')
const { hostGapMs } = await import('../page-headlines')

const src = (id: string) => NEWS_SOURCE_REGISTRY.find(s => s.id === id)

const ADDED: Record<string, [country: string, language: string]> = {
  // India: national outlets in English
  'deccan-chronicle': ['IN', 'en'], 'hans-india': ['IN', 'en'], 'the-statesman': ['IN', 'en'], 'outlook-india': ['IN', 'en'],
  'republic-world': ['IN', 'en'], 'the-federal': ['IN', 'en'],
  // India: the states' English papers
  'telangana-today': ['IN', 'en'], 'daily-excelsior': ['IN', 'en'], 'greater-kashmir': ['IN', 'en'],
  'shillong-times': ['IN', 'en'], 'morung-express': ['IN', 'en'], 'herald-goa': ['IN', 'en'], 'star-of-mysore': ['IN', 'en'],
  'northeast-now': ['IN', 'en'], 'prameya-en': ['IN', 'en'], 'pragativadi': ['IN', 'en'], 'pratidin-time': ['IN', 'en'],
  // India: specialists
  'down-to-earth-en': ['IN', 'en'], 'mongabay-india': ['IN', 'en'], 'livelaw': ['IN', 'en'], 'bar-and-bench': ['IN', 'en'],
  // India: Telugu, Tamil, Malayalam
  'mana-telangana': ['IN', 'te'], 'nakkheeran': ['IN', 'ta'], 'news7-tamil': ['IN', 'ta'], 'mediaone': ['IN', 'ml'],
  // China
  'dw-chinese': ['CN', 'zh'], 'cnbeta': ['CN', 'zh'], 'solidot': ['CN', 'zh'],
  'people-politics': ['CN', 'zh'], 'people-world': ['CN', 'zh'], 'people-finance': ['CN', 'zh'], 'people-society': ['CN', 'zh'],
}
const PEOPLE_NATIONAL = ['politics', 'world', 'finance', 'society']
const SITEMAPS = ['the-statesman', 'outlook-india', 'republic-world', 'daily-excelsior', 'down-to-earth-en', 'bar-and-bench']

/** Checked and left out, by address */
const LEFT_OUT = [
  'indiatoday.in', 'odishatv.in', 'kashmirobserver.net',          // terms bar robots, scraping or automated access
  'newslivetv.com',                                                // robots.txt turns the reader away
  'wionews.com', 'business-standard.com', 'kalingatv.com',        // 403 to the reader's own request
  'thehindubusinessline.com', 'frontline.thehindu.com',            // 403 to the reader's own request (The Hindu's own feeds are read)
  'keralakaumudi.com', 'twentyfournews.com',                       // 403 to the reader's own request
  'telugu360.com',                                                 // mostly video posts; the Telugu states have five more today
  'sspai.com', 'rfa.org',                                          // terms or robots.txt bar crawlers
  'geekpark.net',                                                  // 403
  'clb.org.hk',                                                    // the address now serves another site
  'voacantonese.com',                                              // no longer publishes
  'chinanews.com.cn/rss/theory.xml',                               // China News Service's theory desk: commentary, not news
  'news.tvb.com',                                                  // its sitemap mixes all of TVB's news: no China desk to read
  'www.people.cn/sitemap/cn/env/',                                 // People's Daily's environment channel: one to six a day
]

describe('India and China, Dec 6', () => {
  it('adds the 32 from the feed file, each once, coded to its country, without a home pin', () => {
    const added = FEED_FILE.state().added
    for (const [id, [country, language]] of Object.entries(ADDED)) {
      const s = src(id)
      expect(s, id).toBeDefined()
      expect(added, id).toContain(id)
      expect(s!.countryCode, id).toBe(country)
      expect(s!.language, id).toBe(language)
      expect(NEWS_SOURCE_REGISTRY.filter(x => x.id === id), id).toHaveLength(1)
      expect(NEWS_SOURCE_REGISTRY.filter(x => x.feedUrl === s!.feedUrl), id).toHaveLength(1)
      expect(HOME_PIN_SOURCES.has(id), id).toBe(false)
      expect(REMOVED_FEED_IDS, id).not.toContain(id)
      expect(s!.defaultLocation, id).toMatch(country === 'IN' ? /, India$/ : /^Beijing, China$/)
    }
    expect(Object.keys(ADDED)).toHaveLength(32)
  })

  it('brings India to 126 feeds and China to 80', () => {
    expect(NEWS_SOURCE_REGISTRY.filter(s => s.countryCode === 'IN')).toHaveLength(126)
    // 81 from Dec 7 (china-dec7.test.ts), 131 with the ministries and the outlets' own lists (china-lists-dec7.test.ts)
    expect(NEWS_SOURCE_REGISTRY.filter(s => s.countryCode === 'CN')).toHaveLength(131)
  })

  it('reads People\'s Daily\'s national channels as its provincial ones: the headline reader, two minutes apart, state media', () => {
    for (const ch of PEOPLE_NATIONAL) {
      const s = src(`people-${ch}`)!
      expect(s.feedUrl, ch).toBe(`http://www.people.cn/sitemap/cn/${ch}/news_sitemap.xml`)
      expect(s.headlinesFromPages, ch).toBe(true)
      expect(s, ch).toMatchObject({ biasLabel: 'state-media', reliability: 0.5 })
      expect(s.extraTags, ch).toEqual(expect.arrayContaining(['china', 'state-media', 'people-daily']))
      expect(hostGapMs(s.feedUrl), ch).toBe(120_000)
    }
    expect(src('people-finance')!.category).toBe('economy')
    expect(src('people-politics')!.category).toBe('geopolitics')
  })

  it('labels Republic World as Republic Bharat, keeps DW Chinese DW\'s label, and no other new feed state media', () => {
    expect(src('republic-world')).toMatchObject({ biasLabel: 'right', reliability: 0.55 })
    expect(src('republic-bharat')).toMatchObject({ biasLabel: 'right', reliability: 0.55 })
    expect(src('dw-chinese')).toMatchObject({ biasLabel: 'center', countryCode: 'CN', defaultLocation: 'Beijing, China' })
    for (const id of Object.keys(ADDED)) {
      if (id.startsWith('people-')) continue
      expect(src(id)!.biasLabel, id).not.toBe('state-media')
      expect(src(id)!.headlinesFromPages, id).toBeUndefined()
    }
  })

  it('reads cnBeta and Solidot as aggregators, as Eastmoney (Devon, 5:20 PM)', () => {
    for (const id of ['cnbeta', 'solidot', 'eastmoney']) {
      expect(src(id), id).toMatchObject({ countryCode: 'CN', reliability: 0.55, biasLabel: 'center' })
      expect(src(id)!.extraTags, id).toContain('aggregator')
    }
  })

  it('reads every new language with place names, and the news sitemaps as sitemaps', () => {
    for (const [, language] of Object.values(ADDED)) expect(language === 'en' || language in LOCAL_NAMES, language).toBe(true)
    for (const id of SITEMAPS) expect(src(id)!.feedUrl, id).toMatch(/sitemap|googlenews/)
  })

  it('leaves out what failed the checks', () => {
    for (const host of LEFT_OUT) {
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl.includes(host)).map(s => s.id), host).toEqual([])
    }
  })
})
