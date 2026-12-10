import type { Issue } from '../../../types/dataverse.types';

export interface Stage2ValidationResult {
  isValid: boolean;
  missingFields: { key: string; label: string }[];
}

export const TBD_RATING_SUBMISSION_ERROR = 'Please choose the rating except TBD for submission.';

export function isTbdRating(rating?: string | null): boolean {
  return String(rating || '').trim().toUpperCase() === 'TBD';
}

export function isValidSubmissionRating(rating?: string | null): boolean {
  const clean = String(rating || '').trim();
  return Boolean(clean) && !isTbdRating(clean);
}

/**
 * Validates the Stage 2 Mandatory Fields Gate for Audit Manager submission
 * per FRD_REPORTING_MODULE.md Section 4.2 & DATAVERSE_SCHEMA_SPEC.md Section 4:
 * 
 * Before an issue can advance from Audit Manager review (Pending Manager -> Ready for Director Submission / batch submission),
 * the following 7 fields become strictly mandatory:
 * 1. Primary Business Owner (iar_PrimaryBusinessOwner)
 * 2. Criticality (iar_criticality)
 * 3. Root Cause (iar_rootcause)
 * 4. Impact (iar_impact)
 * 5. Recommendations (iar_recommendations)
 * 6. Accountable Function (iar_AccountableFunction)
 * 7. Accountable Process Area (iar_taxonomieses Process Area)
 */
export function validateManagerSubmissionGate(issue: Issue): Stage2ValidationResult {
  const missing: { key: string; label: string }[] = [];

  // 1. Primary Business Owner
  const hasPrimaryOwner = Boolean(
    (issue.primaryBusinessOwnerId && issue.primaryBusinessOwnerId.trim()) ||
    (issue.primaryBusinessOwnerName && issue.primaryBusinessOwnerName.trim()) ||
    ((issue as any).primaryOwner && String((issue as any).primaryOwner).trim()) ||
    ((issue as any).primaryContact && String((issue as any).primaryContact).trim())
  );
  if (!hasPrimaryOwner) {
    missing.push({ key: 'primaryBusinessOwner', label: 'Accountable Contact' });
  }

  // 1b. Compliance Observer
  const hasComplianceObserver = Boolean(
    (issue.complianceObserverId && issue.complianceObserverId.trim()) ||
    (issue.complianceObserverName && issue.complianceObserverName.trim())
  );
  if (!hasComplianceObserver) {
    missing.push({ key: 'complianceObserver', label: 'Compliance Observer' });
  }

  // 2. Rating (Criticality — must not be blank or 'TBD')
  if (isTbdRating(issue.criticality)) {
    missing.push({ key: 'criticality', label: 'Rating (except TBD)' });
  } else if (!isValidSubmissionRating(issue.criticality)) {
    missing.push({ key: 'criticality', label: 'Rating' });
  }

  // 3. Root Cause
  const hasRootCause = Boolean(issue.rootCause && issue.rootCause.trim());
  if (!hasRootCause) {
    missing.push({ key: 'rootCause', label: 'Root Cause' });
  }

  // 4. Impact
  const hasImpact = Boolean(issue.impact && issue.impact.trim());
  if (!hasImpact) {
    missing.push({ key: 'impact', label: 'Impact' });
  }

  // 5. Recommendations
  const hasRecommendation = Boolean(
    (issue.recommendation && issue.recommendation.trim()) ||
    ((issue as any).recommendations && String((issue as any).recommendations).trim())
  );
  if (!hasRecommendation) {
    missing.push({ key: 'recommendation', label: 'Recommendations' });
  }

  // 6. Accountable Function
  const hasAccountableFunction = Boolean(
    (issue.accountableFunction && issue.accountableFunction.trim()) ||
    ((issue as any).accountableFunctionId && String((issue as any).accountableFunctionId).trim())
  );
  if (!hasAccountableFunction) {
    missing.push({ key: 'accountableFunction', label: 'Accountable Function' });
  }

  // 7. Accountable Process Area
  const hasProcessArea = Boolean(
    (issue.processArea && issue.processArea.trim()) ||
    (issue.accountableProcessArea && issue.accountableProcessArea.trim()) ||
    ((issue as any).issueProcessArea && String((issue as any).issueProcessArea).trim())
  );
  if (!hasProcessArea) {
    missing.push({ key: 'processArea', label: 'Accountable Process Area' });
  }

  return {
    isValid: missing.length === 0,
    missingFields: missing
  };
}
