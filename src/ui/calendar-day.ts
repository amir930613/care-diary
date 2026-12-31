import type { DateKey } from '../lib/types';

/** The day opened in the calendar. It is kept while the person looks at a visit or a dose and comes back; the tab itself starts from today. */
export const calendarDay: { key?: DateKey } = {};
