// Local page for labelling saved posts: what SHOULD happen to each one.
// Usage: npm run label   → open http://127.0.0.1:4477
import { createServer } from 'node:http';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const POSTS = `${ROOT}.data/posts.jsonl`;
const LABELS = `${ROOT}.data/labels.jsonl`;
const PORT = 4477;

const readJsonl = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(readFileSync(new URL('./label.html', import.meta.url)));
  }
  if (req.method === 'GET' && req.url === '/api/data') {
    const labels = {};
    for (const l of readJsonl(LABELS)) labels[l.id] = l; // last one wins
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ posts: readJsonl(POSTS), labels }));
  }
  if (req.method === 'POST' && req.url === '/api/label') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { id, target, label } = JSON.parse(body);
      if (!id || !['show', 'dim', 'hide'].includes(target)) { res.writeHead(400); return res.end(); }
      appendFileSync(LABELS, JSON.stringify({ id, target, label: label ?? null, at: new Date().toISOString() }) + '\n');
      res.writeHead(204); res.end();
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(PORT, '127.0.0.1', () => console.log(`Label posts at http://127.0.0.1:${PORT}`));
