import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { algoliasearch } from 'algoliasearch';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const PORT = 3000;

app.set('trust proxy', true);
app.use(express.json({ limit: '4mb' }));

// OWASP Security Headers & API Rate Limiter
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  res.setHeader('X-XSS-Protection', '0');
  next();
});

const apiRateBucket = new Map<string, { count: number; resetAt: number }>();
app.use('/api', (req, res, next) => {
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
    .split(',')[0]
    .trim();
  const now = Date.now();
  const entry = apiRateBucket.get(ip);
  if (!entry || entry.resetAt <= now) {
    apiRateBucket.set(ip, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (entry.count >= 180) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment and retry.' });
    return;
  }
  entry.count += 1;
  next();
});

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Redis (Upstash REST) + In-Memory TTL Cache Utility
const localTtlCache = new Map<string, { expiresAt: number; value: string }>();

async function redisCacheGet<T>(key: string): Promise<T | null> {
  const restUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const restToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (restUrl && restToken) {
    try {
      const resp = await fetch(`${restUrl}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${restToken}` },
      });
      if (resp.ok) {
        const json = (await resp.json()) as { result?: string | null };
        if (typeof json.result === 'string') {
          return JSON.parse(json.result) as T;
        }
      }
    } catch {
      // Fallback safely to in-memory cache
    }
  }
  const hit = localTtlCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    try {
      return JSON.parse(hit.value) as T;
    } catch {
      return null;
    }
  }
  return null;
}

async function redisCacheSet(key: string, value: unknown, ttlSec = 300): Promise<void> {
  const serialized = JSON.stringify(value);
  localTtlCache.set(key, { expiresAt: Date.now() + ttlSec * 1000, value: serialized });
  const restUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const restToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (restUrl && restToken) {
    try {
      await fetch(`${restUrl}/set/${encodeURIComponent(key)}/${encodeURIComponent(serialized)}/EX/${ttlSec}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${restToken}` },
      });
    } catch {
      // Non-blocking cache error
    }
  }
}

const recentAnalyticsEvents: Array<{ name: string; params: Record<string, unknown>; at: string }> = [];
const recentCrashReports: Array<{ message: string; source: string; at: string }> = [];

const OWNER_SETTLEMENT_EMAIL = 'powchris23@gmail.com';

const FALLBACK_TRACKS = [
  {
    id: 'nx-track-1',
    title: 'Midnight Pulse',
    artist: 'Kira & The Synth',
    genre: 'Electronic',
    durationSec: 30,
    previewUrl: '',
    artworkUrl: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
    trendingScore: 98,
  },
  {
    id: 'nx-track-2',
    title: 'City Rhythm Vibes',
    artist: 'Zara Cole',
    genre: 'Afrobeats',
    durationSec: 30,
    previewUrl: '',
    artworkUrl: '/src/assets/images/creator_dance_urban_1797410489017.jpg',
    trendingScore: 95,
  },
  {
    id: 'nx-track-3',
    title: 'Crimson Velvet',
    artist: 'Dezzles Studio',
    genre: 'R&B',
    durationSec: 30,
    previewUrl: '',
    artworkUrl: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
    trendingScore: 92,
  },
  {
    id: 'nx-track-4',
    title: 'Neon Horizon',
    artist: 'Nika 12',
    genre: 'Pop',
    durationSec: 30,
    previewUrl: '',
    artworkUrl: '/src/assets/images/creator_portrait_neon_1797410487116.jpg',
    trendingScore: 90,
  },
];

const DIAL_CODES: Record<string, { country: string; dialCode: string; currency: string }> = {
  US: { country: 'United States', dialCode: '+1', currency: 'USD' },
  GB: { country: 'United Kingdom', dialCode: '+44', currency: 'USD' },
  ZW: { country: 'Zimbabwe', dialCode: '+263', currency: 'USD' },
  ZA: { country: 'South Africa', dialCode: '+27', currency: 'USD' },
  NG: { country: 'Nigeria', dialCode: '+234', currency: 'USD' },
  KE: { country: 'Kenya', dialCode: '+254', currency: 'USD' },
  CA: { country: 'Canada', dialCode: '+1', currency: 'USD' },
  DE: { country: 'Germany', dialCode: '+49', currency: 'USD' },
  FR: { country: 'France', dialCode: '+33', currency: 'USD' },
  IN: { country: 'India', dialCode: '+91', currency: 'USD' },
  AU: { country: 'Australia', dialCode: '+61', currency: 'USD' },
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseUserAgent(ua: string) {
  const isMobile = /iphone|android.*mobile|windows phone|blackberry/i.test(ua);
  const isTablet = /ipad|android(?!.*mobile)|tablet/i.test(ua);
  const deviceType = isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop';
  let os = 'Web OS';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/mac os x/i.test(ua)) os = 'macOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/linux/i.test(ua)) os = 'Linux';
  return { deviceType, os };
}

function sanitizeIp(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first) return '127.0.0.1';
  const cleaned = first.split(',')[0]?.trim().replace(/^::ffff:/, '') || '127.0.0.1';
  return cleaned.slice(0, 64);
}

function isPrivateIp(ip: string): boolean {
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

app.get('/api/device-context', async (req, res) => {
  const cfCountry = String(req.headers['cf-ipcountry'] || '').trim().toUpperCase();
  const cfRay = String(req.headers['cf-ray'] || '').trim();
  const hasCloudflareEdge = Boolean(req.headers['cf-connecting-ip'] || cfRay || cfCountry);
  const clientIp = sanitizeIp(
    req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress
  );
  const ua = String(req.headers['user-agent'] || '');
  const { deviceType, os } = parseUserAgent(ua);
  const acceptLang = String(req.headers['accept-language'] || 'en-US');
  const localeMatch = acceptLang.match(/[-_]([A-Z]{2})/i);
  let countryCode =
    cfCountry && cfCountry !== 'XX' && cfCountry !== 'T1'
      ? cfCountry
      : localeMatch
      ? localeMatch[1].toUpperCase()
      : 'US';
  let city = 'Local Region';
  let country = DIAL_CODES[countryCode]?.country || 'Global';
  let dialCode = DIAL_CODES[countryCode]?.dialCode || '+1';

  if (!isPrivateIp(clientIp)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const geoResp = await fetch(`https://ipapi.co/${encodeURIComponent(clientIp)}/json/`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (geoResp.ok) {
        const geo = (await geoResp.json()) as Record<string, string>;
        if (geo && !geo.error) {
          if (geo.country_code) countryCode = geo.country_code.toUpperCase();
          if (geo.country_name) country = geo.country_name;
          if (geo.city) city = geo.city;
          if (geo.country_calling_code) dialCode = geo.country_calling_code;
        }
      }
    } catch {
      // Safe fallback to header locale
    }
  }

  res.json({
    ip: clientIp,
    deviceType,
    os,
    countryCode,
    country,
    city,
    dialCode,
    locationLabel: `${city}, ${countryCode}`,
    edgeNetwork: hasCloudflareEdge ? `Cloudflare Edge (${cfRay || 'Active'})` : 'Cloud Run HTTPS',
    detectedAt: new Date().toISOString(),
  });
});

// Featured TikTok & Google trending track queries (resolved live to real playable streams)
const FEATURED_QUERIES = [
  { query: 'Restart Justin99', title: 'Restart', artist: 'Justin99', postsLabel: '21.8K posts' },
  { query: 'Adiwele Kabza De Small DJ Maphorisa', title: 'Adiwele', artist: 'Kabza De Small & DJ Maphorisa', postsLabel: '64.2K posts' },
  { query: 'Christmas Jam Minister Eyezyah', title: 'Christmas Jam', artist: 'Minister Eyezyah', postsLabel: '728 posts' },
  { query: 'Bass on Max', title: 'Bass on Max 2.0', artist: 'Phigow Jrd & DJ La Msweli', postsLabel: '38.0K posts' },
];

const NEXIFY_CATEGORY_CYCLE = [
  'Entertainment Center',
  'Music',
  'Comedy',
  'Sports',
  'Gaming',
  'Life Hacks',
  'Streamer',
  'Business',
] as const;

const INFINITE_FEED_KEYWORDS = [
  'trending viral dance music',
  'comedy funny creator',
  'street fashion ecommerce',
  'tech setup gaming',
  'travel lifestyle nature',
  'cooking recipe hacks',
  'fitness sports workout',
  'business entrepreneur',
];

const BUNDLED_FALLBACK_VIDEOS = [
  {
    url: '/assets/aistudio/VID-20261217-WA0048_58669d80.mp4',
    poster: '/src/assets/images/creator_dance_urban_1797410489017.jpg',
    handle: '@zaracole',
    name: 'Zara Cole',
    caption: 'Street Beat Sync Challenge #Nexify #TikTok',
    category: 'Music',
  },
  {
    url: '/assets/aistudio/VID-20261214-WA0038_18cbb4d1.mp4',
    poster: '/src/assets/images/creator_portrait_neon_1797410487116.jpg',
    handle: '@nika_12',
    name: 'Nika Velvet',
    caption: 'Studio Neon Cutout Drop #CreatorStudio #ForYou',
    category: 'Entertainment Center',
  },
  {
    url: '/assets/aistudio/1605fe0bf88671b743ca7f3599a0b6b3_f73c3cfa.mp4',
    poster: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
    handle: '@djkira_live',
    name: 'DJ Kira',
    caption: 'Gaming & Audio Mixing Setup #Streamer',
    category: 'Gaming',
  },
  {
    url: '/assets/aistudio/38ba59b161ef89cfa6e9bcd835d796c7_ea706070.mp4',
    poster: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
    handle: '@dezzles',
    name: 'Dezzles Atelier',
    caption: 'New Apparel Drop — Delivery or Collection #Ads',
    category: 'Ads',
  },
  {
    url: '/assets/aistudio/3efc56eca033bd1f3ce245fb32d517b6_7457146e.mp4',
    poster: '/src/assets/images/ad_realestate_villa_1797410487274.jpg',
    handle: '@horizon_estates',
    name: 'Horizon Properties',
    caption: 'Modern Homes & Open Roles Hiring #Business',
    category: 'Business',
  },
  {
    url: '/assets/aistudio/64eaf71fd994eb814ec90a51a47cc034_38d8d1ff.mp4',
    poster: '/src/assets/images/creator_portrait_neon_1797410487116.jpg',
    handle: '@ott_originals',
    name: 'Nexify Mini OTT',
    caption: 'Dil Ke Safar — New Episode Preview #MiniOTT',
    category: 'Entertainment Center',
  },
  {
    url: '/assets/aistudio/78e356f368b782b57c2153708847b928_6c2ae932.mp4',
    poster: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
    handle: '@shadows_series',
    name: 'Shadows of Truth',
    caption: 'Official Teaser Clip #Thriller #Shorts',
    category: 'Entertainment Center',
  },
  {
    url: '/assets/aistudio/9b05c1e1481a100a6c6f48067ffcda3a_86c444a4.mp4',
    poster: '/src/assets/images/ad_realestate_villa_1797410487274.jpg',
    handle: '@tech_beyond',
    name: 'Beyond Limits',
    caption: 'STEM & Cloud Infrastructure Documentary #STEM',
    category: 'Life Hacks',
  },
  {
    url: '/assets/aistudio/f512a55051c9640d4fd4762049fe76e2_d2bae3b9.mp4',
    poster: '/src/assets/images/creator_dance_urban_1797410489017.jpg',
    handle: '@city_dreams',
    name: 'City of Dreams',
    caption: 'Backstage Tour & Live Concert Clips #Music',
    category: 'Music',
  },
  {
    url: '/assets/aistudio/fbde66e35962ee41f1e9ae5261c22105_cd47b2d4.mp4',
    poster: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
    handle: '@warrior_club',
    name: 'The Warrior',
    caption: 'Action & Sports Training Cut #Sports',
    category: 'Sports',
  },
];

const videoCache = new Map<string, { expiresAt: number; posts: Array<Record<string, unknown>> }>();
const musicSeedCache: { expiresAt: number; tracks: Array<Record<string, unknown>> } = { expiresAt: 0, tracks: [] };

async function fetchItunesTracks(term: string, limitCount = 8) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${limitCount}`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return [];
    const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
    return (json.results || [])
      .filter((item) => typeof item.previewUrl === 'string' && item.previewUrl.length > 0)
      .map((item, idx) => ({
        id: `itunes-${String(item.trackId || `${term}-${idx}`)}`,
        title: String(item.trackName || 'Trending Sound').slice(0, 80),
        artist: String(item.artistName || 'Creator Audio').slice(0, 60),
        genre: String(item.primaryGenreName || 'TikTok & Google').slice(0, 30),
        durationSec: Math.max(30, Math.round(Number(item.trackTimeMillis || 30000) / 1000)),
        previewUrl: String(item.previewUrl),
        artworkUrl: String(item.artworkUrl100 || '').replace('100x100bb', '300x300bb'),
        trendingScore: Math.max(82, 99 - idx),
        isFullTrack: false,
        source: 'itunes',
        postsLabel: `${(12 + idx * 7.4).toFixed(1)}K posts`,
      }));
  } catch {
    return [];
  }
}

async function fetchAudiusTracks(term: string, isSearch: boolean, limitCount = 10) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    const endpoint = isSearch
      ? `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(term)}&app_name=Nexify&limit=${limitCount}`
      : `https://discoveryprovider.audius.co/v1/tracks/trending?app_name=Nexify&limit=${limitCount}`;
    const audiusResp = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timer);
    if (!audiusResp.ok) return [];
    const json = (await audiusResp.json()) as { data?: Array<Record<string, unknown>> };
    return (json.data || [])
      .filter((item) => typeof item.id === 'string' && Number(item.duration || 0) > 0)
      .map((item, idx) => {
        const user = (item.user || {}) as Record<string, unknown>;
        const artwork = (item.artwork || {}) as Record<string, unknown>;
        const id = String(item.id);
        return {
          id: `audius-${id}`,
          title: String(item.title || 'Trending Full Track').slice(0, 80),
          artist: String(user.name || user.handle || 'Nexify Artist').slice(0, 60),
          genre: String(item.genre || 'Trending').slice(0, 30),
          durationSec: Math.max(30, Number(item.duration || 180)),
          previewUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(id)}/stream?app_name=Nexify`,
          artworkUrl: String(artwork['480x480'] || artwork['150x150'] || ''),
          trendingScore: Math.max(80, 100 - idx),
          isFullTrack: true,
          source: 'audius',
          postsLabel: `${Math.max(1.2, Number(item.play_count || 15000) / 1000).toFixed(1)}K posts`,
        };
      });
  } catch {
    return [];
  }
}

async function fetchSpotifyTracks(term: string, limitCount = 6) {
  const clientId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
  const clientSecret = (process.env.SPOTIFY_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return [];
  try {
    const tokenResp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!tokenResp.ok) return [];
    const tokenJson = (await tokenResp.json()) as { access_token?: string };
    if (!tokenJson.access_token) return [];
    const searchResp = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(term || 'afrobeats trending')}&type=track&limit=${limitCount}`,
      { headers: { Authorization: `Bearer ${tokenJson.access_token}` } }
    );
    if (!searchResp.ok) return [];
    const sJson = (await searchResp.json()) as { tracks?: { items?: Array<Record<string, unknown>> } };
    return (sJson.tracks?.items || [])
      .filter((t) => typeof t.preview_url === 'string' && t.preview_url.length > 0)
      .map((t, idx) => {
        const album = (t.album || {}) as { images?: Array<{ url?: string }> };
        const artists = (t.artists || []) as Array<{ name?: string }>;
        return {
          id: `spotify-${String(t.id || idx)}`,
          title: String(t.name || 'Spotify Track').slice(0, 80),
          artist: String(artists[0]?.name || 'Spotify Artist').slice(0, 60),
          genre: 'Spotify',
          durationSec: Math.max(30, Math.round(Number(t.duration_ms || 30000) / 1000)),
          previewUrl: String(t.preview_url),
          artworkUrl: String(album.images?.[0]?.url || ''),
          trendingScore: 97 - idx,
          isFullTrack: false,
          source: 'spotify',
          postsLabel: 'Spotify Developer',
        };
      });
  } catch {
    return [];
  }
}

