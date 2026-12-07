/**
 * The feed file (Dec 5, 2026; Devon, 9:43 PM, on the collector's 13 restarts that day: "ok let's fix this"): news feeds
 * added, changed or taken out in config/feeds/news-feeds.json, read before every cycle, with no rebuild and no restart.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFeedFile, feedFilePath, mergeFeedFile, MAX_ENTRIES, toRegExp } from '../feed-file'
import { FEED_FILE, FEED_FILE_KEY, NEWS_SOURCE_REGISTRY, type NewsSource } from '../news-rss'

const feed = (id: string, extra: Partial<NewsSource> = {}): NewsSource => ({
  id, name: `Outlet ${id}`, feedUrl: `https://${id}.example.com/rss`, category: 'geopolitics', biasLabel: 'center',
  reliability: 0.8, countryCode: 'GB', defaultLat: 51.5, defaultLng: -0.12, defaultLocation: 'London, United Kingdom',
  extraTags: ['uk'], language: 'en', ...extra,
})
const BUILT_IN: readonly NewsSource[] = [feed('alpha-en'), feed('bravo-en', { parked: 'bot check' }), feed('charlie-fr', { language: 'fr' })]
const NEW_ENTRY = {
  id: 'nairobi-daily-en', name: 'Nairobi Daily', feedUrl: 'https://nairobi-daily.example.org/feed', category: 'conflict',
  biasLabel: 'center-left', reliability: 0.7, countryCode: 'KE', defaultLat: -1.2921, defaultLng: 36.8219,
  defaultLocation: 'Nairobi, Kenya', extraTags: ['kenya', 'east-africa'], language: 'en', added: '2026-12-05',
  note: 'a test outlet',
}

describe('mergeFeedFile: the file laid over the built-in list', () => {
  it('adds a new feed after the built-in ones, with only the feed fields (note and added stay in the file)', () => {
    const m = mergeFeedFile(BUILT_IN, [NEW_ENTRY])
    expect(m.problems).toEqual([])
    expect(m.added).toEqual(['nairobi-daily-en'])
    expect(m.list.map(s => s.id)).toEqual(['alpha-en', 'bravo-en', 'charlie-fr', 'nairobi-daily-en'])
    const added = m.list[3]!
    expect(added.countryCode).toBe('KE')
    expect(added.extraTags).toEqual(['kenya', 'east-africa'])
    expect(added).not.toHaveProperty('note')
    expect(added).not.toHaveProperty('added')
  })

  it('changes only the fields given for a listed feed; null takes an optional one away', () => {
    const m = mergeFeedFile(BUILT_IN, [
      { id: 'alpha-en', feedUrl: 'https://alpha.example.com/new-rss', skipLinks: '/\\/video\\//i' },
      { id: 'bravo-en', parked: null },
    ])
    expect(m.problems).toEqual([])
    expect(m.changed).toEqual(['alpha-en', 'bravo-en'])
    const [alpha, bravo] = m.list
    expect(alpha!.feedUrl).toBe('https://alpha.example.com/new-rss')
    expect(alpha!.name).toBe('Outlet alpha-en')
    expect(alpha!.skipLinks).toBeInstanceOf(RegExp)
    expect(alpha!.skipLinks!.test('https://alpha.example.com/VIDEO/clip')).toBe(true)
    expect(bravo).not.toHaveProperty('parked')
    // the built-in list itself is untouched
    expect(BUILT_IN[0]!.feedUrl).toBe('https://alpha-en.example.com/rss')
    expect(BUILT_IN[1]!.parked).toBe('bot check')
  })

  it('takes a feed out with "remove": true', () => {
    const m = mergeFeedFile(BUILT_IN, [{ id: 'charlie-fr', remove: true, note: 'site closed' }])
    expect(m.removed).toEqual(['charlie-fr'])
    expect(m.list.map(s => s.id)).toEqual(['alpha-en', 'bravo-en'])
  })

  it('leaves out each entry with a problem, names it, and applies the rest', () => {
    const { feedUrl: _url, ...noUrl } = NEW_ENTRY
    const m = mergeFeedFile(BUILT_IN, [
      { ...noUrl, id: 'no-url-en' },
      { ...NEW_ENTRY, id: 'bad-country-en', countryCode: 'Kenya' },
      { ...NEW_ENTRY, id: 'bad-score-en', reliability: 1.5 },
      { ...NEW_ENTRY, id: 'bad-kind-en', category: 'gossip' },
      { ...NEW_ENTRY, id: 'bad-day-en', added: '05/12/2026' },
      { ...NEW_ENTRY, id: 'typo-en', feedURL: 'https://x.example.com/rss' },
      { id: 'zulu-en', remove: true },
      { id: 'alpha-en' },
      { id: 'Not An Id' },
      'alpha-en',
      NEW_ENTRY,
      { ...NEW_ENTRY, name: 'The same id again' },
    ])
    expect(m.added).toEqual(['nairobi-daily-en'])
    expect(m.list).toHaveLength(BUILT_IN.length + 1)
    expect(m.list[3]!.name).toBe('Nairobi Daily')
    expect(m.problems).toEqual([
      'no-url-en: a new feed needs: feedUrl',
      'bad-country-en: not valid: countryCode',
      'bad-score-en: not valid: reliability',
      'bad-kind-en: not valid: category',
      'bad-day-en: not valid: added',
      'typo-en: unknown fields: feedURL',
      'zulu-en: remove, but no such feed',
      'alpha-en: nothing to change',
      'entry 9: no id',
      'entry 10: not an entry',
      'nairobi-daily-en: listed twice (the first kept)',
    ])
  })

  it("doesn't add back a feed it took out, and won't take away a required field", () => {
    const m = mergeFeedFile(BUILT_IN, [{ id: 'alpha-en', remove: true }, { ...NEW_ENTRY, id: 'alpha-en' }, { id: 'bravo-en', name: null }])
    expect(m.list.map(s => s.id)).toEqual(['bravo-en', 'charlie-fr'])
    expect(m.problems).toEqual(['alpha-en: listed twice (the first kept)', 'bravo-en: not valid: name'])
  })

  it('reads a skip pattern written plain or as /pattern/flags, and refuses a broken one', () => {
    expect(toRegExp('/sport/')!.test('x/sport/y')).toBe(true)
    expect(toRegExp('/Opinion/i')!.test('/opinion/')).toBe(true)
    expect(toRegExp('(unclosed')).toBeNull()
    expect(mergeFeedFile(BUILT_IN, [{ id: 'alpha-en', skipLinks: '(unclosed' }]).problems).toEqual(['alpha-en: not valid: skipLinks'])
  })
})

describe('createFeedFile: read before every cycle, the live list rewritten in place', () => {
  let dir: string
  let file: string
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'feed-file-')); file = path.join(dir, 'news-feeds.json') })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })
  const write = (doc: unknown): void => writeFileSync(file, typeof doc === 'string' ? doc : JSON.stringify(doc))

  it('no file: the built-in list as it is', () => {
    const registry = BUILT_IN.slice()
    const ff = createFeedFile(registry, file)
    expect(ff.refresh()).toEqual({ changed: false, added: [], removed: [], edited: [] })
    expect(registry.map(s => s.id)).toEqual(['alpha-en', 'bravo-en', 'charlie-fr'])
  })

  it('applies a new file once, tells the listeners, and keeps the same array (every importer sees it)', () => {
    const registry = BUILT_IN.slice()
    const ff = createFeedFile(registry, file)
    const heard = vi.fn()
    ff.onChange(heard)
    write({ feeds: [NEW_ENTRY, { id: 'charlie-fr', remove: true }, { id: 'alpha-en', feedUrl: 'https://alpha.example.com/fixed' }] })
    const change = ff.refresh()
    expect(change.changed).toBe(true)
    expect(change.added.map(s => s.id)).toEqual(['nairobi-daily-en'])
    expect(change.removed).toEqual(['charlie-fr'])
    expect(change.edited).toEqual(['alpha-en'])
    expect(heard).toHaveBeenCalledTimes(1)
    expect(registry.map(s => s.id)).toEqual(['alpha-en', 'bravo-en', 'nairobi-daily-en'])
    // the same file again: nothing to do
    expect(ff.refresh().changed).toBe(false)
    expect(heard).toHaveBeenCalledTimes(1)
    const sum = ff.summary()
    expect(sum).toMatchObject({ entries: 3, total: 3, added: 1, changed: 1, removed: 1, problems: 0 })
    expect(sum.sha).toMatch(/^[0-9a-f]{12}$/)
    expect(sum.sha).toBe(require('node:crypto').createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12))
  })

  it('a file only laid out differently changes no feed', () => {
    const registry = BUILT_IN.slice()
    const ff = createFeedFile(registry, file)
    write({ feeds: [{ id: 'alpha-en', parked: 'bot check' }] })
    ff.refresh()
    write(JSON.stringify({ feeds: [{ id: 'alpha-en', parked: 'bot check' }] }, null, 2))
    expect(ff.refresh()).toEqual({ changed: true, added: [], removed: [], edited: [] })
  })

  it('a broken file keeps the last good one, and says why', () => {
    const registry = BUILT_IN.slice()
    const ff = createFeedFile(registry, file)
    write({ feeds: [NEW_ENTRY] })
    ff.refresh()
    write('{ "feeds": [ { "id": "half-written"')
    expect(ff.refresh().changed).toBe(false)
    expect(ff.summary().error).toBe('not valid JSON (the last good file is kept)')
    expect(registry.map(s => s.id)).toContain('nairobi-daily-en')
    write({ feed: [] })
    expect(ff.refresh().changed).toBe(false)
    expect(ff.summary().error).toBe('no "feeds" list (the last good file is kept)')
    write({ feeds: Array.from({ length: MAX_ENTRIES + 1 }, (_, n) => ({ id: `feed-${n}`, remove: true })) })
    expect(ff.refresh().changed).toBe(false)
    expect(ff.summary().error).toMatch(/^more than 3000 entries/)
    // fixed: applied, the error gone
    write({ feeds: [] })
    expect(ff.refresh().changed).toBe(true)
    expect(ff.summary()).not.toHaveProperty('error')
    expect(registry.map(s => s.id)).toEqual(['alpha-en', 'bravo-en', 'charlie-fr'])
  })

  it('the file taken away: back to the built-in list', () => {
    const registry = BUILT_IN.slice()
    const ff = createFeedFile(registry, file)
    write({ feeds: [{ id: 'alpha-en', remove: true }, { id: 'bravo-en', parked: null }] })
    ff.refresh()
    expect(registry.map(s => s.id)).toEqual(['bravo-en', 'charlie-fr'])
    rmSync(file)
    const change = ff.refresh()
    expect(change.added.map(s => s.id)).toEqual(['alpha-en'])
    expect(change.edited).toEqual(['bravo-en'])
    expect(registry).toEqual(BUILT_IN)
    expect(ff.summary()).toMatchObject({ sha: null, entries: 0, total: 3 })
  })

  it('names at most five problems for the status file', () => {
    const ff = createFeedFile(BUILT_IN.slice(), file)
    write({ feeds: Array.from({ length: 8 }, (_, n) => ({ id: `missing-${n}`, remove: true })) })
    ff.refresh()
    const sum = ff.summary()
    expect(sum.problems).toBe(8)
    expect(sum.problem_list).toHaveLength(5)
  })
})

describe("the collector's feed file", () => {
  it('is config/feeds/news-feeds.json, or NEWS_FEED_FILE where docker-compose.prod.yml mounts it', () => {
    expect(feedFilePath({})).toBe(path.resolve(__dirname, '../../../../../config/feeds/news-feeds.json'))
    expect(feedFilePath({ NEWS_FEED_FILE: '/app/config/feeds/news-feeds.json' })).toBe('/app/config/feeds/news-feeds.json')
    const compose = readFileSync(path.resolve(__dirname, '../../../../../docker-compose.prod.yml'), 'utf8')
    expect(compose).toContain('NEWS_FEED_FILE:     /app/config/feeds/news-feeds.json')
    expect(compose).toContain('- ./config/feeds:/app/config/feeds:ro')
    expect(FEED_FILE_KEY).toBe('news-rss:feed-file')
    expect(FEED_FILE.state().total).toBe(NEWS_SOURCE_REGISTRY.length)
  })

  it("as committed, applies to the built-in list with no problems and adds no feed address it already reads", () => {
    const doc = JSON.parse(readFileSync(feedFilePath({}), 'utf8')) as { feeds: unknown[] }
    expect(Array.isArray(doc.feeds)).toBe(true)
    expect(doc.feeds.length).toBeLessThanOrEqual(MAX_ENTRIES)
    const builtIn = FEED_FILE.builtIn()
    const m = mergeFeedFile(builtIn, doc.feeds)
    expect(m.problems).toEqual([])
    const url = (u: string): string => u.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')
    const read = new Set(builtIn.map(s => url(s.feedUrl)))
    const added = m.list.filter(s => m.added.includes(s.id))
    expect(added.filter(s => read.has(url(s.feedUrl))).map(s => s.id)).toEqual([])
    expect(new Set(m.list.map(s => s.id)).size).toBe(m.list.length)
  })

  it('is laid over the list the tests read, so every check of the list covers its feeds', () => {
    expect(process.env.VITEST).toBeTruthy()
    const doc = JSON.parse(readFileSync(feedFilePath({}), 'utf8')) as { feeds: unknown[] }
    expect(NEWS_SOURCE_REGISTRY.map(s => s.id)).toEqual(mergeFeedFile(FEED_FILE.builtIn(), doc.feeds).list.map(s => s.id))
    expect(FEED_FILE.state()).toMatchObject({ error: null, problems: [] })
  })
})
