#!/usr/bin/env node
/**
 * Store a lasting image for each listing in the repo, taken from the shop's
 * own website, so pages no longer depend on Google's signed photo links
 * (those expire a few weeks after an Outscraper export).
 *
 * Runs in GitHub Actions (.github/workflows/fetch-photos.yml).
 *
 * Per listing, from the shop's own website only:
 *   1. website - its social share image (og:image / twitter:image)
 *   2. logo    - its logo or app icon, centred on a cream card
 * Listings with neither keep the local illustration.
 *
 * Output: src/assets/img/shops/<placeId>.webp (720x480) and data/photos.json.
 * Resumable: listings already in data/photos.json are skipped.
 *   LIMIT=40   only try this many listings (trial runs)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'src/assets/img/shops');
const MAP_FILE = join(ROOT, 'data/photos.json');
const REPORT_FILE = join(ROOT, 'data/photos-report.json');
const LIMIT = Number(process.env.LIMIT || 0);
const CONCURRENCY = 8;
const W = 720, H = 480;
const UA = 'Mozilla/5.0 (compatible; ChocolateNearYouBot/1.0; +https://www.chocolatenearyou.com/about/)';

mkdirSync(OUT_DIR, { recursive: true });
const data = JSON.parse(readFileSync(join(ROOT, 'data/listings.json'), 'utf8'));
const listings = data.listings.filter((l) => !l.sample && l.placeId);
const photos = existsSync(MAP_FILE) ? JSON.parse(readFileSync(MAP_FILE, 'utf8')) : {};
const report = { started: new Date().toISOString(), tried: 0, website: 0, logo: 0, none: 0, noWebsite: 0, errors: {} };
const bump = (k) => { report.errors[k] = (report.errors[k] || 0) + 1; };

// Pages that are not the shop's own site, or that do not serve a usable image.
const SKIP_SITE_HOSTS = /(^|\.)(facebook\.com|instagram\.com|yelp\.com|google\.[a-z.]+|goo\.gl|linktr\.ee|doordash\.com|ubereats\.com|grubhub\.com|tiktok\.com|twitter\.com|x\.com|walmart\.com|target\.com|amazon\.com|tripadvisor\.com|mapquest\.com|business\.site)$/i;

async function fetchHead(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  if (!/html|xml/i.test(res.headers.get('content-type') || '')) throw new Error('not html');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let html = '', bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length; html += dec.decode(value, { stream: true });
    if (bytes > 1_500_000 || /<\/head>/i.test(html)) { try { await reader.cancel(); } catch {} break; }
  }
  return { html, url: res.url };
}

async function fetchImage(url, referer) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,*/*;q=0.8', ...(referer ? { referer } : {}) }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 800) throw new Error('too small');
  const meta = await sharp(buf, { animated: false }).metadata();
  return { buf, meta };
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"').trim();
function metaContent(html, names) {
  for (const name of names) {
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, 'i');
    const b = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, 'i');
    const m = html.match(a) || html.match(b);
    if (m) return decode(m[1]);
  }
  return null;
}
const abs = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

