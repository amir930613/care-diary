/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
declare const __APP_VERSION__: string;
/** True only in the build that goes inside the Android and iPhone app. */
declare const __NATIVE__: boolean;
/** False in the one-file version for a computer: the reader of photos and PDF does not fit into it. */
declare const __READER__: boolean;
declare module 'pdfmake/build/pdfmake' {
  import type { TDocumentDefinitions } from 'pdfmake/interfaces';
  const pdfMake: {
    addVirtualFileSystem(vfs: Record<string, string>): void;
    addFonts(fonts: Record<string, { normal: string; bold: string; italics: string; bolditalics: string }>): void;
    createPdf(def: TDocumentDefinitions): { getBlob(): Promise<Blob> };
  };
  export default pdfMake;
}
