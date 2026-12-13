// ==============================================================================
// Executive Summary Dual-Track Workflow, Role Cascade & Eligibility Engine
// Johnson & Johnson Internal Audit Reporting (IAR)
// Spec: docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md (Q1-Q35)
// ==============================================================================

import { stripHtmlToText } from '../../../utils/richTextUtils';
import { getRoleDetails, type EngagementAssignee } from './reportingWorkflowEngine';
import { isIssueExcluded } from './issueOrdering';
import type {
  ExecutiveAiFieldChoiceCode,
  ExecutiveAiRequestIssueField,
  ExecutiveBaselineIssueSnapshot,
  ExecutiveIssueEligibilityItem,
  ExecutivePersonaTier,
  ExecutivePreFlightAnalysis,
  ExecutiveSummaryRecord,
  ExecutiveTrack,
  ExecutiveTrackStatusCode,
  ExecutiveWorkflowStateFamily,
  Issue,
} from '../../../types/dataverse.types';

export type ExecutiveCompareSectionKey =
  | 'objective'
  | 'processBreakdown'
  | 'background'
  | 'criticalIssuesIT'
  | 'majorIssuesIT'
  | 'criticalIssuesFinOps'
  | 'majorIssuesFinOps'
  | 'auditInsights';

export interface ExecutiveCompareSectionSpec {
  key: ExecutiveCompareSectionKey;
  fieldCode: ExecutiveAiFieldChoiceCode;
  label: string;
}

export const EXEC_COMPARE_SECTION_SPECS: ExecutiveCompareSectionSpec[] = [
  { key: 'objective', fieldCode: 822500005, label: 'Objective' },
  { key: 'processBreakdown', fieldCode: 822500003, label: 'Process Breakdown Matrix' },
  { key: 'background', fieldCode: 822500006, label: 'Background' },
  { key: 'criticalIssuesIT', fieldCode: 822500009, label: 'Critical Issues — IT' },
  { key: 'majorIssuesIT', fieldCode: 822500008, label: 'Major Issues — IT' },
  { key: 'criticalIssuesFinOps', fieldCode: 822500011, label: 'Critical Issues — FinOps' },
  { key: 'majorIssuesFinOps', fieldCode: 822500010, label: 'Major Issues — FinOps' },
  { key: 'auditInsights', fieldCode: 822500007, label: 'Audit Insights' },
];

export const EXEC_TIER_ORDER: ExecutivePersonaTier[] = [
  'Staff',
  'TC',
  'Manager',
  'Director',
  'VP',
];

const TIER_INDEX_MAP: Record<ExecutivePersonaTier, number> = {
  Staff: 0,
  TC: 1,
  Manager: 2,
  Director: 3,
  VP: 4,
};

export function mapBaseRoleToExecTier(baseRole?: string): ExecutivePersonaTier | null {
  const r = (baseRole || '').toLowerCase().trim();
  if (r === 'auditor' || r === 'staff') return 'Staff';
  if (r === 'team-coordinator' || r === 'tc') return 'TC';
  if (r === 'manager') return 'Manager';
  if (r === 'director') return 'Director';
  if (r === 'vp') return 'VP';
  return null;
}

export function mapRoleNameToExecTrackTier(roleStr?: string): {
  track: ExecutiveTrack;
  tier: ExecutivePersonaTier;
  roleLabel: string;
} | null {
  const { domain, baseRole } = getRoleDetails(roleStr);
  const tier = mapBaseRoleToExecTier(baseRole);
  if (!tier) return null;
  const track: ExecutiveTrack = domain === 'FinOps' ? 'FinOps' : 'IT';
  return {
    track,
    tier,
    roleLabel: roleStr || `${track} ${tier}`,
  };
}

export function getExecTierDisplayName(tier: ExecutivePersonaTier, track: ExecutiveTrack): string {
  const label = tier === 'TC' ? 'TC' : tier;
  return `${track} ${label}`;
}