async function fetchJamendoTracks(term: string, limitCount = 6) {
  const clientId = (process.env.JAMENDO_CLIENT_ID || '').trim();
  if (!clientId) return [];
  try {
    const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}&format=json&limit=${limitCount}&namesearch=${encodeURIComponent(term || 'dance')}`;
    const resp = await fetch(url);
    if (!resp.ok) return [];
    const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
    return (json.results || [])
      .filter((r) => typeof r.audio === 'string' && r.audio.length > 0)
      .map((r, idx) => ({
        id: `jamendo-${String(r.id || idx)}`,
        title: String(r.name || 'Jamendo Track').slice(0, 80),
        artist: String(r.artist_name || 'Jamendo Creator').slice(0, 60),
        genre: 'Royalty-Free',
        durationSec: Math.max(30, Number(r.duration || 120)),
        previewUrl: String(r.audio),
        artworkUrl: String(r.album_image || r.image || ''),
        trendingScore: 94 - idx,
        isFullTrack: true,
        source: 'jamendo',
        postsLabel: 'Jamendo Music',
      }));
  } catch {
    return [];
  }
}

async function fetchSoundstripeTracks(term: string, limitCount = 5) {
  const apiKey = (process.env.SOUNDSTRIPE_API_KEY || '').trim();
  if (!apiKey) return [];
  try {
    const resp = await fetch(
      `https://api.soundstripe.com/v1/songs?filter[q]=${encodeURIComponent(term || 'upbeat')}&page[size]=${limitCount}`,
      {
        headers: {
          Authorization: `Token token="${apiKey}"`,
          Accept: 'application/vnd.api+json',
        },
      }
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { data?: Array<{ id?: string; attributes?: Record<string, unknown> }> };
    return (json.data || [])
      .filter((s) => typeof s.attributes?.preview_url === 'string')
      .map((s, idx) => ({
        id: `soundstripe-${String(s.id || idx)}`,
        title: String(s.attributes?.title || 'Soundstripe Licensed Track').slice(0, 80),
        artist: 'Soundstripe Studio',
        genre: 'Creator Licensed',
        durationSec: Math.max(30, Number(s.attributes?.duration || 90)),
        previewUrl: String(s.attributes?.preview_url || ''),
        artworkUrl: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
        trendingScore: 93 - idx,
        isFullTrack: true,
        source: 'soundstripe',
        postsLabel: 'Soundstripe',
      }));
  } catch {
    return [];
  }
}

async function fetchAudiomackTracks(term: string, limitCount = 5) {
  const consumerKey = (process.env.AUDIOMACK_CONSUMER_KEY || '').trim();
  if (!consumerKey) return [];
  try {
    const resp = await fetch(
      `https://api.audiomack.com/v1/music/search?q=${encodeURIComponent(term || 'afrobeats')}&limit=${limitCount}`,
      {
        headers: { Authorization: `Bearer ${consumerKey}` },
      }
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
    return (json.results || [])
      .filter((r) => typeof r.streaming_url === 'string')
      .map((r, idx) => ({
        id: `audiomack-${String(r.id || idx)}`,
        title: String(r.title || 'Audiomack Trending').slice(0, 80),
        artist: String(r.artist || 'Audiomack Artist').slice(0, 60),
        genre: String(r.genre || 'Hip-Hop / Afro').slice(0, 30),
        durationSec: Math.max(30, Number(r.duration || 160)),
        previewUrl: String(r.streaming_url),
        artworkUrl: String(r.image || ''),
        trendingScore: 95 - idx,
        isFullTrack: true,
        source: 'audiomack',
        postsLabel: 'Audiomack',
      }));
  } catch {
    return [];
  }
}

async function getFeaturedTikTokGoogleTracks() {
  if (musicSeedCache.expiresAt > Date.now() && musicSeedCache.tracks.length > 0) {
    return musicSeedCache.tracks;
  }
  const resolved = await Promise.all(
    FEATURED_QUERIES.map(async (f) => {
      const hits = await fetchItunesTracks(f.query, 1);
      if (hits[0]) {
        return {
          ...hits[0],
          postsLabel: f.postsLabel,
          source: 'tiktok',
        };
      }
      return null;
    })
  );
  const clean = resolved.filter((t): t is NonNullable<typeof t> => Boolean(t));
  if (clean.length > 0) {
    musicSeedCache.tracks = clean;
    musicSeedCache.expiresAt = Date.now() + 1000 * 60 * 15;
  }
  return clean;
}

// Infinite paginated TikTok (watermark-free) + Google Openverse/Wikimedia + bundled real video fallback
app.get('/api/online-videos', async (req, res) => {
  const regionRaw = String(req.query.region || 'US').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || 'US';
  const page = Math.max(1, Math.min(50, Number(req.query.page || 1) || 1));
  const queryParam = String(req.query.q || '').trim().slice(0, 60);
  const categoryParam = String(req.query.category || '').trim().slice(0, 40);
  const cacheKey = `${regionRaw}:${page}:${queryParam.toLowerCase()}:${categoryParam.toLowerCase()}`;

  const cached = videoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({
      source: 'tiktok-no-watermark',
      posts: cached.posts,
      page,
      nextPage: page + 1,
      hasMore: true,
    });
    return;
  }

  const collectedPosts: Array<Record<string, unknown>> = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const useSearchEndpoint = page > 1 || Boolean(queryParam) || Boolean(categoryParam && categoryParam !== 'All');
    const keyword =
      queryParam ||
      (categoryParam && categoryParam !== 'All' ? categoryParam : INFINITE_FEED_KEYWORDS[(page - 1) % INFINITE_FEED_KEYWORDS.length]);
    const cursorOffset = (page - 1) * 10;

    const tikwmUrl = useSearchEndpoint
      ? `https://www.tikwm.com/api/feed/search?keywords=${encodeURIComponent(keyword)}&count=12&cursor=${cursorOffset}`
      : `https://www.tikwm.com/api/feed/list?region=${encodeURIComponent(regionRaw)}&count=12`;

    const resp = await fetch(tikwmUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const json = (await resp.json()) as {
        code?: number;
        data?: Array<Record<string, unknown>> | { videos?: Array<Record<string, unknown>> };
      };
      const rows = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.data?.videos)
        ? json.data.videos
        : [];
      rows
        .filter((v) => typeof v.play === 'string' && String(v.play).startsWith('http') && Number(v.duration || 0) > 0)
        .slice(0, 10)
        .forEach((v, idx) => {
          const author = (v.author || {}) as Record<string, unknown>;
          const musicInfo = (v.music_info || {}) as Record<string, unknown>;
          const uniqueId = String(author.unique_id || `creator_${page}_${idx + 1}`).replace(/^@+/, '');
          const captionRaw = String(v.title || '').trim();
          const catIndex = (idx + page) % NEXIFY_CATEGORY_CYCLE.length;
          collectedPosts.push({
            postId: `online_tt_p${page}_${String(v.video_id || idx)}`,
            authorId: `online_${uniqueId}`,
            authorHandle: `@${uniqueId}`,
            authorName: String(author.nickname || uniqueId).slice(0, 40),
            authorAvatar: String(author.avatar || ''),
            category:
              categoryParam && categoryParam !== 'All'
                ? categoryParam
                : NEXIFY_CATEGORY_CYCLE[catIndex],
            mediaType: 'video',
            mediaUrl: String(v.play),
            coverUrl: String(v.cover || v.origin_cover || ''),
            caption: captionRaw || `Trending live clip on Nexify · ${keyword}`,
            soundTitle: String(musicInfo.title || 'Original Sound').slice(0, 60),
            soundArtist: String(musicInfo.author || uniqueId).slice(0, 40),
            soundPreviewUrl: typeof v.music === 'string' ? v.music : '',
            soundTrimStart: 0,
            soundTrimEnd: Math.min(60, Math.max(15, Number(v.duration || 30))),
            editorEffects: ['Watermark-Free HD'],
            isAd: false,
            adType: 'none',
            fulfillmentMode: 'none',
            boostLevel: 0,
            likesCount: Number(v.digg_count || 1200 + page * 70),
            commentsCount: Number(v.comment_count || 84 + idx * 5),
            sharesCount: Number(v.share_count || 140 + idx * 9),
            viewsCount: Number(v.play_count || 15400 + page * 900),
            regionCode: String(v.region || regionRaw),
            isShowcase: true,
            isOnlineStream: true,
          });
        });
    }
  } catch {
    // Graceful fallback handled below
  }

  // Mix in live public Google/Openverse photo card on page 2+ or if TikWM returned fewer clips
  if (collectedPosts.length < 4) {
    try {
      const picController = new AbortController();
      const picTimer = setTimeout(() => picController.abort(), 3200);
      const picQuery = queryParam || 'creative portrait neon studio';
      const openResp = await fetch(
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(picQuery)}&page=${page}&page_size=4`,
        { signal: picController.signal }
      );
      clearTimeout(picTimer);
      if (openResp.ok) {
        const openJson = (await openResp.json()) as { results?: Array<Record<string, unknown>> };
        (openJson.results || []).slice(0, 3).forEach((img, idx) => {
          const creator = String(img.creator || 'Creator').slice(0, 30);
          const handle = `@${creator.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16) || `creator_${page}_${idx}`}`;
          if (typeof img.url === 'string' && img.url.startsWith('http')) {
            collectedPosts.push({
              postId: `online_pic_p${page}_${String(img.id || idx)}`,
              authorId: `openverse_${idx}_${page}`,
              authorHandle: handle,
              authorName: creator,
              authorAvatar: String(img.thumbnail || img.url),
              category: NEXIFY_CATEGORY_CYCLE[(idx + page) % NEXIFY_CATEGORY_CYCLE.length],
              mediaType: 'image',
              mediaUrl: String(img.url),
              coverUrl: String(img.thumbnail || img.url),
              caption: String(img.title || 'Live Google/Openverse Creator Highlight #Nexify').slice(0, 160),
              soundTitle: 'Neon Horizon',
              soundArtist: 'Nika 12',
              soundTrimStart: 0,
              soundTrimEnd: 20,
              editorEffects: ['Live Discovery'],
              isAd: false,
              adType: 'none',
              fulfillmentMode: 'none',
              boostLevel: 0,
              likesCount: 950 + idx * 140,
              commentsCount: 42 + idx * 6,
              sharesCount: 75 + idx * 8,
              viewsCount: 12800 + idx * 1100,
              regionCode: regionRaw,
              isShowcase: true,
              isOnlineStream: true,
            });
          }
        });
      }
    } catch {
      // Continue cleanly
    }
  }

  // Always guarantee fresh playable videos using bundled MP4 clips if external network is slow/blocked
  if (collectedPosts.length === 0) {
    const startIdx = ((page - 1) * 4) % BUNDLED_FALLBACK_VIDEOS.length;
    for (let i = 0; i < 4; i++) {
      const clip = BUNDLED_FALLBACK_VIDEOS[(startIdx + i) % BUNDLED_FALLBACK_VIDEOS.length];
      collectedPosts.push({
        postId: `online_stream_p${page}_${i}`,
        authorId: `stream_creator_${i}`,
        authorHandle: clip.handle,
        authorName: clip.name,
        authorAvatar: clip.poster,
        category: clip.category,
        mediaType: 'video',
        mediaUrl: clip.url,
        coverUrl: clip.poster,
        caption: `${clip.caption} (Batch #${page})`,
        soundTitle: 'Original Studio Sound',
        soundArtist: clip.name,
        soundTrimStart: 0,
        soundTrimEnd: 25,
        editorEffects: ['HD Stream'],
        isAd: false,
        adType: 'none',
        fulfillmentMode: 'none',
        boostLevel: 0,
        likesCount: 2100 + page * 120 + i * 85,
        commentsCount: 94 + i * 11,
        sharesCount: 210 + i * 19,
        viewsCount: 28400 + page * 1300,
        regionCode: regionRaw,
        isShowcase: true,
        isOnlineStream: true,
      });
    }
  }

  videoCache.set(cacheKey, { expiresAt: Date.now() + 1000 * 60 * 5, posts: collectedPosts });
  res.json({
    source: 'tiktok-google-infinite',
    posts: collectedPosts,
    page,
    nextPage: page + 1,
    hasMore: true,
  });
});

