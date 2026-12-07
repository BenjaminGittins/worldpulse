/**
 * China, Dec 7, 2026 (Devon, 10:40 AM ET: "I’m surprised we can figure out a better way to capture Chinese sources and
 * signals"). With the headline reader (Dec 5), a site that lists its articles in a sitemap without headlines can be read,
 * so the big mainland outlets and ministries were checked again for such sitemaps (33 hosts, /home/claude/round/sm25.json):
 * Science and Technology Daily's lists its latest 200 articles, fresh, and its pages give the reader a headline and a time.
 * The rest: Xinhua's, People's Daily English's, China.org.cn's, the State Council's and Tencent's sitemaps are weeks to
 * years old; Sina's lists 2008; 21jingji's is 9.4 MB (the reader stops at 5 MB) and its pages give no time; CNR's live
 * ones are its finance and tech channels, about 6 and 8 a day; MOFCOM's and Sohu's robots.txt close their sites; CCTV,
 * China Daily, Huanqiu, Caixin, Yicai, Qiushi, the PLA's sites and the ministries publish none.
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
const { hostGapMs } = await import('../page-headlines')

describe('China, Dec 7', () => {
  it('reads Science and Technology Daily from its sitemap with the headline reader, as state media', () => {
    const s = NEWS_SOURCE_REGISTRY.find(x => x.id === 'stdaily')!
    expect(s).toMatchObject({
      feedUrl: 'https://www.stdaily.com/sitemap.xml', headlinesFromPages: true, countryCode: 'CN', language: 'zh',
      biasLabel: 'state-media', reliability: 0.55, category: 'technology', defaultLocation: 'Beijing, China',
    })
    expect(FEED_FILE.state().added).toContain('stdaily')
    expect(HOME_PIN_SOURCES.has('stdaily')).toBe(false)
    expect(NEWS_SOURCE_REGISTRY.filter(x => x.feedUrl.includes('stdaily.com'))).toHaveLength(1)
    // no crawl delay in its robots.txt: the reader's usual gap between pages on one site
    expect(hostGapMs(s.feedUrl)).toBeLessThan(120_000)
  })

  it('brings China to 81 feeds (131 with the ministries and the outlets\' own lists, china-lists-dec7.test.ts)', () => {
    expect(NEWS_SOURCE_REGISTRY.filter(s => s.countryCode === 'CN')).toHaveLength(131)
  })

  it('leaves out what the check of Dec 7 found unusable', () => {
    for (const host of ['21jingji.com', 'mofcom.gov.cn', 'sohu.com', 'news.qq.com', 'news.sina.com.cn']) {
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl.includes(host)).map(s => s.id), host).toEqual([])
    }
  })
})