export function encodeExecTrackStatus(
  family: ExecutiveWorkflowStateFamily,
  tier?: ExecutivePersonaTier
): ExecutiveTrackStatusCode {
  if (family === 'Completed') return 16;
  const idx = tier ? TIER_INDEX_MAP[tier] : 0;
  if (family === 'In Progress') return (6 + idx) as ExecutiveTrackStatusCode;
  if (family === 'Re-evaluation') return (11 + idx) as ExecutiveTrackStatusCode;
  return (1 + idx) as ExecutiveTrackStatusCode;
}

export function decodeExecTrackStatus(
  code?: number | null,
  track?: ExecutiveTrack
): {
  code: ExecutiveTrackStatusCode;
  family: ExecutiveWorkflowStateFamily;
  tier: ExecutivePersonaTier | null;
  label: string;
} {
  const c = (Number(code) || 1) as ExecutiveTrackStatusCode;
  if (c === 16) {
    return {
      code: 16,
      family: 'Completed',
      tier: null,
      label: track ? `${track} Completed` : 'Completed',
    };
  }
  const idx = c >= 11 ? c - 11 : c >= 6 ? c - 6 : c - 1;
  const tier = EXEC_TIER_ORDER[Math.max(0, Math.min(4, idx))] || 'Staff';
  const family: ExecutiveWorkflowStateFamily =
    c >= 11 ? 'Re-evaluation' : c >= 6 ? 'In Progress' : 'Pending';
  const trackPrefix = track ? `${track} ` : '';
  return {
    code: c,
    family,
    tier,
    label: `${family} ${trackPrefix}${tier}`.trim(),
  };
}

export interface EngagementExecAssignmentProfile {
  hasAnyAssignments: boolean;
  hasItAssignments: boolean;
  hasFinOpsAssignments: boolean;
  itTiers: Set<ExecutivePersonaTier>;
  finOpsTiers: Set<ExecutivePersonaTier>;
  ownersByTrackTier: {
    IT: Partial<Record<ExecutivePersonaTier, EngagementAssignee[]>>;
    FinOps: Partial<Record<ExecutivePersonaTier, EngagementAssignee[]>>;
  };
}

export function analyzeEngagementExecAssignments(
  assignees: EngagementAssignee[] = []
): EngagementExecAssignmentProfile {
  const itTiers = new Set<ExecutivePersonaTier>();
  const finOpsTiers = new Set<ExecutivePersonaTier>();
  const ownersByTrackTier: EngagementExecAssignmentProfile['ownersByTrackTier'] = {
    IT: {},
    FinOps: {},
  };

  for (const a of assignees) {
    const { domain, baseRole } = getRoleDetails(a.roleId || a.roleName);
    const tier = mapBaseRoleToExecTier(baseRole);
    if (!tier) continue;
    const track: ExecutiveTrack = domain === 'FinOps' ? 'FinOps' : 'IT';
    if (track === 'IT') itTiers.add(tier);
    else finOpsTiers.add(tier);

    if (!ownersByTrackTier[track][tier]) {
      ownersByTrackTier[track][tier] = [];
    }
    ownersByTrackTier[track][tier]!.push(a);
  }

  return {
    hasAnyAssignments: itTiers.size > 0 || finOpsTiers.size > 0,
    hasItAssignments: itTiers.size > 0,
    hasFinOpsAssignments: finOpsTiers.size > 0,
    itTiers,
    finOpsTiers,
    ownersByTrackTier,
  };
}

export function getTrackTierSet(
  profile: EngagementExecAssignmentProfile,
  track: ExecutiveTrack
): Set<ExecutivePersonaTier> {
  return track === 'IT' ? profile.itTiers : profile.finOpsTiers;
}

export function getPrimaryAssigneeForTrackTier(
  profile: EngagementExecAssignmentProfile,
  track: ExecutiveTrack,
  tier?: ExecutivePersonaTier | null
): EngagementAssignee | null {
  if (!tier) return null;
  const list = profile.ownersByTrackTier[track][tier];
  return list && list.length > 0 ? list[0] : null;
}