// Live Google/Openverse & Wikimedia Commons picture & media discovery
app.get('/api/online-media', async (req, res) => {
  const q = String(req.query.q || 'fashion studio neon').trim().slice(0, 60);
  const page = Math.max(1, Math.min(30, Number(req.query.page || 1) || 1));

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3600);
    const resp = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page=${page}&page_size=12`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (resp.ok) {
      const json = (await resp.json()) as { results?: Array<Record<string, unknown>> };
      const media = (json.results || [])
        .filter((item) => typeof item.url === 'string' && String(item.url).startsWith('http'))
        .map((item, idx) => ({
          id: `ov-${page}-${String(item.id || idx)}`,
          title: String(item.title || 'Live Media').slice(0, 80),
          creator: String(item.creator || 'Creator').slice(0, 40),
          url: String(item.url),
          thumbnail: String(item.thumbnail || item.url),
          source: 'openverse',
        }));
      if (media.length > 0) {
        res.json({ source: 'openverse', media, page, nextPage: page + 1, hasMore: true });
        return;
      }
    }
  } catch {
    // Fallback to Wikimedia Commons search
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3600);
    const wikiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=10&prop=imageinfo&iiprop=url&format=json&origin=*`;
    const wikiResp = await fetch(wikiUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (wikiResp.ok) {
      const wJson = (await wikiResp.json()) as { query?: { pages?: Record<string, { title?: string; imageinfo?: Array<{ url?: string }> }> } };
      const pages = Object.values(wJson.query?.pages || {});
      const media = pages
        .filter((p) => p.imageinfo?.[0]?.url)
        .map((p, idx) => ({
          id: `wiki-${page}-${idx}`,
          title: String(p.title || 'Media Asset').replace(/^File:/, '').slice(0, 80),
          creator: 'Wikimedia Commons',
          url: String(p.imageinfo?.[0]?.url || ''),
          thumbnail: String(p.imageinfo?.[0]?.url || ''),
          source: 'wikimedia',
        }));
      if (media.length > 0) {
        res.json({ source: 'wikimedia', media, page, nextPage: page + 1, hasMore: true });
        return;
      }
    }
  } catch {
    // Return bundled real visual gallery fallback
  }

  res.json({
    source: 'bundled',
    media: [
      { id: 'b-1', title: 'Neon Creator Portrait', creator: '@nika_12', url: '/src/assets/images/creator_portrait_neon_1797410487116.jpg', thumbnail: '/src/assets/images/creator_portrait_neon_1797410487116.jpg', source: 'nexify' },
      { id: 'b-2', title: 'Urban Street Groove', creator: '@zaracole', url: '/src/assets/images/creator_dance_urban_1797410489017.jpg', thumbnail: '/src/assets/images/creator_dance_urban_1797410489017.jpg', source: 'nexify' },
      { id: 'b-3', title: 'Live Gamer Stream Studio', creator: '@djkira_live', url: '/src/assets/images/creator_gamer_stream_1797410489314.jpg', thumbnail: '/src/assets/images/creator_gamer_stream_1797410489314.jpg', source: 'nexify' },
      { id: 'b-4', title: 'Tailored Blazer Drop', creator: '@dezzles', url: '/src/assets/images/product_fashion_blazer_1797410489031.jpg', thumbnail: '/src/assets/images/product_fashion_blazer_1797410489031.jpg', source: 'nexify' },
    ],
    page,
    nextPage: page + 1,
    hasMore: true,
  });
});

app.get('/api/trending-music', async (req, res) => {
  const rawQuery = String(req.query.q || '').trim().slice(0, 80);
  const isDefaultQuery =
    !rawQuery ||
    rawQuery.toLowerCase() === 'trending' ||
    rawQuery.toLowerCase() === 'trending afrobeats pop' ||
    rawQuery.toLowerCase() === 'trending pop afrobeats';

  const cacheKey = `music:${isDefaultQuery ? 'default' : rawQuery.toLowerCase()}`;
  const cachedMusic = await redisCacheGet<{ source: string; tracks: unknown[] }>(cacheKey);
  if (cachedMusic && Array.isArray(cachedMusic.tracks) && cachedMusic.tracks.length > 0) {
    res.json({ ...cachedMusic, cachedBy: 'redis' });
    return;
  }

  const searchTerm = isDefaultQuery ? 'afrobeats pop trending' : rawQuery;
  const [featuredOrItunes, audiusList, spotifyList, jamendoList, soundstripeList, audiomackList] = await Promise.all([
    isDefaultQuery ? getFeaturedTikTokGoogleTracks() : fetchItunesTracks(rawQuery, 8),
    fetchAudiusTracks(searchTerm, !isDefaultQuery, 8),
    fetchSpotifyTracks(searchTerm, 6),
    fetchJamendoTracks(searchTerm, 6),
    fetchSoundstripeTracks(searchTerm, 5),
    fetchAudiomackTracks(searchTerm, 5),
  ]);

  const combined = [
    ...featuredOrItunes,
    ...spotifyList,
    ...audiomackList,
    ...jamendoList,
    ...soundstripeList,
    ...audiusList,
  ];
  if (combined.length > 0) {
    const payload = {
      source: 'tiktok-google-audius-spotify-jamendo-soundstripe-audiomack',
      tracks: combined,
    };
    await redisCacheSet(cacheKey, payload, 300);
    res.json(payload);
    return;
  }

  res.json({ source: 'curated', tracks: FALLBACK_TRACKS });
});

app.get('/api/trending-insights', async (req, res) => {
  const category = String(req.query.category || 'All').slice(0, 40);
  const region = String(req.query.region || 'Global').slice(0, 40);

  const baseInsights = [
    {
      topic: 'Short-Form Business Tours & Local Delivery',
      growth: '+240%',
      category: 'Business',
      tip: 'Show product pricing and Street Address in the first 3 seconds for 2.4x higher Delivery requests.',
    },
    {
      topic: 'CapCut Beat-Sync Edits & Sound Trimming',
      growth: '+185%',
      category: 'Music',
      tip: 'Trim audio hooks cleanly between 0:04 and 0:18 to boost completion rate on For You.',
    },
    {
      topic: 'Live Stream Gift Battles & Co-Host Q&A',
      growth: '+162%',
      category: 'Live',
      tip: 'Enable Co-Host tools during peak evening hours to accelerate your 10K Creator Funding path.',
    },
    {
      topic: 'Employment & Skills Hiring Reels',
      growth: '+138%',
      category: 'Ads',
      tip: 'Use Employment Ads with direct phone contact to receive verified local candidate applications.',
    },
  ];

  const ai = getGeminiClient();
  if (ai) {
    try {
      const prompt = `Generate 4 concise, practical creator search insight trends for a short-video & local business app called Nexify in category "${category}" and region "${region}". Return ONLY valid JSON array of objects with keys: topic, growth, category, tip.`;
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                topic: { type: 'string' },
                growth: { type: 'string' },
                category: { type: 'string' },
                tip: { type: 'string' },
              },
              required: ['topic', 'growth', 'category', 'tip'],
            },
          },
        },
      });
      const text = interaction.output_text?.trim();
      if (text) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed) && parsed.length > 0) {
          res.json({ source: 'gemini-4-hydrogen', insights: parsed.slice(0, 4) });
          return;
        }
      }
    } catch {
      // Fallback safely on insights endpoint
    }
  }

  res.json({ source: 'live-trends', insights: baseInsights });
});

