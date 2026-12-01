import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, updateDoc, collection, query, where, limit } from 'firebase/firestore';
import { operate } from '../lib/server/market.mjs';
import { authorizePhoto } from '../lib/server/uploads.mjs';
import { marketplaceFeed, recentListingsFeed, profileListingsFeed, savedListingsFeed, purchaseFeed, listingBuyersFeed } from '../lib/feed-queries.mjs';
import { GEORGIA_CAMPUSES } from '../lib/market-regions.mjs';
import { betaRules } from '../scripts/beta-rules.mjs';

if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw Error('Isolated local emulator required');
const app = initializeApp({ projectId: 'demo-quadmart' }, 'regional-market-tests'), db = getFirestore(app);
const person = (uid, campus) => ({ uid, email: `${uid}@${campus}`, email_verified: true });
const seller = person('emory-seller', 'emory.edu'), buyer = person('tech-buyer', 'gatech.edu');
const bulldog = person('uga-buyer', 'uga.edu'), outsider = person('tn-buyer', 'utk.edu');
const emoryMod = person('emory-mod', 'emory.edu'), techMod = person('tech-mod', 'gatech.edu');
const api = (actor, action, data = {}) => operate(db, actor, action, data);
const denied = status => error => error.status === status;
const input = (extra = {}) => ({ title: 'Regional test desk', description: 'Synthetic campus trade', price: 25, category: 'Product', condition: 'Good', imageIds: [], requestId: crypto.randomUUID(), ...extra });
const publish = async (extra = {}, actor = seller) => (await api(actor, 'listingCreate', input(extra))).id;
const audience = (id, value, version = 0, requestId = crypto.randomUUID()) => api(seller, 'listingAudience', { listingId: id, audience: value, expectedVersion: version, requestId });
const defaults = { scope: 'region', category: 'All', condition: '', search: '', sort: 'newest', minPrice: '', maxPrice: '' };
let env, source;
const client = actor => env.authenticatedContext(actor.uid, { email: actor.email, email_verified: actor.email_verified }).firestore();
const photo = (actor, id) => authorizePhoto(new Request('http://localhost', { headers: { authorization: 'Bearer synthetic' } }), id, { db, auth: { verifyIdToken: async () => actor } });
before(async () => {
  source = await fs.readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  env = await initializeTestEnvironment({ projectId: 'demo-quadmart', firestore: { rules: source } });
});
beforeEach(async () => {
  await env.clearFirestore();
  for (const actor of [seller, buyer, bulldog, outsider, emoryMod, techMod]) await api(actor, 'profile', { displayName: actor.uid });
});
after(async () => { await env?.cleanup(); await db.terminate(); await deleteApp(app); });

test('regional selling is explicit, server-derived and limited to supported Georgia campuses', async () => {
  const own = await publish(), shared = await publish({ audience: 'region' });
  assert.equal((await db.doc(`listings/${own}`).get()).data().marketRegion, null);
  assert.equal((await db.doc(`listings/${shared}`).get()).data().campusId, 'emory.edu');
  assert.equal((await db.doc(`listings/${shared}`).get()).data().marketRegion, 'us-ga');
  for (const extra of [{ audience: 'world' }, { marketRegion: 'us-ga' }, { campusId: 'uga.edu' }]) await assert.rejects(api(seller, 'listingCreate', input(extra)), denied(400));
  await assert.rejects(publish({ audience: 'region' }, outsider), denied(400));
  for (const campus of GEORGIA_CAMPUSES) {
    const reader = client(person(`reader-${campus}`, campus));
    assert.equal((await getDoc(doc(reader, 'listings', shared))).exists(), true);
    if (campus !== 'emory.edu') await assertFails(getDoc(doc(reader, 'listings', own)));
  }
  await assertFails(getDoc(doc(client(outsider), 'listings', shared)));
  await assertFails(getDoc(doc(client({ ...buyer, email_verified: false }), 'listings', shared)));
  await assertFails(updateDoc(doc(client(seller), 'listings', own), { marketRegion: 'us-ga' }));
  await assertFails(getDoc(doc(client(buyer), 'users', seller.uid)));
  assert.equal((await getDoc(doc(client(buyer), 'publicProfiles', seller.uid))).exists(), true);
});