/**
 * Computes initial status code on AI Generation or Regeneration for a track (Q18, Q22):
 * - If track has 0 assigned users across all 5 tiers (while other track is assigned) -> 16 (Completed).
 * - Otherwise lands at lowest assigned tier: Staff -> TC -> Manager -> Director -> VP.
 */
export function resolveInitialExecTrackState(
  profile: EngagementExecAssignmentProfile,
  track: ExecutiveTrack
): {
  statusCode: ExecutiveTrackStatusCode;
  tier: ExecutivePersonaTier | null;
  owner: EngagementAssignee | null;
} {
  const tiers = getTrackTierSet(profile, track);
  if (tiers.size === 0) {
    return { statusCode: 16, tier: null, owner: null };
  }
  for (const tier of EXEC_TIER_ORDER) {
    if (tiers.has(tier)) {
      return {
        statusCode: encodeExecTrackStatus('Pending', tier),
        tier,
        owner: getPrimaryAssigneeForTrackTier(profile, track, tier),
      };
    }
  }
  return { statusCode: 16, tier: null, owner: null };
}

/**
 * Finds the next assigned tier above `currentTier` within the same function track,
 * skipping any unassigned intermediate tiers (Q22). Returns null if no upper tier exists.
 */
export function getNextAssignedExecTier(
  profile: EngagementExecAssignmentProfile,
  track: ExecutiveTrack,
  currentTier: ExecutivePersonaTier
): ExecutivePersonaTier | null {
  const tiers = getTrackTierSet(profile, track);
  const startIdx = TIER_INDEX_MAP[currentTier] + 1;
  for (let i = startIdx; i < EXEC_TIER_ORDER.length; i++) {
    const candidate = EXEC_TIER_ORDER[i];
    if (tiers.has(candidate)) return candidate;
  }
  return null;
}

export function getAssignedLowerTiersForPull(
  profile: EngagementExecAssignmentProfile,
  track: ExecutiveTrack,
  callerTier: ExecutivePersonaTier
): ExecutivePersonaTier[] {
  const tiers = getTrackTierSet(profile, track);
  const callerIdx = TIER_INDEX_MAP[callerTier];
  const result: ExecutivePersonaTier[] = [];
  for (let i = 0; i < callerIdx; i++) {
    const candidate = EXEC_TIER_ORDER[i];
    if (tiers.has(candidate)) result.push(candidate);
  }
  return result;
}

export function getAssignedUpperTiersForCallback(
  profile: EngagementExecAssignmentProfile,
  track: ExecutiveTrack,
  callerTier: ExecutivePersonaTier
): ExecutivePersonaTier[] {
  const tiers = getTrackTierSet(profile, track);
  const callerIdx = TIER_INDEX_MAP[callerTier];
  const result: ExecutivePersonaTier[] = [];
  for (let i = callerIdx + 1; i < EXEC_TIER_ORDER.length; i++) {
    const candidate = EXEC_TIER_ORDER[i];
    if (tiers.has(candidate)) result.push(candidate);
  }
  return result;
}

export function getUserExecRolesOnEngagement(
  assignees: EngagementAssignee[],
  userEmail?: string,
  userId?: string
): Array<{ track: ExecutiveTrack; tier: ExecutivePersonaTier; roleName: string }> {
  const emailLow = (userEmail || '').toLowerCase().trim();
  const idLow = (userId || '').toLowerCase().trim();
  const matched: Array<{ track: ExecutiveTrack; tier: ExecutivePersonaTier; roleName: string }> = [];

  for (const a of assignees || []) {
    const aEmail = (a.email || '').toLowerCase().trim();
    const aId = (a.id || '').toLowerCase().trim();
    const isMe = (emailLow && aEmail === emailLow) || (idLow && aId === idLow);
    if (!isMe) continue;
    const { domain, baseRole } = getRoleDetails(a.roleId || a.roleName);
    const tier = mapBaseRoleToExecTier(baseRole);
    if (!tier) continue;
    const track: ExecutiveTrack = domain === 'FinOps' ? 'FinOps' : 'IT';
    matched.push({ track, tier, roleName: a.roleName || `${track} ${tier}` });
  }
  return matched;
}