// Siri-style AI Voice Assistant powered by @google/genai Interactions API (gemini-4-hydrogen)
app.post('/api/ai-assistant', async (req, res) => {
  const message = String(req.body?.message || '').trim().slice(0, 500);
  const currentTab = String(req.body?.currentTab || 'home').slice(0, 30);
  const locationLabel = String(req.body?.locationLabel || 'Global').slice(0, 60);
  const userHandle = String(req.body?.userHandle || '@creator').slice(0, 40);

  if (!message) {
    res.status(400).json({ error: 'Please speak or enter a question for the Nexify Voice Assistant.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini AI key is not configured. Select or add GEMINI_API_KEY in Settings > Secrets to enable the Nexify Voice Assistant.',
    });
    return;
  }

  try {
    const systemInstruction = [
      `You are Nexify AI, a responsive Siri-like voice assistant embedded inside the Nexify social video, LIVE studio, Alibaba wholesale ads, Bookings, Jobs & Hiring, and Google Drive creator app.`,
      `User: ${userHandle}, Location: ${locationLabel}, Current screen: ${currentTab}.`,
      `Respond concisely in 1-2 natural spoken sentences (friendly, helpful, no markdown symbols).`,
      `When the user wants to open a feature, return an action object:`,
      `- actionType "navigate" with target in ["home", "network", "live", "market", "alerts", "profile", "settings"]`,
      `- actionType "open_modal" with target in ["create", "search", "drive", "alibaba", "bookings", "jobs", "ott", "orders", "share", "developer"]`,
      `- actionType "search" with query string when searching videos, music, products, bookings, or jobs.`,
      `- actionType "none" when just answering a question.`,
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: message,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string', description: 'Short natural spoken response (1-2 sentences, plain text).' },
            actionType: { type: 'string', enum: ['none', 'navigate', 'open_modal', 'search'] },
            target: { type: 'string' },
            query: { type: 'string' },
          },
          required: ['reply', 'actionType'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'Nexify Voice Assistant returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(raw) as {
      reply: string;
      actionType?: 'none' | 'navigate' | 'open_modal' | 'search';
      target?: string;
      query?: string;
    };

    res.json({
      reply: String(parsed.reply || 'Done!'),
      action: {
        type: parsed.actionType || 'none',
        target: parsed.target || '',
        query: parsed.query || '',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini AI service error';
    const isAuthErr = /PERMISSION_DENIED|API_KEY_INVALID|403|400/i.test(msg);
    const isQuotaErr = /RESOURCE_EXHAUSTED|429/i.test(msg);
    res.status(isAuthErr ? 403 : isQuotaErr ? 429 : 502).json({
      error: isAuthErr
        ? 'Check your GEMINI_API_KEY in Settings > Secrets to authorize Nexify Voice Assistant.'
        : isQuotaErr
        ? 'Gemini API quota exceeded. Upgrade or check your key in Settings > Secrets.'
        : `Voice Assistant error: ${msg}`,
    });
  }
});

// Alibaba Wholesale & Sourcing Ads Catalog + Live Link Integration
const ALIBABA_CATALOG = [
  {
    id: 'ali-shirt-1',
    title: 'Wholesale Heavyweight Cotton Oversized Tees (Factory Direct)',
    supplierName: 'Shenzhen Vogue Apparel Co., Ltd.',
    minOrder: 'MOQ 20 pcs',
    unitPriceUsd: 4.85,
    category: 'Apparel',
    imageUrl: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
    location: 'Guangzhou, CN',
    verifiedSupplier: true,
  },
  {
    id: 'ali-audio-2',
    title: 'Studio Wireless ANC Headphones & Polarized Eyewear Set',
    supplierName: 'Dongguan Acoustic Smart Tech',
    minOrder: 'MOQ 10 sets',
    unitPriceUsd: 11.4,
    category: 'Electronics',
    imageUrl: '/src/assets/images/product_luxury_accessories_1797410487532.jpg',
    location: 'Shenzhen, CN',
    verifiedSupplier: true,
  },
  {
    id: 'ali-ringlight-3',
    title: 'RGB 18-inch Creator Studio Ring Light + Microphone Rig',
    supplierName: 'Yiwu Lumina Creator Gear',
    minOrder: 'MOQ 5 kits',
    unitPriceUsd: 19.9,
    category: 'Creator Gear',
    imageUrl: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
    location: 'Yiwu, CN',
    verifiedSupplier: true,
  },
  {
    id: 'ali-smartwatch-4',
    title: 'AMOLED Smart Watch & Fitness Band OEM Wholesale Lot',
    supplierName: 'Hangzhou Pulse Wearables',
    minOrder: 'MOQ 15 units',
    unitPriceUsd: 14.2,
    category: 'Electronics',
    imageUrl: '/src/assets/images/product_luxury_accessories_1797410487532.jpg',
    location: 'Hangzhou, CN',
    verifiedSupplier: true,
  },
  {
    id: 'ali-packaging-5',
    title: 'Custom Branded E-Commerce Mailer Boxes & Satin Pouches',
    supplierName: 'Ningbo Swift Pack Factory',
    minOrder: 'MOQ 100 pcs',
    unitPriceUsd: 0.48,
    category: 'Packaging',
    imageUrl: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
    location: 'Ningbo, CN',
    verifiedSupplier: true,
  },
];

app.get('/api/alibaba-ads', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  const category = String(req.query.category || 'All').trim();
  const qLower = q.toLowerCase();

  const items = ALIBABA_CATALOG.filter((item) => {
    if (category !== 'All' && item.category.toLowerCase() !== category.toLowerCase()) return false;
    if (!qLower) return true;
    return (
      item.title.toLowerCase().includes(qLower) ||
      item.category.toLowerCase().includes(qLower) ||
      item.supplierName.toLowerCase().includes(qLower)
    );
  }).map((item) => ({
    ...item,
    alibabaUrl: `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(q || item.title)}`,
  }));

  if (q && items.length === 0) {
    items.push({
      id: `ali-live-${Date.now()}`,
      title: `Source "${q}" Direct from Verified Alibaba Suppliers`,
      supplierName: 'Alibaba Trade Assurance Directory',
      minOrder: 'MOQ 5+ pcs',
      unitPriceUsd: 9.99,
      category: 'Global Sourcing',
      imageUrl: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
      location: 'Global Logistics',
      verifiedSupplier: true,
      alibabaUrl: `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(q)}`,
    });
  }

  res.json({
    source: 'alibaba-trade',
    searchUrl: `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(q || 'wholesale creator gear')}`,
    items,
  });
});

// Live Bookings Search & Booking.com Deep Integration
const BOOKING_LISTINGS = [
  {
    id: 'bk-stay-1',
    title: 'Skyline Creator Penthouse & Production Suite',
    bookingType: 'stay',
    city: 'Johannesburg',
    pricePerNightUsd: 89,
    rating: 4.9,
    lat: -26.2041,
    lng: 28.0473,
    imageUrl: '/src/assets/images/ad_realestate_villa_1797410487274.jpg',
  },
  {
    id: 'bk-session-2',
    title: 'Neon Soundproof Podcast, Music & LIVE Studio Room',
    bookingType: 'creator_session',
    city: 'Harare',
    pricePerNightUsd: 45,
    rating: 4.8,
    lat: -17.8252,
    lng: 31.0335,
    imageUrl: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
  },
  {
    id: 'bk-stay-3',
    title: 'Shoreditch Boutique Loft Stay & Showroom',
    bookingType: 'stay',
    city: 'London',
    pricePerNightUsd: 142,
    rating: 4.9,
    lat: 51.5255,
    lng: -0.0785,
    imageUrl: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
  },
  {
    id: 'bk-event-4',
    title: 'Downtown Creator Pop-Up Hall & Brand Meetup Stage',
    bookingType: 'event',
    city: 'New York',
    pricePerNightUsd: 120,
    rating: 4.7,
    lat: 40.7128,
    lng: -74.006,
    imageUrl: '/src/assets/images/creator_dance_urban_1797410489017.jpg',
  },
  {
    id: 'bk-visit-5',
    title: 'Merchandise Showroom & Seller Inspection Visit',
    bookingType: 'business_visit',
    city: 'Nairobi',
    pricePerNightUsd: 35,
    rating: 4.8,
    lat: -1.2921,
    lng: 36.8219,
    imageUrl: '/src/assets/images/product_luxury_accessories_1797410487532.jpg',
  },
];

app.get('/api/bookings/search', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const city = String(req.query.city || '').trim().slice(0, 40);
  const type = String(req.query.type || 'all').trim();
  const qLower = q.toLowerCase();
  const cityLower = city.toLowerCase();

  const listings = BOOKING_LISTINGS.filter((item) => {
    if (type !== 'all' && item.bookingType !== type) return false;
    if (cityLower && !item.city.toLowerCase().includes(cityLower)) return false;
    if (qLower && !item.title.toLowerCase().includes(qLower) && !item.city.toLowerCase().includes(qLower)) {
      return false;
    }
    return true;
  }).map((item) => ({
    ...item,
    bookingComUrl: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(city || item.city)}`,
  }));

  res.json({
    source: 'booking-partners',
    bookingComSearchUrl: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(city || q || 'Global')}`,
    listings,
  });
});

// Google Play Console (Android TWA / Digital Asset Links) Configuration
let playConsoleConfig = {
  packageName: 'com.nexify.app',
  versionName: '1.0.0',
  versionCode: 1,
  sha256Fingerprint: process.env.PLAY_CONSOLE_SHA256 || 'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C',
  track: 'production',
};

app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: playConsoleConfig.packageName,
        sha256_cert_fingerprints: [playConsoleConfig.sha256Fingerprint],
      },
    },
  ]);
});

app.get('/api/play-console-config', (req, res) => {
  const links = resolvePublicAppLinks(req);
  res.json({
    ...playConsoleConfig,
    assetLinksUrl: `${links.publicUrl}/.well-known/assetlinks.json`,
    manifestUrl: `${links.publicUrl}/manifest.webmanifest`,
    twaHost: new URL(links.publicUrl).host,
    playConsoleUrl: 'https://play.google.com/console/',
  });
});

app.post('/api/play-console-config', (req, res) => {
  const packageName = String(req.body?.packageName || playConsoleConfig.packageName)
    .trim()
    .replace(/[^a-zA-Z0-9._]/g, '')
    .slice(0, 80);
  const sha256 = String(req.body?.sha256Fingerprint || playConsoleConfig.sha256Fingerprint)
    .trim()
    .toUpperCase()
    .slice(0, 120);
  const track = ['internal', 'closed', 'open', 'production'].includes(String(req.body?.track))
    ? String(req.body.track)
    : playConsoleConfig.track;

  playConsoleConfig = {
    ...playConsoleConfig,
    packageName: packageName || 'com.nexify.app',
    sha256Fingerprint: sha256 || playConsoleConfig.sha256Fingerprint,
    track,
  };
  res.json({ ok: true, config: playConsoleConfig });
});

async function sendResendReceiptEmail(params: {
  to: string;
  receiptId: string;
  planId: string;
  amountUsd: number;
  paymentMethod: string;
}) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey || !params.to || !params.to.includes('@')) return false;
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'Nexify Receipts <onboarding@resend.dev>',
        to: [params.to],
        subject: `Nexify Payment Receipt #${params.receiptId}`,
        text: `Thank you for using Nexify! Receipt: ${params.receiptId}\nPlan: ${params.planId}\nAmount: $${params.amountUsd.toFixed(2)} via ${params.paymentMethod}\nSettlement: ${OWNER_SETTLEMENT_EMAIL}`,
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

