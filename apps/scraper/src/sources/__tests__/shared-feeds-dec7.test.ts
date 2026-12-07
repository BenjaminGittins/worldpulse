/**
 * The second round of shared feeds, Dec 7, 2026 (Devon, 11:24 AM ET: "Add these, they were suggested from another chat":
 * Guardian environment, Euronews, CNBC, Bloomberg politics and tech, and Brazil's G1). The other chat's live test found
 * the articles people share from sites WorldPulse reads that no feed of ours carries (29abaf5f added its first round).
 *
 * In: The Guardian's environment feed; Euronews's whole English site (euronews.com/rss: about 150 a day, its news feed
 * read since before carries some of them, stored once); Bloomberg's politics and technology feeds (none of their items in
 * bloomberg-markets); g1, Globo's news site (100 items a day). Bloomberg's and the Guardian's terms bar robots and
 * scraping, as for the feeds of theirs read since before the rules (guardian-world kept by Devon on Dec 5): added on his
 * word and flagged to him. g1 answered the reader 403 or empty on Dec 4 (sources-sweep2-dec4.test.ts); today its feed
 * answers this workspace, and it comes out again if it turns the server away.
 *
 * Out: CNBC. Every CNBC feed is on search.cnbc.com, which turns the server away: cnbc-markets has failed with 403 at every
 * read for weeks (62 failures, paused, on the status file of Dec 7), so a second CNBC feed would fail the same way.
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

const ADDED = ['guardian-environment', 'euronews-all', 'bloomberg-politics', 'bloomberg-technology', 'g1']
const byId = (id: string) => NEWS_SOURCE_REGISTRY.find(s => s.id === id)!

describe('shared feeds, Dec 7 (second round)', () => {
  it('adds each feed once, through the feed file, unpinned', () => {
    for (const id of ADDED) {
      expect(FEED_FILE.state().added, id).toContain(id)
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.id === id), id).toHaveLength(1)
      expect(NEWS_SOURCE_REGISTRY.filter(s => s.feedUrl === byId(id).feedUrl), id).toHaveLength(1)
      expect(HOME_PIN_SOURCES.has(id), id).toBe(false)
    }
  })

  it("labels each as its outlet's feeds read since before", () => {
    expect(byId('guardian-environment')).toMatchObject({
      feedUrl: 'https://www.theguardian.com/environment/rss', category: 'climate', biasLabel: 'center-left',
      reliability: byId('guardian-world').reliability, countryCode: 'GB', language: 'en',
    })
    expect(byId('euronews-all')).toMatchObject({
      feedUrl: 'https://www.euronews.com/rss', biasLabel: 'center', reliability: byId('euronews').reliability,
      countryCode: 'FR', language: 'en',
    })
    for (const [id, category] of [['bloomberg-politics', 'geopolitics'], ['bloomberg-technology', 'technology']] as const) {
      expect(byId(id)).toMatchObject({
        feedUrl: `https://feeds.bloomberg.com/${id === 'bloomberg-politics' ? 'politics' : 'technology'}/news.rss`, category,
        biasLabel: 'center', reliability: byId('bloomberg-markets').reliability, countryCode: 'US', language: 'en',
      })
    }
    expect(byId('g1')).toMatchObject({
      feedUrl: 'https://g1.globo.com/rss/g1/', category: 'geopolitics', biasLabel: 'center', reliability: 0.8,
      countryCode: 'BR', language: 'pt', defaultLocation: 'São Paulo, Brazil',
    })
  })

  it('leaves CNBC with the one feed the server is turned away from', () => {
    expect(NEWS_SOURCE_REGISTRY.filter(s => /(^|\.)cnbc\.com\//.test(s.feedUrl.replace(/^https?:\/\//, ''))).map(s => s.id))
      .toEqual(['cnbc-markets'])
  })
})