/**
 * Enforces Stage-Gate UI Validation on Manager Submit to Director / upper tiers (Q23):
 * Manual fields a-d (Assessment Period, Entity Sector, Entity Location, Metric) become mandatory.
 */
export function validateManualFieldsForManagerSubmit(
  record: Partial<ExecutiveSummaryRecord>
): { valid: boolean; missingLabels: string[] } {
  const missingLabels: string[] = [];
  if (!String(record.assessmentPeriod || '').trim()) missingLabels.push('Assessment Period');
  if (!String(record.entitySector || '').trim()) missingLabels.push('Entity Sector');
  if (!String(record.entityLocation || '').trim()) missingLabels.push('Entity Location');
  if (!String(record.metric || '').trim()) missingLabels.push('Metric');
  return { valid: missingLabels.length === 0, missingLabels };
}

export function doesEngagementHaveCriticalIssues(issues: Issue[] = []): boolean {
  return (issues || []).some((iss) => {
    if (isIssueExcluded(iss)) return false;
    return String(iss.criticality || '').toLowerCase().trim() === 'critical';
  });
}

export interface ExecTrackPermissionState {
  hasRoleOnTrack: boolean;
  callerTiersOnTrack: ExecutivePersonaTier[];
  callerHighestTier: ExecutivePersonaTier | null;
  currentTrackStage: ReturnType<typeof decodeExecTrackStatus>;
  isActiveQueueOwner: boolean;
  isLockedByOther: boolean;
  lockedByOtherMessage: string;
  isSealed: boolean;
  canEdit: boolean;
  canSave: boolean;
  submit: {
    visible: boolean;
    enabled: boolean;
    nextTier: ExecutivePersonaTier | null;
    willAutoCompleteMissingUpper: boolean;
    label: string;
    disabledTooltip: string;
  };
  signOff: {
    visible: boolean;
    enabled: boolean;
    disabledTooltip: string;
  };
  completeBoth: {
    visible: boolean;
    enabled: boolean;
    disabledTooltip: string;
  };
  pushToTeamMate: {
    visible: boolean;
    enabled: boolean;
    disabledTooltip: string;
  };
  pullSummary: {
    visible: boolean;
    enabled: boolean;
    activeLowerTier: ExecutivePersonaTier | null;
    availableLowerTiers: ExecutivePersonaTier[];
    disabledTooltip: string;
  };
  callBack: {
    visible: boolean;
    enabled: boolean;
    disabledTooltip: string;
  };
  sendTo: {
    visible: boolean;
    enabled: boolean;
    eligibleTargets: ExecutivePersonaTier[];
    disabledTooltip: string;
  };
}

