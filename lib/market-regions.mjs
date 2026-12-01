// Regional reach is an explicit listing choice. Legacy listings stay campus-only.
export const GEORGIA_CAMPUSES = ['emory.edu', 'uga.edu', 'gatech.edu', 'scad.edu', 'gsu.edu', 'kennesaw.edu'];
export const GEORGIA_REGION = 'us-ga';
export function marketRegion(campusId) {
  return GEORGIA_CAMPUSES.includes(campusId) ? GEORGIA_REGION : null;
}
export function sameMarket(a, b) {
  return !!a && !!b && (a === b || (!!marketRegion(a) && marketRegion(a) === marketRegion(b)));
}
export function canViewListing(listing, campusId) {
  return !!listing && !!campusId && (listing.campusId === campusId || (
    !!marketRegion(campusId) && listing.marketRegion === marketRegion(campusId)
    && marketRegion(listing.campusId) === marketRegion(campusId)
    && ['active', 'reserved', 'sold'].includes(listing.status)
  ));
}
export function conversationCampus(conversation, uid) {
  const index = conversation.participants?.indexOf(uid) ?? -1;
  return index < 0 ? null : conversation.participantCampuses?.[index] ?? conversation.campusId;
}
