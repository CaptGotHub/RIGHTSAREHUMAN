// Front-end regression test with mocked DOM and signing API; no live signups.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const source = readFileSync(new URL('../../script.js', import.meta.url), 'utf8');
for (const id of ['wire-heading', 'support-heading', 'allies-heading', 'after-sign', 'copyLink', 'shareBtn', 'voices']) {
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
  const document = {
    getElementById: node, head: make(), createElement: make,
    querySelector: selector => selector.includes('stance') ? { value: 'for' } : null
  };
  const context = vm.createContext({
    document, window: {}, FormData: class { entries() { return Object.entries({ name: 'Test Person', email: 'test@example.test' }); } },
    fetch: async (url, options) => {
      requests.push(url);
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
  assert.ok(!requests.some(url => url.includes('/api/news')), 'no news requests before confirmation');
  if (status === 'already_verified') {
    assert.match(node('success-stamp').textContent, /ALREADY CONFIRMED/);
    assert.match(node('confirmation-instruction').textContent, /Your response already counts/);
  }
  assert.ok(!requests.includes('/api/comments'), 'comments live on the Voices page only');
}

await scenario('pending');
await scenario('already_verified');
console.log('Front-end regression tests passed (pending, comments kept off the signing page, already verified, no news requests).');
