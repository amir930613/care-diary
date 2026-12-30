// Fails the build when private data could end up in the published files.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const dir = process.argv[2] ?? 'dist';
const files = walk(dir);
// Texts are taken from the private files themselves, so this script stays safe to publish.
const FORBIDDEN = ['data:image/jpeg'];
const forbid = (s) => { if (typeof s === 'string' && s.trim().length >= 12) FORBIDDEN.push(s.trim(), JSON.stringify(s.trim()).slice(1, -1)); };
if (existsSync('private')) for (const f of readdirSync('private').filter((n) => n.endsWith('.json'))) {
  const j = JSON.parse(readFileSync(join('private', f), 'utf8'));
  // A few common words can also stand in the printed brochure, which is public.
  const printed = JSON.stringify((j.products ?? []).map((p) => p.brochure ?? null));
  const add = (s) => { if (typeof s === 'string' && !printed.includes(s.trim())) forbid(s); };
  for (const s of j.sources ?? []) { add(s.transcription); add(s.transcriptionNote); s.clarify?.forEach(add); }
  for (const p of j.products ?? []) add(p.notes);
  for (const p of j.photos ?? []) if (typeof p.data === 'string') FORBIDDEN.push(p.data.slice(30, 110));
}
// Package pictures of the built-in catalogue are the only photographs allowed in the build.
const PICTURES = new Set(readdirSync('src/assets/products').map((f) => f.replace('.jpg', '')));
const isPicture = (f) => { const m = /assets\/(.+)-[\w-]{8}\.jpg$/.exec(f); return Boolean(m && PICTURES.has(m[1])); };
const problems = [];
for (const f of files) {
  if (!isPicture(f) && /private|regimen.*\.json|\.jpe?g$|\.heic$/i.test(f)) problems.push(`${f}: private or photographic file`);
  if (/\.(js|css|html|json|webmanifest|svg)$/.test(f)) { const t = readFileSync(f, 'utf8'); for (const w of FORBIDDEN) if (t.includes(w)) problems.push(`${f}: contains "${w}"`); }
}
for (const need of dir !== 'dist' ? ['index.html'] : ['index.html', 'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/maskable-512.png']) if (!files.includes(join(dir, need))) problems.push(`missing ${need}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Bundle check passed: ${files.length} files, no private data (${FORBIDDEN.length} private texts checked).`);