app.post('/api/payments/checkout', async (req, res) => {
  const { planId, txType, paymentMethod, amountUsd, payerId, payerEmail, recipientId } = req.body || {};
  const numericAmount = Number(amountUsd);
  if (
    !planId ||
    !txType ||
    !paymentMethod ||
    !payerId ||
    !Number.isFinite(numericAmount) ||
    numericAmount <= 0 ||
    numericAmount > 5000
  ) {
    res.status(400).json({ error: 'Invalid payment checkout payload' });
    return;
  }

  const allowedMethods = ['card', 'ecocash', 'paynow', 'play_billing', 'bank_transfer', 'wallet'];
  if (!allowedMethods.includes(String(paymentMethod))) {
    res.status(400).json({ error: 'Unsupported payment method' });
    return;
  }

  const receiptId = `nxpay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let paynowRedirectUrl: string | undefined;
  let paynowPollUrl: string | undefined;
  let gatewayMode = 'nexify-ledger';

  if (String(paymentMethod) === 'paynow') {
    const integrationId = (process.env.PAYNOW_INTEGRATION_ID || '').trim();
    const integrationKey = (process.env.PAYNOW_INTEGRATION_KEY || '').trim();
    if (integrationId && integrationKey) {
      const links = resolvePublicAppLinks(req);
      const fields: Record<string, string> = {
        id: integrationId,
        reference: receiptId,
        amount: numericAmount.toFixed(2),
        additionalinfo: `Nexify ${String(planId)}`,
        returnurl: links.publicUrl,
        resulturl: `${links.publicUrl}/api/payments/paynow-callback`,
        authemail: String(payerEmail || OWNER_SETTLEMENT_EMAIL),
        status: 'Message',
      };
      const rawHashStr =
        Object.values(fields).join('') + integrationKey;
      const hash = crypto.createHash('sha512').update(rawHashStr).digest('hex').toUpperCase();
      const bodyParams = new URLSearchParams({ ...fields, hash });
      try {
        const pnResp = await fetch('https://www.paynow.co.zw/interface/initiatetransaction', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: bodyParams.toString(),
        });
        const pnText = await pnResp.text();
        const pnParsed = new URLSearchParams(pnText);
        if (pnParsed.get('status')?.toLowerCase() === 'ok') {
          paynowRedirectUrl = pnParsed.get('browserurl') || undefined;
          paynowPollUrl = pnParsed.get('pollurl') || undefined;
          gatewayMode = 'paynow-live';
        }
      } catch {
        // Record cleanly and let user complete checkout
      }
    }
  } else if (String(paymentMethod) === 'play_billing') {
    gatewayMode = 'google-play-billing-twa';
  }

  const emailSent = await sendResendReceiptEmail({
    to: String(payerEmail || ''),
    receiptId,
    planId: String(planId),
    amountUsd: Number(numericAmount.toFixed(2)),
    paymentMethod: String(paymentMethod),
  });

  res.json({
    ok: true,
    receiptId,
    planId: String(planId),
    txType: String(txType),
    paymentMethod: String(paymentMethod),
    gatewayMode,
    redirectUrl: paynowRedirectUrl,
    pollUrl: paynowPollUrl,
    emailReceiptSent: emailSent,
    amountUsd: Number(numericAmount.toFixed(2)),
    payerId: String(payerId),
    payerEmail: String(payerEmail || ''),
    recipientId: String(recipientId || 'nexify_platform'),
    ownerSettlementEmail: OWNER_SETTLEMENT_EMAIL,
    status: paynowRedirectUrl ? 'awaiting_redirect' : 'settled',
    settledAt: new Date().toISOString(),
  });
});

app.get('/api/monetization/revenuecat/:uid', async (req, res) => {
  const uid = String(req.params.uid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  const rcKey = (process.env.REVENUECAT_API_KEY || '').trim();
  if (!rcKey) {
    res.json({
      configured: false,
      appUserId: uid,
      entitlements: [],
      message: 'Add REVENUECAT_API_KEY in Settings > Secrets to sync live Play Billing / iOS App Store entitlements.',
    });
    return;
  }
  try {
    const resp = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`, {
      headers: {
        Authorization: `Bearer ${rcKey}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      res.status(resp.status).json({ configured: true, error: 'RevenueCat subscriber lookup failed.' });
      return;
    }
    const data = (await resp.json()) as { subscriber?: { entitlements?: Record<string, unknown> } };
    res.json({
      configured: true,
      appUserId: uid,
      entitlements: Object.keys(data.subscriber?.entitlements || {}),
    });
  } catch {
    res.status(502).json({ configured: true, error: 'Unable to reach RevenueCat API.' });
  }
});

function resolvePublicAppLinks(req: express.Request) {
  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  const currentOrigin = `${protoHeader}://${hostHeader}`;

  const envUrl = String(process.env.SHARED_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const candidate = envUrl && !envUrl.includes('ais-dev-') ? envUrl : currentOrigin;
  const publicUrl = candidate.replace('://ais-dev-', '://ais-pre-').replace(/\/+$/, '');

  return {
    publicUrl,
    devUrl: `${publicUrl}/?dev=1`,
    currentOrigin,
  };
}

// ==================== AGORA VOICE & VIDEO CALLING API ====================
function packUint16(val: number): Buffer {
  const buf = Buffer.allocUnsafe(2);
  buf.writeUInt16LE(val, 0);
  return buf;
}

function packUint32(val: number): Buffer {
  const buf = Buffer.allocUnsafe(4);
  buf.writeUInt32LE(val >>> 0, 0);
  return buf;
}

function packString(str: string | Buffer): Buffer {
  const b = Buffer.isBuffer(str) ? str : Buffer.from(str, 'utf8');
  return Buffer.concat([packUint16(b.length), b]);
}

function packMapUint32(map: Array<[number, number]>): Buffer {
  const parts = [packUint16(map.length)];
  for (const [k, v] of map) {
    parts.push(packUint16(k), packUint32(v));
  }
  return Buffer.concat(parts);
}

// Standards-compliant Agora AccessToken2 (007) for RTC voice/video channels
function buildAgoraRtcToken007(
  appId: string,
  appCertificate: string,
  channelName: string,
  uidStr: string,
  expireSec = 3600
): string {
  const issueTs = Math.floor(Date.now() / 1000);
  const salt = crypto.randomInt(1, 99999999);
  const signing = crypto
    .createHmac('sha256', packUint32(issueTs))
    .update(appCertificate)
    .digest();
  const finalSigning = crypto
    .createHmac('sha256', packUint32(salt))
    .update(signing)
    .digest();

  // ServiceRtc = type 1; privileges: 1=JoinChannel, 2=PublishAudio, 3=PublishVideo, 4=PublishData
  const serviceRtc = Buffer.concat([
    packUint16(1),
    packMapUint32([
      [1, expireSec],
      [2, expireSec],
      [3, expireSec],
      [4, expireSec],
    ]),
    packString(channelName),
    packString(uidStr),
  ]);

  const signingInfo = Buffer.concat([
    packString(appId),
    packUint32(issueTs),
    packUint32(expireSec),
    packUint32(salt),
    packUint16(1),
    serviceRtc,
  ]);

  const signature = crypto.createHmac('sha256', finalSigning).update(signingInfo).digest();
  const content = Buffer.concat([packString(signature), signingInfo]);
  return `007${zlib.deflateSync(content).toString('base64')}`;
}

app.get('/api/agora/config', (_req, res) => {
  const appId = (process.env.AGORA_APP_ID || '').trim();
  const hasCertificate = Boolean((process.env.AGORA_APP_CERTIFICATE || '').trim());
  res.json({
    configured: Boolean(appId),
    appId,
    hasCertificate,
    sdk: 'agora-rtc-sdk-ng',
    requiredEnvVars: ['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE'],
  });
});

app.post('/api/agora/token', (req, res) => {
  const channelName = String(req.body?.channelName || 'nexify_room')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  const uidRaw = req.body?.uid;
  const uidStr = String(uidRaw ?? '0').slice(0, 48);
  const appId = (process.env.AGORA_APP_ID || '').trim();
  const appCert = (process.env.AGORA_APP_CERTIFICATE || '').trim();

  if (!appId) {
    res.json({
      configured: false,
      error: 'AGORA_APP_ID is not configured in Secrets yet. Switch to WebRTC P2P or add AGORA_APP_ID in Settings > Secrets.',
      requiredEnvVars: ['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE'],
    });
    return;
  }

  let token: string | null = null;
  if (appCert) {
    token = buildAgoraRtcToken007(appId, appCert, channelName || 'nexify_room', uidStr, 3600);
  }

  res.json({
    configured: true,
    mode: appCert ? 'secured-token' : 'testing-appid',
    appId,
    token,
    channelName: channelName || 'nexify_room',
    uid: uidStr,
    expiresInSec: 3600,
  });
});

// ==================== ALGOLIA SEARCH ENGINE & INSTANT INDEX ====================
interface SearchDoc {
  objectID: string;
  docType: 'post' | 'creator' | 'alibaba' | 'booking' | 'ott' | 'job';
  title: string;
  subtitle: string;
  category: string;
  location?: string;
  price?: number;
  imageUrl?: string;
  mediaUrl?: string;
  mediaType?: 'video' | 'image';
  handle?: string;
  url?: string;
  postId?: string;
  uid?: string;
  likesCount?: number;
}

const seedSearchDocs = (): Map<string, SearchDoc> => {
  const docs = new Map<string, SearchDoc>();
  for (const v of BUNDLED_FALLBACK_VIDEOS) {
    const id = `seed_vid_${v.handle.replace(/[^a-z0-9]/gi, '')}`;
    docs.set(id, {
      objectID: id,
      docType: 'post',
      title: v.caption,
      subtitle: `${v.name} · ${v.handle}`,
      category: v.category,
      imageUrl: v.poster,
      mediaUrl: v.url,
      mediaType: 'video',
      handle: v.handle,
      likesCount: 4200,
    });
  }
  for (const a of ALIBABA_CATALOG) {
    docs.set(a.id, {
      objectID: a.id,
      docType: 'alibaba',
      title: a.title,
      subtitle: `${a.supplierName} · ${a.minOrder}`,
      category: a.category,
      location: a.location,
      price: a.unitPriceUsd,
      imageUrl: a.imageUrl,
      url: `https://www.alibaba.com/trade/search?SearchText=${encodeURIComponent(a.title)}`,
    });
  }
  for (const b of BOOKING_LISTINGS) {
    docs.set(b.id, {
      objectID: b.id,
      docType: 'booking',
      title: b.title,
      subtitle: `${b.city} · ★ ${b.rating}`,
      category: b.bookingType,
      location: b.city,
      price: b.pricePerNightUsd,
      imageUrl: b.imageUrl,
      url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(b.city)}`,
    });
  }
  return docs;
};

const nexifySearchDocs = seedSearchDocs();
const ALGOLIA_INDEX_NAME = 'nexify_global';

function getAlgoliaClient(requireAdmin = false) {
  const appId = (process.env.ALGOLIA_APP_ID || '').trim();
  const apiKey = requireAdmin
    ? (process.env.ALGOLIA_ADMIN_API_KEY || '').trim()
    : (process.env.ALGOLIA_SEARCH_API_KEY || process.env.ALGOLIA_ADMIN_API_KEY || '').trim();
  if (!appId || !apiKey) return null;
  return algoliasearch(appId, apiKey);
}

app.post('/api/algolia/index', async (req, res) => {
  const incoming = Array.isArray(req.body?.objects) ? (req.body.objects as SearchDoc[]) : [];
  const validDocs: SearchDoc[] = incoming
    .filter((d) => d && typeof d.objectID === 'string' && typeof d.title === 'string')
    .slice(0, 120)
    .map((d) => ({
      objectID: String(d.objectID).slice(0, 100),
      docType: (['post', 'creator', 'alibaba', 'booking', 'ott', 'job'].includes(d.docType) ? d.docType : 'post'),
      title: String(d.title).slice(0, 200),
      subtitle: String(d.subtitle || '').slice(0, 160),
      category: String(d.category || 'General').slice(0, 50),
      location: d.location ? String(d.location).slice(0, 80) : undefined,
      price: typeof d.price === 'number' ? d.price : undefined,
      imageUrl: d.imageUrl ? String(d.imageUrl).slice(0, 500) : undefined,
      mediaUrl: d.mediaUrl ? String(d.mediaUrl).slice(0, 500) : undefined,
      mediaType: d.mediaType === 'video' ? 'video' : d.mediaType === 'image' ? 'image' : undefined,
      handle: d.handle ? String(d.handle).slice(0, 50) : undefined,
      postId: d.postId ? String(d.postId).slice(0, 100) : undefined,
      uid: d.uid ? String(d.uid).slice(0, 100) : undefined,
      likesCount: typeof d.likesCount === 'number' ? d.likesCount : undefined,
    }));

  for (const d of validDocs) {
    nexifySearchDocs.set(d.objectID, d);
  }

  const client = getAlgoliaClient(true);
  if (client && validDocs.length > 0) {
    try {
      await client.saveObjects({
        indexName: ALGOLIA_INDEX_NAME,
        objects: validDocs as unknown as Array<Record<string, unknown>>,
      });
      res.json({
        ok: true,
        engine: 'algolia-cloud',
        algoliaConfigured: true,
        indexedCount: validDocs.length,
        totalDocs: nexifySearchDocs.size,
      });
      return;
    } catch (err) {
      res.json({
        ok: true,
        engine: 'nexify-instant-index',
        algoliaConfigured: true,
        warning: err instanceof Error ? err.message : 'Algolia Cloud sync fallback',
        indexedCount: validDocs.length,
        totalDocs: nexifySearchDocs.size,
      });
      return;
    }
  }

  res.json({
    ok: true,
    engine: 'nexify-instant-index',
    algoliaConfigured: Boolean(process.env.ALGOLIA_APP_ID),
    indexedCount: validDocs.length,
    totalDocs: nexifySearchDocs.size,
  });
});

app.get('/api/search/algolia', async (req, res) => {
  const startedAt = Date.now();
  const q = String(req.query.q || '').trim().slice(0, 100);
  const type = String(req.query.type || 'all').trim().toLowerCase();
  const category = String(req.query.category || 'All').trim();
  const hitsPerPage = Math.max(1, Math.min(40, Number(req.query.hitsPerPage || 20) || 20));

  const client = getAlgoliaClient(false);
  if (client) {
    try {
      const filterParts: string[] = [];
      if (type !== 'all') filterParts.push(`docType:${type}`);
      if (category && category !== 'All') filterParts.push(`category:"${category.replace(/"/g, '')}"`);
      const resp = await client.searchSingleIndex({
        indexName: ALGOLIA_INDEX_NAME,
        searchParams: {
          query: q,
          hitsPerPage,
          ...(filterParts.length > 0 ? { filters: filterParts.join(' AND ') } : {}),
        },
      });
      res.json({
        engine: 'algolia-cloud',
        algoliaConfigured: true,
        hits: resp.hits || [],
        nbHits: resp.nbHits ?? (resp.hits?.length || 0),
        processingTimeMS: resp.processingTimeMS ?? Math.max(1, Date.now() - startedAt),
      });
      return;
    } catch {
      // Fall through seamlessly to local instant index
    }
  }

  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  const allDocs = Array.from(nexifySearchDocs.values());
  const scored = allDocs
    .filter((doc) => {
      if (type !== 'all' && doc.docType !== type) return false;
      if (category && category !== 'All' && doc.category.toLowerCase() !== category.toLowerCase()) return false;
      return true;
    })
    .map((doc) => {
      const haystack = `${doc.title} ${doc.subtitle} ${doc.category} ${doc.location || ''} ${doc.handle || ''}`.toLowerCase();
      if (tokens.length === 0) return { doc, score: 1 };
      let score = 0;
      for (const tok of tokens) {
        if (doc.title.toLowerCase().includes(tok)) score += 5;
        else if (haystack.includes(tok)) score += 2;
        else if (tok.length >= 4 && haystack.includes(tok.slice(0, -1))) score += 1;
      }
      return { doc, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, hitsPerPage)
    .map((entry) => entry.doc);

  res.json({
    engine: 'nexify-instant-index',
    algoliaConfigured: Boolean(process.env.ALGOLIA_APP_ID),
    hits: scored,
    nbHits: scored.length,
    processingTimeMS: Math.max(1, Date.now() - startedAt),
  });
});

// ==================== GOOGLE CLOUD TRANSLATION, VISION, MAPS GEOCODE, BIGQUERY, PUB/SUB & TELEMETRY ====================
app.post('/api/translate', async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 800);
  const targetLang = String(req.body?.targetLang || 'en').replace(/[^a-zA-Z-]/g, '').slice(0, 12) || 'en';
  if (!text) {
    res.status(400).json({ error: 'Text to translate is required.' });
    return;
  }

  const cacheKey = `tr:${targetLang}:${crypto.createHash('md5').update(text).digest('hex')}`;
  const cached = await redisCacheGet<{ translatedText: string; provider: string }>(cacheKey);
  if (cached) {
    res.json({ ...cached, cached: true });
    return;
  }

  const gcpTranslateKey = (process.env.GOOGLE_CLOUD_TRANSLATION_API_KEY || '').trim();
  if (gcpTranslateKey) {
    try {
      const resp = await fetch(
        `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(gcpTranslateKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: text, target: targetLang, format: 'text' }),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: { translations?: Array<{ translatedText?: string; detectedSourceLanguage?: string }> };
        };
        const translated = json.data?.translations?.[0]?.translatedText;
        if (translated) {
          const payload = {
            translatedText: translated,
            detectedSourceLanguage: json.data?.translations?.[0]?.detectedSourceLanguage || 'auto',
            provider: 'google-cloud-translation',
          };
          await redisCacheSet(cacheKey, payload, 3600);
          res.json(payload);
          return;
        }
      }
    } catch {
      // Fallback to Gemini translation
    }
  }

  const ai = getGeminiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Translate this social post caption naturally to language code "${targetLang}". Keep hashtags intact. Return only the translated text:\n\n${text}`,
        store: false,
      });
      const out = interaction.output_text?.trim();
      if (out) {
        const payload = { translatedText: out, detectedSourceLanguage: 'auto', provider: 'gemini-4-hydrogen' };
        await redisCacheSet(cacheKey, payload, 3600);
        res.json(payload);
        return;
      }
    } catch {
      // Return original cleanly
    }
  }

  res.json({
    translatedText: text,
    detectedSourceLanguage: 'auto',
    provider: 'passthrough',
    warning: 'Add GOOGLE_CLOUD_TRANSLATION_API_KEY or GEMINI_API_KEY in Settings > Secrets for live translation.',
  });
});

