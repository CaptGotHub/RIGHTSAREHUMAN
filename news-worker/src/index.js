// News ticker service for rightsforhumansnotrobots.org.
// GET /api/news            -> latest headlines from the feeds below (JSON)
// GET /api/news?cat=law    -> one category only (law | rights | news | tech)
// GET /api/news.csv        -> copyright, AI and cyber headlines as a table (read by Datawrapper for Substack)
// GET /api/news?debug=1    -> per-feed status, uncached
// Headlines and links only: we never copy article text.

// General music feeds: keep AI, copyright and who-gets-paid stories; drop celebrity and chart news.
const MUSIC_TOPIC = /copyright|\bA\.?I\b|artificial intelligence|deepfake|voice clon|infring|plagiar|royalt|licens|\bsampl(e|es|ing)\b|interpolation|songwriter|publishing|Spotify|Suno|Udio|payouts?\b|get(s|ting)? paid|pay artists|streaming (fraud|service|platform|rate)|Mechanical Licensing|\bMLC\b|musicians' union/i;

const FEEDS = [
  { source: 'Billboard Business', cat: 'news', url: 'https://www.billboard.com/c/business/feed/', only: MUSIC_TOPIC },
  { source: 'Music Business Worldwide', cat: 'news', url: 'https://www.musicbusinessworldwide.com/feed/', only: MUSIC_TOPIC },
  { source: 'Digital Music News', cat: 'news', url: 'https://www.digitalmusicnews.com/feed/', only: MUSIC_TOPIC },
  { source: 'U.S. Copyright Office', cat: 'law', url: bing('"Copyright Office"') },
  { source: 'The MLC', cat: 'law', url: bing('"Mechanical Licensing Collective"') },
  { source: 'Copyright & AI', cat: 'law', url: bing('copyright AI music') },
  { source: 'Voice cloning', cat: 'law', url: bing('AI voice clone musicians') },
  { source: 'Plagiarism Today', cat: 'law', url: 'https://www.plagiarismtoday.com/feed/' },
  { source: 'IPWatchdog', cat: 'law', url: 'https://ipwatchdog.com/feed/', only: /copyright|music|artist|songwrit|artificial|\bAI\b/i },
  { source: 'The Human Frequency', cat: 'law', max: 5, url: 'https://captainspacetime.substack.com/feed' },
  { source: 'AI & music', cat: 'news', max: 8, url: bing('AI music industry') },
  { source: 'AI & human rights', cat: 'rights', url: bing('AI "human rights"') },
  { source: 'NBC News Tech', cat: 'rights', max: 6, url: 'https://feeds.nbcnews.com/nbcnews/public/tech', only: /artificial intelligence|\bA\.?I\b|OpenAI|Anthropic/i },
  // Cyber events. cat 'tech' has no button, so these show under All only; max keeps one big story from crowding out the rest.
  { source: 'Cyber emergencies', cat: 'tech', max: 6, url: bing('state of emergency cyberattack') },
  { source: 'AI cyberattacks', cat: 'tech', max: 4, url: bing('AI cyberattacks governor emergency') },
  { source: 'AI hacking', cat: 'tech', max: 5, url: bing('AI hackers cyberattack'), skip: /\bstocks?\b|\bshares\b/i },
  { source: 'AI & cybersecurity', cat: 'tech', max: 6, url: bing('AI cybersecurity'), skip: /\bstocks?\b|\bshares\b/i },
];

function bing(q) {
  return 'https://www.bing.com/news/search?format=rss&q=' + encodeURIComponent(q);
}

