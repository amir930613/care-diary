/** Hands a text over to an app the person picks. Nothing is sent without that choice. */
export async function shareText(text: string, title: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (__NATIVE__) return (await (await import('./native')).shareText(text, title)) ? 'shared' : 'cancelled';
  if (navigator.share) {
    try { await navigator.share({ text, title }); return 'shared'; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'; }
  }
  await copyText(text);
  return 'copied';
}
export async function copyText(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); }
  catch { throw new Error('Не удалось скопировать. Выделите текст и скопируйте его сами.'); }
}