test('regional pages combine home campus and shared listings without duplicates or private campus leakage', async () => {
  const batch = db.batch();
  for (let i = 0; i < 70; i++) batch.set(db.doc(`listings/item-${String(i).padStart(3, '0')}`), {
    campusId: i % 3 ? 'emory.edu' : 'gatech.edu', sellerUid: seller.uid,
    audience: i % 2 ? 'campus' : 'region', marketRegion: i % 2 ? null : 'us-ga', status: 'active',
    title: `Desk ${i}`, category: 'Product', condition: 'Good', price: i, createdAt: new Date(1793200000000),
  });
  await batch.commit();
  const readAll = async filters => {
    const load = marketplaceFeed(client(buyer), 'gatech.edu', filters); let cursor = null, page, rows = [];
    do { page = await load(cursor); rows.push(...page.items); cursor = page.cursor; } while (page.hasMore);
    return rows;
  };
  const rows = await readAll(defaults), expected = Array.from({ length: 70 }, (_, i) => i).filter(i => i % 3 === 0 || i % 2 === 0);
  assert.equal(rows.length, expected.length); assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  assert(rows.every(r => r.campusId === 'gatech.edu' || r.marketRegion === 'us-ga'));
  const recent = await recentListingsFeed(client(buyer), 'gatech.edu', 'region').loadPage();
  assert.equal(recent.items.length, 8); assert(recent.items.every(r => r.campusId === 'gatech.edu' || r.marketRegion === 'us-ga'));
  const home = await readAll({ ...defaults, scope: 'campus' }); assert.equal(home.length, 24);
  const prices = await readAll({ ...defaults, sort: 'price-asc', category: 'Product', condition: 'Good', minPrice: '12', maxPrice: '54' });
  assert.deepEqual(prices.map(r => r.price), expected.filter(i => i >= 12 && i <= 54));
  const profile = await profileListingsFeed(client(buyer), seller.uid, 'emory.edu', 'gatech.edu').loadPage(null);
  assert(profile.items.length > 0); assert(profile.items.every(r => r.marketRegion === 'us-ga' && r.campusId === 'emory.edu'));
  await assertFails(getDocs(query(collection(client(buyer), 'listings'), where('campusId', '==', 'emory.edu'), limit(25))));
  await assertFails(getDocs(query(collection(client(buyer), 'listings'), where('marketRegion', '==', 'us-ga'), where('status', '==', 'active'))));
});

test('shared photos require a published matching listing and follow audience changes', async () => {
  const image = 'd'.repeat(64);
  await db.doc(`media/${image}`).set({ ownerUid: seller.uid, campusId: 'emory.edu', status: 'ready', url: `/api/photos/${image}` });
  await assert.rejects(photo(buyer, image), denied(404));
  const id = await publish({ imageIds: [image] });
  await assert.rejects(photo(buyer, image), denied(404));
  await audience(id, 'region'); assert.equal((await photo(buyer, image)).ownerUid, seller.uid);
  await assert.rejects(photo(outsider, image), denied(404));
  await audience(id, 'campus', 1); await assert.rejects(photo(buyer, image), denied(404));
  assert.equal((await photo(seller, image)).status, 'ready');
  await audience(id, 'region', 2);
  await db.doc(`media/${image}`).update({ ownerUid: bulldog.uid });
  await assert.rejects(photo(buyer, image), denied(404));
});

