import type { OwnTracker } from './types';

/** The person's own trackers of the open profile. Kept outside React, because lists, charts, search and reports all name them. */
let list: OwnTracker[] = [];
export const setOwn = (v: OwnTracker[] | undefined): void => { list = v ?? []; };
export const ownTrackers = (): OwnTracker[] => list;