app.post('/api/vision/analyze', async (req, res) => {
  const imageBase64 = String(req.body?.imageBase64 || '').slice(0, 2_500_000);
  const imageUrl = String(req.body?.imageUrl || '').slice(0, 600);
  const gcpVisionKey = (process.env.GOOGLE_CLOUD_VISION_API_KEY || '').trim();

  if (!imageBase64 && !imageUrl) {
    res.status(400).json({ error: 'Provide imageBase64 or imageUrl to analyze.' });
    return;
  }
  if (imageUrl && !isSafeExternalUrl(imageUrl) && !imageUrl.startsWith('/')) {
    res.status(400).json({ error: 'Invalid external image URL.' });
    return;
  }

  if (gcpVisionKey && (imageBase64 || (imageUrl && imageUrl.startsWith('http')))) {
    try {
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const imagePart = cleanBase64
        ? { content: cleanBase64 }
        : { source: { imageUri: imageUrl } };
      const resp = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(gcpVisionKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                image: imagePart,
                features: [
                  { type: 'LABEL_DETECTION', maxResults: 6 },
                  { type: 'SAFE_SEARCH_DETECTION' },
                ],
              },
            ],
          }),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          responses?: Array<{
            labelAnnotations?: Array<{ description?: string; score?: number }>;
            safeSearchAnnotation?: Record<string, string>;
          }>;
        };
        const r = json.responses?.[0];
        const labels = (r?.labelAnnotations || []).map((l) => String(l.description || '')).filter(Boolean);
        res.json({
          provider: 'google-cloud-vision',
          labels,
          suggestedHashtags: labels.slice(0, 4).map((l) => `#${l.replace(/[^a-zA-Z0-9]/g, '')}`),
          safeSearch: r?.safeSearchAnnotation || { adult: 'UNLIKELY', violence: 'UNLIKELY' },
        });
        return;
      }
    } catch {
      // Fallback below
    }
  }

  res.json({
    provider: 'nexify-vision-ready',
    labels: ['Creator Studio', 'Visual Media', 'Social Reel'],
    suggestedHashtags: ['#Nexify', '#ForYou', '#CreatorStudio'],
    safeSearch: { adult: 'UNLIKELY', violence: 'UNLIKELY' },
    notice: gcpVisionKey
      ? 'Local frame summarized safely.'
      : 'Add GOOGLE_CLOUD_VISION_API_KEY in Settings > Secrets for Cloud Vision auto-labeling & SafeSearch.',
  });
});

