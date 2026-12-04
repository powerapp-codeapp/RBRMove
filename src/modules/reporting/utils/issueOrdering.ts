import type { Issue } from '../../../types/dataverse.types';

export type OrderableIssue = Omit<Partial<Issue>, 'criticality' | 'status' | 'reportRef' | 'reportReference'> & {
  criticality?: string | null;
  status?: string | number | null;
  reportRef?: number | null;
  reportReference?: number | null;
  modifiedon?: string | null;
};

/**
 * Checks whether an issue is soft-excluded from the active report.
 */
export function isIssueExcluded(issue?: OrderableIssue | null): boolean {
  if (!issue) return false;
  return Boolean(issue.isExcluded || issue.status === 'Excluded' || issue.status === 822500009);
}

/**
 * Maps criticality/rating string into strict ordering bucket ranks:
 * 1: Critical, 2: Major, 3: Moderate, 4: Minor, 5: Unfilled/Blank.
 */
export function getCriticalityRank(criticality?: string | null): number {
  const norm = (criticality || '').trim().toLowerCase();
  if (!norm) return 5;
  if (norm === 'critical' || norm === 'high') return 1;
  if (norm === 'major') return 2;
  if (norm === 'moderate' || norm === 'medium') return 3;
  if (norm === 'minor' || norm === 'low') return 4;
  return 5;
}

/**
 * Returns true if two criticality values belong to the same priority bucket.
 */
export function areSameCriticalityBucket(critA?: string | null, critB?: string | null): boolean {
  return getCriticalityRank(critA) === getCriticalityRank(critB);
}

/**
 * Resolves epoch milliseconds representing when an issue was excluded (latest-first sorting).
 */
export function getExcludedTimestampMs(issue?: OrderableIssue | null): number {
  if (!issue) return 0;
  const raw =
    issue.excludedTimestamp ||
    issue.modifiedon ||
    issue.updatedAt ||
    issue.createdAt ||
    0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Compares two active issues by stored positive reportRef ascending, falling back to
 * criticality bucket rank ascending (Critical -> Major -> Moderate -> Minor -> Blank)
 * and creation timestamp ascending.
 */
function compareActiveIssues<T extends OrderableIssue>(a: T, b: T): number {
  const aRef = Number(a.reportRef || a.reportReference || 0);
  const bRef = Number(b.reportRef || b.reportReference || 0);

  if (aRef > 0 && bRef > 0 && aRef !== bRef) {
    return aRef - bRef;
  }
  if (aRef > 0 && bRef <= 0) return -1;
  if (aRef <= 0 && bRef > 0) return 1;

  const rankDiff = getCriticalityRank(a.criticality) - getCriticalityRank(b.criticality);
  if (rankDiff !== 0) return rankDiff;

  return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
}

/**
 * Compares two excluded issues by latest excluded timestamp descending (newest first).
 */
function compareExcludedIssues<T extends OrderableIssue>(a: T, b: T): number {
  const diff = getExcludedTimestampMs(b) - getExcludedTimestampMs(a);
  if (diff !== 0) return diff;
  return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
}

/**
 * Sorts raw issues so active findings appear first (by Ref #, with criticality bucket fallback)
 * and excluded findings appear at the bottom (latest excluded first, excluded from Ref #s),
 * then assigns sequential Ref # (1..N) only to active issues.
 */
export function sortAndSequenceIssues<T extends OrderableIssue>(rawList: T[]): T[] {
  const activeSorted = rawList.filter((i) => !isIssueExcluded(i)).sort(compareActiveIssues);
  const excludedSorted = rawList.filter((i) => isIssueExcluded(i)).sort(compareExcludedIssues);

  const sequencedActive = activeSorted.map((item, idx) => ({
    ...item,
    reportRef: idx + 1,
    reportReference: idx + 1,
  }));

  const cleanedExcluded = excludedSorted.map((item) => ({
    ...item,
    reportRef: undefined,
    reportReference: undefined,
  }));

  return [...sequencedActive, ...cleanedExcluded];
}

/**
 * Preserves the caller's exact sequence for active issues (e.g. after manual drag-drop or Restore),
 * sorts excluded issues latest-first, numbers active issues 1..N, and strips Ref # from excluded issues.
 */
export function sequenceActiveAndExcludedIssues<T extends OrderableIssue>(orderedList: T[]): T[] {
  const activePart = orderedList.filter((i) => !isIssueExcluded(i));
  const excludedPart = orderedList.filter((i) => isIssueExcluded(i)).sort(compareExcludedIssues);

  const sequencedActive = activePart.map((item, idx) => ({
    ...item,
    reportRef: idx + 1,
    reportReference: idx + 1,
  }));

  const cleanedExcluded = excludedPart.map((item) => ({
    ...item,
    reportRef: undefined,
    reportReference: undefined,
  }));

  return [...sequencedActive, ...cleanedExcluded];
}

/**
 * Inserts a newly created or rating-updated active issue at the end of its matching criticality bucket
 * (Critical -> Major -> Moderate -> Minor -> Unfilled/Blank) and computes updated sequential Ref #s.
 */
export function insertIssueIntoCriticalityBucket<T extends OrderableIssue>(
  existingIssues: T[],
  targetIssue: OrderableIssue
): {
  nextActiveIssues: T[];
  insertedIndex: number;
  insertedRefNumber: number;
} {
  const active = existingIssues.filter(
    (item) => !isIssueExcluded(item) && (!targetIssue.id || item.id !== targetIssue.id)
  );

  const newRank = getCriticalityRank(targetIssue.criticality);
  let insertedIndex = active.length;

  if (newRank < 5) {
    // 1. If issues already exist in the same bucket, insert right after the last one in that bucket
    let lastSameRankIdx = -1;
    for (let i = 0; i < active.length; i++) {
      if (getCriticalityRank(active[i].criticality) === newRank) {
        lastSameRankIdx = i;
      }
    }

    if (lastSameRankIdx !== -1) {
      insertedIndex = lastSameRankIdx + 1;
    } else {
      // 2. Otherwise insert before the first active issue with a lower priority (higher rank number)
      const firstLowerPriorityIdx = active.findIndex(
        (item) => getCriticalityRank(item.criticality) > newRank
      );
      insertedIndex = firstLowerPriorityIdx !== -1 ? firstLowerPriorityIdx : active.length;
    }
  }

  const nextActiveRaw: T[] = [...active];
  nextActiveRaw.splice(insertedIndex, 0, targetIssue as T);

  const nextActiveIssues = nextActiveRaw.map((item, idx) => ({
    ...item,
    reportRef: idx + 1,
    reportReference: idx + 1,
  }));

  return {
    nextActiveIssues,
    insertedIndex,
    insertedRefNumber: insertedIndex + 1,
  };
}
