import type { Worker as Ocr } from 'tesseract.js';
import { docxText, docxXml } from './docx';

/** What was read from a photo or a file. `weak` holds lines whose digits the reading was not sure of. */
export interface Read { text: string; weak: string[]; photo: boolean }
export type Step = (share: number) => void;
export class SheetError extends Error {}

const DIR = new URL(`${import.meta.env.BASE_URL}ocr/`, document.baseURI).href;
const MAX = 30 * 1024 * 1024, PAGES = 4;
/** Below this the reading of a digit is not trusted. */
const SURE = 78;

let engine: Promise<Ocr> | undefined, onStep: Step | undefined;
async function ocr(): Promise<Ocr> {
  if (!__READER__) throw new SheetError('Здесь можно только вставить текст.');
  engine ??= import('tesseract.js').then(({ createWorker }) => createWorker(['rus', 'eng'], 1, {
    workerPath: `${DIR}worker.js`, corePath: `${DIR}core.js`, langPath: DIR.slice(0, -1), gzip: false, cacheMethod: 'none', workerBlobURL: false,
    logger: (m) => { if (m.status === 'recognizing text') onStep?.(m.progress); }, errorHandler: () => undefined,
  })).catch((e: unknown) => { engine = undefined; throw e; });
  return engine;
}
/** The engine takes over a hundred megabytes, so it leaves with the screen. */
export function closeReader(): void { const e = engine; engine = undefined; void e?.then((w) => w.terminate()).catch(() => undefined); }

/** Grey and evenly lit: a sheet photographed in a room is half in shadow. */
function clean(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const k = Math.min(2, 2400 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new SheetError('Телефону не хватило памяти. Попробуйте снимок поменьше.');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
  const s = 32, bw = Math.max(1, Math.ceil(c.width / s)), bh = Math.max(1, Math.ceil(c.height / s));
  const small = document.createElement('canvas'); small.width = bw; small.height = bh;
  const img = x.getImageData(0, 0, c.width, c.height), d = img.data, light = new Uint8Array(bw * bh);
  for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) {
    const o = (y * c.width + i) * 4, g = (d[o]! * 77 + d[o + 1]! * 150 + d[o + 2]! * 29) >> 8, b = ((y / s) | 0) * bw + ((i / s) | 0);
    d[o] = g; if (g > light[b]!) light[b] = g;
  }
  for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) {
    // The paper around a point, taken smoothly between the squares.
    const fx = Math.min(bw - 1, Math.max(0, i / s - 0.5)), fy = Math.min(bh - 1, Math.max(0, y / s - 0.5)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
    const paper = (light[y0 * bw + x0]! * (1 - ax) + light[y0 * bw + x1]! * ax) * (1 - ay) + (light[y1 * bw + x0]! * (1 - ax) + light[y1 * bw + x1]! * ax) * ay;
    const o = (y * c.width + i) * 4, v = Math.min(255, (d[o]! / Math.max(60, paper)) * 262);
    d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

async function recognize(c: HTMLCanvasElement): Promise<Read> {
  const { data } = await (await ocr()).recognize(c, { rotateAuto: true }, { text: true, blocks: true });
  const text: string[] = [], weak: string[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    // «ч. л.» is often read as «4. л.»; after a number it can be nothing else.
    const line = l.text.trim().replace(/(\d|[½¼¾])(\s+)4(\.\s?|\s)л(?![а-яё])/gu, '$1$2ч$3л');
    if (!line || l.confidence < 25) continue;
    text.push(line);
    if (l.words.some((w) => /\d|[½¼¾]/.test(w.text) && w.confidence < SURE)) weak.push(line);
  }
  return { text: text.join('\n'), weak, photo: true };
}
async function fromImage(f: Blob, step: Step): Promise<Read> {
  let b: ImageBitmap;
  try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw new SheetError('Этот снимок не открывается. Сохраните его как JPG или сделайте снимок экрана.'); }
  onStep = step;
  try { return await recognize(clean(b, b.width, b.height)); } finally { b.close(); onStep = undefined; }
}

async function fromPdf(f: Blob, step: Step): Promise<Read> {
  if (!__READER__) throw new SheetError('Здесь можно только вставить текст.');
  const lib = await import('./sheet-pdf');
  lib.GlobalWorkerOptions.workerSrc = `${DIR}pdf.worker.js`;
  const task = lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), disableFontFace: true, useSystemFonts: false });
  let doc;
  try { doc = await task.promise; } catch (e) { throw new SheetError((e as Error).name === 'PasswordException' ? 'Файл закрыт паролем. Сохраните его без пароля.' : 'Этот PDF не открывается.'); }
  try {
    const out: string[] = [], weak: string[] = [], pages = Math.min(doc.numPages, PAGES * 3);
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      const items = (await page.getTextContent()).items.flatMap((i) => ('str' in i && i.str.trim() ? [{ s: i.str, x: i.transform[4] as number, y: i.transform[5] as number, w: i.width, h: Math.abs(i.transform[3] as number) || i.height || 10 }] : []));
      const rows: (typeof items)[] = [];
      for (const i of items.sort((a, b) => b.y - a.y || a.x - b.x)) { const r = rows.at(-1); if (r && Math.abs(r[0]!.y - i.y) < Math.max(2, r[0]!.h * 0.45)) r.push(i); else rows.push([i]); }
      for (const r of rows) out.push(r.sort((a, b) => a.x - b.x).reduce((t, i, k) => { const p = r[k - 1]; const gap = p ? i.x - p.x - p.w : 0; return t + (p ? (gap > i.h * 1.6 ? '\t' : gap > i.h * 0.12 ? ' ' : '') : '') + i.s; }, ''));
      step(n / pages);
    }
    if (out.join('').replace(/\s/g, '').length >= 15) return { text: out.join('\n'), weak, photo: false };
    // A scan: pages are pictures, so they are read like a photo.
    const parts: Read[] = [], scans = Math.min(doc.numPages, PAGES);
    for (let n = 1; n <= scans; n++) {
      const page = await doc.getPage(n), v = page.getViewport({ scale: Math.min(3, 2200 / page.getViewport({ scale: 1 }).height) }), c = document.createElement('canvas');
      c.width = v.width; c.height = v.height;
      await page.render({ canvas: c, viewport: v }).promise;
      onStep = (s) => step((n - 1 + s) / scans);
      parts.push(await recognize(clean(c, c.width, c.height)));
    }
    return { text: parts.map((p) => p.text).join('\n'), weak: parts.flatMap((p) => p.weak), photo: true };
  } finally { onStep = undefined; void task.destroy(); }
}

