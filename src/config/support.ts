/**
 * Where a request goes. Fill in what should be shown; an empty value hides the button everywhere.
 * telegram: user name without @. whatsapp: digits of the number with the country code. email: address of the support, never a private one.
 */
export const SUPPORT: { telegram: string; whatsapp: string; email: string; /** Shown only when it is really kept, for example «в течение дня». */ replyTime: string } = {
  telegram: '',
  whatsapp: '',
  email: '',
  replyTime: '',
};
export interface Channel { id: 'telegram' | 'whatsapp' | 'email'; label: string; to: string; url: (text: string, topic: string) => string }
export function channels(s = SUPPORT): Channel[] {
  const list: Channel[] = [];
  if (s.telegram) list.push({ id: 'telegram', label: 'Telegram', to: `@${s.telegram}`, url: (t) => `https://t.me/${encodeURIComponent(s.telegram)}?text=${encodeURIComponent(t)}` });
  if (s.whatsapp) list.push({ id: 'whatsapp', label: 'WhatsApp', to: `+${s.whatsapp}`, url: (t) => `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(t)}` });
  if (s.email) list.push({ id: 'email', label: 'Почта', to: s.email, url: (t, topic) => `mailto:${s.email}?subject=${encodeURIComponent(`Дневник ухода: ${topic}`)}&body=${encodeURIComponent(t)}` });
  return list;
}
