/**
 * China's ministries, Dec 7, 2026 (Devon, 12:37 PM ET: "Add all of the China ministries sources so we can increase the
 * China source count, upgrade what you need to to gain access here"). The ministries publish no feed or sitemap; the
 * list reader (list-reader-dec7.test.ts) reads their own latest-news pages. 52 central bodies were checked
 * (/home/claude/round/lp25.json, lp26.json, lp26b.json, lp27/): 21 have a list the reader can use, read as 35 feeds;
 * each list's newest article was read with the reader's own code (a headline from all, a time from most). Their
 * robots.txt allows reading (most have none); the site statements found (the statistics bureau, the environment,
 * education, transport, weather and water ministries) ask credit and bar commercial reprinting, not automated reading.
 *
 * Left out: the State Post Bureau (its 网站使用声明 bars crawlers, robots and automated scripts collecting its pages
 * without written permission); the agriculture ministry, the central bank and the commerce ministry (robots.txt
 * closes the pages); the coast guard (its robots.txt answers 418, so it can't be read); the health commission, customs,
 * the drug administration (412), public security and SCIO (521), the procuratorate and the earthquake administration
 * (403): their sites turn readers away. No list the reader can use (drawn by scripts, or stale): the State Council's
 * gov.cn, MIIT, the energy administration, market regulation, the securities and banking regulators, the foreign
 * exchange administration (news about monthly), human resources, disease control, healthcare security, intellectual
 * property, the meteorological centre's warnings, the space administration, immigration and the defence industry
 * office; the mine safety administration repeats the emergency ministry's news; the emergency ministry's disasters list
 * has no dated links.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../lib/redis', () => ({ redis: { get: vi.fn(async () => null), setex: vi.fn(async () => 'OK') } }))
vi.mock('../../lib/postgres', () => ({ db: Object.assign(vi.fn(), { raw: vi.fn() }), pgPool: { query: vi.fn() } }))
vi.mock('../../lib/logger', () => {
  const logger: Record<string, unknown> = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  logger.child = () => logger
  return { logger }
})

const { NEWS_SOURCE_REGISTRY, HOME_PIN_SOURCES, FEED_FILE } = await import('../news-rss')

const MINISTRIES: Record<string, string[]> = {
  'mfa.gov.cn': ['mfa-briefings-zh', 'mfa-news-zh', 'mfa-leaders-zh', 'mfa-briefings-en', 'mfa-news-en', 'mfa-leaders-en'],
  'gwytb.gov.cn': ['tao-news', 'tao-briefings'],
  'mem.gov.cn': ['mem-news'],
  'stats.gov.cn': ['nbs-releases'],
  'ndrc.gov.cn': ['ndrc-news'],
  'caac.gov.cn': ['caac-news'],
  'mwr.gov.cn': ['mwr-news'],
  'npc.gov.cn': ['npc-news'],
  'mee.gov.cn': ['mee-news', 'mee-releases'],
  'mof.gov.cn': ['mof-news'],
  'moe.gov.cn': ['moe-news'],
  'mot.gov.cn': ['mot-news'],
  'most.gov.cn': ['most-news'],
  'mct.gov.cn': ['mct-news'],
  'cma.gov.cn': ['cma-news', 'cma-regions'],
  'idcpc.org.cn': ['idcpc-news'],
  'mod.gov.cn': ['mod-briefings', 'mod-releases', 'mod-spokesperson', 'mod-midmonth', 'mod-en-news', 'mod-en-world', 'mod-en-press'],
  'sasac.gov.cn': ['sasac-news'],
  'cac.gov.cn': ['cac-news'],
  'court.gov.cn': ['spc-news'],
  'forestry.gov.cn': ['forestry-news'],
}
const IDS = Object.values(MINISTRIES).flat()

describe("China's ministries, read from their latest-news pages (Dec 7)", () => {
  it('adds 35 feeds of 21 bodies, once each, through the feed file, read by the list reader', () => {
    expect(IDS).toHaveLength(35)
    for (const [host, ids] of Object.entries(MINISTRIES)) {
      for (const id of ids) {
        const s = NEWS_SOURCE_REGISTRY.find(x => x.id === id)
        expect(s, id).toBeDefined()
        expect(FEED_FILE.state().added, id).toContain(id)
        expect(s!.feedUrl.includes(host), id).toBe(true)
        expect(s!).toMatchObject({ headlinesFromPages: true, listPage: true })
        expect(NEWS_SOURCE_REGISTRY.filter(x => x.feedUrl === s!.feedUrl), id).toHaveLength(1)
        // A ministry's story names its place, or it is Beijing's: no pin at home
        expect(HOME_PIN_SOURCES.has(id), id).toBe(false)
      }
    }
  })

  it("labels them the government's own voice: state media at 0.55, in Beijing, in Chinese or English", () => {
    for (const id of IDS) {
      const s = NEWS_SOURCE_REGISTRY.find(x => x.id === id)!
      expect(s, id).toMatchObject({ biasLabel: 'state-media', reliability: 0.55, countryCode: 'CN', defaultLocation: 'Beijing, China' })
      expect(s.extraTags, id).toEqual(expect.arrayContaining(['china', 'state-media', 'official']))
      expect(s.language, id).toBe(/-en(-|$)/.test(id) || id.startsWith('mod-en') ? 'en' : 'zh')
    }
    expect(NEWS_SOURCE_REGISTRY.find(x => x.id === 'mod-briefings')!.category).toBe('security')
    expect(NEWS_SOURCE_REGISTRY.find(x => x.id === 'mwr-news')!.category).toBe('disaster')
    expect(NEWS_SOURCE_REGISTRY.find(x => x.id === 'nbs-releases')!.category).toBe('economy')
  })

  it("names the cyberspace administration's articles, which sit outside its list's folder", () => {
    const cac = NEWS_SOURCE_REGISTRY.find(x => x.id === 'cac-news')!
    expect(cac.listLinks).toBeInstanceOf(RegExp)
    expect(cac.listLinks!.test('https://www.cac.gov.cn/2026-12/04/c_1798143423712626.htm')).toBe(true)
    expect(cac.listLinks!.test('https://www.cac.gov.cn/wxzw/wxfb/A093702index_1.htm')).toBe(false)
  })

  it('brings China to 116 feeds, 8.2 per 100 million people (131 and 9.3 with the outlets\' lists, china-lists-dec7.test.ts)', () => {
    const china = NEWS_SOURCE_REGISTRY.filter(s => s.countryCode === 'CN')
    expect(china).toHaveLength(131)
    expect(Math.round(china.length / 14.16 * 10) / 10).toBe(9.3)
  })

  it('leaves out the bodies whose terms, robots.txt or walls keep readers out', () => {
    for (const host of ['spb.gov.cn', 'moa.gov.cn', 'pbc.gov.cn', 'mofcom.gov.cn', 'ccg.gov.cn', 'nhc.gov.cn', 'customs.gov.cn',
      'nmpa.gov.cn', 'mps.gov.cn', 'scio.gov.cn', 'spp.gov.cn', 'cea.gov.cn', 'chinamine-safety.gov.cn']) {
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl.includes(host)).map(s => s.id), host).toEqual([])
    }
  })
})