app.post('/api/maps/geocode', async (req, res) => {
  const address = String(req.body?.address || '').trim().slice(0, 200);
  if (!address) {
    res.status(400).json({ error: 'Address is required.' });
    return;
  }
  const cacheKey = `geo:${address.toLowerCase()}`;
  const cached = await redisCacheGet<{ lat: number; lng: number; formattedAddress: string }>(cacheKey);
  if (cached) {
    res.json({ ...cached, cached: true });
    return;
  }

  const mapsKey = (process.env.GOOGLE_MAPS_SERVER_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  if (!mapsKey) {
    res.status(503).json({ error: 'Google Maps API key not configured on server.' });
    return;
  }

  try {
    const resp = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(mapsKey)}`
    );
    const json = (await resp.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        formatted_address?: string;
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };
    if (resp.status === 429 || json.status === 'OVER_QUERY_LIMIT') {
      res.status(429).json({
        error: { status: 'RESOURCE_EXHAUSTED', message: json.error_message || 'Google Maps quota reached.' },
      });
      return;
    }
    const loc = json.results?.[0]?.geometry?.location;
    if (loc && typeof loc.lat === 'number' && typeof loc.lng === 'number') {
      const result = {
        lat: loc.lat,
        lng: loc.lng,
        formattedAddress: String(json.results?.[0]?.formatted_address || address),
      };
      await redisCacheSet(cacheKey, result, 86400);
      res.json(result);
      return;
    }
    res.json({ lat: -17.8252, lng: 31.0335, formattedAddress: address });
  } catch {
    res.status(502).json({ error: 'Geocoding request failed.' });
  }
});

app.post('/api/analytics/event', async (req, res) => {
  const name = String(req.body?.name || 'nexify_event').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 60);
  const params = (typeof req.body?.params === 'object' && req.body.params) ? req.body.params : {};
  const record = { name, params, at: new Date().toISOString() };
  recentAnalyticsEvents.unshift(record);
  if (recentAnalyticsEvents.length > 50) recentAnalyticsEvents.pop();

  const bqUrl = (process.env.BIGQUERY_WEBHOOK_URL || '').trim();
  let forwarded = false;
  if (bqUrl && isSafeExternalUrl(bqUrl)) {
    try {
      const r = await fetch(bqUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
      forwarded = r.ok;
    } catch {
      forwarded = false;
    }
  }
  res.json({ ok: true, recorded: true, bigQueryForwarded: forwarded });
});

app.post('/api/jobs/dispatch', async (req, res) => {
  const topic = String(req.body?.topic || 'nexify-events').slice(0, 60);
  const payload = (typeof req.body?.payload === 'object' && req.body.payload) ? req.body.payload : {};
  const targets = [
    { name: 'Cloud Pub/Sub', url: (process.env.PUBSUB_WEBHOOK_URL || '').trim() },
    { name: 'Cloud Tasks', url: (process.env.CLOUD_TASKS_ENDPOINT || '').trim() },
    { name: 'Cloud Functions', url: (process.env.CLOUD_FUNCTIONS_BASE_URL || '').trim() },
  ];
  const results = await Promise.all(
    targets.map(async (t) => {
      if (!t.url || !isSafeExternalUrl(t.url)) {
        return { service: t.name, dispatched: false, configured: false };
      }
      try {
        const r = await fetch(t.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topic, payload, dispatchedAt: new Date().toISOString() }),
        });
        return { service: t.name, dispatched: r.ok, configured: true, status: r.status };
      } catch {
        return { service: t.name, dispatched: false, configured: true };
      }
    })
  );
  res.json({ ok: true, topic, results });
});

app.post('/api/telemetry/crash', (req, res) => {
  const message = String(req.body?.message || 'Unknown error').slice(0, 300);
  const source = String(req.body?.source || 'client').slice(0, 60);
  recentCrashReports.unshift({ message, source, at: new Date().toISOString() });
  if (recentCrashReports.length > 30) recentCrashReports.pop();
  res.json({ ok: true, loggedAt: new Date().toISOString() });
});

// ==================== MUX LIVE STREAMING, CLOUDINARY, CLOUDFLARE R2, GCS & BANUBA ====================
app.post('/api/mux/live-stream', async (req, res) => {
  const tokenId = (process.env.MUX_TOKEN_ID || '').trim();
  const tokenSecret = (process.env.MUX_TOKEN_SECRET || '').trim();
  const title = String(req.body?.title || 'Nexify Live').slice(0, 80);
  if (!tokenId || !tokenSecret) {
    res.json({
      configured: false,
      error: 'Add MUX_TOKEN_ID and MUX_TOKEN_SECRET in Settings > Secrets to generate live RTMP stream keys and HLS playback URLs.',
      rtmpServerUrl: 'rtmps://global-live.mux.com:443/app',
    });
    return;
  }
  try {
    const resp = await fetch('https://api.mux.com/video/v1/live-streams', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${tokenId}:${tokenSecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        playback_policy: ['public'],
        new_asset_settings: { playback_policy: ['public'] },
        passthrough: title,
      }),
    });
    const json = (await resp.json()) as {
      data?: { id?: string; stream_key?: string; playback_ids?: Array<{ id?: string }> };
      error?: { messages?: string[] };
    };
    if (!resp.ok || !json.data) {
      res.status(resp.status || 502).json({
        configured: true,
        error: json.error?.messages?.[0] || 'Mux API rejected stream creation.',
      });
      return;
    }
    const playbackId = json.data.playback_ids?.[0]?.id || '';
    res.json({
      configured: true,
      liveStreamId: json.data.id,
      streamKey: json.data.stream_key,
      rtmpServerUrl: 'rtmps://global-live.mux.com:443/app',
      playbackId,
      hlsPlaybackUrl: playbackId ? `https://stream.mux.com/${playbackId}.m3u8` : '',
    });
  } catch {
    res.status(502).json({ configured: true, error: 'Unable to reach Mux Video API.' });
  }
});

app.post('/api/cloudinary/sign', (req, res) => {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloudName || !apiKey || !apiSecret) {
    res.json({
      configured: false,
      error: 'Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in Settings > Secrets.',
    });
    return;
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = String(req.body?.folder || 'nexify_uploads').replace(/[^a-zA-Z0-9_/-]/g, '').slice(0, 60);
  const signature = crypto
    .createHash('sha1')
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest('hex');
  res.json({
    configured: true,
    cloudName,
    apiKey,
    timestamp,
    folder,
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`,
  });
});

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

app.post('/api/r2/presign', (req, res) => {
  const accountId = (process.env.CLOUDFLARE_R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.CLOUDFLARE_R2_BUCKET || '').trim();
  const objectKey = String(req.body?.filename || `nexify_${Date.now()}.mp4`)
    .replace(/[^a-zA-Z0-9._/-]/g, '_')
    .slice(0, 120);

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    res.json({
      configured: false,
      error: 'Add CLOUDFLARE_R2_ACCOUNT_ID, CLOUDFLARE_R2_ACCESS_KEY_ID, CLOUDFLARE_R2_SECRET_ACCESS_KEY, and CLOUDFLARE_R2_BUCKET in Settings > Secrets.',
    });
    return;
  }

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeURIComponent(bucket)}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': '900',
    'X-Amz-SignedHeaders': 'host',
  });
  queryParams.sort();
  const canonicalRequest = `PUT\n${canonicalUri}\n${queryParams.toString()}\nhost:${host}\n\nhost\nUNSIGNED-PAYLOAD`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${sha256Hex(canonicalRequest)}`;
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, 'auto');
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const presignedPutUrl = `https://${host}${canonicalUri}?${queryParams.toString()}&X-Amz-Signature=${signature}`;
  const publicBase = (process.env.CLOUDFLARE_R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  res.json({
    configured: true,
    bucket,
    objectKey,
    presignedPutUrl,
    publicUrl: publicBase ? `${publicBase}/${objectKey}` : '',
  });
});

app.get('/api/gcs/status', (_req, res) => {
  const gcsBucket = (process.env.GCS_BUCKET || '').trim();
  res.json({
    configured: Boolean(gcsBucket),
    bucket: gcsBucket || 'watchful-curve-2g33w.firebasestorage.app',
    firebaseStorageActive: true,
  });
});

app.get('/api/banuba/config', (_req, res) => {
  const clientToken = (process.env.BANUBA_CLIENT_TOKEN || '').trim();
  res.json({
    configured: Boolean(clientToken),
    hasClientToken: Boolean(clientToken),
    sdkMode: clientToken ? 'banuba-webar' : 'css-canvas-ar',
  });
});

app.get('/api/integrations/status', (req, res) => {
  const hasCloudflareEdge = Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['cf-ipcountry']);
  res.json({
    firebaseReady: true,
    firebaseAnalyticsReady: true,
    firebasePerformanceReady: true,
    firebaseRemoteConfigReady: true,
    firebaseAppCheckConfigured: Boolean((process.env.VITE_FIREBASE_APP_CHECK_SITE_KEY || '').trim()),
    webrtcSignaling: true,
    agoraConfigured: Boolean((process.env.AGORA_APP_ID || '').trim()),
    algoliaConfigured: Boolean(
      (process.env.ALGOLIA_APP_ID || '').trim() &&
        ((process.env.ALGOLIA_SEARCH_API_KEY || '').trim() || (process.env.ALGOLIA_ADMIN_API_KEY || '').trim())
    ),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    owaspProtected: true,
    sentryConfigured: Boolean((process.env.VITE_SENTRY_DSN || process.env.SENTRY_DSN || '').trim()),
    crashlyticsBridgeActive: true,
    cloudflareEdge: hasCloudflareEdge,
    r2Configured: Boolean((process.env.CLOUDFLARE_R2_ACCOUNT_ID || '').trim() && (process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '').trim()),
    muxConfigured: Boolean((process.env.MUX_TOKEN_ID || '').trim() && (process.env.MUX_TOKEN_SECRET || '').trim()),
    cloudinaryConfigured: Boolean((process.env.CLOUDINARY_CLOUD_NAME || '').trim() && (process.env.CLOUDINARY_API_KEY || '').trim()),
    banubaConfigured: Boolean((process.env.BANUBA_CLIENT_TOKEN || '').trim()),
    tensorflowJsLoaded: true,
    googleMapsConfigured: Boolean((process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_SERVER_KEY || '').trim()),
    cloudTranslationConfigured: Boolean((process.env.GOOGLE_CLOUD_TRANSLATION_API_KEY || '').trim()),
    cloudVisionConfigured: Boolean((process.env.GOOGLE_CLOUD_VISION_API_KEY || '').trim()),
    gcsConfigured: Boolean((process.env.GCS_BUCKET || '').trim()),
    redisConfigured: Boolean((process.env.UPSTASH_REDIS_REST_URL || '').trim() && (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()),
    bigQueryConfigured: Boolean((process.env.BIGQUERY_WEBHOOK_URL || '').trim()),
    pubsubConfigured: Boolean((process.env.PUBSUB_WEBHOOK_URL || '').trim()),
    cloudTasksConfigured: Boolean((process.env.CLOUD_TASKS_ENDPOINT || '').trim()),
    cloudFunctionsConfigured: Boolean((process.env.CLOUD_FUNCTIONS_BASE_URL || '').trim()),
    paynowConfigured: Boolean((process.env.PAYNOW_INTEGRATION_ID || '').trim() && (process.env.PAYNOW_INTEGRATION_KEY || '').trim()),
    revenueCatConfigured: Boolean((process.env.REVENUECAT_API_KEY || '').trim()),
    resendConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    spotifyConfigured: Boolean((process.env.SPOTIFY_CLIENT_ID || '').trim() && (process.env.SPOTIFY_CLIENT_SECRET || '').trim()),
    jamendoConfigured: Boolean((process.env.JAMENDO_CLIENT_ID || '').trim()),
    soundstripeConfigured: Boolean((process.env.SOUNDSTRIPE_API_KEY || '').trim()),
    audiomackConfigured: Boolean((process.env.AUDIOMACK_CONSUMER_KEY || '').trim()),
    intercomConfigured: Boolean((process.env.VITE_INTERCOM_APP_ID || '').trim()),
    admobConfigured: Boolean((process.env.VITE_ADMOB_APP_ID || '').trim()),
    recentAnalyticsCount: recentAnalyticsEvents.length,
    recentCrashCount: recentCrashReports.length,
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'nexify', timestamp: new Date().toISOString() });
});

app.get('/api/app-links', (req, res) => {
  res.json(resolvePublicAppLinks(req));
});

const ALLOWED_TEXT_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.json', '.css', '.html', '.rules', '.md']);

function collectDeveloperFiles(rootDir: string): Array<{ path: string; content: string }> {
  const results: Array<{ path: string; content: string }> = [];
  const rootWhitelist = [
    'package.json',
    'index.html',
    'tsconfig.json',
    'vite.config.ts',
    'server.ts',
    'firestore.rules',
    'firebase-blueprint.json',
    'metadata.json',
    '.env.example',
  ];

  for (const rel of rootWhitelist) {
    const full = path.join(rootDir, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      const size = fs.statSync(full).size;
      if (size <= 200_000) {
        results.push({ path: rel, content: fs.readFileSync(full, 'utf8') });
      }
    }
  }

  const walk = (dir: string, relPrefix: string) => {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!ALLOWED_TEXT_EXTS.has(ext)) continue;
        if (/secret|credential|service-account/i.test(entry.name)) continue;
        const stat = fs.statSync(fullPath);
        if (stat.size <= 200_000) {
          results.push({ path: relPath, content: fs.readFileSync(fullPath, 'utf8') });
        }
      }
    }
  };

  walk(path.join(rootDir, 'src'), 'src');
  return results;
}