async function fromText(f: Blob): Promise<Read> {
  const buf = await f.arrayBuffer();
  let text: string;
  // Old Windows programs still save Russian text in their own code page.
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1251').decode(buf); }
  return { text: text.replace(/^\ufeff/, ''), weak: [], photo: false };
}

export async function readSheetFile(f: File, step: Step): Promise<Read> {
  if (f.size > MAX) throw new SheetError('Файл больше 30 МБ. Возьмите файл поменьше.');
  const name = f.name.toLowerCase();
  const head = new Uint8Array(await f.slice(0, 5).arrayBuffer()), magic = String.fromCharCode(...head);
  try {
    if (magic === '%PDF-') return await fromPdf(f, step);
    if (magic.startsWith('PK')) { const xml = await docxXml(await f.arrayBuffer()); if (!xml) throw new SheetError('Это не документ Word. Подойдут фото, PDF, DOCX или текст.'); return { text: docxText(xml), weak: [], photo: false }; }
    if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/.test(name)) return await fromImage(f, step);
    if (/^text\/plain/.test(f.type) || /\.txt$/.test(name)) return await fromText(f);
  } catch (e) {
    if (e instanceof SheetError) throw e;
    throw new SheetError(navigator.onLine ? 'Не получилось прочитать лист. Попробуйте другой снимок или вставьте текст.' : 'Для первого чтения нужен интернет: телефон один раз загрузит словарь. Или вставьте текст.');
  }
  throw new SheetError('Такой файл дневник не читает. Подойдут фото, PDF, DOCX или текст.');
}
