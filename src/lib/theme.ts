export type Theme = 'system' | 'light' | 'dark';
export function applyTheme(t: Theme): void {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  if (__NATIVE__) void import('./native').then((m) => m.paintBars(dark));
}
