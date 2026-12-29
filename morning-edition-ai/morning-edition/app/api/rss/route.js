import Parser from 'rss-parser';
import { lookup } from 'node:dns/promises';
import { requireUser, fail } from '../../../lib/server';

const PRIVATE = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::|f[cd]|fe80)/i;
async function safeFetch(url, hops = 0) {
  const u = new URL(url);
  const ips = await lookup(u.hostname, { all: true });
  if (!/^https?:$/.test(u.protocol) || ips.some(i => PRIVATE.test(i.address))) throw new Error('Blocked URL');
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
  if (r.status >= 300 && r.status < 400 && hops < 3) return safeFetch(new URL(r.headers.get('location'), u), hops + 1);
  if (!r.ok) throw new Error(`Feed returned ${r.status}`);
  return r.text();
}
export async function POST(req) {
  try {
    await requireUser(req);
    const { feeds, count } = await req.json();
    const results = await Promise.allSettled(feeds.slice(0, 8).map(async f => {
      const feed = await new Parser().parseString(await safeFetch(f.url));
      return feed.items.slice(0, Math.min(5, Math.max(3, count))).map(i => ({
        source: f.name, title: i.title, link: i.link, summary: (i.contentSnippet || '').slice(0, 400) }));
    }));
    return Response.json({
      stories: results.flatMap(r => r.value || []),
      failed: feeds.filter((_, i) => results[i]?.status === 'rejected').map(f => f.name) });
  } catch (e) { return fail(e); }
}