const CACHE_SECONDS = 900;
const PER_FEED = 12;
const MAX_ITEMS = 130;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    if (url.pathname === '/api/news.csv') return newsCsv(url, ctx);
    if (url.pathname.replace(/\/+$/, '') !== '/api/news') return json({ error: 'Not found' }, 404);
    const cat = ['law', 'rights', 'news', 'tech'].includes(url.searchParams.get('cat')) ? url.searchParams.get('cat') : '';
    const debug = url.searchParams.get('debug') === '1';

    const cacheKey = new Request(url.origin + '/api/news?v=2&cat=' + cat, { method: 'GET' });
    const cache = caches.default;
    if (!debug) {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }

    const feeds = FEEDS.filter(f => !cat || f.cat === cat);
    const results = await Promise.all(feeds.map(loadFeed));
    const seen = new Set();
    const items = results.flatMap(r => r.items)
      .filter(i => { const k = i.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => (b.ts || 0) - (a.ts || 0))
      .slice(0, MAX_ITEMS)
      .map(({ ts, ...rest }) => rest);

    const body = { updated: new Date().toISOString(), items };
    if (debug) body.feeds = results.map(r => ({ source: r.source, ok: r.ok, count: r.items.length, error: r.error }));
    const res = json(body, 200, { 'cache-control': debug ? 'no-store' : `public, max-age=300, s-maxage=${CACHE_SECONDS}` });
    if (!debug) ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  },
};

const CSV_ROWS = 25;
const CSV_TOPIC = /copyright|\bA\.?I\b|artificial intelligence|cyber|infring|royalt|unlicensed/i;

async function newsCsv(url, ctx) {
  const cache = caches.default;
  const key = new Request(url.origin + '/api/news.csv', { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const results = await Promise.all(FEEDS.map(loadFeed));
  const seen = new Set();
  const items = results.flatMap(r => r.items)
    .filter(i => i.ts && (i.cat !== 'news' || CSV_TOPIC.test(i.title)))
    .filter(i => { const k = i.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.ts - a.ts)
    .slice(0, CSV_ROWS);
  // Never hand out an empty table: an error lets the reader keep its last good copy.
  if (!items.length) return json({ error: 'No headlines available' }, 503, { 'cache-control': 'no-store' });
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const day = ts => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  const mdLink = i => '[' + i.title.replace(/[\[\]]/g, '') + '](' + i.link.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20') + ')';
  const body = ['Date,Headline,Source', ...items.map(i => [day(i.ts), mdLink(i), i.source].map(q).join(','))].join('\n') + '\n';
  const res = new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'cache-control': `public, max-age=300, s-maxage=${CACHE_SECONDS}` } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

async function loadFeed(feed) {
  try {
    const r = await fetch(feed.url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; CopyrightsForHumansNews/1.0; +https://rightsforhumansnotrobots.org/news)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(6000),
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (!r.ok) return { source: feed.source, ok: false, items: [], error: 'HTTP ' + r.status };
    const xml = await r.text();
    const items = parseFeed(xml).filter(i => (!feed.only || feed.only.test(i.title)) && !(feed.skip && feed.skip.test(i.title))).slice(0, feed.max || PER_FEED).map(i => ({ ...i, source: i.source || feed.source, cat: feed.cat }));
    return { source: feed.source, ok: true, items };
  } catch (e) {
    return { source: feed.source, ok: false, items: [], error: String(e && e.message || e).slice(0, 80) };
  }
}

export function parseFeed(xml) {
  const out = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    let title = text(tag(b, 'title'));
    let link = text(tag(b, 'link'));
    if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/i); link = m ? decode(m[1]) : ''; }
    const date = text(tag(b, 'pubDate')) || text(tag(b, 'published')) || text(tag(b, 'updated')) || text(tag(b, 'dc:date'));
    let source = text(tag(b, 'source')) || text(tag(b, 'News:Source'));
    // Bing wraps links in a redirect; keep the publisher's own address.
    if (/bing\.com\/news\/apiclick/i.test(link)) { try { const u = new URL(link).searchParams.get('url'); if (u) link = u; } catch {} }
    // Google News titles end with " - Publisher"; keep the publisher as the source.
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(' - ' + source).length);
    if (!title || !/^https?:\/\//i.test(link)) continue;
    const ts = Date.parse(date) || 0;
    out.push({ title: title.slice(0, 220), link, source: source || '', date: ts ? new Date(ts).toISOString() : '', ts });
  }
  return out;
}

function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i'));
  return m ? m[1] : '';
}
function text(s) {
  s = String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}
function decode(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', ...extra } });
}
