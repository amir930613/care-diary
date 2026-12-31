/** A Word file is a zip with one XML inside; nothing else in it is needed. */
export async function docxXml(buf: ArrayBuffer): Promise<string | null> {
  const v = new DataView(buf), b = new Uint8Array(buf);
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  let at = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && at + 46 <= b.length && v.getUint32(at, true) === 0x02014b50; n--) {
    const size = v.getUint32(at + 20, true), nl = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    if (new TextDecoder().decode(b.subarray(at + 46, at + 46 + nl)) === 'word/document.xml') {
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), raw = b.slice(from, from + size);
      if (!v.getUint16(at + 10, true)) return new TextDecoder().decode(raw);
      const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), dec = new TextDecoder();
      let s = '';
      for (;;) { const { done, value } = await reader.read(); if (done) break; s += dec.decode(value, { stream: true }); if (s.length > 20_000_000) { void reader.cancel(); return null; } }
      return s;
    }
    at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return null;
}
/** Paragraphs become lines and a row of a table becomes one line. */
export function docxText(xml: string): string {
  const plain = (s: string) => s.replace(/<w:(?:del|instrText)\b[\s\S]*?<\/w:(?:del|instrText)>/g, '').replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g, '\u0001$1\u0002').replace(/<[^>]*>/g, '').replace(/[\u0001\u0002]/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))).replace(/&amp;/g, '&');
  return xml.replace(/>\s+</g, '><').replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (row) => `<w:p><w:t>${row.split(/<\/w:tc>/).slice(0, -1).map((c) => plain(c).trim().replace(/\n+/g, ' ').replace(/[<>&]/g, ' ')).join('\t')}</w:t></w:p>`).split(/(?<=<\/w:p>)/).map(plain).join('');
}
