/**
 * The list reader, Dec 7, 2026 (Devon, 12:37 PM ET: "Add all of the China ministries sources so we can increase the China
 * source count, upgrade what you need to to gain access here"). China's ministries publish no feed or sitemap, only a
 * page of their newest items; a feed marked listPage is that page, read by the headline reader: the page's links under
 * its own folder whose address carries a day, then each article's page. The pages below follow the ministries' own
 * markup (the foreign ministry's list, the government CMS's ArticleTitle, PubDate and SiteName tags, the Taiwan Affairs
 * Office's headline in <h1>), with invented words.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

vi.mock('../../lib/redis', () => ({ redis: { get: vi.fn(async () => null), setex: vi.fn(async () => 'OK') } }))
vi.mock('../../lib/postgres', () => ({ db: Object.assign(vi.fn(), { raw: vi.fn() }), pgPool: { query: vi.fn() } }))
vi.mock('../../lib/logger', () => {
  const logger: Record<string, unknown> = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  logger.child = () => logger
  return { logger }
})
const inserted: Array<Record<string, unknown>> = []
vi.mock('../../pipeline/insert-signal', () => ({
  insertAndCorrelate: vi.fn(async (row: Record<string, unknown>) => { inserted.push(row); return { id: `s${inserted.length}` } }),
  insertTimings: { inserts: 0, insertMs: 0, correlations: 0, correlateMs: 0, dedupMs: 0 },
}))

const { parseListPage, pageLinkDate, textDay, pageHeadline, withoutTitleSuffix, HOST_GAPS_MS, resetPagesToday } = await import('../page-headlines')
const { readFromPages, NEWS_SOURCE_REGISTRY } = await import('../news-rss')
const { mergeFeedFile } = await import('../feed-file')
import type { NewsSource } from '../news-rss'

const NOW = Date.parse('2026-12-07T16:00:00Z')
const LIST_URL = 'https://www.mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/'

// The foreign ministry's list: a menu, the list (relative links, newest first), a sidebar of other sections, a pager
const MFA_LIST = `<html><head><meta charset="utf-8"><title>例行记者会_中华人民共和国外交部</title></head><body>
<div class="nav"><a href="/web/">首页</a><a href="https://www.mfa.gov.cn/web/wjdt_674879/wjbxw_674885/202612/t20261207_12074738.shtml">另一栏目</a></div>
<ul class="list1">
  <li><a href="./202612/t20261207_12074540.shtml" target="_blank">2026年12月7日外交部发言人主持例行记者会</a><span>（2026-12-07）</span></li>
  <li><a href="./202612/t20261204_12073436.shtml" target="_blank">2026年12月4日外交部发言人主持例行记者会</a><span>（2026-12-04）</span></li>
  <li><a href="./202612/t20261207_12074540.shtml">2026年12月7日外交部发言人主持例行记者会</a></li>
  <li><a href="http://mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/202611/t20261130_12071111.shtml">2026年11月30日外交部发言人主持例行记者会</a></li>
</ul>
<div class="pages"><a href="index_1.shtml">下一页</a><a href="javascript:void(0)">末页</a><a href="#top">顶部</a></div>
<div class="side"><a href="https://www.mfa.gov.cn/web/zyxw/202612/t20261207_12074000.shtml">要闻</a>
<a href="https://english.example.com/web/fyrbt_673021/jzhsl_673025/202612/t20261207_1.shtml">他站</a></div>
</body></html>`

describe('the list reader: a latest-news page (Dec 7)', () => {
  it("takes the list's own dated links, newest first, once each, and none of the menu's, sidebar's or pager's", () => {
    const links = parseListPage(MFA_LIST, LIST_URL, undefined, NOW)
    expect(links).toEqual([
      { link: 'https://www.mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/202612/t20261207_12074540.shtml', pubDate: '2026-12-07T12:00:00.000Z', day: '2026-12-07' },
      { link: 'https://www.mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/202612/t20261204_12073436.shtml', pubDate: '2026-12-04T12:00:00.000Z', day: '2026-12-04' },
      // the same site without www., and http
      { link: 'http://mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/202611/t20261130_12071111.shtml', pubDate: '2026-11-30T12:00:00.000Z', day: '2026-11-30' },
    ])
  })

  it('takes the links a feed names (listLinks) where a site keeps its articles outside the list\'s folder', () => {
    const html = `<a href="/a/202612/07/WS6754a1.html">甲</a><a href="/china/202612/07/x.html">乙</a><a href="/a/202612/06/WS6754a0.html">丙</a>`
    expect(parseListPage(html, 'https://www.chinadaily.com.cn/china', /\/a\/\d{6}\/\d{2}\/WS/, NOW).map(l => l.link)).toEqual([
      'https://www.chinadaily.com.cn/a/202612/07/WS6754a1.html', 'https://www.chinadaily.com.cn/a/202612/06/WS6754a0.html',
    ])
    // With a pattern, the site's other hosts too (21jingji's articles at m.21jingji.com), never another site's
    const jj = `<a href="https://m.21jingji.com/article/20261208/ec65.html">甲</a><a href="https://m.example.com/article/20261208/x.html">乙</a>`
    expect(parseListPage(jj, 'https://www.21jingji.com/', /\/article\/20\d{6}\//, NOW).map(l => l.link)).toEqual(['https://m.21jingji.com/article/20261208/ec65.html'])
    expect(parseListPage(jj, 'https://www.21jingji.com/', undefined, NOW)).toEqual([])
    // Without it, the list's folder is the site's root here, and every dated link of the site counts
    expect(parseListPage(html, 'https://www.chinadaily.com.cn/china', undefined, NOW)).toHaveLength(3)
  })

  it("dates a link whose address carries no day by its own line in the list, never by the next one's", () => {
    // The defence ministry's English site: the day after the link; NMC's: the day in the link's text
    const html = `<ul><li><a href="/2025xb/N/JE/16504421.html">China-Cambodia joint exercise opens</a><span>2026-12-07</span></li>
<li><a href="/2025xb/N/JE/16503000.html">Exercise ends</a></li>
<li><a href="/2025xb/N/JE/16502936.html">Talks held</a><span>2026/11/30</span></li>
<li><a href="/2025xb/N/JE/16500001.html">2026年12月5日[新闻直播间]寒潮来袭</a></li></ul>`
    const links = parseListPage(html, 'http://eng.mod.gov.cn/2025xb/N/JE/index.html', undefined, NOW)
    expect(links.map(l => [l.link.replace('http://eng.mod.gov.cn/2025xb/N/JE/', ''), l.day])).toEqual([
      ['16504421.html', '2026-12-07'], ['16500001.html', '2026-12-05'], ['16502936.html', '2026-11-30'],
    ])
    expect(links[0]!.pubDate).toBe('2026-12-07T12:00:00.000Z')
  })

  it('reads a link written without quotes (the cyberspace administration\'s list)', () => {
    const html = `<li><h5><a href=//www.cac.gov.cn/2026-12/04/c_1798143423712626.htm target=_blank title="某某意见">某某意见</a></h5></li>
<div class="more"><a href="//www.cac.gov.cn/wxzw/wxfb/A093702index_1.htm">查看详情</a> 2026-12-04</div>`
    expect(parseListPage(html, 'https://www.cac.gov.cn/wxzw/A0937index_1.htm', /cac\.gov\.cn\/20\d{2}-\d{2}\/\d{2}\/c_\d+\.htm/, NOW))
      .toEqual([{ link: 'https://www.cac.gov.cn/2026-12/04/c_1798143423712626.htm', pubDate: '2026-12-04T12:00:00.000Z', day: '2026-12-04' }])
  })

  it('takes nothing from a page with no dated links, or that is not a page', () => {
    expect(parseListPage('<html><body><a href="/web/a.html">a</a></body></html>', LIST_URL, undefined, NOW)).toEqual([])
    expect(parseListPage('', LIST_URL, undefined, NOW)).toEqual([])
    expect(parseListPage(MFA_LIST, 'not a url', undefined, NOW)).toEqual([])
  })

  it('finds the day in the government sites\', China Daily\'s, Xinhua\'s and Caixin\'s addresses', () => {
    expect(pageLinkDate('https://www.mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/202612/t20261207_12074540.shtml')).toBe('2026-12-07')
    expect(pageLinkDate('https://www.stats.gov.cn/sj/zxfb/202612/t20261203_1966001.html')).toBe('2026-12-03')
    expect(pageLinkDate('https://www.chinadaily.com.cn/a/202612/07/WS6754a1.html')).toBe('2026-12-07')
    expect(pageLinkDate('https://www.news.cn/politics/20261207/0a1b2c3d/c.html')).toBe('2026-12-07')
    expect(pageLinkDate('https://www.caixin.com/2026-12-07/102345678.html')).toBe('2026-12-07')
    expect(pageLinkDate('https://www.safe.gov.cn/safe/2026/1111/28084.html')).toBe('2026-11-11')
    expect(pageLinkDate('https://www.nhsa.gov.cn/art/2026/12/4/art_287_23595.html')).toBe('2026-12-04')
    expect(pageLinkDate('https://www.nea.gov.cn/20261201/46b6b5e071354df5b8fce160fadb2bcf/c.html')).toBe('2026-12-01')
    // Not a day: an impossible one, a long number, an id
    expect(pageLinkDate('https://www.mem.gov.cn/xw/202613/t20261332_1.shtml')).toBe('')
    expect(pageLinkDate('https://example.com/item/2026120712/x.html')).toBe('')
    expect(pageLinkDate('https://example.com/item/41770740.html')).toBe('')
    // A list's text: with its year, a real day, not part of a longer number
    expect(textDay('2026年12月5日[新闻直播间]')).toBe('2026-12-05')
    expect(textDay('发布时间：2026.12.07 09:30')).toBe('2026-12-07')
    expect(textDay('12-07')).toBe('')
    expect(textDay('2026-13-07')).toBe('')
    expect(textDay('2026-12-071')).toBe('')
  })
})

describe('the list reader: the ministries\' article pages (Dec 7)', () => {
  // The government CMS: ArticleTitle and PubDate tags, the site's name after "_" in <title>, the column's name as
  // the description (the water ministry's "水利要闻")
  const CMS_PAGE = `<html><head><meta charset="utf-8">
<title>某河发生2026年第2号洪水_中华人民共和国水利部</title>
<meta name="SiteName" content="中华人民共和国水利部">
<meta name="ArticleTitle" content="某河发生2026年第2号洪水">
<meta name="PubDate" content="2026-12-07 23:42:40">
<meta name="description" content="水利要闻">
</head><body><h1>某河发生2026年第2号洪水</h1><div class="other">2026-12-01 08:00</div></body></html>`

  it('reads the ArticleTitle tag, and leaves out a column\'s name as the summary', () => {
    const page = pageHeadline(CMS_PAGE, { day: '2026-12-07', timeZone: 'Asia/Shanghai' })
    expect(page).toEqual({ title: '某河发生2026年第2号洪水', description: '', published: '2026-12-07T15:42:40.000Z' })
  })

  it("takes the time from the PubDate tag when none on the page falls on the address's day, within a day of it", () => {
    // The statistics bureau: an address of Dec 3, released Dec 4 at 9:30 AM, written "2026/12/04 09:30"
    const nbs = `<html><head><meta name="ArticleTitle" content="2026年11月下旬某类产品价格变动情况"><meta name="PubDate" content="2026/12/04 09:30"></head><body></body></html>`
    expect(pageHeadline(nbs, { day: '2026-12-03', timeZone: 'Asia/Shanghai' }).published).toBe('2026-12-04T01:30:00.000Z')
    // A PubDate days away from the address's day isn't the article's
    expect(pageHeadline(nbs, { day: '2026-11-20', timeZone: 'Asia/Shanghai' }).published).toBe('')
    // A PubDate with only a day gives no time; nor does any without a time zone
    expect(pageHeadline(nbs.replace('2026/12/04 09:30', '2026-12-04'), { day: '2026-12-04', timeZone: 'Asia/Shanghai' }).published).toBe('')
    expect(pageHeadline(nbs, { day: '2026-12-03' }).published).toBe('')
    // A time written with slashes on the page, on the article's day
    expect(pageHeadline('<title>某某会议召开</title><span>2026/12/04 09:30</span>', { day: '2026-12-04', timeZone: 'Asia/Shanghai' }).published)
      .toBe('2026-12-04T01:30:00.000Z')
  })

  it('passes over a <title> that is only the site\'s name, for the headline in <h1> (the Taiwan Affairs Office)', () => {
    const tao = `<html><head><title>某某工作办公室、某某事务办公室</title><meta name="SiteName" content="某某工作办公室、某某事务办公室"></head>
<body><h1>某某会见两岸企业家峰会年会与会代表</h1><div>2026-12-07 21:21 来源：新华网</div><h3>版权所有</h3></body></html>`
    expect(pageHeadline(tao, { day: '2026-12-07', timeZone: 'Asia/Shanghai' })).toEqual({
      title: '某某会见两岸企业家峰会年会与会代表', description: '', published: '2026-12-07T13:21:00.000Z',
    })
  })

  it('takes a government body\'s name, or a site after a spaced dash, off a title, and keeps a headline\'s own dash', () => {
    expect(withoutTitleSuffix('2026年12月7日外交部发言人主持例行记者会_中华人民共和国外交部')).toBe('2026年12月7日外交部发言人主持例行记者会')
    expect(withoutTitleSuffix('某某数据发布_国家统计局')).toBe('某某数据发布')
    expect(withoutTitleSuffix('某某公司三季度营收增长 - 21经济网')).toBe('某某公司三季度营收增长')
    expect(withoutTitleSuffix('Talks resume - AP News')).toBe('Talks resume')
    expect(withoutTitleSuffix('Ceasefire talks resume - day two')).toBe('Ceasefire talks resume - day two')
    expect(withoutTitleSuffix('Hong Kong-Shenzhen rail line opens')).toBe('Hong Kong-Shenzhen rail line opens')
    // Xinhua's bare hyphen and Dazhong's section after "_"; a bare hyphen inside a headline stays
    expect(withoutTitleSuffix('中央气象台继续发布寒潮黄色预警-新华网')).toBe('中央气象台继续发布寒潮黄色预警')
    expect(withoutTitleSuffix('第十六届中国航展今日开幕 记者现场展示主要看点→_时政新闻')).toBe('第十六届中国航展今日开幕 记者现场展示主要看点→')
    expect(withoutTitleSuffix('外交部：中方坚决反对-美方')).toBe('外交部：中方坚决反对-美方')
    // SASAC's full-width hyphen before its name; one inside a headline stays
    expect(withoutTitleSuffix('某某出席中国企业论坛平行论坛－国务院国有资产监督管理委员会')).toBe('某某出席中国企业论坛平行论坛')
    expect(withoutTitleSuffix('某某出席郑州－卢森堡国际合作论坛并会见与会外国领导人')).toBe('某某出席郑州－卢森堡国际合作论坛并会见与会外国领导人')
  })
})

describe('the list reader reads a latest-news page\'s new articles (Dec 7)', () => {
  let server: http.Server | null = null
  const asked: string[] = []
  const store = new Map<string, string>()
  const redis = {
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    setex: vi.fn(async (k: string, _s: number, v: string) => { store.set(k, v); return 'OK' }),
    hset: vi.fn(async () => 1),
  }
  const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() }

  beforeEach(() => { resetPagesToday(); inserted.length = 0 })
  afterEach(async () => {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    server = null
    HOST_GAPS_MS.delete('127.0.0.1')
  })

  it('reads the newest articles the list links to, with their headlines and times, and fails on a list without any', async () => {
    const d = new Date()
    const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
    const ym = ymd.slice(0, 6)
    const day = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}`
    server = http.createServer((req, res) => {
      asked.push(req.url ?? '')
      if (req.url === '/xw/slyw/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<ul><li><a href="./${ym}/t${ymd}_2.html">二</a></li><li><a href="./${ym}/t${ymd}_1.html">一</a></li></ul>` +
          `<a href="/xw/other/${ym}/t${ymd}_9.html">别处</a>`)
      } else if (req.url === '/empty/') {
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html><body>' + 'x'.repeat(100) + '</body></html>')
      } else {
        const n = req.url?.match(/_(\d)\.html$/)?.[1]
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<html><head><title>某河发生第${n}号洪水_中华人民共和国水利部</title><meta name="PubDate" content="${day} 0${n}:30:00"></head></html>`)
      }
    })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', () => resolve()))
    HOST_GAPS_MS.set('127.0.0.1', 0)
    const port = (server.address() as AddressInfo).port
    const source = {
      ...NEWS_SOURCE_REGISTRY.find(s => s.countryCode === 'CN')!,
      id: 'test-list', name: 'Test list', feedUrl: `http://127.0.0.1:${port}/xw/slyw/`, headlinesFromPages: true, listPage: true,
    } as NewsSource
    const failed = vi.fn(async () => {})
    const answered = vi.fn(async () => {})
    expect(await readFromPages(null as never, redis as never, null, source, log as never, failed, answered)).toEqual({ created: 2, stale: 0, pages: 2 })
    expect(asked).toEqual(['/xw/slyw/', `/xw/slyw/${ym}/t${ymd}_2.html`, `/xw/slyw/${ym}/t${ymd}_1.html`])
    expect(inserted.map(r => r.title)).toEqual(['某河发生第2号洪水', '某河发生第1号洪水'])
    expect(answered).toHaveBeenCalledTimes(1)

    await readFromPages(null as never, redis as never, null, { ...source, id: 'test-empty', feedUrl: `http://127.0.0.1:${port}/empty/` },
      log as never, failed, answered)
    expect(failed.mock.calls.map(c => c[0])).toEqual(['no items in the response'])
  })
})

describe('the feed file takes a latest-news page (Dec 7)', () => {
  const entry = {
    id: 'test-ministry', name: 'A ministry', feedUrl: 'https://www.mfa.gov.cn/web/fyrbt_673021/jzhsl_673025/',
    category: 'geopolitics', biasLabel: 'state-media', reliability: 0.55, countryCode: 'CN', defaultLat: 39.9, defaultLng: 116.4,
    defaultLocation: 'Beijing, China', extraTags: ['china'], language: 'zh', headlinesFromPages: true, listPage: true,
  }

  it('accepts listPage and listLinks, the second as a pattern', () => {
    const merged = mergeFeedFile([], [{ ...entry, listLinks: '/\\/a\\/\\d{6}\\/\\d{2}\\//' }])
    expect(merged.problems).toEqual([])
    expect(merged.list[0]!.listPage).toBe(true)
    expect(merged.list[0]!.listLinks).toBeInstanceOf(RegExp)
    expect(merged.list[0]!.listLinks!.test('https://www.chinadaily.com.cn/a/202612/07/WS1.html')).toBe(true)
  })

  it('refuses a listPage that isn\'t true, or a listLinks that isn\'t a pattern', () => {
    expect(mergeFeedFile([], [{ ...entry, listPage: 'yes' }]).problems).toEqual(['test-ministry: not valid: listPage'])
    expect(mergeFeedFile([], [{ ...entry, listLinks: '([' }]).problems).toEqual(['test-ministry: not valid: listLinks'])
  })
})
