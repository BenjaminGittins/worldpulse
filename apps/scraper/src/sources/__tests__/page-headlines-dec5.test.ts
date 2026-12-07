/**
 * The headline reader, Dec 5, 2026 (Devon, about 3:45 PM: "Both", the headline reader and China's desks abroad counted
 * as China; 3:55 PM: "Let them in"). People's Daily's and Guangming's channels list their newest article addresses in
 * sitemaps without headlines; the reader reads each new article's page for its headline, summary and time. The pages
 * below follow the two sites' own markup, with invented words.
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

const {
  parsePlainSitemap, pageLinkDay, pageLinkDate, pageHeadline, pageMeta, withoutTitleSuffix, takeTurn, resetHostTurns, hostGapMs,
  HOST_GAPS_MS, PAGES_PER_READ, PAGES_PER_DAY, pagesLeftToday, notePageRead, resetPagesToday,
} = await import('../page-headlines')
const { readFromPages, newsRedisKey, NEWS_SOURCE_REGISTRY } = await import('../news-rss')
import type { NewsSource } from '../news-rss'

const NOW = Date.parse('2026-12-05T20:30:00Z')   // 04:30 on Dec 6 in Beijing

// People's Daily's channel sitemap: the day the sitemap was made as every <lastmod>, the article's day in its address
const PD_SITEMAP = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url>
        <loc>http://sd.people.com.cn/n2/2026/1205/c386785-41770740.html</loc>
        <lastmod>2026-12-06</lastmod>
        <changefreq>daily</changefreq>
        <priority>0.8</priority>
    </url>
    <url>
        <loc>http://sd.people.com.cn/n2/2026/1204/c166192-41770677.html</loc>
        <lastmod>2026-12-06</lastmod>
    </url>
    <url>
        <loc>http://sd.people.com.cn/n2/2026/1130/c386910-41764934.html</loc>
        <lastmod>2026-12-06</lastmod>
    </url>
    <url>
        <loc>http://sd.people.com.cn/n2/2026/1205/c386785-41770740.html</loc>
        <lastmod>2026-12-06</lastmod>
    </url>
</urlset>`

// Guangming's: a <lastmod> with the time, the day in the address as /2026-12/05/
const GMW_SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://world.gmw.cn/2026-12/05/content_39140863.htm</loc>
    <lastmod>2026-12-05T21:39:25+08:00</lastmod>
  </url>
  <url>
    <loc>https://world.gmw.cn/2026-12/05/content_39140828.htm</loc>
    <lastmod>2026-12-05T20:49:33+08:00</lastmod>
  </url>
</urlset>`

// A People's Daily provincial page: the headline only in <title>, a description and publishdate, the time written
// in Chinese (Beijing time) above the story, an empty <h1> before the story's own
const PD_PAGE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta http-equiv="content-type" content="text/html;charset=UTF-8"/>
<meta content="all" name="robots" />
<title>全省冬季农业生产现场会在济南召开</title>
<meta name="keywords" content="" />
<meta name="description" content="12月4日，全省冬季农业生产现场会在济南召开，部署冬季田间管理工作。" />
<meta name="publishdate" content="2026-12-05">
<meta name="source" content="">
</head>
<body>
<h1 class="logo"></h1>
<div class="layout rm_txt cf"><div class="col col-1">
<h1 id="newstit">全省冬季农业生产现场会在济南召开</h1>
<div class="channel cf"><div class="col-1-1"><b id="newstime">2026年12月05日09:37</b> | </div></div>
<p>正文</p>
<div class="related"><a href="#">另一篇 2026年11月30日16:20</a></div>
</div></div>
</body></html>`

// A People's Daily national page: "headline--section--人民网"
const PD_NATIONAL_PAGE = `<html><head><meta charset="utf-8">
<title>国务院常务会议研究部署冬季能源保供工作--时政--人民网</title>
<meta name="description" content="国务院总理主持召开国务院常务会议，研究部署冬季能源保供工作。">
<meta name="publishdate" content="2026-12-05">
</head><body><div class="col-1-1 fl">2026年12月05日16:05 | 来源：人民网－人民日报</div></body></html>`

// A Guangming page: og:title and og:description, the time in a <time> element as "2026-12-05 21:39"
const GMW_PAGE = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<meta name="description" content="多国代表在日内瓦就停火安排举行会谈。">
<meta property="og:type" content="article"/>
<meta property="og:title" content="日内瓦会谈就停火安排取得进展"/>
<meta property="og:description" content="多国代表在日内瓦就停火安排举行会谈。"/>
<title>日内瓦会谈就停火安排取得进展_光明网</title>
</head><body>
<span class="m-con-time" id="articlePubTime"><time datetime="2026-12-05T21:39:25+08:00">2026-12-05 21:39</time></span>
<ul class="more"><li>2026-12-01 09:46</li></ul>
</body></html>`

describe('the headline reader: sitemaps (Dec 5)', () => {
  it('reads People\'s Daily\'s addresses by the day in each address, not the sitemap\'s own day, once each', () => {
    const links = parsePlainSitemap(PD_SITEMAP, NOW)
    expect(links.map(l => l.link)).toEqual([
      'http://sd.people.com.cn/n2/2026/1205/c386785-41770740.html',
      'http://sd.people.com.cn/n2/2026/1204/c166192-41770677.html',
      'http://sd.people.com.cn/n2/2026/1130/c386910-41764934.html',
    ])
    expect(links.map(l => l.pubDate)).toEqual(['2026-12-05T12:00:00.000Z', '2026-12-04T12:00:00.000Z', '2026-11-30T12:00:00.000Z'])
  })

  it('reads Guangming\'s addresses with their own times', () => {
    const links = parsePlainSitemap(GMW_SITEMAP, NOW)
    expect(links).toEqual([
      { link: 'https://world.gmw.cn/2026-12/05/content_39140863.htm', pubDate: '2026-12-05T13:39:25.000Z' },
      { link: 'https://world.gmw.cn/2026-12/05/content_39140828.htm', pubDate: '2026-12-05T12:49:33.000Z' },
    ])
  })

  it('finds the day in the addresses of both sites and the usual /2026/12/05/, and none in an id', () => {
    expect(pageLinkDay('http://politics.people.com.cn/n1/2026/1205/c1001-40618219.html', NOW)).toBe('2026-12-05T12:00:00.000Z')
    expect(pageLinkDay('https://world.gmw.cn/2026-12/05/content_39140863.htm', NOW)).toBe('2026-12-05T12:00:00.000Z')
    expect(pageLinkDay('https://example.com/news/2026/12/04/story', NOW)).toBe('2026-12-04T12:00:00.000Z')
    expect(pageLinkDay('http://sd.people.com.cn/n2/2026/1340/c1-2.html', NOW)).toBe('')
    expect(pageLinkDay('https://example.com/item/41770740.html', NOW)).toBe('')
    // A day ahead of UTC (Beijing's morning) is never later than now, but is still the page's own day
    expect(pageLinkDay('http://sd.people.com.cn/n2/2026/1206/c1-2.html', NOW)).toBe(new Date(NOW).toISOString())
    expect(pageLinkDate('http://sd.people.com.cn/n2/2026/1206/c1-2.html')).toBe('2026-12-06')
    expect(pageLinkDate('https://example.com/item/41770740.html')).toBe('')
  })

  it('finds a page\'s time on its own day even in Beijing\'s early morning, before UTC reaches that day', () => {
    const page = PD_PAGE.replace('2026年12月05日09:37', '2026年12月06日01:12')
    expect(pageHeadline(page, { day: pageLinkDate('http://sd.people.com.cn/n2/2026/1206/c1-2.html'), timeZone: 'Asia/Shanghai' }).published)
      .toBe('2026-12-05T17:12:00.000Z')
  })

  it('takes nothing from a page that isn\'t a sitemap', () => {
    expect(parsePlainSitemap('<html><body>Access denied</body></html>', NOW)).toEqual([])
    expect(parsePlainSitemap('<urlset><url><loc>javascript:void(0)</loc></url></urlset>', NOW)).toEqual([])
  })
})

describe('the headline reader: pages (Dec 5)', () => {
  it('reads a provincial People\'s Daily page: the headline from <title>, the time on the article\'s day in Beijing time', () => {
    const page = pageHeadline(PD_PAGE, { day: '2026-12-05', timeZone: 'Asia/Shanghai' })
    expect(page.title).toBe('全省冬季农业生产现场会在济南召开')
    expect(page.description).toBe('12月4日，全省冬季农业生产现场会在济南召开，部署冬季田间管理工作。')
    expect(page.published).toBe('2026-12-05T01:37:00.000Z')
  })

  it('takes the section and the site off a national People\'s Daily title, and the day from publishdate when the address has none', () => {
    const page = pageHeadline(PD_NATIONAL_PAGE, { timeZone: 'Asia/Shanghai' })
    expect(page.title).toBe('国务院常务会议研究部署冬季能源保供工作')
    expect(page.published).toBe('2026-12-05T08:05:00.000Z')
  })

  it('reads a Guangming page from its og: tags, and the time of the article, not of the list beside it', () => {
    const page = pageHeadline(GMW_PAGE, { day: '2026-12-05', timeZone: 'Asia/Shanghai' })
    expect(page).toEqual({ title: '日内瓦会谈就停火安排取得进展', description: '多国代表在日内瓦就停火安排举行会谈。', published: '2026-12-05T13:39:00.000Z' })
  })

  it('gives no time when none on the page falls on the article\'s day, or without a time zone', () => {
    expect(pageHeadline(GMW_PAGE, { day: '2026-12-04', timeZone: 'Asia/Shanghai' }).published).toBe('')
    expect(pageHeadline(PD_PAGE, { day: '2026-12-05' }).published).toBe('')
  })

  it('finds no headline on a page that has only the site\'s name, a picture page\'s title, or none', () => {
    expect(pageHeadline('<html><head><title>人民网</title></head><body></body></html>').title).toBe('')
    expect(pageHeadline('<html><head><title>光明网</title></head><body><h1>光明网</h1></body></html>').title).toBe('')
    expect(pageHeadline('<html><body>Not found</body></html>').title).toBe('')
    // A picture page's title names no story
    expect(pageHeadline('<html><head><title>图片报道</title><meta name="description" content="民警深入辖区村屯。"></head></html>').title).toBe('')
  })

  it('keeps a headline\'s own bar or hyphen, and drops only a tail that names a website', () => {
    expect(withoutTitleSuffix('独家｜外交部回应停火安排')).toBe('独家｜外交部回应停火安排')
    expect(withoutTitleSuffix('Ceasefire talks resume - day two')).toBe('Ceasefire talks resume - day two')
    expect(withoutTitleSuffix('日内瓦会谈取得进展_国际频道_光明网')).toBe('日内瓦会谈取得进展')
    expect(withoutTitleSuffix('Ceasefire talks resume | AP News')).toBe('Ceasefire talks resume')
  })

  it('reads a page written in GBK that says so only in its <meta> tag', async () => {
    const { decodeFeed } = await import('../news-rss')
    const html = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=gb2312">' +
      '<title>\u5168\u7701\u4f1a\u8bae\u5728\u6d4e\u5357\u53ec\u5f00</title></head></html>'
    // 全省会议在济南召开, as GB2312 bytes
    const gbk = Buffer.concat([Buffer.from(html.slice(0, html.indexOf('<title>') + 7), 'latin1'),
      Buffer.from([0xc8, 0xab, 0xca, 0xa1, 0xbb, 0xe1, 0xd2, 0xe9, 0xd4, 0xda, 0xbc, 0xc3, 0xc4, 0xcf, 0xd5, 0xd9, 0xbf, 0xaa]),
      Buffer.from('</title></head></html>', 'latin1')])
    expect(pageHeadline(decodeFeed(gbk, 'text/html')).title).toBe('全省会议在济南召开')
    // A header's charset still comes first, and a feed without either is UTF-8
    expect(decodeFeed(Buffer.from('<meta charset="gbk"><title>é</title>', 'utf8'), 'text/html; charset=utf-8')).toContain('é')
    expect(decodeFeed(Buffer.from('<rss><title>é</title></rss>', 'utf8'), 'text/xml')).toContain('é')
  })

  it('reads <meta> tags whichever way round their attributes come, and entities in the headline', () => {
    const meta = pageMeta('<meta content="all" name="robots" /><meta property=\'og:title\' content=\'A &amp; B\'>')
    expect(meta.get('robots')).toBe('all')
    expect(pageHeadline('<meta property="og:title" content="Talks &amp; truce: day two">').title).toBe('Talks & truce: day two')
  })
})

describe('the headline reader: one website at a time (Dec 5)', () => {
  beforeEach(() => resetHostTurns())

  it('keeps People\'s Daily\'s two minutes between sitemap requests, as its robots.txt asks, and 5 s elsewhere', () => {
    const sitemap = (ch: string) => `http://www.people.cn/sitemap/cn/${ch}/news_sitemap.xml`
    expect(hostGapMs(sitemap('sd'))).toBe(120_000)
    expect(takeTurn(sitemap('sd'), NOW)).toBe(0)
    expect(takeTurn(sitemap('gd'), NOW)).toBe(120_000)
    expect(takeTurn(sitemap('sc'), NOW + 1_000)).toBe(239_000)
    // Each article website keeps its own turns
    expect(takeTurn('http://sd.people.com.cn/n2/2026/1205/c1-1.html', NOW)).toBe(0)
    expect(takeTurn('http://sd.people.com.cn/n2/2026/1205/c1-2.html', NOW)).toBe(5_000)
    expect(takeTurn('http://gd.people.com.cn/n2/2026/1205/c1-3.html', NOW)).toBe(0)
    // A turn long past is no wait
    expect(takeTurn(sitemap('he'), NOW + 3_600_000)).toBe(0)
  })
})

describe('the headline reader reads a sitemap\'s new pages (Dec 5)', () => {
  let server: http.Server | null = null
  const asked: string[] = []
  const store = new Map<string, string>()
  const redis = {
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    setex: vi.fn(async (k: string, _s: number, v: string) => { store.set(k, v); return 'OK' }),
    hset: vi.fn(async () => 1),
  }
  const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() }

  beforeEach(() => resetPagesToday())
  afterEach(async () => {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    server = null
    HOST_GAPS_MS.delete('127.0.0.1')
  })

  it('reads the newest pages not read yet, PAGES_PER_READ at a time, and remembers old, gone and headline-less ones unread', async () => {
    // Days in the addresses, from today's (UTC) back
    const day = (back: number) => {
      const d = new Date(Date.now() - back * 86_400_000)
      return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
    }
    const paths = [
      `/n2/${day(0)}/c1-6.html`, `/n2/${day(0)}/c1-5.html`, `/n2/${day(0)}/gone.html`, `/n2/${day(0)}/video.html`,
      `/n2/${day(1)}/c1-2.html`, `/n2/${day(1)}/c1-1.html`, `/n2/${day(5)}/c1-0.html`,
    ]
    const page = (title: string) => `<html><head><title>${title}</title><meta name="description" content="${title}，正文摘要。"></head><body></body></html>`
    server = http.createServer((req, res) => {
      asked.push(req.url ?? '')
      if (req.url === '/sitemap.xml') {
        const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`
        res.writeHead(200, { 'Content-Type': 'text/xml' })
        res.end(`<urlset>${paths.map(p => `<url><loc>${base}${p}</loc><lastmod>2026-12-06</lastmod></url>`).join('')}</urlset>`)
      } else if (req.url?.endsWith('gone.html')) {
        res.writeHead(404); res.end()
      } else if (req.url?.endsWith('video.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html><head><title>人民网</title></head></html>')
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page(`济南召开冬季农业现场会第${req.url?.match(/c1-(\d)/)?.[1]}场`))
      }
    })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', () => resolve()))
    HOST_GAPS_MS.set('127.0.0.1', 0)
    const port = (server.address() as AddressInfo).port
    const source = {
      ...NEWS_SOURCE_REGISTRY.find(s => s.countryCode === 'CN')!,
      id: 'test-pages', name: 'Test pages', feedUrl: `http://127.0.0.1:${port}/sitemap.xml`, headlinesFromPages: true,
    } as NewsSource
    const failed = vi.fn(async () => {})
    const answered = vi.fn(async () => {})

    expect(PAGES_PER_READ).toBe(3)
    const read = () => readFromPages(null as never, redis as never, null, source, log as never, failed, answered)
    const remembered = (p: string) => store.has(newsRedisKey('test-pages', `http://127.0.0.1:${port}${p}`))

    // The newest three not read yet: two stories and a page that is gone
    expect(await read()).toEqual({ created: 2, stale: 0, pages: 2 })
    expect(asked).toEqual(['/sitemap.xml', paths[0], paths[1], paths[2]])
    expect(answered).toHaveBeenCalledTimes(1)
    expect(failed).not.toHaveBeenCalled()
    expect(inserted.map(r => r.title)).toEqual(['济南召开冬季农业现场会第6场', '济南召开冬季农业现场会第5场'])
    expect(inserted[0]!.summary).toBe('济南召开冬季农业现场会第6场，正文摘要。')
    expect(inserted[0]!.original_urls).toEqual([`http://127.0.0.1:${port}${paths[0]}`])
    expect(remembered(paths[2]!)).toBe(true)

    // The next read takes the next three, a page without a headline among them, and asks for none again
    asked.length = 0
    expect(await read()).toEqual({ created: 2, stale: 0, pages: 3 })
    expect(asked).toEqual(['/sitemap.xml', paths[3], paths[4], paths[5]])
    expect(remembered(paths[3]!)).toBe(true)

    // The 5-day-old one is remembered unread without being asked for; then there's nothing left
    asked.length = 0
    expect(await read()).toEqual({ created: 0, stale: 1, pages: 0 })
    expect(asked).toEqual(['/sitemap.xml'])
    expect(remembered(paths[6]!)).toBe(true)
    asked.length = 0
    expect(await read()).toEqual({ created: 0, stale: 0, pages: 0 })
    expect(asked).toEqual(['/sitemap.xml'])

    // A feed that has read its day's pages isn't read again that day, not even its sitemap
    for (let k = 0; k < PAGES_PER_DAY; k++) notePageRead('test-pages')
    asked.length = 0
    expect(await read()).toEqual({ created: 0, stale: 0, pages: 0 })
    expect(asked).toEqual([])
  })

  it('keeps each feed to PAGES_PER_DAY pages a UTC day', () => {
    expect(PAGES_PER_DAY).toBe(30)
    const day = Date.parse('2026-12-05T23:00:00Z')
    expect(pagesLeftToday('a', day)).toBe(30)
    for (let k = 0; k < 29; k++) notePageRead('a', day)
    expect(pagesLeftToday('a', day)).toBe(1)
    expect(pagesLeftToday('b', day)).toBe(30)
    notePageRead('a', day)
    expect(pagesLeftToday('a', day)).toBe(0)
    // the next day (UTC) starts again
    expect(pagesLeftToday('a', day + 3_600_000)).toBe(30)
  })

  it('counts a sitemap that doesn\'t answer, or answers with no addresses, as the feed failing', async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/broken.xml') { res.writeHead(500); res.end() } else { res.writeHead(200); res.end('<html><body>' + 'x'.repeat(100) + '</body></html>') }
    })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', () => resolve()))
    HOST_GAPS_MS.set('127.0.0.1', 0)
    const port = (server.address() as AddressInfo).port
    const base = { ...NEWS_SOURCE_REGISTRY[0]!, id: 'test-broken', headlinesFromPages: true } as NewsSource
    const failed = vi.fn(async () => {})
    const answered = vi.fn(async () => {})
    await readFromPages(null as never, redis as never, null, { ...base, feedUrl: `http://127.0.0.1:${port}/broken.xml` }, log as never, failed, answered)
    await readFromPages(null as never, redis as never, null, { ...base, feedUrl: `http://127.0.0.1:${port}/page.html` }, log as never, failed, answered)
    expect(failed.mock.calls.map(c => c[0])).toEqual([`HTTP 500 from http://127.0.0.1:${port}/broken.xml`, 'no items in the response'])
    expect(answered).not.toHaveBeenCalled()
  })
})