export function evaluateExecutiveTrackPermissions(params: {
  track: ExecutiveTrack;
  record: ExecutiveSummaryRecord;
  profile: EngagementExecAssignmentProfile;
  userRoles: Array<{ track: ExecutiveTrack; tier: ExecutivePersonaTier; roleName: string }>;
  currentUserId?: string;
  currentUserEmail?: string;
  isAdminReadOnly: boolean;
  hasCriticalIssues: boolean;
}): ExecTrackPermissionState {
  const {
    track,
    record,
    profile,
    userRoles,
    currentUserId,
    isAdminReadOnly,
    hasCriticalIssues,
  } = params;

  const trackRoles = userRoles
    .filter((r) => r.track === track)
    .sort((a, b) => TIER_INDEX_MAP[b.tier] - TIER_INDEX_MAP[a.tier]);
  const callerTiersOnTrack = Array.from(new Set(trackRoles.map((r) => r.tier)));
  const callerHighestTier = callerTiersOnTrack[0] || null;
  const hasRoleOnTrack = callerTiersOnTrack.length > 0 && !isAdminReadOnly;

  const rawStatus =
    track === 'IT' ? record.itWorkflowStatusCode : record.finOpsWorkflowStatusCode;
  const currentStage = decodeExecTrackStatus(rawStatus, track);

  const isSealed = Boolean(record.isPushedToTeamMate || record.teammateStatusCode === 2);
  const myIdLow = (currentUserId || '').toLowerCase().trim();
  const lockIdLow = (record.lockedByUserId || '').toLowerCase().trim();
  const isLockedByOther = Boolean(
    record.isLocked && lockIdLow && (!myIdLow || lockIdLow !== myIdLow)
  );
  const lockHolderLabel = record.lockedByName || 'another user';
  const lockedByOtherMessage = isLockedByOther
    ? `Locked for editing by ${lockHolderLabel}`
    : '';

  const activeTier = currentStage.tier;
  const isCompletedTrack = currentStage.family === 'Completed';
  const isActiveQueueOwner = Boolean(
    hasRoleOnTrack &&
      !isCompletedTrack &&
      activeTier &&
      callerTiersOnTrack.includes(activeTier)
  );

  const canEdit = Boolean(isActiveQueueOwner && !isSealed && !isLockedByOther);
  const canSave = canEdit;

  const trackTiers = getTrackTierSet(profile, track);
  const vpAssignedOnTrack = trackTiers.has('VP');
  const nextTierForActive = activeTier ? getNextAssignedExecTier(profile, track, activeTier) : null;

  // Director prefers Sign Off directly when VP is unassigned (Q35) or 0 Critical issues (Q14/Q15)
  const isDirectorActive = isActiveQueueOwner && activeTier === 'Director';
  const isVpActive = isActiveQueueOwner && activeTier === 'VP';
  const directorCanSignOff = isDirectorActive && (!hasCriticalIssues || !vpAssignedOnTrack);
  const hideDirectorSubmitBecauseNoVp = isDirectorActive && !vpAssignedOnTrack;

  const submitVisible = Boolean(
    isActiveQueueOwner && !isVpActive && !hideDirectorSubmitBecauseNoVp
  );
  const willAutoCompleteMissingUpper = Boolean(
    submitVisible && nextTierForActive === null && activeTier !== 'VP'
  );
  const submitLabel = nextTierForActive
    ? `Submit to ${track} ${nextTierForActive}`
    : 'Submit';

  const signOffVisible = Boolean(isVpActive || directorCanSignOff);

  // Complete Both Functions: VP anytime in active/completed (not sealed), Director only if no critical issues (or VP unassigned on both tracks)
  const bothTracksCompleted =
    Number(record.itWorkflowStatusCode) === 16 &&
    Number(record.finOpsWorkflowStatusCode) === 16;
  const isVpOnTrack = callerTiersOnTrack.includes('VP');
  const isDirectorNoCritOnTrack = callerTiersOnTrack.includes('Director') && !hasCriticalIssues;
  const canCallerUseCompleteBoth =
    hasRoleOnTrack && !isSealed && (isVpOnTrack || isDirectorNoCritOnTrack);
  const completeBothEnabled = Boolean(
    canCallerUseCompleteBoth &&
      !isLockedByOther &&
      !bothTracksCompleted &&
      (isVpOnTrack || isActiveQueueOwner || isCompletedTrack)
  );

  // Push to TeamMate: VP only, enabled once both tracks are Completed (Q21)
  const callerIsVpAnywhere = userRoles.some((r) => r.tier === 'VP') && !isAdminReadOnly;
  const pushVisible = callerIsVpAnywhere;
  const pushEnabled = Boolean(
    callerIsVpAnywhere && bothTracksCompleted && !isSealed && !isLockedByOther
  );

  // Pull Summary: Caller higher tier pulling from downward active queue (Q30)
  const lowerTiersForHighest = callerHighestTier
    ? getAssignedLowerTiersForPull(profile, track, callerHighestTier)
    : [];
  const pullVisible = Boolean(hasRoleOnTrack && callerHighestTier && callerHighestTier !== 'Staff');
  let pullDisabledTooltip = '';
  let activeLowerMatch: ExecutivePersonaTier | null = null;
  if (pullVisible && callerHighestTier) {
    if (isSealed) {
      pullDisabledTooltip = 'Executive Summary is sealed (Pushed to TeamMate).';
    } else if (isLockedByOther) {
      pullDisabledTooltip = `Cannot pull summary while locked by ${lockHolderLabel}.`;
    } else if (lowerTiersForHighest.length === 0) {
      pullDisabledTooltip = 'No lower review roles are assigned on this track.';
    } else if (isCompletedTrack) {
      pullDisabledTooltip = 'Track is already Completed. Use Call Back if re-evaluation is required.';
    } else if (activeTier) {
      const callerMaxIdx = TIER_INDEX_MAP[callerHighestTier];
      const activeIdx = TIER_INDEX_MAP[activeTier];
      if (activeIdx < callerMaxIdx && trackTiers.has(activeTier)) {
        activeLowerMatch = activeTier;
      } else {
        pullDisabledTooltip = 'Summary is already at or above your review tier.';
      }
    }
  }
  const pullEnabled = Boolean(pullVisible && !pullDisabledTooltip && activeLowerMatch);

  // Call Back: Lower tier recalling from upward active queue, OR any role including VP from Completed pre-TeamMate (Q21, Q31)
  const callBackVisible = hasRoleOnTrack;
  let callBackDisabledTooltip = '';
  if (callBackVisible && callerHighestTier) {
    if (isSealed) {
      callBackDisabledTooltip = 'Executive Summary is sealed (Pushed to TeamMate).';
    } else if (isLockedByOther) {
      callBackDisabledTooltip = `Cannot call back while locked by ${lockHolderLabel}.`;
    } else if (isCompletedTrack) {
      // Pre-TeamMate seal: Call Back is allowed across all assigned roles including VP (Q21, Q31)
      callBackDisabledTooltip = '';
    } else if (callerHighestTier === 'VP') {
      callBackDisabledTooltip = 'Call Back applies when summary is in a higher queue or Completed.';
    } else {
      const upperAssigned = getAssignedUpperTiersForCallback(profile, track, callerHighestTier);
      if (upperAssigned.length === 0) {
        callBackDisabledTooltip = 'No upper review roles are assigned above your tier.';
      } else if (activeTier) {
        const callerMinIdx = Math.min(...callerTiersOnTrack.map((t) => TIER_INDEX_MAP[t]));
        const activeIdx = TIER_INDEX_MAP[activeTier];
        if (activeIdx <= callerMinIdx) {
          callBackDisabledTooltip = 'Summary is already in or below your queue.';
        }
      }
    }
  }
  const callBackEnabled = Boolean(callBackVisible && !callBackDisabledTooltip);

  // Send To: Any active owner or assigned role routing within own function to assigned peers (Q20)
  const eligibleSendToTargets = EXEC_TIER_ORDER.filter(
    (t) => trackTiers.has(t) && t !== activeTier
  );
  const sendToVisible = Boolean(hasRoleOnTrack && !isCompletedTrack);
  let sendToDisabledTooltip = '';
  if (sendToVisible) {
    if (isSealed) sendToDisabledTooltip = 'Executive Summary is sealed (Pushed to TeamMate).';
    else if (isLockedByOther) sendToDisabledTooltip = `Cannot send while locked by ${lockHolderLabel}.`;
    else if (!isActiveQueueOwner) sendToDisabledTooltip = 'Only the active queue owner can route using Send To.';
    else if (eligibleSendToTargets.length === 0) sendToDisabledTooltip = 'No other assigned roles on this track.';
  }
  const sendToEnabled = Boolean(sendToVisible && !sendToDisabledTooltip);

  return {
    hasRoleOnTrack,
    callerTiersOnTrack,
    callerHighestTier,
    currentTrackStage: currentStage,
    isActiveQueueOwner,
    isLockedByOther,
    lockedByOtherMessage,
    isSealed,
    canEdit,
    canSave,
    submit: {
      visible: submitVisible,
      enabled: submitVisible && !isLockedByOther && !isSealed,
      nextTier: nextTierForActive,
      willAutoCompleteMissingUpper,
      label: submitLabel,
      disabledTooltip: isLockedByOther ? lockedByOtherMessage : '',
    },
    signOff: {
      visible: signOffVisible,
      enabled: signOffVisible && !isLockedByOther && !isSealed,
      disabledTooltip: isLockedByOther ? lockedByOtherMessage : '',
    },
    completeBoth: {
      visible: canCallerUseCompleteBoth && !bothTracksCompleted,
      enabled: completeBothEnabled,
      disabledTooltip: isLockedByOther
        ? lockedByOtherMessage
        : !isActiveQueueOwner
          ? 'Track must be in your queue to finalize both functions.'
          : '',
    },
    pushToTeamMate: {
      visible: pushVisible,
      enabled: pushEnabled,
      disabledTooltip: isSealed
        ? 'Already Pushed to TeamMate.'
        : !bothTracksCompleted
          ? 'Both IT and FinOps tracks must be Completed before Push to TeamMate.'
          : isLockedByOther
            ? lockedByOtherMessage
            : '',
    },
    pullSummary: {
      visible: pullVisible,
      enabled: pullEnabled,
      activeLowerTier: activeLowerMatch,
      availableLowerTiers: lowerTiersForHighest,
      disabledTooltip: pullDisabledTooltip,
    },
    callBack: {
      visible: callBackVisible,
      enabled: callBackEnabled,
      disabledTooltip: callBackDisabledTooltip,
    },
    sendTo: {
      visible: sendToVisible,
      enabled: sendToEnabled,
      eligibleTargets: eligibleSendToTargets,
      disabledTooltip: sendToDisabledTooltip,
    },
  };
}

