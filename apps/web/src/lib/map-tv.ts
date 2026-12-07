/**
 * Live TV news channels on the map (Dec 7, 2026; the map roadmap's "Live TV news channels on the map", which Devon
 * OK'd that morning): official round-the-clock news streams, each pinned at its channel's home city.
 *
 * A stream loads only when the reader presses play, in YouTube's privacy-enhanced player (youtube-nocookie.com, which
 * the site's frame-src allows): until then the pop-up is our own HTML, so the map stays as fast as it was and YouTube
 * sets nothing in the reader's browser. Closing the pop-up stops the stream. Each channel's id is its YouTube channel's
 * own (UC…), read from the channel's page; the player shows whatever that channel is streaming live.
 */

import { escapeHtml } from './map-utils'

export interface TvChannel {
  /** Our key for the channel */
  id:          string
  name:        string
  city:        string
  country:     string
  countryCode: string
  lat:         number
  lng:         number
  language:    string
  /** The channel's YouTube id (UC + 22 characters) */
  youtube:     string
}

/**
 * The channels, by region. Each stream's home city is where the channel broadcasts from (New York's three each at
 * their own newsroom, so they come apart when zoomed in). Channel ids checked on each channel's YouTube page, Dec 7.
 */
export const TV_CHANNELS: readonly TvChannel[] = [
  // Americas
  { id: 'nbc-news',      name: 'NBC News NOW',      city: 'New York',     country: 'United States',     countryCode: 'US', lat: 40.7587,  lng: -73.9787, language: 'English', youtube: 'UCeY0bbntWzzVIaj2z3QigXg' },
  { id: 'abc-news',      name: 'ABC News Live',     city: 'New York',     country: 'United States',     countryCode: 'US', lat: 40.7271,  lng: -74.0081, language: 'English', youtube: 'UCBi2mrWuNuyYy4gbM6fU18Q' },
  { id: 'cbs-news',      name: 'CBS News 24/7',     city: 'New York',     country: 'United States',     countryCode: 'US', lat: 40.7699,  lng: -73.9917, language: 'English', youtube: 'UC8p1vwvWtl6T73JiExfWs1g' },
  { id: 'ntn24',         name: 'NTN24',             city: 'Bogotá',       country: 'Colombia',          countryCode: 'CO', lat: 4.6097,   lng: -74.0817, language: 'Spanish', youtube: 'UCEJs1fTF3KszRJGxJY14VrA' },
  // Europe
  { id: 'sky-news',      name: 'Sky News',          city: 'London',       country: 'United Kingdom',    countryCode: 'GB', lat: 51.4868,  lng: -0.3497,  language: 'English', youtube: 'UCoMdktPbSTixAyNGwb-UYkQ' },
  { id: 'france-24',     name: 'FRANCE 24 English', city: 'Paris',        country: 'France',            countryCode: 'FR', lat: 48.8240,  lng: 2.2700,   language: 'English', youtube: 'UCQfwfsi5VrQ8yKZ-UWmAEFg' },
  { id: 'euronews',      name: 'euronews',          city: 'Lyon',         country: 'France',            countryCode: 'FR', lat: 45.7419,  lng: 4.8180,   language: 'English', youtube: 'UCSrZ3UV4jOidv8ppoVuvW9Q' },
  { id: 'dw-news',       name: 'DW News',           city: 'Berlin',       country: 'Germany',           countryCode: 'DE', lat: 52.5427,  lng: 13.3657,  language: 'English', youtube: 'UCknLrEdhRCp1aegoMqRaCZg' },
  { id: 'trt-world',     name: 'TRT World',         city: 'Istanbul',     country: 'Türkiye',           countryCode: 'TR', lat: 41.0766,  lng: 29.0113,  language: 'English', youtube: 'UC7fWeaHhqgM4Ry-RMpM2YYw' },
  // Middle East and Africa
  { id: 'al-jazeera',    name: 'Al Jazeera English', city: 'Doha',        country: 'Qatar',             countryCode: 'QA', lat: 25.3142,  lng: 51.4949,  language: 'English', youtube: 'UCNye-wNBqNL5ZzHSJj3l8Bg' },
  { id: 'al-jazeera-ar', name: 'Al Jazeera Arabic', city: 'Doha',         country: 'Qatar',             countryCode: 'QA', lat: 25.3171,  lng: 51.4918,  language: 'Arabic',  youtube: 'UCfiwzLy-8yKzIbsmZTzxDgw' },
  { id: 'africanews',    name: 'africanews',        city: 'Pointe-Noire', country: 'Republic of the Congo', countryCode: 'CG', lat: -4.7792, lng: 11.8636, language: 'English', youtube: 'UC1_E8NeF5QHY2dtdLRBCCLA' },
  // Asia and the Pacific
  { id: 'wion',          name: 'WION',              city: 'Noida',        country: 'India',             countryCode: 'IN', lat: 28.5800,  lng: 77.3150,  language: 'English', youtube: 'UC_gUM8rL-Lrg6O3adPW9K1g' },
  { id: 'nhk-world',     name: 'NHK WORLD-JAPAN',   city: 'Tokyo',        country: 'Japan',             countryCode: 'JP', lat: 35.6650,  lng: 139.6960, language: 'English', youtube: 'UCSPEjw8F2nQDtmUKPFNF7_A' },
  { id: 'abc-australia', name: 'ABC News (Australia)', city: 'Sydney',    country: 'Australia',         countryCode: 'AU', lat: -33.8830, lng: 151.1990, language: 'English', youtube: 'UCVgO39Bk5sMo66-6o6Spn6Q' },
]

