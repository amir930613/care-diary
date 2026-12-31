import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

const at = createRequire(import.meta.url).resolve;
/**
 * Everything that reads a sheet on the phone itself. The names carry no «.gz»: Android would unpack such files while building.
 * They are not a part of the offline set of the site: 11 MB come once, when a photo is first read.
 */
const FILES: Record<string, string> = {
  'worker.js': at('tesseract.js/dist/worker.min.js'),
  'core.js': at('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  'rus.traineddata': at('@tesseract.js-data/rus/4.0.0_best_int/rus.traineddata.gz'),
  'eng.traineddata': at('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  'pdf.worker.js': at('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
};
export const ocrFiles = (): Plugin => ({
  name: 'ocr-files',
  configureServer(s) {
    s.middlewares.use((q, r, next) => {
      const f = FILES[/\/ocr\/([\w.]+)$/.exec((q.url ?? '').split('?')[0]!)?.[1] ?? ''];
      if (!f) return next();
      r.setHeader('content-type', f.endsWith('js') ? 'text/javascript' : 'application/octet-stream'); r.setHeader('content-length', statSync(f).size);
      createReadStream(f).pipe(r);
    });
  },
  generateBundle() { for (const [name, f] of Object.entries(FILES)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(f) }); },
});