// ==============================================================================
// Issue Eligibility & Option-A Baseline Diff Engine (Q12, Q13)
// ==============================================================================

export const TRACKED_EXEC_REGEN_ISSUE_FIELDS = new Set<string>([
  'iar_issuetitle',
  'iar_description',
  'iar_criticality',
  'iar_processarea',
  'iar_function',
  'iar_issuestatus',
]);

export function doesIssueDiffTouchExecTrackedFields(changedFieldKeys: string[]): boolean {
  return changedFieldKeys.some((k) => TRACKED_EXEC_REGEN_ISSUE_FIELDS.has(String(k || '').toLowerCase()));
}

export function normalizeExecIssueFunction(iss: Issue): ExecutiveTrack {
  const fn = String(iss.function || '').toLowerCase().trim();
  if (fn === 'finops' || fn === 'finance' || fn === 'fin ops') return 'FinOps';
  if (fn === 'it') return 'IT';
  const tp = String(iss.testProcedureCode || '').toUpperCase();
  if (tp.includes('FIN') || tp.includes('FOPS')) return 'FinOps';
  return 'IT';
}

export function evaluateIssueEligibilityForExecAi(
  iss: Issue,
  baselineByIssueId: Map<string, ExecutiveBaselineIssueSnapshot>
): ExecutiveIssueEligibilityItem {
  const criticality = String(iss.criticality || '').trim();
  const processArea = String(iss.processArea || '').trim();
  const title = stripHtmlToText(iss.title || iss.header || '').trim();
  const descriptionPlain = stripHtmlToText(
    iss.description || iss.issue || iss.issueNarrative || ''
  ).trim();
  const track = normalizeExecIssueFunction(iss);

  const missingFields: string[] = [];
  if (!criticality || criticality.toLowerCase() === 'tbd') {
    missingFields.push('Criticality (cannot be TBD)');
  }
  if (!processArea) {
    missingFields.push('Process Area');
  }

  const isEligible = missingFields.length === 0;
  const baseline = baselineByIssueId.get(String(iss.id).toLowerCase());

  let changeType: 'added' | 'modified' | 'unchanged' = 'unchanged';
  if (isEligible && baselineByIssueId.size > 0) {
    if (!baseline) {
      changeType = 'added';
    } else {
      const nextFn = track === 'IT' ? 'it' : 'finance';
      const changed =
        baseline.issue_header.trim() !== title ||
        baseline.issue.trim() !== descriptionPlain ||
        baseline.criticality.trim().toLowerCase() !== criticality.toLowerCase() ||
        baseline.process_area.trim().toLowerCase() !== processArea.toLowerCase() ||
        baseline.function !== nextFn;
      changeType = changed ? 'modified' : 'unchanged';
    }
  } else if (isEligible && baselineByIssueId.size === 0) {
    changeType = 'added';
  }

  return {
    issue: iss,
    issueId: iss.id,
    title: title || '(Untitled Issue)',
    descriptionPlain,
    criticality: criticality || 'TBD',
    processArea,
    track,
    isEligible,
    missingFields,
    changeType,
  };
}