const YOUTUBE_ID = /^UC[\w-]{22}$/

/** The player for a channel's live stream: YouTube's privacy-enhanced player, playing as the reader asked */
export function tvEmbedUrl(youtube: string): string | null {
  if (!YOUTUBE_ID.test(youtube)) return null
  return `https://www.youtube-nocookie.com/embed/live_stream?channel=${youtube}&autoplay=1&playsinline=1&rel=0`
}

/** The channel's live page on YouTube, for a reader whose browser won't play it here */
export function tvWatchUrl(youtube: string): string | null {
  if (!YOUTUBE_ID.test(youtube)) return null
  return `https://www.youtube.com/channel/${youtube}/live`
}

export interface TvPopupProps {
  name:     string
  city:     string
  country:  string
  language: string
  youtube:  string
}

/** The pop-up: a 16:9 frame with a play button (nothing loads until it's pressed), the channel, its city and a link out */
export function tvPopupHtml(p: TvPopupProps): string {
  const watch = tvWatchUrl(p.youtube)
  const playable = tvEmbedUrl(p.youtube) !== null
  return `
    <div class="wp-tv" style="width:min(340px,78vw)">
      <div style="display:flex;align-items:center;gap:6px;font:700 10px/1 system-ui;letter-spacing:.08em;color:#fb7185;margin-bottom:7px;padding-right:20px">
        <span style="width:7px;height:7px;border-radius:50%;background:#f43f5e;box-shadow:0 0 0 3px rgba(244,63,94,.22)"></span>
        LIVE TV
        <span style="margin-left:auto;font:500 10px/1 system-ui;letter-spacing:0;color:#9aa5b4">${escapeHtml(p.language)}</span>
      </div>
      <div class="wp-tv-frame" style="position:relative;width:100%;aspect-ratio:16/9;background:#0b1220;border-radius:6px;overflow:hidden">
        ${playable
          ? `<button type="button" class="wp-tv-play" aria-label="${escapeHtml(`Watch ${p.name} live`)}" style="position:absolute;inset:0;width:100%;height:100%;display:grid;place-items:center;gap:6px;border:0;background:radial-gradient(circle at 50% 45%,rgba(244,63,94,.18),rgba(11,18,32,0) 60%);color:#e2e6f0;cursor:pointer;font:600 13px/1.3 system-ui">
              <span style="display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:#e11d48;box-shadow:0 4px 18px rgba(225,29,72,.45)">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>
              </span>
              <span>Watch live</span>
            </button>`
          : `<div style="position:absolute;inset:0;display:grid;place-items:center;padding:12px;text-align:center;font:12px/1.4 system-ui;color:#9aa5b4">This channel can't be played here</div>`}
      </div>
      <div style="font:600 13px/1.4 system-ui;color:#e2e6f0;margin-top:8px">${escapeHtml(p.name)}</div>
      <div style="font:11px/1.4 system-ui;color:#9aa5b4">${escapeHtml([p.city, p.country].filter(Boolean).join(', '))} · broadcasts from here</div>
      ${watch ? `<a href="${escapeHtml(watch)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;font:11px system-ui;color:#fb7185;text-decoration:underline">Watch on YouTube ↗</a>` : ''}
      <div style="margin-top:3px;font:10px/1.4 system-ui;color:#6b7686">The stream plays from YouTube and loads only when you press play.</div>
    </div>`
}

/**
 * Starts the pop-up's player when the reader presses play (onPlay counts it); returns the stop: the frame is taken
 * out when the pop-up closes, so the stream doesn't play on unseen
 */
export function startTvPlayer(root: HTMLElement | null | undefined, youtube: string, onPlay?: () => void): () => void {
  const frame = root?.querySelector<HTMLElement>('.wp-tv-frame')
  const button = root?.querySelector<HTMLButtonElement>('.wp-tv-play')
  const src = tvEmbedUrl(youtube)
  if (!frame || !button || !src) return () => {}
  let player: HTMLIFrameElement | null = null
  const play = () => {
    if (player) return
    player = document.createElement('iframe')
    player.src = src
    player.title = 'Live news stream'
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    player.allowFullscreen = true
    player.referrerPolicy = 'strict-origin-when-cross-origin'
    player.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0'
    button.remove()
    frame.appendChild(player)
    onPlay?.()
  }
  button.addEventListener('click', play)
  return () => {
    button.removeEventListener('click', play)
    if (player) { player.src = 'about:blank'; player.remove(); player = null }
  }
}
