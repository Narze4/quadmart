# Georgia university marketplace

Listings default to **My university only**. Georgia sellers can choose **Georgia universities** when posting or change an active/reserved listing's audience in My Listings. Legacy listings remain campus-only; there is no automatic data migration. Sold listings retain their audience.

The first region includes the supported Georgia domains: Emory, Georgia Tech, UGA, Georgia State, Kennesaw State and SCAD. This is a statewide university group, not a GPS radius. The listing displays the seller's university and its configured city; users arrange pickup themselves. Tennessee stays campus-only. Account eligibility and verified university email requirements still apply.

Dashboard and Marketplace offer My university / Georgia universities browsing. Georgia browsing combines the viewer's own campus listings with opted-in regional listings. Category, price, search and cursor pagination continue to work. Cross-campus profile pages show only that seller's shared listings. Public profile/reputation fields are visible within the region; private account documents remain owner-only.

## Authorization and data

- The backend derives `campusId` from verified email. It alone writes `audience` (`campus` or `region`) and `marketRegion` (`null` or `us-ga`). Clients cannot forge those fields.
- Photos from another campus require an active/reserved/sold regional listing referencing that exact photo, matching its owner and campus. Unposted photos are not shared regionally. Removing or narrowing the listing removes cross-campus photo access.
- Conversations record each participant's campus in `participantCampuses`, aligned with `participants`; legacy conversations fall back to their single `campusId`. Existing participants keep their private conversation history and can follow up after the listing's audience narrows. New contact and sale selection require current listing access.
- Completing a cross-campus sale requires a conversation about that exact listing. Reviews are still limited to the two participants in a completed transaction; each review is stored with the recipient's campus.
- Blocking applies across the region. Reports route to the target's campus moderators, not the reporter's campus. Moderator powers have not expanded.
- Audience updates share the existing listing mutation budget and version/retry protections.

## Beta admission and rollout

This change does not activate any new campus in the live beta. The existing legacy policy `{ "mode": "invite-only", "campusId": "emory.edu" }` still admits only approved Emory accounts.

For an explicitly approved regional beta roster, the operator can use a unique, nonempty subset of the six supported Georgia domains:

```json
{ "mode": "invite-only", "campusIds": ["emory.edu", "gatech.edu", "uga.edu"] }
```

Do not combine `campusId` and `campusIds`. Each admitted UID still needs its own active `betaAccess` document with its actual campus. The policy does not send invitations, change email verification, grant moderator roles, or change hosting protection. Malformed policies and missing beta policies deny access.

Deployment requires matching app code, generated beta rules and composite indexes. Keep hosting protected, deploy the rules/indexes to the explicitly chosen non-production target, wait for index readiness, then deploy the app and run hosted acceptance tests before expanding admission. No cloud policy, rules, indexes, credentials, billing or pinned backup runtime were changed by this local implementation. The emulator does not validate production index availability.

## Validation

`npm run test:regional` runs only against disposable `demo-quadmart` Firestore on loopback port 8080. It covers regional/campus-only visibility, six-campus reads, out-of-region and unverified denial, private account isolation, paginated and filtered browsing, protected photos, audience changes, complete cross-campus trades/reviews, blocks, moderation routing and multi-campus invitation/revocation rules. It clears that emulator's data; stop any emulator session whose data should be preserved first.

Run the existing rules, beta, uploads, safety, abuse, pagination and collections suites, plus lint/build and browser acceptance before rollout. Emory-to-Georgia Tech acceptance should include seller audience selection, buyer regional browsing, university/location labels and audience changes on an existing listing.

### Local acceptance on November 30, 2026

- 147 emulator tests passed: regional behavior plus existing rules, invitation access, uploads, safety, abuse, pagination and collections.
- 100 existing HTTP integration checks passed against the compiled app and loopback Auth/Firestore emulators.
- Lint and the optimized Next.js 16.4.6 webpack build passed. Turbopack's internal worker port was blocked by the local sandbox, so webpack was used for this build.
- Browser walkthrough passed: an Emory account posted a new Georgia listing, narrowed another listing to campus-only, and signed out. A Georgia Tech account saw its own campus listing in the default view and the new Emory listing plus a UGA listing in the Georgia view. Both Emory campus-only listings stayed hidden.
- npm's production dependency audit reported no remaining Next.js advisory and no high/critical findings; six moderate and one low transitive dependency findings remain outside this feature's dependency patch.

Validation used a clean temporary copy with the same locked packages because dependency reads stalled in the original `node_modules`. All 34 changed code/config/test files were byte-matched to the working tree. No hosted deployment, hosted index-readiness check, physical-phone test or new live beta admission was performed. These are results of this local run, not an ongoing health guarantee.
