/**
 * Sweep, Dec 6, 2026 (Devon, 10:43 AM ET: "Let's run another sweep of signals"), aimed at the big countries read the
 * thinnest per person (feeds per 100 million people at 13:35 UTC): Bangladesh 6.8, Indonesia 7.0, DR Congo 7.1,
 * Pakistan 8.2, Egypt 8.4, the Philippines 8.6, Brazil 8.9, Sudan 9.7 and Uganda 9.7, each now over 10. 180 outlets
 * checked; 45 came in, all in config/feeds/news-feeds.json. Each outlet's terms were read in its own language, its
 * robots.txt, TDM reservation and the reader's own request checked, and its dates read with the reader's parser; the
 * ones that failed are below. Five Indonesian, Bangladeshi, Brazilian and Sudanese outlets are read from their news
 * sitemaps, which carry each article's headline and time. On the server (first read 16:57 UTC), 43 stored reports and
 * two turned it away (403) though they answer elsewhere: Bangla Tribune (as on Nov 20) and A Gazeta, taken out again,
 * so 43 stay.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/redis', () => ({ redis: { get: vi.fn(async () => null), setex: vi.fn(async () => 'OK') } }))
vi.mock('../../lib/postgres', () => ({ db: Object.assign(vi.fn(), { raw: vi.fn() }), pgPool: { query: vi.fn() } }))
vi.mock('../../lib/logger', () => {
  const logger: Record<string, unknown> = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  logger.child = () => logger
  return { logger }
})

const { NEWS_SOURCE_REGISTRY, HOME_PIN_SOURCES, REMOVED_FEED_IDS, FEED_FILE, parseNewsSitemap } = await import('../news-rss')
const { LOCAL_NAMES } = await import('../../pipeline/local-names')

const src = (id: string) => NEWS_SOURCE_REGISTRY.find(s => s.id === id)

const ADDED: Record<string, [country: string, language: string]> = {
  // Bangladesh 12 → 18
  'jugantor': ['BD', 'bn'], 'channel24-bd': ['BD', 'bn'], 'ittefaq': ['BD', 'bn'],
  'jagonews24': ['BD', 'bn'], 'dhaka-post': ['BD', 'bn'], 'desh-rupantor': ['BD', 'bn'],
  // Indonesia 20 → 29
  'medcom-id': ['ID', 'id'], 'harian-jogja': ['ID', 'id'], 'fajar': ['ID', 'id'], 'kaltim-post': ['ID', 'id'], 'voi-id': ['ID', 'id'],
  'jakarta-globe': ['ID', 'en'], 'metro-tv': ['ID', 'id'], 'waspada': ['ID', 'id'], 'beritasatu': ['ID', 'id'],
  // DR Congo 8 → 12
  'le-potentiel': ['CD', 'fr'], 'scooprdc': ['CD', 'fr'], 'eco-news-rdc': ['CD', 'fr'], 'kivu-times': ['CD', 'fr'],
  // Pakistan 21 → 27
  'propakistani': ['PK', 'en'], 'ary-urdu': ['PK', 'ur'], 'khyber-news': ['PK', 'en'],
  'balochistan-post': ['PK', 'en'], 'app-urdu': ['PK', 'ur'], 'the-current-pk': ['PK', 'en'],
  // Egypt 10 → 12
  'amwal-alghad': ['EG', 'ar'], 'el-balad-en': ['EG', 'en'],
  // The Philippines 10 → 16
  'remate': ['PH', 'tl'], 'brigada-news': ['PH', 'en'], 'cebu-daily-news': ['PH', 'en'], 'panay-news': ['PH', 'en'],
  'mindanao-times': ['PH', 'en'], 'pcij': ['PH', 'en'],
  // Brazil 19 → 24
  'terra-br': ['BR', 'pt'], 'jovem-pan': ['BR', 'pt'], 'o-tempo': ['BR', 'pt'], 'tribuna-do-norte': ['BR', 'pt'],
  'agencia-senado': ['BR', 'pt'],
  // Sudan 5 → 9, Uganda 5 → 6
  'sudan-tribune-ar': ['SD', 'ar'], 'sudan-akhbar': ['SD', 'ar'], 'baj-news': ['SD', 'ar'], 'al-sudani': ['SD', 'ar'],
  'watchdog-ug': ['UG', 'en'],
}
const SITEMAPS = ['jugantor', 'channel24-bd', 'jakarta-globe', 'metro-tv', 'waspada', 'beritasatu', 'o-tempo', 'sudan-akhbar']

/** Checked and left out, by host */
const LEFT_OUT = [
  'idntimes.com', 'inews.id', 'politico.cd', 'thechanzo.com',   // terms bar automated collection or scraping (IDN Times: AI training too)
  'intercept.com.br',                                            // its terms pages answer 403: unread
  'oglobo.globo.com', 'valor.globo.com', 'elaosboa.com',         // 403 to the reader's own request
  'ubc.go.ug',                                                   // the reader times out
  'istoe.com.br', 'oliberal.com', 'radiookapi.net/feed',         // drafts in its feed; only a football feed found; Radio Okapi's French feed, read already
  'redpepper.co.ug', 'bandera.inquirer.net',                     // a tabloid; mostly show business
  'tribune.com.pk',                                              // its terms, as found on Nov 19 (populous-nov19b)
  'banglatribune.com', 'agazeta.com.br',                         // 403 to the server on their first read (Dec 6, 16:57 UTC)
]

