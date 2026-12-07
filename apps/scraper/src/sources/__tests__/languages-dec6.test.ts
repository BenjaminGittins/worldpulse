/**
 * The missing languages, Dec 6, 2026 (Devon, Dec 5, 11:38 PM: "Add feeds in the missing languages", after asking at
 * 9:55 PM whether WorldPulse reads too few sources in Ethiopia, India and China because it can't read their
 * languages). Ethiopia had feeds in English and Amharic only: Fana's Afaan Oromoo, Tigrinya and Afar desks come in,
 * the first feeds in those languages, with the place names each desk writes. India had no Urdu feed and few in Hindi,
 * Bengali and Gujarati for their readers: 23 come in. All 27 are in config/feeds/news-feeds.json. Each outlet's terms
 * were read in its own language, its robots.txt, TDM reservation and the reader's own request checked; the ones that
 * failed are below.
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
const { withLocalNames, LOCAL_NAMES } = await import('../../pipeline/local-names')
const { readFeedDate } = await import('../feed-dates')

const src = (id: string) => NEWS_SOURCE_REGISTRY.find(s => s.id === id)

const ADDED: Record<string, [country: string, language: string]> = {
  'fana-om': ['ET', 'om'], 'fana-ti': ['ET', 'ti'], 'fana-aa': ['ET', 'aa'], 'addis-fortune': ['ET', 'en'],
  'kashmir-uzma': ['IN', 'ur'], 'etv-bharat-urdu': ['IN', 'ur'], 'uni-urdu': ['IN', 'ur'],
  'etv-bharat-hi-up': ['IN', 'hi'], 'etv-bharat-hi-bihar': ['IN', 'hi'], 'amrit-vichar': ['IN', 'hi'],
  'dainik-navajyoti': ['IN', 'hi'], 'ibc24': ['IN', 'hi'], 'swadesh': ['IN', 'hi'], 'khabar-lahariya': ['IN', 'hi'],
  'avadhnama': ['IN', 'hi'], 'down-to-earth-hindi': ['IN', 'hi'], 'mongabay-hindi': ['IN', 'hi'],
  'republic-bharat': ['IN', 'hi'], 'news24-hindi': ['IN', 'hi'],
  'aajkaal': ['IN', 'bn'], 'dainik-statesman': ['IN', 'bn'], 'bangla-hunt': ['IN', 'bn'], 'etv-bharat-bengali': ['IN', 'bn'],
  'gujaratmitra': ['IN', 'gu'], 'mumbai-samachar': ['IN', 'gu'], 'chitralekha': ['IN', 'gu'], 'etv-bharat-gujarati': ['IN', 'gu'],
}
const STATE = ['fana-om', 'fana-ti', 'fana-aa']

/** Checked and left out, by host: terms, a dead or empty feed, or the reader turned away */
const LEFT_OUT = [
  'munsifdaily.com', 'roznamasahara.com', 'qaumitanzeem.com', 'baseeratonline.com', 'gaonconnection.com',   // bar robots, spiders, crawling or scraping
  'qaumiawaz.com', 'navjivanindia.com', 'millattimes.com',                                                    // bar "data gathering or extraction tools"
  'uttarbangasambad.com',                                                                                      // bars data mining and extraction
  'tv9hindi.com', 'tv9gujarati.com', 'timesnowhindi.com',                                                      // bar automated systems, scraping and AI
  'indiatv.in', 'bengali.abplive.com', 'gujarati.abplive.com', 'ethiopianreporter.com',                       // 403 or an empty answer to the reader
  'voaafaanoromoo.com', 'tigrigna.voanews.com', 'amharic.voanews.com', 'fanamc.com/somali',                   // nothing new since 2025 or 2021
  'mumbaiurdunews.com', 'etemaadweekly.com', 'univarta.com',                                                  // no headlines; English; UNI's Urdu is read
]