export function analyzeExecutivePreFlight(params: {
  assignees: EngagementAssignee[];
  issues: Issue[];
  existingRecord: ExecutiveSummaryRecord | null;
}): ExecutivePreFlightAnalysis {
  const { assignees, issues, existingRecord } = params;
  const profile = analyzeEngagementExecAssignments(assignees);
  const activeIssues = (issues || []).filter((iss) => !isIssueExcluded(iss));

  const baselineMap = new Map<string, ExecutiveBaselineIssueSnapshot>();
  (existingRecord?.regenerationIssuesBaseline || []).forEach((snap) => {
    if (snap.issueId) {
      baselineMap.set(String(snap.issueId).toLowerCase(), snap);
    }
  });

  const evaluated = activeIssues.map((iss) =>
    evaluateIssueEligibilityForExecAi(iss, existingRecord ? baselineMap : new Map())
  );
  const eligibleIssues = evaluated.filter((item) => item.isEligible);
  const ineligibleIssues = evaluated.filter((item) => !item.isEligible);

  const isFirstGeneration = !existingRecord || Number(existingRecord.execStatusCode) === 1;
  const activeIds = new Set(eligibleIssues.map((e) => e.issueId.toLowerCase()));
  let removedCount = 0;
  if (!isFirstGeneration && baselineMap.size > 0) {
    baselineMap.forEach((_, id) => {
      if (!activeIds.has(id)) removedCount += 1;
    });
  }

  const addedCount = eligibleIssues.filter((e) => e.changeType === 'added').length;
  const modifiedCount = eligibleIssues.filter((e) => e.changeType === 'modified').length;

  const requiresRegeneration = Boolean(
    !isFirstGeneration &&
      (existingRecord?.issuesUpdateFlag || addedCount > 0 || modifiedCount > 0 || removedCount > 0)
  );

  return {
    hasAnyAssignments: profile.hasAnyAssignments,
    hasItAssignments: profile.hasItAssignments,
    hasFinOpsAssignments: profile.hasFinOpsAssignments,
    isZeroIssueAudit: activeIssues.length === 0,
    isFirstGeneration,
    requiresRegeneration,
    eligibleIssues,
    ineligibleIssues,
    addedCount,
    modifiedCount,
    removedCount,
  };
}

export function buildExecAiRequestFieldsAndSnapshots(
  selectedEligible: ExecutiveIssueEligibilityItem[]
): {
  reportFields: ExecutiveAiRequestIssueField[];
  baselineSnapshots: ExecutiveBaselineIssueSnapshot[];
} {
  const reportFields: ExecutiveAiRequestIssueField[] = [];
  const baselineSnapshots: ExecutiveBaselineIssueSnapshot[] = [];

  for (const item of selectedEligible) {
    const fnCode: 'it' | 'finance' = item.track === 'IT' ? 'it' : 'finance';
    reportFields.push({
      issue: item.descriptionPlain,
      criticality: item.criticality,
      function: fnCode,
      process_area: item.processArea,
      issue_header: item.title,
    });
    baselineSnapshots.push({
      issueId: item.issueId,
      issue_header: item.title,
      issue: item.descriptionPlain,
      criticality: item.criticality,
      function: fnCode,
      process_area: item.processArea,
    });
  }

  return { reportFields, baselineSnapshots };
}
