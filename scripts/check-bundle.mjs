// Fails the build when private data could end up in the published files.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('dist');
// Texts are taken from the private files themselves, so this script stays safe to publish.
const FORBIDDEN = ['data:image/jpeg'];
const add = (s) => { if (typeof s === 'string' && s.trim().length >= 12) FORBIDDEN.push(s.trim(), JSON.stringify(s.trim()).slice(1, -1)); };
if (existsSync('private')) for (const f of readdirSync('private').filter((n) => n.endsWith('.json'))) {
  const j = JSON.parse(readFileSync(join('private', f), 'utf8'));
  for (const s of j.sources ?? []) { add(s.transcription); add(s.transcriptionNote); s.clarify?.forEach(add); }
  for (const p of j.products ?? []) { add(p.packagingText); add(p.seller?.purpose); add(p.seller?.ingredients); add(p.seller?.remark); add(p.brochure?.how); add(p.brochure?.note); p.brochure?.warnings?.forEach(add); p.brochure?.rows.forEach((r) => add(r.value)); const a = p.brochure?.adultPlan; add(a?.note); Object.values(a?.cautions ?? {}).forEach(add); a?.prep?.steps.forEach(add); a?.phases?.forEach((f) => add(f.dose)); }
}
const problems = [];
for (const f of files) {
  if (/private|regimen.*\.json|\.jpe?g$|\.heic$/i.test(f)) problems.push(`${f}: private or photographic file`);
  if (/\.(js|css|html|json|webmanifest|svg)$/.test(f)) { const t = readFileSync(f, 'utf8'); for (const w of FORBIDDEN) if (t.includes(w)) problems.push(`${f}: contains "${w}"`); }
}
for (const need of ['index.html', 'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/maskable-512.png']) if (!files.includes(join('dist', need))) problems.push(`missing ${need}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Bundle check passed: ${files.length} files, no private data (${FORBIDDEN.length} private texts checked).`);