describe('the sweep of Dec 6', () => {
  it('adds the 43 from the feed file, each once, coded to its country, without a home pin', () => {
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
      expect(s!.defaultLocation, id).toMatch(/, (Bangladesh|Indonesia|DR Congo|Pakistan|Egypt|Philippines|Brazil|Sudan|Uganda)$/)
    }
    expect(Object.keys(ADDED)).toHaveLength(43)
  })

  it("labels APP's Urdu service state media as its English one, the Senate's agency official, and The Balochistan Post low", () => {
    expect(src('app-urdu')!.biasLabel).toBe('state-media')
    expect(src('app-urdu')!.extraTags).toContain('state-media')
    expect(src('app-pk')!.biasLabel).toBe('state-media')
    expect(src('agencia-senado')!.reliability).toBe(0.8)
    expect(src('balochistan-post')!.reliability).toBeLessThan(0.5)
    for (const id of Object.keys(ADDED)) {
      if (id === 'app-urdu') continue
      expect(src(id)!.biasLabel, id).not.toBe('state-media')
    }
  })

  it('reads every new language with place names, and the news sitemaps as headlines with times', () => {
    for (const [, language] of Object.values(ADDED)) {
      expect(language === 'en' || language in LOCAL_NAMES || ['fr', 'pt', 'ar'].includes(language), language).toBe(true)
    }
    for (const id of SITEMAPS) expect(src(id)!.feedUrl, id).toMatch(/sitemap/)
    // Beritasatu's sitemap wraps each field in CDATA
    const xml = `<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"><url>
      <loc><![CDATA[https://www.beritasatu.com/nasional/3046397/ukri-siap-buka-fakultas-kedokteran]]></loc>
      <news:news><news:publication><news:name><![CDATA[BeritaSatu]]></news:name></news:publication>
      <news:publication_date><![CDATA[2026-12-06T21:58:46+07:00]]></news:publication_date>
      <news:title><![CDATA[UKRI Siap Buka Fakultas Kedokteran dan Bangun Rumah Sakit pada 2027]]></news:title></news:news></url></urlset>`
    const items = parseNewsSitemap(xml, Date.parse('2026-12-06T16:00:00Z'))
    expect(items).toHaveLength(1)
    expect(items[0]!.title).toBe('UKRI Siap Buka Fakultas Kedokteran dan Bangun Rumah Sakit pada 2027')
    expect(Date.parse(String(items[0]!.pubDate))).toBe(Date.parse('2026-12-06T14:58:46Z'))
  })

  it('leaves out what failed the checks', () => {
    for (const host of LEFT_OUT) {
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl.includes(host)).map(s => s.id), host).toEqual([])
    }
  })
})
