import assert from 'node:assert/strict';
import { parseFeed } from '../src/index.js';
const rss = `<rss><channel><item><title><![CDATA[Court affirms human authorship &amp; more]]></title><link>https://example.com/a</link><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Copyright Office report - Reuters</title><link>https://news.google.com/x</link><source url="https://reuters.com">Reuters</source><pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>No link item</title></item></channel></rss>`;
const items = parseFeed(rss);
assert.equal(items.length, 2);
assert.equal(items[0].title, 'Court affirms human authorship & more');
assert.equal(items[1].title, 'Copyright Office report'); assert.equal(items[1].source, 'Reuters');
const atom = `<feed><entry><title>Atom post</title><link href="https://example.com/b"/><updated>2026-12-24T01:00:00Z</updated></entry></feed>`;
const a = parseFeed(atom); assert.equal(a[0].link, 'https://example.com/b'); assert.ok(a[0].date.startsWith('2026-12-24'));
const bing = `<rss><channel><item><title>AI ruling</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&aid=&tid=x&url=https%3a%2f%2fexample.org%2fstory&c=1</link><News:Source>Example Times</News:Source><pubDate>Thu, 24 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
const bi = parseFeed(bing); assert.equal(bi[0].link, 'https://example.org/story'); assert.equal(bi[0].source, 'Example Times');
console.log('parser ok');