async function siteImages(l) {
  let host;
  try { host = new URL(l.website).hostname; } catch { bump('bad website url'); return null; }
  if (SKIP_SITE_HOSTS.test(host)) { bump('website is a social or marketplace page'); return null; }
  let page;
  try { page = await fetchHead(l.website); } catch (e) { bump(`site ${e.status || e.name || e.message}`); return null; }
  const { html, url: base } = page;
  // An expired domain now showing a gambling or parked page is not the shop.
  const head = `${html.match(/<title[^>]*>([^<]*)/i)?.[1] || ''} ${metaContent(html, ['og:title', 'og:description', 'description']) || ''}`;
  if (/\b(slot|slots|judi|togel|gacor|bola|casino|poker|sbobet|situs|toto|jackpot|betting|domain is for sale|buy this domain|parked free)\b/i.test(head)) { bump('site is not the shop any more'); return null; }
  const share = metaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']);
  const logos = [...html.matchAll(/"logo"\s*:\s*(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"/gi)].map((m) => m[1]);
  for (const m of html.matchAll(/<link[^>]+>/gi)) {
    const tag = m[0];
    if (!/rel=["'][^"']*\b(apple-touch-icon|icon)\b[^"']*["']/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
    const size = Number(tag.match(/sizes=["'](\d+)x\d+["']/i)?.[1] || 0);
    if (href && (/apple-touch-icon/i.test(tag) || size >= 120 || /\.svg(\?|$)/i.test(href))) logos.push(href);
  }
  const imgLogo = html.match(/<img[^>]+(?:class|id|alt|src)=["'][^"']*logo[^"']*["'][^>]*>/i)?.[0]?.match(/\ssrc=["']([^"']+)["']/i)?.[1];
  if (imgLogo) logos.push(imgLogo);
  return {
    base,
    share: share ? abs(share, base) : null,
    logos: [...new Set(logos.map((u) => abs(decode(u), base)).filter(Boolean))],
  };
}

// Share images are often banners with text or a logo in them, so the whole
// image is kept (no cropping) over a blurred, darkened copy of itself.
const outFile = (l) => join(OUT_DIR, `${l.placeId}.webp`);
// A near-blank result (white "no image" placeholder, invisible logo) is dropped.
async function isFlat(file) {
  const { channels } = await sharp(file).stats();
  return Math.max(...channels.slice(0, 3).map((c) => c.stdev)) < 9;
}
async function savePhoto(l, buf) {
  const src = await sharp(buf).rotate().png().toBuffer();
  const meta = await sharp(src).metadata();
  const fits = Math.abs(meta.width / meta.height - W / H) < 0.08;
  if (fits) { await sharp(src).resize(W, H, { fit: 'cover' }).webp({ quality: 68 }).toFile(join(OUT_DIR, `${l.placeId}.webp`)); return; }
  const bg = await sharp(src).resize(W, H, { fit: 'cover' }).blur(24).modulate({ brightness: 0.8 }).png().toBuffer();
  const fg = await sharp(src).resize(W, H, { fit: 'inside' }).png().toBuffer();
  await sharp(bg).composite([{ input: fg, gravity: 'center' }]).webp({ quality: 68 }).toFile(join(OUT_DIR, `${l.placeId}.webp`));
}
// Logos go on a cream card, or a chocolate one when the logo is light.
async function saveLogo(l, buf) {
  const logo = await sharp(buf, { density: 300 }).resize(420, 240, { fit: 'inside' }).png().toBuffer();
  const card = (bg) => sharp({ create: { width: W, height: H, channels: 4, background: bg } })
    .composite([{ input: logo, gravity: 'center' }]).flatten({ background: bg });
  await card('#f7efe6').webp({ quality: 80 }).toFile(outFile(l));
  if (await isFlat(outFile(l))) await card('#3b2418').webp({ quality: 80 }).toFile(outFile(l));
}
const looksLikePhoto = (m) => m.format !== 'svg' && m.width >= 400 && m.height >= 200 && m.width / m.height < 3.2;

// When a shop's own page (often a chain's store-locator page) gives nothing,
// try its brand's home page: the site root, then the main domain's root.
const rootCache = new Map();
function rootsOf(website) {
  try {
    const u = new URL(website);
    const labels = u.hostname.replace(/^www\./, '').split('.');
    const roots = [`${u.protocol}//${u.hostname}/`];
    if (labels.length > 2 && !/^(co|com|org|net)$/.test(labels.at(-2))) roots.push(`https://www.${labels.slice(-2).join('.')}/`);
    return roots.filter((r) => r.replace(/\/$/, '') !== website.replace(/\/$/, ''));
  } catch { return []; }
}
async function tryImages(l, s) {
  const logoQueue = [...s.logos];
  if (s.share) {
    try {
      const { buf, meta } = await fetchImage(s.share, s.base);
      if (looksLikePhoto(meta)) { await savePhoto(l, buf); if (await isFlat(outFile(l))) throw new Error('blank'); return { kind: 'photo', source: 'website', from: new URL(s.share).hostname }; }
      logoQueue.unshift(s.share);
    } catch (e) { bump(`share image ${e.message}`); }
  }
  for (const u of logoQueue.slice(0, 4)) {
    try {
      const { buf, meta } = await fetchImage(u, s.base);
      if (meta.format === 'svg' || (meta.width >= 96 && meta.height >= 48)) { await saveLogo(l, buf); if (await isFlat(outFile(l))) throw new Error('blank'); return { kind: 'logo', source: 'logo', from: new URL(u).hostname }; }
    } catch (e) { bump(`logo image ${e.message}`); }
  }
  return null;
}
async function one(l) {
  report.tried++;
  if (!l.website) { report.noWebsite++; return null; }
  const s = await siteImages(l);
  const own = s && await tryImages(l, s);
  if (own) return own;
  for (const root of rootsOf(l.website)) {
    if (!rootCache.has(root)) rootCache.set(root, siteImages({ ...l, website: root }));
    const rs = await rootCache.get(root);
    const r = rs && await tryImages(l, rs);
    if (r) return { ...r, viaHome: true };
  }
  return null;
}
async function oldOne(l) {
  const s = null;
  if (!s) return null;
  const logoQueue = [...s.logos];
  // Seasonal sale banners go stale, so those sites get their logo instead.
  if (s.share && /(promo|sale|discount|offer|coupon|valentine|christmas|holiday|black-?friday|cyber|banner|hero-?slide|percent|%25)/i.test(s.share)) { bump('share image is a promo banner'); s.share = null; }
  if (s.share) {
    try {
      const { buf, meta } = await fetchImage(s.share, s.base);
      if (looksLikePhoto(meta)) { await savePhoto(l, buf); if (await isFlat(outFile(l))) throw new Error('blank'); return { kind: 'photo', source: 'website', from: new URL(s.share).hostname }; }
      logoQueue.unshift(s.share);
    } catch (e) { bump(`share image ${e.message}`); }
  }
  for (const u of logoQueue.slice(0, 4)) {
    try {
      const { buf, meta } = await fetchImage(u, s.base);
      if (meta.format === 'svg' || (meta.width >= 96 && meta.height >= 48)) { await saveLogo(l, buf); if (await isFlat(outFile(l))) throw new Error('blank'); return { kind: 'logo', source: 'logo', from: new URL(u).hostname }; }
    } catch (e) { bump(`logo image ${e.message}`); }
  }
  return null;
}

let todo = listings.filter((l) => !photos[l.placeId] || !existsSync(join(OUT_DIR, `${l.placeId}.webp`)));
if (LIMIT) todo = todo.slice(0, LIMIT);
console.log(`${listings.length} listings, ${todo.length} to try`);

const save = () => {
  writeFileSync(MAP_FILE, JSON.stringify(Object.fromEntries(Object.entries(photos).sort())) + '\n');
  writeFileSync(REPORT_FILE, JSON.stringify({ ...report, finished: new Date().toISOString(), stored: Object.keys(photos).length }, null, 2) + '\n');
};

let next = 0, done = 0;
async function worker() {
  while (next < todo.length) {
    const l = todo[next++];
    let r = null;
    try { r = await one(l); } catch (e) { bump(`unexpected ${e.message}`); }
    if (r) { photos[l.placeId] = { ...r, file: `/assets/img/shops/${l.placeId}.webp`, at: new Date().toISOString().slice(0, 10) }; report[r.source]++; }
    else report.none++;
    if (++done % 100 === 0) { save(); console.log(`${done}/${todo.length}  website ${report.website}  logo ${report.logo}  none ${report.none}`); }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
for (const l of todo) if (!photos[l.placeId] && existsSync(outFile(l))) rmSync(outFile(l));

// Chain locations: a shop whose own page gave nothing can use the image from
// another location on the same website (the same brand's own image).
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
const byHost = new Map();
for (const l of listings) if (photos[l.placeId] && hostOf(l.website)) byHost.set(hostOf(l.website), photos[l.placeId]);
report.sibling = 0;
for (const l of listings) {
  if (photos[l.placeId] || !l.website || SKIP_SITE_HOSTS.test(hostOf(l.website) || '')) continue;
  const sib = byHost.get(hostOf(l.website));
  if (!sib) continue;
  copyFileSync(join(ROOT, 'src', sib.file), outFile(l));
  photos[l.placeId] = { ...sib, file: `/assets/img/shops/${l.placeId}.webp`, sameAs: sib.file };
  report.sibling++;
}
save();
console.log(JSON.stringify(report, null, 2));
