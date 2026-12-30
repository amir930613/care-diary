export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'application/octet-stream'};base64,${toBase64(bytes)}`;
}
export function dataUrlToBlob(url: string): Blob {
  const m = /^data:(image\/(?:jpeg|png|webp|heic|heif|gif));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  if (!m?.[1] || !m[2]) throw new Error('Фотография в файле повреждена или имеет неизвестный формат.');
  return new Blob([fromBase64(m[2])], { type: m[1] });
}
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Downscale a camera photo so storage and backups stay reasonable. */
export async function prepareImage(file: File, max = 1600): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Выберите файл с изображением.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    if (!g) throw new Error();
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error())), 'image/jpeg', 0.86));
  } catch {
    throw new Error('Не удалось прочитать изображение. Попробуйте JPEG или PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** On iOS the share sheet is the dependable way to save a file from an installed app. Returns false when the person cancelled. */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  if (__NATIVE__) return (await import('./native')).saveToPhone(blob, name);
  const file = new File([blob], name, { type: blob.type });
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return false; }
  }
  download(blob, name);
  return true;
}