test('Emory and Georgia Tech can message, save, complete a sale and review each other exactly once', async () => {
  const id = await publish({ audience: 'region' });
  const chat = await api(buyer, 'conversation', { listingId: id });
  assert.deepEqual((await db.doc(`conversations/${chat.id}`).get()).data().participantCampuses, ['gatech.edu', 'emory.edu']);
  assert.equal((await api(buyer, 'conversation', { listingId: id })).id, chat.id);
  for (const actor of [buyer, seller]) await api(actor, 'message', { conversationId: chat.id, text: 'Meet at the agreed public pickup location', requestId: crypto.randomUUID() });
  await assert.rejects(api(bulldog, 'message', { conversationId: chat.id, text: 'Outsider', requestId: 'not-member' }), denied(403));
  await assertFails(getDoc(doc(client(bulldog), 'conversations', chat.id)));
  await api(buyer, 'savedSet', { listingId: id, saved: true });
  assert.equal((await savedListingsFeed(client(buyer), buyer.uid, 'gatech.edu', [id]).loadPage()).items[0].unavailable, undefined);
  assert.equal((await listingBuyersFeed(client(seller), id, seller.uid).loadPage()).items[0].uid, buyer.uid);
  await assert.rejects(api(seller, 'sale', { listingId: id, buyerUid: bulldog.uid }), denied(403));
  await api(seller, 'sale', { listingId: id, buyerUid: buyer.uid });
  await api(seller, 'sale', { listingId: id, buyerUid: buyer.uid });
  for (const actor of [seller, buyer]) {
    await api(actor, 'review', { transactionId: id, rating: 5, comment: 'Regional trade test' });
    await api(actor, 'review', { transactionId: id, rating: 5, comment: 'Regional trade test' });
  }
  await assert.rejects(api(bulldog, 'review', { transactionId: id, rating: 5, comment: 'Not a participant' }), denied(403));
  for (const [actor, campus] of [[seller, 'emory.edu'], [buyer, 'gatech.edu']]) {
    assert.equal((await db.doc(`publicProfiles/${actor.uid}`).get()).data().transactions, 1);
    const reviews = await db.collection(`publicProfiles/${actor.uid}/reviews`).get();
    assert.equal(reviews.size, 1); assert.equal(reviews.docs[0].data().campusId, campus);
  }
  assert.equal((await purchaseFeed(client(buyer), buyer.uid).loadPage()).items[0].sellerAvailable, true);
});

test('audience updates enforce ownership, versions and retries; narrowing preserves only existing chats', async () => {
  const id = await publish();
  await assert.rejects(api(buyer, 'listingAudience', { listingId: id, audience: 'region', expectedVersion: 0, requestId: 'foreign' }), denied(403));
  const change = await audience(id, 'region', 0, 'expand'); assert.equal(change.version, 1);
  assert.deepEqual(await audience(id, 'region', 0, 'expand'), change);
  await assert.rejects(api(seller, 'listingState', { listingId: id, status: 'active', expectedVersion: 0, requestId: 'expand' }), denied(409));
  const chat = await api(buyer, 'conversation', { listingId: id });
  await api(buyer, 'savedSet', { listingId: id, saved: true });
  await assert.rejects(audience(id, 'campus', 0), denied(409));
  await audience(id, 'campus', 1);
  await assert.rejects(api(bulldog, 'conversation', { listingId: id }), denied(404));
  await assert.rejects(api(seller, 'sale', { listingId: id, buyerUid: buyer.uid }), denied(403));
  await api(buyer, 'message', { conversationId: chat.id, text: 'Following up on our existing chat', requestId: 'follow-up' });
  assert.equal((await getDoc(doc(client(buyer), 'conversations', chat.id))).exists(), true);
  assert.equal((await savedListingsFeed(client(buyer), buyer.uid, 'gatech.edu', [id]).loadPage()).items[0].unavailable, true);
});

