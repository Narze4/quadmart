// Missing policy preserves protected development behavior, but denies beta.
// Unknown/incomplete policies never open access in either environment.
import { GEORGIA_CAMPUSES } from './market-regions.mjs';
export const BETA_ACCESS_MESSAGE = 'This beta is invitation-only. Ask the QuadMart team to approve your university account, then retry account setup.';
export const betaPolicyRequired = projectId => projectId === 'quadmart-beta';
export function validBetaPolicy(policy) {
  if (policy?.mode !== 'invite-only') return false;
  if (policy.campusIds === undefined) return policy.campusId === 'emory.edu';
  return policy.campusId === undefined && Array.isArray(policy.campusIds) && policy.campusIds.length > 0
    && policy.campusIds.length <= GEORGIA_CAMPUSES.length && new Set(policy.campusIds).size === policy.campusIds.length
    && policy.campusIds.every(campus => GEORGIA_CAMPUSES.includes(campus));
}
export function betaAccessAllowed(policy, membership, campusId, projectId) {
  if (policy === null) return !betaPolicyRequired(projectId);
  return validBetaPolicy(policy) && (policy.campusIds ?? [policy.campusId]).includes(campusId)
    && membership?.active === true && membership.campusId === campusId;
}
