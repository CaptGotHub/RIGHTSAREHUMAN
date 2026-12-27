// Browser smoke test: static .org page + Worker on one local origin, driven by Playwright.
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = dirname(fileURLToPath(import.meta.url)); const root = join(here, '..'); const site = join(root, '..');
const work = mkdtempSync(join(tmpdir(), 'cfh-'));
cpSync(join(root, 'src'), work, { recursive: true });
// Node cannot import .html; emulate wrangler's Text module rule.
const idx = join(work, 'index.js');
writeFileSync(join(work, 'legacy-onlyuno-page.mjs'), 'export default ' + JSON.stringify(readFileSync(join(work, 'legacy-onlyuno-page.html'), 'utf8')) + ';');
writeFileSync(idx, readFileSync(idx, 'utf8').replace("'./legacy-onlyuno-page.html'", "'./legacy-onlyuno-page.mjs'"));
const worker = (await import(pathToFileURL(join(work, 'index.js')).href)).default;
const sql = new DatabaseSync(':memory:');
for (const name of ['0001_initial.sql', '0002_backup.sql', '0002_rfh_positions.sql', '0003_reminders.sql']) sql.exec(readFileSync(join(root, 'migrations', name), 'utf8'));
class S { constructor(q, a = []) { this.q = q; this.a = a; } bind(...a) { return new S(this.q, a); } async first() { return sql.prepare(this.q).get(...this.a) ?? null; } async all() { return { results: sql.prepare(this.q).all(...this.a) }; } async run() { const r = sql.prepare(this.q).run(...this.a); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; } }
const sent = [];
const env = { DB: { prepare: q => new S(q), batch: async s => Promise.all(s.map(x => x.all())) }, EMAIL: { send: async m => sent.push(m) }, FROM_EMAIL: 'proclamation@onlyuno.xyz', NOTIFY_TO: 'owner@example.test', ADMIN_KEY: 'k' };
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (/^\/(api|verify|certificate|unsubscribe)/.test(u.pathname)) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const h = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (k !== 'host') h.set(k, v);
    if (h.get('origin')) h.set('origin', 'https://rightsforhumansnotrobots.org');
    h.set('cf-connecting-ip', '127.0.0.1');
    const waits = [];
    const r = await worker.fetch(new Request('https://rightsforhumansnotrobots.org' + req.url, { method: req.method, headers: h, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: 'manual' }), env, { waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  const f = join(site, u.pathname === '/' ? 'index.html' : u.pathname === '/voices' ? 'voices.html' : u.pathname.slice(1));
  if (!existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('https://challenges.cloudflare.com/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  let releaseComments;
  const commentsGate = new Promise(resolve => { releaseComments = resolve; });
  await page.route('**/api/comments', async route => {
    await commentsGate;
    await route.fulfill({ json: { comments: [{ name: 'Public Test', position: 'For', comment: 'A public view.' }] } });
  });
  let newsRequests = 0;
  await page.route('**/api/news*', route => {
    newsRequests++;
    return route.fulfill({ json: { items: [{ title: 'Test copyright headline', link: 'https://example.test/headline', source: 'Test source', date: '2026-12-25' }] } });
  });
  await page.goto(base + '/');
  assert.equal(await page.locator('#confirmed-extras, #wire-heading, #support-heading, #allies-heading').count(), 0);
  await page.locator('label.choice:has(input[value="for"])').click();
  await page.fill('#name', 'Grace Hopper'); await page.fill('#email', 'grace@example.test');
  await page.click('#signBtn');
  await page.waitForSelector('#success.show', { timeout: 5000 });
  assert.match(await page.textContent('#success'), /ONE MORE CLICK TO CONFIRM/);
  assert.equal(await page.locator('#success button, #success a').count(), 0);
  assert.equal(await page.locator('#wire-heading, #support-heading, #allies-heading').count(), 0);
  assert.equal(newsRequests, 0, 'no news calls on landing or pending screens');
  releaseComments();
  await page.waitForFunction(() => document.getElementById('voices-list').children.length > 0);
  assert.equal(await page.isVisible('#voices'), false, 'late comments must not distract pending signer');
  assert.equal(sql.prepare('SELECT verified FROM signatures').get().verified, 0);
  await page.screenshot({ path: '/tmp/rfh-pending.png' });
  const link = sent[0].text.match(/https:\/\/rightsforhumansnotrobots\.org(\/verify\?t=[a-f0-9]{48})/)[1];
  await page.goto(base + link);
  await page.waitForSelector('#confirmed-extras .headlines li', { timeout: 5000 });
  assert.match(await page.textContent('.banner'), /Confirmed/);
  assert.equal(sql.prepare('SELECT verified FROM signatures').get().verified, 1);
  for (const id of ['wire-heading', 'support-heading', 'allies-heading']) assert.equal(await page.isVisible('#' + id), true);
  assert.match(await page.textContent('#confirmed-extras .headlines'), /Test copyright headline/);
  assert.equal(await page.locator('#confirmed-extras .ally').count(), 6);
  assert.ok(newsRequests > 0);
  await page.screenshot({ path: '/tmp/rfh-confirmed.png', fullPage: true });
  await page.fill('#op', 'People make art; machines make copies.');
  await page.check('#pub');
  await page.click('#saveOp');
  await page.waitForSelector('#opfb a');
  await page.locator('#voice').screenshot({ path: '/tmp/rfh-share.png' });
  await page.unroute('**/api/comments');
  await page.click('#opfb a');
  await page.waitForSelector('#voices-list .voice');
  assert.equal(new URL(page.url()).pathname, '/voices');
  assert.equal(await page.textContent('#voices-list .voice p'), 'People make art; machines make copies.');
  assert.equal(await page.textContent('#voices-list .voice footer'), 'Grace Hopper · For');
  assert.equal(await page.isVisible('#voices-status'), false);
  await page.screenshot({ path: '/tmp/rfh-voices.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 1100, height: 1400 });
  sql.exec('UPDATE signatures SET publish_opinion = 0');
  await page.reload();
  await page.waitForFunction(() => /No public comments yet/.test(document.getElementById('voices-status').textContent));
  await page.goBack(); await page.waitForSelector('#confirmed-extras .headlines li');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.isVisible('#confirmed-extras'), false, 'printing excludes unrelated material');
  await page.emulateMedia({ media: 'screen' });
  await page.goto(base + '/certificate?c=' + 'f'.repeat(48));
  assert.equal(await page.locator('#confirmed-extras').count(), 0);
  await page.goto(base + '/');
  await page.locator('label.choice:has(input[value="for"])').click();
  await page.fill('#name', 'Grace Hopper'); await page.fill('#email', 'grace@example.test');
  await page.click('#signBtn');
  await page.waitForSelector('#success.show', { timeout: 5000 });
  assert.match(await page.textContent('#success'), /ALREADY CONFIRMED/);
  assert.equal(await page.locator('#wire-heading').count(), 0);
  assert.deepEqual(errors, []);
  console.log('Browser smoke test passed: pending, verified certificate, headlines, Voices page, mobile, print, invalid link, resubmission.');
} finally {
  await browser.close();
  server.close();
}