test('regional blocks stop messages and trades; reports stay with the target campus moderators', async () => {
  const image = 'e'.repeat(64);
  await db.doc(`media/${image}`).set({ ownerUid: seller.uid, campusId: 'emory.edu', status: 'ready', url: `/api/photos/${image}` });
  const id = await publish({ audience: 'region', imageIds: [image] }), otherId = await publish({ audience: 'region' });
  const chat = await api(buyer, 'conversation', { listingId: id });
  await api(buyer, 'message', { conversationId: chat.id, text: 'Synthetic report evidence', requestId: 'evidence' });
  await api(buyer, 'block', { targetUid: seller.uid, blocked: true });
  await assert.rejects(api(seller, 'message', { conversationId: chat.id, text: 'Blocked', requestId: 'blocked' }), denied(403));
  await assert.rejects(api(seller, 'sale', { listingId: id, buyerUid: buyer.uid }), denied(403));
  await api(buyer, 'block', { targetUid: seller.uid, blocked: false });
  await assert.rejects(api(buyer, 'block', { targetUid: outsider.uid, blocked: true }), denied(404));
  const report = targetId => ({ targetType: 'listing', targetId, reason: 'scam', details: 'Synthetic regional report', conversationId: chat.id, requestId: crypto.randomUUID() });
  await assert.rejects(api(buyer, 'report', report(otherId)), denied(403));
  const r = await api(buyer, 'report', report(id));
  const saved = (await db.doc(`reports/${r.id}`).get()).data();
  assert.equal(saved.campusId, 'emory.edu'); assert.equal(saved.reporterCampusId, 'gatech.edu'); assert.equal(saved.evidence.length, 1);
  for (const [actor, campus] of [[emoryMod, 'emory.edu'], [techMod, 'gatech.edu']]) await db.doc(`moderators/${actor.uid}`).set({ active: true, campusIds: [campus] });
  assert.equal((await api(techMod, 'moderationQueue')).reports.length, 0);
  const decision = { reportId: r.id, decision: 'removeListing', version: 0, note: 'Reviewed synthetic report' };
  await assert.rejects(api(techMod, 'moderate', decision), denied(404));
  await api(emoryMod, 'moderate', decision);
  await assert.rejects(photo(buyer, image), denied(404));
});

test('multi-campus beta remains invitation-only in both API and deployed beta rules', async () => {
  await env.cleanup();
  env = await initializeTestEnvironment({ projectId: 'demo-quadmart', firestore: { rules: betaRules(source) } });
  await db.doc('betaSettings/access').set({ mode: 'invite-only', campusId: 'emory.edu' });
  await db.doc(`betaAccess/${seller.uid}`).set({ active: true, campusId: 'emory.edu' });
  await db.doc(`betaAccess/${buyer.uid}`).set({ active: true, campusId: 'gatech.edu' });
  const id = await publish({ audience: 'region' });
  await assert.rejects(api(buyer, 'profile'), denied(403));
  await assertFails(getDoc(doc(client(buyer), 'listings', id)));
  const policy = { mode: 'invite-only', campusIds: ['emory.edu', 'gatech.edu', 'uga.edu'] };
  await db.doc('betaSettings/access').set(policy);
  await api(buyer, 'profile'); assert.equal((await getDoc(doc(client(buyer), 'listings', id))).exists(), true);
  await assert.rejects(api(bulldog, 'profile'), denied(403));
  await assertFails(getDoc(doc(client(bulldog), 'listings', id)));
  const chat = await api(buyer, 'conversation', { listingId: id });
  await db.doc(`betaAccess/${buyer.uid}`).update({ active: false });
  await assert.rejects(api(seller, 'message', { conversationId: chat.id, text: 'Revoked member', requestId: 'revoked' }), denied(403));
  await assertFails(getDoc(doc(client(buyer), 'listings', id)));
  await db.doc(`betaAccess/${buyer.uid}`).set({ active: true, campusId: 'emory.edu' });
  await assert.rejects(api(buyer, 'profile'), denied(403));
  await assertFails(getDoc(doc(client(buyer), 'listings', id)));
  for (const campusIds of [[], ['emory.edu', 'emory.edu'], ['emory.edu', 'utk.edu']]) {
    await db.doc('betaSettings/access').set({ mode: 'invite-only', campusIds });
    await assert.rejects(api(seller, 'profile'), denied(403));
    await assertFails(getDoc(doc(client(seller), 'listings', id)));
  }
});
