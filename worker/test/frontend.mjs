// Front-end regression test with mocked DOM and signing API; no live signups.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const source = readFileSync(new URL('../../script.js', import.meta.url), 'utf8');
for (const id of ['wire-heading', 'support-heading', 'allies-heading', 'after-sign', 'copyLink', 'shareBtn']) {
  assert.ok(!html.includes('id="' + id + '"'), 'landing page contains ' + id);
}
assert.ok(!html.includes('src="./news.js'), 'landing should not request the news script');

async function scenario(status) {
  const handlers = new Map(), nodes = new Map(), requests = [];
  const make = () => ({
    hidden: false, textContent: '', value: '', checked: false, disabled: false,
    style: {}, children: [], classList: { added: [], add(name) { this.added.push(name); } },
    addEventListener(name, fn) { handlers.set(name, fn); },
    setAttribute() {}, removeAttribute() {}, scrollIntoView() {}, focus() {},
    append(...items) { this.children.push(...items); }
  });
  const node = id => {
    if (!nodes.has(id)) {
      assert.ok(html.includes('id="' + id + '"'), 'missing DOM node: ' + id);
      nodes.set(id, make());
    }
    return nodes.get(id);
  };
  node('voices').hidden = true;
  const document = {
    getElementById: node, head: make(), createElement: make,
    querySelector: selector => selector.includes('stance') ? { value: 'for' } : null
  };
  let releaseComments;
  const comments = new Promise(resolve => { releaseComments = resolve; });
  const context = vm.createContext({
    document, window: {}, FormData: class { entries() { return Object.entries({ name: 'Test Person', email: 'test@example.test' }); } },
    fetch: async (url, options) => {
      requests.push(url);
      if (url === '/api/comments') return comments;
      if (url === '/api/count') return { ok: true, json: async () => ({ movement: 0, total_responses: 0 }) };
      assert.equal(url, '/api/sign');
      assert.equal(options.method, 'POST');
      return { ok: true, json: async () => ({ ok: true, status }) };
    }, console
  });
  vm.runInContext(source, context);
  await handlers.get('submit')({ preventDefault() {} });
  assert.equal(node('form-body').hidden, true);
  assert.ok(node('success').classList.added.includes('show'), 'pending screen is shown');
  assert.equal(node('voices').hidden, true);
  assert.ok(!requests.some(url => url.includes('/api/news')), 'no news requests before confirmation');
  if (status === 'already_verified') {
    assert.match(node('success-stamp').textContent, /ALREADY CONFIRMED/);
    assert.match(node('confirmation-instruction').textContent, /Your response already counts/);
  }
  releaseComments({ ok: true, json: async () => ({ comments: [{ name: 'Someone', position: 'For', comment: 'Public comment.' }] }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(node('voices-list').children.length, 1, 'late comments loaded');
  assert.equal(node('voices').hidden, true, 'late comments stay hidden after submission');
}

await scenario('pending');
await scenario('already_verified');
console.log('Front-end regression tests passed (pending, delayed public comments, already verified, no news requests).');
