/**
 * The outlets the list reader opens, Dec 7, 2026 (Devon, 12:37 PM ET: "this also might open the door for other sources
 * 'It couldn't read before' but now it can"). China's biggest outlets were left out for having no feed the reader could
 * use (China Daily, Xinhua's stopped in 2022, Qiushi, the PLA's site); with the list reader (list-reader-dec7.test.ts)
 * their own section pages are read. 40 outlets and sections checked (/home/claude/round/lp28.json, lp29/): 15 lists of
 * 10 outlets in, each one's newest article read with the reader's own code (a headline from all, a time from most).
 * Their notices bar copying, reprinting or mirroring without permission, as People's Daily's (in since Dec 5: "Let them
 * in"), not automated reading; no robots.txt closes them.
 *
 * Not now: Caixin (its China section turns readers away, 403, and its user agreement wasn't found), 21jingji (its
 * articles sit at m.21jingji.com, whose robots.txt doesn't answer, and its statement bars quoting too), CCTV, Huanqiu,
 * Yicai, CRI, Southcn, Rednet, Xinmin, Yangcheng Evening News, Reference News and NetEase (their lists are drawn by
 * scripts: no links in the page), China.org.cn's English list (stale since 2025).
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

const OUTLETS: Record<string, string[]> = {
  'chinadaily.com.cn': ['chinadaily-china', 'chinadaily-world', 'chinadaily-business'],
  'news.cn': ['xinhua-politics', 'xinhua-world', 'xinhua-en-china', 'xinhua-en-world'],
  'qstheory.cn': ['qstheory'],
  '81.cn': ['81cn-news'],
  'dzwww.com': ['dzwww-news'],
  'cnhubei.com': ['cnhubei-news'],
  'workercn.cn': ['workercn'],
  'ce.cn': ['ce-news'],
  'cyol.com': ['cyol-news'],
  'legaldaily.com.cn': ['legaldaily'],
}
const IDS = Object.values(OUTLETS).flat()

describe("China's outlets, read from their own lists (Dec 7)", () => {
  it('adds 15 lists of 10 outlets once each, through the feed file, read by the list reader, unpinned', () => {
    expect(IDS).toHaveLength(15)
    for (const [host, ids] of Object.entries(OUTLETS)) {
      for (const id of ids) {
        const s = NEWS_SOURCE_REGISTRY.find(x => x.id === id)
        expect(s, id).toBeDefined()
        expect(FEED_FILE.state().added, id).toContain(id)
        expect(s!.feedUrl.includes(host), id).toBe(true)
        expect(s!).toMatchObject({ headlinesFromPages: true, listPage: true, countryCode: 'CN', biasLabel: 'state-media' })
        expect(s!.reliability, id).toBeGreaterThanOrEqual(0.5)
        expect(s!.reliability, id).toBeLessThanOrEqual(0.55)
        expect(NEWS_SOURCE_REGISTRY.filter(x => x.feedUrl === s!.feedUrl), id).toHaveLength(1)
        expect(HOME_PIN_SOURCES.has(id), id).toBe(false)
      }
    }
  })

  it("names the articles of the lists whose articles sit outside the list's folder", () => {
    const at = (id: string) => NEWS_SOURCE_REGISTRY.find(x => x.id === id)!.listLinks!
    expect(at('chinadaily-world').test('https://www.chinadaily.com.cn/a/202612/08/WS6b16dafae4b03ebf851a0cb3.html')).toBe(true)
    expect(at('chinadaily-world').test('https://www.chinadaily.com.cn/world/china-africa')).toBe(false)
    expect(at('xinhua-en-china').test('https://english.news.cn/20261208/e553c26ac5b448d0a8121565ecd73b50/c.html')).toBe(true)
    expect(NEWS_SOURCE_REGISTRY.find(x => x.id === 'xinhua-politics')!.listLinks).toBeUndefined()
  })

  it('places the provincial ones at home, and reads China Daily and Xinhua\'s English lists in English', () => {
    expect(NEWS_SOURCE_REGISTRY.find(x => x.id === 'dzwww-news')!.defaultLocation).toBe('Jinan, Shandong, China')
    expect(NEWS_SOURCE_REGISTRY.find(x => x.id === 'cnhubei-news')!.defaultLocation).toBe('Wuhan, Hubei, China')
    for (const id of ['chinadaily-china', 'chinadaily-world', 'chinadaily-business', 'xinhua-en-china', 'xinhua-en-world']) {
      expect(NEWS_SOURCE_REGISTRY.find(x => x.id === id)!.language, id).toBe('en')
    }
  })

  it('brings China to 131 feeds, 9.3 per 100 million people', () => {
    const china = NEWS_SOURCE_REGISTRY.filter(s => s.countryCode === 'CN')
    expect(china).toHaveLength(131)
    expect(Math.round(china.length / 14.16 * 10) / 10).toBe(9.3)
  })

  it('leaves out what is not ready yet', () => {
    for (const host of ['caixin.com', '21jingji.com', 'cctv.com', 'huanqiu.com', 'yicai.com', 'cri.cn', 'southcn.com', 'rednet.cn',
      'xinmin.cn', 'ycwb.com', 'cankaoxiaoxi.com', 'news.163.com', 'china.org.cn']) {
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl.includes(host)).map(s => s.id), host).toEqual([])
    }
  })
})