describe('the missing languages (Dec 6)', () => {
  it('adds the 27 from the feed file, each once, coded to its country, without a home pin', () => {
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
    }
    expect(Object.keys(ADDED)).toHaveLength(27)
  })

  it("labels Fana's desks state media at 0.50, as its Amharic one, and none of the others", () => {
    for (const id of Object.keys(ADDED)) {
      const s = src(id)!
      if (STATE.includes(id)) {
        expect(s.biasLabel, id).toBe('state-media')
        expect(s.reliability, id).toBe(0.5)
        expect(s.extraTags, id).toContain('state-media')
      } else {
        expect(s.biasLabel, id).not.toBe('state-media')
        expect(s.reliability, id).toBeGreaterThanOrEqual(0.55)
      }
    }
    expect(src('fana-amharic')!.biasLabel).toBe('state-media')
  })

  it('leaves out what failed the checks', () => {
    for (const host of LEFT_OUT) {
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl.includes(host)).map(s => s.id), host).toEqual([])
    }
  })

  it('reads the new languages\' place names as the desks write them', () => {
    expect(Object.keys(LOCAL_NAMES)).toEqual(expect.arrayContaining(['om', 'ti', 'aa']))
    // Afaan Oromoo: endings joined to the name
    expect(withLocalNames('Jimmaan dhaala seenaa, aadaafi kennaa Uumaa ishee gara carraa dinagdeefi misoomaa haaraatti jijjiiruuf ce’umsa', 'om'))
      .toContain('Jimma')
    expect(withLocalNames('Yaa’iin Caffee Oromiyaa Finfinneetti gaggeeffame', 'om')).toMatch(/Oromia.*Addis Ababa/)
    expect(withLocalNames('Itiyoophiyaan fi Sudaan Kibbaa waliigaltee mallatteessan', 'om')).toMatch(/Ethiopia.*South Sudan/)
    expect(withLocalNames('Naannoo Somaalee keessatti', 'om')).toContain('Somali Region')
    expect(withLocalNames('Afaan Oromoo irraa hiikame', 'om')).toBe('Afaan Oromoo irraa hiikame')
    // Tigrinya: its own spellings, and "ን" (to, for) joined to the front
    expect(withLocalNames('ፈላማይ ስራሕቲ ህንፀት ልምዓት ኮሪደር ከተማ መቐለ ብዕሊ ተጀሚሩ', 'ti')).toContain('Mekelle')
    expect(withLocalNames('ሓገዝ ንትግራይ ተላኢኹ', 'ti')).toContain('Tigray')
    expect(withLocalNames('ኣብ ኣዲስ ኣበባ ዝተገበረ ዋዕላ', 'ti')).toContain('Addis Ababa')
    // Afar
    expect(withLocalNames('Naharsi Malaak Abiyyi Acmad (Dr) Oromiyah Rakaakayak Gabbi Qaxih Ayroh Culmah Rasut Abe Gufne', 'aa')).toContain('Oromia')
    expect(withLocalNames('Itiyoppiyak Federaal Doolat Addis Ababal Yan', 'aa')).toMatch(/Ethiopia.*Addis Ababa/)
    expect(withLocalNames('Qafar Rakaakayak Samara', 'aa')).toBe('Semera Rakaakayak Semera')
  })

  it('reads Hindi month names in dates (Mongabay Hindi)', () => {
    expect(readFeedDate('03 दिसम्बर 2026 12:48:28 +0000')).toBe('2026-12-03T12:48:28.000Z')
    expect(readFeedDate('14 फ़रवरी 2026 09:05:00 +0530')).toBe('2026-02-14T03:35:00.000Z')
    expect(readFeedDate('1 सितंबर 2026 07:00:00 +0000')).toBe('2026-09-01T07:00:00.000Z')
    // The forms read before stay as they were
    expect(readFeedDate('ven, 04 dic 2026 13:28:05 +0100')).toBe('2026-12-04T12:28:05.000Z')
    expect(readFeedDate('Fri, 04 Dec 2026 15:11:23 +0000')).toBe('Fri, 04 Dec 2026 15:11:23 +0000')
  })
})
