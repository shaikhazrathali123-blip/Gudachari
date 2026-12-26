/** Cases that are announced but not built. Working titles: change them freely, and remove each one when its mission is added. */
export const UPCOMING = [
  { id: 'tram', title: 'The Last Tram', teaser: 'Tram 14 pulls into the depot on time. There is no driver, and every seat is wet.' },
  { id: 'letter', title: 'Postmarked Tomorrow', teaser: 'A letter describes a murder, down to the minute. It has not happened yet.' },
  { id: 'bell', title: 'Thirteen Bells', teaser: 'The church strikes thirteen at midnight. The only person with a key died that morning.' },
  { id: 'hotel', title: 'Room for One', teaser: 'The same guest checks in twice in one night. Nobody checks out.' },
] as const;

export type UpcomingId = (typeof UPCOMING)[number]['id'];