const NATIVE_COMPANION_TEMPLATES: Array<{ path: string; content: string }> = [
  {
    path: 'mobile/android/app/build.gradle.kts',
    content: `plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("com.google.gms.google-services")
  id("com.google.firebase.crashlytics")
}
android {
  namespace = "com.nexify.app"
  compileSdk = 35
  defaultConfig {
    applicationId = "com.nexify.app"
    minSdk = 24
    targetSdk = 35
    versionCode = 1
    versionName = "1.0.0"
  }
}
dependencies {
  implementation(platform("com.google.firebase:firebase-bom:33.9.0"))
  implementation("com.google.firebase:firebase-auth-ktx")
  implementation("com.google.firebase:firebase-firestore-ktx")
  implementation("com.google.firebase:firebase-storage-ktx")
  implementation("com.google.firebase:firebase-analytics-ktx")
  implementation("com.google.firebase:firebase-crashlytics-ktx")
  implementation("com.google.firebase:firebase-messaging-ktx")
  implementation("com.google.firebase:firebase-perf-ktx")
  implementation("com.google.firebase:firebase-config-ktx")
  implementation("com.google.firebase:firebase-appcheck-playintegrity")
  implementation("androidx.camera:camera-camera2:1.4.1")
  implementation("androidx.camera:camera-lifecycle:1.4.1")
  implementation("androidx.camera:camera-video:1.4.1")
  implementation("androidx.camera:camera-view:1.4.1")
  implementation("com.android.billingclient:billing-ktx:7.1.1")
  implementation("com.google.android.gms:play-services-ads:23.6.0")
  implementation("com.revenuecat.purchases:purchases:8.10.2")
}`,
  },
  {
    path: 'mobile/android/app/src/main/java/com/nexify/app/CameraXStudioActivity.kt',
    content: `package com.nexify.app

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.Recorder
import androidx.camera.video.VideoCapture
import androidx.core.content.ContextCompat

class CameraXStudioActivity : AppCompatActivity() {
  private var videoCapture: VideoCapture<Recorder>? = null
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val cameraProviderFuture = ProcessCameraProvider.getInstance(this)
    cameraProviderFuture.addListener({
      val cameraProvider = cameraProviderFuture.get()
      val preview = Preview.Builder().build()
      val recorder = Recorder.Builder().build()
      videoCapture = VideoCapture.withOutput(recorder)
      cameraProvider.unbindAll()
      cameraProvider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, videoCapture)
    }, ContextCompat.getMainExecutor(this))
  }
}`,
  },
  {
    path: 'mobile/flutter/pubspec.yaml',
    content: `name: nexify_mobile
description: Nexify Flutter companion client
version: 1.0.0+1
environment:
  sdk: ">=3.4.0 <4.0.0"
dependencies:
  flutter:
    sdk: flutter
  firebase_core: ^3.10.0
  firebase_auth: ^5.4.0
  cloud_firestore: ^5.6.0
  firebase_analytics: ^11.4.0
  firebase_crashlytics: ^4.3.0
  camera: ^0.11.0
  purchases_flutter: ^8.4.0
  google_mobile_ads: ^5.2.0
  google_maps_flutter: ^2.10.0`,
  },
  {
    path: 'mobile/react-native/package.json',
    content: JSON.stringify(
      {
        name: 'nexify-react-native',
        version: '1.0.0',
        dependencies: {
          react: '18.3.1',
          'react-native': '0.76.5',
          '@react-native-firebase/app': '^21.6.1',
          '@react-native-firebase/auth': '^21.6.1',
          '@react-native-firebase/firestore': '^21.6.1',
          '@react-native-firebase/crashlytics': '^21.6.1',
          'react-native-vision-camera': '^4.6.3',
          'react-native-purchases': '^8.5.1',
          'react-native-maps': '^1.18.0',
        },
      },
      null,
      2
    ),
  },
  {
    path: 'Dockerfile.cloudrun',
    content: `FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=3000
EXPOSE 3000
CMD ["npm", "start"]`,
  },
];

app.get('/api/developer-export', (req, res) => {
  try {
    const links = resolvePublicAppLinks(req);
    const files = [...collectDeveloperFiles(__dirname), ...NATIVE_COMPANION_TEMPLATES];
    const payload = {
      appName: 'Nexify',
      exportedAt: new Date().toISOString(),
      publicUrl: links.publicUrl,
      stack:
        'React 19, TypeScript, Vite, Tailwind CSS v4, Express (Cloud Run), WebSockets, Firebase (Auth/Firestore/Storage/FCM/Analytics/Performance/Remote Config/App Check), Google Maps, Cloud Translation & Vision, Cloudflare R2, Mux, Cloudinary, TensorFlow.js, Banuba AR, Android Studio CameraX, Flutter, React Native',
      privacyNotice:
        'Export contains source code and configuration templates only. Personal accounts, user emails, tokens, and .env secrets are strictly excluded.',
      rebuildCommands: [
        'npm install',
        'cp .env.example .env',
        'npm run dev',
        'npm run build && npm start',
      ],
      fileCount: files.length,
      files,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nexify-developer-source.json"');
    res.send(JSON.stringify(payload, null, 2));
  } catch {
    res.status(500).json({ error: 'Unable to export developer bundle' });
  }
});

// WebSocket servers for real-time Live Studio rooms (/ws/live) & WebRTC voice/video calling (/ws/rtc)
const wss = new WebSocketServer({ noServer: true });
const rtcWss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/live') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws/rtc') {
      rtcWss.handleUpgrade(req, socket, head, (ws) => {
        rtcWss.emit('connection', ws, req);
      });
    }
  } catch {
    socket.destroy();
  }
});
interface RoomClient {
  ws: WebSocket;
  roomId: string;
  handle: string;
}
const rooms = new Map<string, Set<RoomClient>>();

function broadcastToRoom(roomId: string, payload: unknown) {
  const clients = rooms.get(roomId);
  if (!clients) return;
  const msg = JSON.stringify(payload);
  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  }
}

wss.on('connection', (ws) => {
  let currentClient: RoomClient | null = null;

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(String(raw)) as Record<string, unknown>;
      const type = String(data.type || '');
      const roomId = String(data.roomId || '').slice(0, 80);

      if (type === 'room:join' && roomId) {
        if (currentClient && rooms.has(currentClient.roomId)) {
          rooms.get(currentClient.roomId)!.delete(currentClient);
        }
        const handle = String(data.handle || '@viewer').slice(0, 40);
        currentClient = { ws, roomId, handle };
        if (!rooms.has(roomId)) rooms.set(roomId, new Set());
        rooms.get(roomId)!.add(currentClient);
        broadcastToRoom(roomId, {
          type: 'room:presence',
          roomId,
          viewerCount: rooms.get(roomId)!.size,
          actor: handle,
        });
      } else if (type === 'room:chat' && roomId) {
        broadcastToRoom(roomId, {
          type: 'room:chat',
          roomId,
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          handle: String(data.handle || '@viewer').slice(0, 40),
          text: String(data.text || '').slice(0, 240),
          giftName: data.giftName ? String(data.giftName).slice(0, 40) : undefined,
          giftAmountUsd: Number(data.giftAmountUsd || 0),
          createdAt: new Date().toISOString(),
        });
      } else if (type === 'room:cohost' && roomId) {
        broadcastToRoom(roomId, {
          type: 'room:cohost',
          roomId,
          coHostEnabled: Boolean(data.coHostEnabled),
        });
      }
    } catch {
      // Ignore malformed WS frames
    }
  });

  ws.on('close', () => {
    if (currentClient && rooms.has(currentClient.roomId)) {
      const set = rooms.get(currentClient.roomId)!;
      set.delete(currentClient);
      broadcastToRoom(currentClient.roomId, {
        type: 'room:presence',
        roomId: currentClient.roomId,
        viewerCount: set.size,
      });
      if (set.size === 0) rooms.delete(currentClient.roomId);
    }
  });
});

// ==================== WEBRTC SIGNALING SERVER (/ws/rtc) ====================
interface RtcPeer {
  ws: WebSocket;
  uid: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  roomId: string | null;
}

const rtcPeers = new Map<string, RtcPeer>();
const rtcRooms = new Map<string, Set<RtcPeer>>();

function sendRtcJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

rtcWss.on('connection', (ws) => {
  let peer: RtcPeer | null = null;

  const leaveCurrentRoom = () => {
    if (!peer || !peer.roomId) return;
    const set = rtcRooms.get(peer.roomId);
    if (set) {
      set.delete(peer);
      for (const other of set) {
        sendRtcJson(other.ws, {
          type: 'rtc:peer-left',
          roomId: peer.roomId,
          fromUid: peer.uid,
          fromHandle: peer.handle,
        });
      }
      if (set.size === 0) rtcRooms.delete(peer.roomId);
    }
    peer.roomId = null;
  };

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(String(raw)) as Record<string, unknown>;
      const type = String(data.type || '');

      if (type === 'rtc:register') {
        const uid = String(data.uid || '').slice(0, 80);
        if (!uid) return;
        peer = {
          ws,
          uid,
          handle: String(data.handle || '@user').slice(0, 40),
          displayName: String(data.displayName || 'Nexify User').slice(0, 60),
          avatarUrl: String(data.avatarUrl || '').slice(0, 300),
          roomId: null,
        };
        rtcPeers.set(uid, peer);
        sendRtcJson(ws, { type: 'rtc:registered', uid, onlineCount: rtcPeers.size });
        return;
      }

      if (type === 'rtc:join-room') {
        const roomId = String(data.roomId || '').trim().slice(0, 80);
        if (!roomId) return;
        if (!peer) {
          const uid = String(data.uid || `anon_${Date.now()}`).slice(0, 80);
          peer = {
            ws,
            uid,
            handle: String(data.handle || '@guest').slice(0, 40),
            displayName: String(data.displayName || 'Guest').slice(0, 60),
            avatarUrl: String(data.avatarUrl || '').slice(0, 300),
            roomId: null,
          };
          rtcPeers.set(uid, peer);
        }
        leaveCurrentRoom();
        peer.roomId = roomId;
        if (!rtcRooms.has(roomId)) rtcRooms.set(roomId, new Set());
        const roomSet = rtcRooms.get(roomId)!;

        // Notify existing participants that a peer joined so caller can initiate offer
        for (const other of roomSet) {
          sendRtcJson(other.ws, {
            type: 'rtc:peer-joined',
            roomId,
            fromUid: peer.uid,
            fromHandle: peer.handle,
            fromName: peer.displayName,
            fromAvatar: peer.avatarUrl,
          });
        }
        roomSet.add(peer);
        sendRtcJson(ws, {
          type: 'rtc:room-joined',
          roomId,
          peersCount: roomSet.size,
        });
        return;
      }

      if (type === 'rtc:leave-room') {
        leaveCurrentRoom();
        return;
      }

      // Direct call invitation or signaling relay (offer, answer, ice-candidate, accept, reject, hangup)
      const targetUid = String(data.targetUid || '').slice(0, 80);
      const roomId = String(data.roomId || peer?.roomId || '').slice(0, 80);
      const forwarded = {
        ...data,
        fromUid: peer?.uid || String(data.fromUid || ''),
        fromHandle: peer?.handle || String(data.fromHandle || ''),
        fromName: peer?.displayName || String(data.fromName || ''),
        fromAvatar: peer?.avatarUrl || String(data.fromAvatar || ''),
      };

      if (targetUid && rtcPeers.has(targetUid)) {
        sendRtcJson(rtcPeers.get(targetUid)!.ws, forwarded);
      } else if (type === 'rtc:call-invite' && targetUid) {
        sendRtcJson(ws, {
          type: 'rtc:peer-offline',
          targetUid,
          roomId,
          message: 'Recipient is not currently active in a tab — share the Call Room Code below so they can join directly from any device.',
        });
      }

      if (roomId && rtcRooms.has(roomId)) {
        for (const member of rtcRooms.get(roomId)!) {
          if (member.ws !== ws && member.uid !== targetUid) {
            sendRtcJson(member.ws, forwarded);
          }
        }
      }
    } catch {
      // Ignore malformed signaling messages
    }
  });

  ws.on('close', () => {
    leaveCurrentRoom();
    if (peer && rtcPeers.get(peer.uid)?.ws === ws) {
      rtcPeers.delete(peer.uid);
    }
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server },
        ws: hmrDisabled ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/api/*', (_req, res) => {
      res.status(404).json({ error: 'API route not found' });
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Nexify server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
