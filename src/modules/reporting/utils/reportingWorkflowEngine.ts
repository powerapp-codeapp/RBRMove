import { isIssueExcluded } from './issueOrdering';
import { Iar_tmrolesesiar_rolename } from '../../../generated/models/Iar_tmrolesesModel';

// ==============================================================================
// Audit Workflow Engine & Data Resolver
// Johnson & Johnson Internal Audit Reporting (IAR)
// ==============================================================================

export const assessments: any[] = [];
export const engagements: any[] = [];
export const issues: any[] = [];
export const assignments: any[] = [];
export const testProcedures: any[] = [];
export const users: any[] = [];
export const roles: any[] = [];

export const userMap = Object.fromEntries(users.map((u: any) => [u.id, u]));
export const roleMap = Object.fromEntries(roles.map((r: any) => [r.id, r]));
export const assessmentMap = Object.fromEntries(assessments.map((a: any) => [a.id, a]));

export const engagementAssignments: Record<string, any[]> = {};
assignments.forEach((asg: any) => {
  if (asg.engagementId) {
    if (!engagementAssignments[asg.engagementId]) {
      engagementAssignments[asg.engagementId] = [];
    }
    engagementAssignments[asg.engagementId].push(asg);
  }
  if (asg.jobId && asg.jobId !== asg.engagementId) {
    if (!engagementAssignments[asg.jobId]) {
      engagementAssignments[asg.jobId] = [];
    }
    engagementAssignments[asg.jobId].push(asg);
  }
});

export const getAssignmentsByEngagement = (engagementIdOrJobId: string): any[] => {
  if (!engagementIdOrJobId) return [];
  return engagementAssignments[engagementIdOrJobId] || [];
};

export const getIssuesByEngagement = (engagementIdOrJobId: string): any[] => {
  if (!engagementIdOrJobId) return [];
  return issues.filter((iss: any) =>
    iss.engagementId === engagementIdOrJobId || iss.jobId === engagementIdOrJobId
  );
};

export const getTestProceduresByEngagement = (engagementIdOrJobId: string): any[] => {
  if (!engagementIdOrJobId) return [];
  return testProcedures.filter((tp: any) =>
    tp.engagementId === engagementIdOrJobId || tp.jobId === engagementIdOrJobId
  );
};

export const getUsersByEngagementAndRole = (engagementIdOrJobId: string, roleId: string): any[] => {
  const asgs = getAssignmentsByEngagement(engagementIdOrJobId);
  const found = asgs.find((a: any) => a.roleId === roleId);
  if (found && found.users) return found.users;
  return [];
};

export const ENGAGEMENT_STATUS = {
  NOT_STARTED: 'Not Started',
  AUDIT_IN_PROGRESS: 'Audit Report Inprogress',
  AUDIT_COMPLETED: 'Audit Report Completed',
  EXEC_IN_PROGRESS: 'Executive Report Inprogress',
  COMPLETED: 'Completed'
} as const;

const EXEC_QUEUE_TIERS: Array<{
  tier: 'Staff' | 'TC' | 'Manager' | 'Director' | 'VP';
  baseRole: string;
}> = [
  { tier: 'Staff', baseRole: 'auditor' },
  { tier: 'TC', baseRole: 'team-coordinator' },
  { tier: 'Manager', baseRole: 'manager' },
  { tier: 'Director', baseRole: 'director' },
  { tier: 'VP', baseRole: 'vp' },
];

function decodeExecQueueCode(
  code?: number | null,
  track?: 'IT' | 'FinOps'
): {
  isCompleted: boolean;
  tier: 'Staff' | 'TC' | 'Manager' | 'Director' | 'VP' | null;
  baseRole: string | null;
  label: string;
} {
  const c = Number(code || 0);
  if (!c) {
    return {
      isCompleted: false,
      tier: 'Staff',
      baseRole: 'auditor',
      label: 'Executive Report',
    };
  }
  if (c === 16) {
    return {
      isCompleted: true,
      tier: null,
      baseRole: null,
      label: track ? `${track} Completed` : 'Completed',
    };
  }
  const idx = c >= 11 ? c - 11 : c >= 6 ? c - 6 : c - 1;
  const spec = EXEC_QUEUE_TIERS[Math.max(0, Math.min(4, idx))] || EXEC_QUEUE_TIERS[0];
  const family = c >= 11 ? 'Re-evaluation' : c >= 6 ? 'In Progress' : 'Pending';
  const trackPrefix = track ? `${track} ` : '';
  return {
    isCompleted: false,
    tier: spec.tier,
    baseRole: spec.baseRole,
    label: `${family} ${trackPrefix}${spec.tier}`,
  };
}

export const formatUSDateTime = (dateTimeStr?: string): string => {
  if (!dateTimeStr) return '';
  const cleanStr = dateTimeStr.replace(' ', 'T');
  const dateObj = new Date(cleanStr);
  if (isNaN(dateObj.getTime())) return dateTimeStr;

  const formattedDate = dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
  const formattedTime = dateObj.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });

  return `${formattedDate}, ${formattedTime}`;
};

const buildOwnerInitials = (name: string): string => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  return parts.map((p) => p[0]).join('').slice(0, 2).toUpperCase();
};

const getAssigneeKey = (a: { email?: string; id?: string; displayName?: string; name?: string }): string =>
  (a.email || a.id || a.displayName || a.name || '').toLowerCase().trim();

const dedupeOwnerAssignees = (list: EngagementAssignee[]): EngagementAssignee[] => {
  const map = new Map<string, EngagementAssignee>();
  for (const item of list) {
    const key = getAssigneeKey(item);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, item);
    }
  }
  const all = Array.from(map.values());
  const namedOnly = all.filter((a) => (a.displayName || a.name || '').toLowerCase() !== 'unassigned');
  return namedOnly.length > 0 ? namedOnly : all;
};

export const resolveIssueStageRole = (iss: any): {
  queueRoleLabel: string;
  baseRole: string;
  isCompleted: boolean;
  issueDomain: 'IT' | 'FinOps';
} => {
  const s = (iss?.status || '').toLowerCase().trim();
  const lvl = (iss?.currentLevel || '').toLowerCase().trim();
  const isCompleted =
    isIssueExcluded(iss) ||
    s === 'completed' ||
    s === 'signed off' ||
    lvl.includes('signed off') ||
    lvl.includes('completed');
  const issueDomain: 'IT' | 'FinOps' = isITIssue(iss) ? 'IT' : 'FinOps';

  if (s.includes('vp') || lvl.includes('vp')) {
    return { queueRoleLabel: 'Vice President', baseRole: 'vp', isCompleted, issueDomain };
  }
  if (s.includes('ready for director') || lvl.includes('ready for director')) {
    return { queueRoleLabel: 'Manager', baseRole: 'manager', isCompleted, issueDomain };
  }
  if (s.includes('director') || lvl.includes('director')) {
    return { queueRoleLabel: 'Director', baseRole: 'director', isCompleted, issueDomain };
  }
  if (s.includes('business') || lvl.includes('business') || s.includes('auditee')) {
    return { queueRoleLabel: 'Business Contact', baseRole: 'primary-business-contact', isCompleted, issueDomain };
  }
  if (s.includes('manager') || lvl.includes('manager') || s.includes('mgr')) {
    return { queueRoleLabel: 'Manager', baseRole: 'manager', isCompleted, issueDomain };
  }
  if (s.includes('tc') || lvl.includes('tc') || s.includes('coordinator')) {
    return { queueRoleLabel: 'Team Coordinator', baseRole: 'team-coordinator', isCompleted, issueDomain };
  }
  return { queueRoleLabel: 'Staff', baseRole: 'auditor', isCompleted, issueDomain };
};

export const resolveActiveIssueOwner = (
  iss: any,
  job: any,
  precomputedAssignees?: EngagementAssignee[]
): EngagementAssignee | null => {
  if (!iss) return null;
  const { baseRole, isCompleted, issueDomain } = resolveIssueStageRole(iss);
  if (isCompleted) return null;

  const assignees = precomputedAssignees ?? getEngagementAssignees(job);
  const findMatchingAssigneeByName = (nameVal: string): EngagementAssignee | undefined => {
    const clean = nameVal.toLowerCase().trim();
    if (!clean) return undefined;
    return assignees.find(
      (a) =>
        (a.displayName && a.displayName.toLowerCase().trim() === clean) ||
        (a.name && a.name.toLowerCase().trim() === clean)
    );
  };

  const explicitOwnerRaw = String(iss.currentOwner || iss.owner || '').trim();
  const hasExplicitOwner =
    Boolean(explicitOwnerRaw) &&
    explicitOwnerRaw.toLowerCase() !== 'unassigned' &&
    explicitOwnerRaw !== '-';

  const inferredDomainPrefix = issueDomain === 'IT' ? 'IT' : 'FIN';
  const inferredRoleAbbrMap: Record<string, string> = {
    auditor:
      issueDomain === 'IT'
        ? Iar_tmrolesesiar_rolename[828900000]
        : Iar_tmrolesesiar_rolename[828900001],
    'team-coordinator':
      issueDomain === 'IT'
        ? Iar_tmrolesesiar_rolename[828900002]
        : Iar_tmrolesesiar_rolename[828900003],
    manager:
      issueDomain === 'IT'
        ? Iar_tmrolesesiar_rolename[828900004]
        : Iar_tmrolesesiar_rolename[828900005],
    director:
      issueDomain === 'IT'
        ? Iar_tmrolesesiar_rolename[828900006]
        : Iar_tmrolesesiar_rolename[828900007],
    vp:
      issueDomain === 'IT'
        ? Iar_tmrolesesiar_rolename[828900008]
        : Iar_tmrolesesiar_rolename[828900009],
    'primary-business-contact': 'BIZ',
  };

  if (baseRole === 'primary-business-contact') {
    const bizName = String(
      iss.primaryBusinessOwnerName ||
        iss.primaryContact ||
        iss.accountableContact ||
        iss.businessContactName ||
        (hasExplicitOwner ? explicitOwnerRaw : '')
    ).trim();
    if (bizName && bizName.toLowerCase() !== 'unassigned') {
      return {
        id: iss.primaryBusinessOwnerId || bizName,
        name: bizName,
        displayName: bizName,
        email: iss.primaryBusinessOwnerEmail || '',
        initials: buildOwnerInitials(bizName),
        roleId: 'business-contact',
        roleName: 'Primary Business Contact',
        roleAbbr: 'BIZ',
      };
    }
  }

  if (hasExplicitOwner) {
    const matched = findMatchingAssigneeByName(explicitOwnerRaw);
    if (matched) return matched;
    return {
      id: explicitOwnerRaw,
      name: explicitOwnerRaw,
      displayName: explicitOwnerRaw,
      email: '',
      initials: buildOwnerInitials(explicitOwnerRaw),
      roleId: baseRole,
      roleName: baseRole,
      roleAbbr: inferredRoleAbbrMap[baseRole] || `${inferredDomainPrefix} Staff`,
    };
  }

  const domainMatch = assignees.find((a) => {
    const details = getRoleDetails(a.roleId || a.roleName);
    return details.baseRole === baseRole && details.domain === issueDomain;
  });
  const roleMatch =
    domainMatch ||
    assignees.find((a) => getRoleDetails(a.roleId || a.roleName).baseRole === baseRole);

  if (roleMatch) return roleMatch;

  if (baseRole === 'auditor' && iss.createdBy && String(iss.createdBy).trim()) {
    const creator = String(iss.createdBy).trim();
    const matchedCreator = findMatchingAssigneeByName(creator);
    if (matchedCreator) return matchedCreator;
    return {
      id: creator,
      name: creator,
      displayName: creator,
      email: '',
      initials: buildOwnerInitials(creator),
      roleId: baseRole,
      roleName: `${inferredDomainPrefix} Staff`,
      roleAbbr: `${inferredDomainPrefix} Staff`,
    };
  }

  return {
    id: '',
    name: 'Unassigned',
    displayName: 'Unassigned',
    email: '',
    initials: 'U',
    roleId: baseRole,
    roleName: 'Unassigned',
    roleAbbr: '',
  };
};

export const getEngagementWorkflowState = (job: any) => {
  if (!job) {
    return {
      status: ENGAGEMENT_STATUS.NOT_STARTED,
      queue: 'Staff',
      queueList: ['Staff'],
      queueVariant: 'staff',
      owners: ['Unassigned'],
      ownerAssignees: [] as EngagementAssignee[],
      ownerText: 'Unassigned',
      ownersByRole: { Staff: ['Unassigned'] } as Record<string, string[]>,
      isPendingBusiness: false,
      issuesCount: 0
    };
  }

  const jobId = job.jobId || job.id;
  const rawEngIssues = (job.issuesList && job.issuesList.length > 0)
    ? job.issuesList
    : getIssuesByEngagement(jobId);
  const engIssues = rawEngIssues.filter((iss: any) => !isIssueExcluded(iss));

  // 1. Resolve Engagement Status
  let status: string = ENGAGEMENT_STATUS.NOT_STARTED;
  const rawStatus = (job.status || '').toLowerCase();
  const rawSubStatus = (job.subStatus || job.workflowStatus || '').toLowerCase();

  if (
    rawStatus === 'completed' ||
    rawSubStatus.includes('executive report completed')
  ) {
    status = ENGAGEMENT_STATUS.COMPLETED;
  } else if (
    rawStatus.includes('executive report') ||
    rawSubStatus.includes('executive report')
  ) {
    status = ENGAGEMENT_STATUS.EXEC_IN_PROGRESS;
  } else if (
    rawStatus.includes('audit report completed') ||
    rawSubStatus.includes('audit report completed') ||
    rawStatus === 'audit report completed'
  ) {
    status = ENGAGEMENT_STATUS.AUDIT_COMPLETED;
  } else if (engIssues.length > 0 || rawStatus === 'in progress' || rawStatus.includes('audit report') || rawStatus === 'in review') {
    status = ENGAGEMENT_STATUS.AUDIT_IN_PROGRESS;
  } else {
    status = ENGAGEMENT_STATUS.NOT_STARTED;
  }

  // 2. Resolve Role Assignments for this Engagement (prefer live assignedUsers if present)
  let staffUsers: any[] = [];
  let tcUsers: any[] = [];
  let mgrUsers: any[] = [];
  let dirUsers: any[] = [];
  let vpUsers: any[] = [];
  let bizUsers: any[] = [];

  if (Array.isArray(job.assignedUsers) && job.assignedUsers.length > 0) {
    staffUsers = job.assignedUsers.filter((u: any) => {
      const { baseRole } = getRoleDetails(u.roleId || u.roleName);
      return baseRole === 'auditor';
    });
    tcUsers = job.assignedUsers.filter((u: any) => {
      const { baseRole } = getRoleDetails(u.roleId || u.roleName);
      return baseRole === 'team-coordinator';
    });
    mgrUsers = job.assignedUsers.filter((u: any) => {
      const { baseRole } = getRoleDetails(u.roleId || u.roleName);
      return baseRole === 'manager';
    });
    dirUsers = job.assignedUsers.filter((u: any) => {
      const { baseRole } = getRoleDetails(u.roleId || u.roleName);
      return baseRole === 'director';
    });
    vpUsers = job.assignedUsers.filter((u: any) => {
      const { baseRole } = getRoleDetails(u.roleId || u.roleName);
      return baseRole === 'vp';
    });
  } else if (Array.isArray(job.roster) && job.roster.length > 0) {
    for (const r of job.roster) {
      const { baseRole } = getRoleDetails(r.role);
      const uList = Array.isArray(r.users) ? r.users : [];
      if (baseRole === 'auditor') staffUsers.push(...uList);
      else if (baseRole === 'team-coordinator') tcUsers.push(...uList);
      else if (baseRole === 'manager') mgrUsers.push(...uList);
      else if (baseRole === 'director') dirUsers.push(...uList);
      else if (baseRole === 'vp') vpUsers.push(...uList);
    }
  }

  // Fallback to static helper if still empty
  if (staffUsers.length === 0) staffUsers = getUsersByEngagementAndRole(jobId, 'it-auditor').concat(getUsersByEngagementAndRole(jobId, 'finops-auditor'));
  if (tcUsers.length === 0) tcUsers = getUsersByEngagementAndRole(jobId, 'it-team-coordinator').concat(getUsersByEngagementAndRole(jobId, 'finops-team-coordinator'));
  if (mgrUsers.length === 0) mgrUsers = getUsersByEngagementAndRole(jobId, 'it-manager').concat(getUsersByEngagementAndRole(jobId, 'finops-manager'));
  if (dirUsers.length === 0) dirUsers = getUsersByEngagementAndRole(jobId, 'it-director').concat(getUsersByEngagementAndRole(jobId, 'finops-director'));
  if (vpUsers.length === 0) vpUsers = getUsersByEngagementAndRole(jobId, 'it-vp').concat(getUsersByEngagementAndRole(jobId, 'finops-vp'));
  if (bizUsers.length === 0) bizUsers = getUsersByEngagementAndRole(jobId, 'business-contact');

  const toEngagementAssignees = (rawList: any[], fallbackBaseRole: string): EngagementAssignee[] => {
    const fallbackAbbrMap: Record<string, string> = {
      auditor: Iar_tmrolesesiar_rolename[828900000],
      'team-coordinator': Iar_tmrolesesiar_rolename[828900002],
      manager: Iar_tmrolesesiar_rolename[828900004],
      director: Iar_tmrolesesiar_rolename[828900006],
      vp: Iar_tmrolesesiar_rolename[828900008],
      'primary-business-contact': 'BIZ',
    };
    const results: EngagementAssignee[] = [];
    for (const u of rawList) {
      const displayName = String(u?.displayName || u?.name || '').trim();
      if (!displayName) continue;
      const roleId = String(u?.roleId || u?.roleName || fallbackBaseRole);
      const roleName = String(u?.roleName || fallbackBaseRole);
      const matched = allAssignees.find(
        (a) =>
          (u?.email && a.email && u.email.toLowerCase().trim() === a.email.toLowerCase().trim()) ||
          a.displayName.toLowerCase().trim() === displayName.toLowerCase()
      );
      results.push(
        matched || {
          id: String(u?.id || displayName),
          name: displayName,
          displayName,
          email: String(u?.email || ''),
          initials: u?.initials || buildOwnerInitials(displayName),
          roleId,
          roleName,
          roleAbbr: u?.roleAbbr || getRoleAbbreviation(roleId || roleName) || fallbackAbbrMap[fallbackBaseRole] || Iar_tmrolesesiar_rolename[828900000],
        }
      );
    }
    return dedupeOwnerAssignees(results);
  };

  const allAssignees = getEngagementAssignees(job);
  const staffAssignees = toEngagementAssignees(staffUsers, 'auditor');
  const tcAssignees = toEngagementAssignees(tcUsers, 'team-coordinator');
  const dirAssignees = toEngagementAssignees(dirUsers, 'director');
  const mgrAssignees = toEngagementAssignees(mgrUsers, 'manager');
  const vpAssignees = toEngagementAssignees(vpUsers, 'vp');

  const defaultDir = dirAssignees.length > 0 ? dirAssignees.map((u) => u.displayName) : ['Unassigned'];

  const buildZeroActiveIssuesState = (resolvedStatus: string) => {
    const fallbackTiers: Array<{
      assignees: EngagementAssignee[];
      queueLabel: string;
      variant: string;
    }> = [
      { assignees: staffAssignees, queueLabel: 'Staff', variant: 'staff' },
      { assignees: tcAssignees, queueLabel: 'Team Coordinator', variant: 'team-coordinator' },
      { assignees: mgrAssignees, queueLabel: 'Manager', variant: 'manager' },
      { assignees: dirAssignees, queueLabel: 'Director', variant: 'director' },
      { assignees: vpAssignees, queueLabel: 'Vice President', variant: 'vp' },
    ];
    const matchedTier =
      fallbackTiers.find((tier) => tier.assignees.length > 0) || fallbackTiers[0];
    const resolvedOwners =
      matchedTier.assignees.length > 0
        ? matchedTier.assignees.map((u) => u.displayName)
        : ['Unassigned'];

    return {
      status: resolvedStatus,
      queue: matchedTier.queueLabel,
      queueList: [matchedTier.queueLabel],
      queueVariant: matchedTier.variant,
      owners: resolvedOwners,
      ownerAssignees: matchedTier.assignees,
      ownerText: resolvedOwners.join(', '),
      ownersByRole: { [matchedTier.queueLabel]: resolvedOwners },
      isPendingBusiness: false,
      issuesCount: 0,
    };
  };

  // Rule A: Completed -> Closed / Finalized
  if (status === ENGAGEMENT_STATUS.COMPLETED) {
    return {
      status,
      queue: 'Closed',
      queueList: ['Closed'],
      queueVariant: 'completed',
      owners: [],
      ownerAssignees: [] as EngagementAssignee[],
      ownerText: '',
      ownersByRole: {},
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  // Rule A.2 & B.1: Audit Report Completed / Executive Report Inprogress -> resolve pending role per track (IT & FinOps)
  if (status === ENGAGEMENT_STATUS.AUDIT_COMPLETED || status === ENGAGEMENT_STATUS.EXEC_IN_PROGRESS) {
    const execSummary = job?.executiveReportSummary;
    type ExecTrackQueueEntry = {
      track: 'IT' | 'FinOps';
      tier: 'Staff' | 'TC' | 'Manager' | 'Director' | 'VP';
      label: string;
      owner?: EngagementAssignee;
    };
    const trackEntries: ExecTrackQueueEntry[] = [];

    const resolveInitialTierForTrack = (track: 'IT' | 'FinOps') => {
      for (const spec of EXEC_QUEUE_TIERS) {
        const domainMatch = allAssignees.find((a) => {
          const det = getRoleDetails(a.roleId || a.roleName || a.roleAbbr);
          return det.baseRole === spec.baseRole && det.domain === track;
        });
        if (domainMatch) {
          return { tier: spec.tier, baseRole: spec.baseRole, owner: domainMatch };
        }
      }
      for (const spec of EXEC_QUEUE_TIERS) {
        const sharedMatch = allAssignees.find((a) => {
          const det = getRoleDetails(a.roleId || a.roleName || a.roleAbbr);
          return det.baseRole === spec.baseRole && (det.domain === 'All' || det.domain === 'General');
        });
        if (sharedMatch) {
          return { tier: spec.tier, baseRole: spec.baseRole, owner: sharedMatch };
        }
      }
      return null;
    };

    const resolveTrackEntry = (
      track: 'IT' | 'FinOps',
      rawCode?: number | null,
      ownerId?: string,
      ownerName?: string
    ) => {
      const c = Number(rawCode || 0);
      if (c > 0) {
        const dec = decodeExecQueueCode(c, track);
        if (dec.isCompleted || !dec.tier) return;
        const normOwnerId = (ownerId || '').replace(/[{}]/g, '').toLowerCase().trim();
        let matched =
          (normOwnerId &&
            allAssignees.find(
              (a) => (a.id || '').replace(/[{}]/g, '').toLowerCase().trim() === normOwnerId
            )) ||
          (dec.baseRole
            ? allAssignees.find((a) => {
                const det = getRoleDetails(a.roleId || a.roleName || a.roleAbbr);
                return det.baseRole === dec.baseRole && (det.domain === track || det.domain === 'All' || det.domain === 'General');
              })
            : undefined);
        if (!matched && ownerName) {
          matched = {
            id: ownerId || `${track}-${dec.tier}`,
            name: ownerName,
            displayName: ownerName,
            email: '',
            initials: buildOwnerInitials(ownerName),
            roleId: `${track} ${dec.tier}`.trim(),
            roleName: `${track} ${dec.tier}`.trim(),
            roleAbbr: `${track === 'FinOps' ? 'FN' : 'IT'} ${dec.tier}`.trim(),
          };
        }
        trackEntries.push({ track, tier: dec.tier, label: dec.label, owner: matched });
        return;
      }

      const init = resolveInitialTierForTrack(track);
      if (init) {
        trackEntries.push({
          track,
          tier: init.tier,
          label: `Pending ${track} ${init.tier}`,
          owner: init.owner,
        });
      }
    };

    resolveTrackEntry('IT', execSummary?.itWorkflowStatusCode, execSummary?.itCurrentOwnerId, execSummary?.itCurrentOwnerName);
    resolveTrackEntry('FinOps', execSummary?.finOpsWorkflowStatusCode, execSummary?.finOpsCurrentOwnerId, execSummary?.finOpsCurrentOwnerName);

    const queueList: string[] = [];
    const execOwners: EngagementAssignee[] = [];
    const ownersByRole: Record<string, string[]> = {};

    for (const spec of EXEC_QUEUE_TIERS) {
      const matchingEntries = trackEntries.filter((e) => e.tier === spec.tier);
      if (matchingEntries.length === 0) continue;

      const label =
        matchingEntries.length === 1
          ? matchingEntries[0].label
          : `${matchingEntries[0].label} / ${matchingEntries[1].label}`;
      queueList.push(label);

      const tierOwners = dedupeOwnerAssignees(
        matchingEntries.map((e) => e.owner).filter((o): o is EngagementAssignee => Boolean(o))
      );
      if (tierOwners.length > 0) {
        execOwners.push(...tierOwners);
        ownersByRole[label] = tierOwners.map((o) => o.displayName || o.name);
      }
    }

    if (queueList.length === 0) {
      queueList.push(dirAssignees.length > 0 ? 'Director' : 'Executive Report');
    }
    const dedupedExecOwners = dedupeOwnerAssignees(execOwners);
    const resolvedOwners = dedupedExecOwners.length > 0 ? dedupedExecOwners : dirAssignees;
    const ownerNames = resolvedOwners.length > 0 ? resolvedOwners.map((o) => o.displayName || o.name) : ['Unassigned'];

    return {
      status,
      queue: queueList.join(' | '),
      queueList,
      queueVariant: status === ENGAGEMENT_STATUS.AUDIT_COMPLETED ? 'audit-completed' : 'exec-inprogress',
      owners: ownerNames,
      ownerAssignees: resolvedOwners,
      ownerText: ownerNames.join(', '),
      ownersByRole: Object.keys(ownersByRole).length > 0 ? ownersByRole : { Director: defaultDir },
      isPendingBusiness: false,
      issuesCount: engIssues.length,
    };
  }

  // Rule B.2: Not Started or all issues excluded (0 active issues) -> Staff (cascading if unassigned)
  if (status === ENGAGEMENT_STATUS.NOT_STARTED || engIssues.length === 0) {
    return buildZeroActiveIssuesState(status);
  }

  // Rule C: Report-Level Executive Review Gates (VP & Director)
  const isAllVP = engIssues.length > 0 && engIssues.every((iss: any) => (iss.status || '').toLowerCase().includes('vp'));
  if (isAllVP) {
    const issueVpOwners = dedupeOwnerAssignees(
      engIssues
        .map((iss: any) => resolveActiveIssueOwner(iss, job, allAssignees))
        .filter((o: EngagementAssignee | null): o is EngagementAssignee => Boolean(o))
    );
    const activeVpOwners = issueVpOwners.length > 0 ? issueVpOwners : vpAssignees;
    const activeVpNames = activeVpOwners.length > 0 ? activeVpOwners.map((o) => o.displayName) : ['Unassigned'];
    return {
      status,
      queue: 'Vice President',
      queueList: ['Vice President'],
      queueVariant: 'vp',
      owners: activeVpNames,
      ownerAssignees: activeVpOwners,
      ownerText: activeVpNames.join(', '),
      ownersByRole: { 'Vice President': activeVpNames },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  const isAllDirector = engIssues.length > 0 && engIssues.every((iss: any) => {
    const s = (iss.status || '').toLowerCase();
    return s.includes('pending director') || (s.includes('director') && !s.includes('ready'));
  });
  if (isAllDirector) {
    const issueDirOwners = dedupeOwnerAssignees(
      engIssues
        .map((iss: any) => resolveActiveIssueOwner(iss, job, allAssignees))
        .filter((o: EngagementAssignee | null): o is EngagementAssignee => Boolean(o))
    );
    const activeDirOwners = issueDirOwners.length > 0 ? issueDirOwners : dirAssignees;
    const activeDirNames = activeDirOwners.length > 0 ? activeDirOwners.map((o) => o.displayName) : ['Unassigned'];
    return {
      status,
      queue: 'Director',
      queueList: ['Director'],
      queueVariant: 'director',
      owners: activeDirNames,
      ownerAssignees: activeDirOwners,
      ownerText: activeDirNames.join(', '),
      ownersByRole: { Director: activeDirNames },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  // Rule E: Pre-Director Distributed Issue Workflow (owners derived strictly from active open issues)
  const ROLE_ORDER = ['Staff', 'Team Coordinator', 'Manager', 'Business Contact', 'Director', 'Vice President'];
  const activeRolesSet = new Set<string>();
  const roleOwnersMap: Record<string, EngagementAssignee[]> = {};
  const allOpenIssueOwners: EngagementAssignee[] = [];

  engIssues.forEach((iss: any) => {
    const s = ((iss.status || '') + ' ' + (iss.currentLevel || '')).toLowerCase();
    const { queueRoleLabel, isCompleted } = resolveIssueStageRole(iss);
    if (isCompleted) return;

    const ownerObj = resolveActiveIssueOwner(iss, job, allAssignees);
    if (ownerObj) {
      allOpenIssueOwners.push(ownerObj);
    }

    if (s.includes('waiting other') || s.includes('waiting on other')) {
      return;
    }

    activeRolesSet.add(queueRoleLabel);
    if (ownerObj) {
      if (!roleOwnersMap[queueRoleLabel]) {
        roleOwnersMap[queueRoleLabel] = [];
      }
      roleOwnersMap[queueRoleLabel].push(ownerObj);
    }
  });

  if (activeRolesSet.size === 0) {
    activeRolesSet.add('Manager');
    if (allOpenIssueOwners.length === 0 && mgrAssignees.length > 0) {
      allOpenIssueOwners.push(...mgrAssignees);
    }
  }

  const queueList = ROLE_ORDER.filter((role) => activeRolesSet.has(role));
  const queueText = queueList.join(', ');

  const activeOwnerAssignees = dedupeOwnerAssignees(allOpenIssueOwners);
  const resolvedOwners = activeOwnerAssignees.length > 0
    ? activeOwnerAssignees.map((o) => o.displayName)
    : ['Unassigned'];
  const ownersByRole: Record<string, string[]> = {};
  queueList.forEach((role) => {
    const deduped = dedupeOwnerAssignees(roleOwnersMap[role] || []);
    ownersByRole[role] = deduped.length > 0 ? deduped.map((o) => o.displayName) : ['Unassigned'];
  });

  const queueVariant = queueList.length === 1 ? queueList[0].toLowerCase().replace(' ', '-') : 'multi-role';

  return {
    status,
    queue: queueText,
    queueList,
    queueVariant,
    owners: resolvedOwners,
    ownerAssignees: activeOwnerAssignees,
    ownerText: resolvedOwners.join(', '),
    ownersByRole,
    isPendingBusiness: activeRolesSet.has('Business Contact'),
    issuesCount: engIssues.length
  };
};

export const getRoleDetails = (roleId?: string) => {
  const r = (roleId || '').trim();
  const rUpper = r.toUpperCase();
  const rLower = r.toLowerCase();

  // 1. Direct Dataverse LogicKey & TM ID mappings (per DATAVERSE_SCHEMA_SPEC & FRD_REPORTING_MODULE)
  // ITS / TM-2 / 1: IT Audit Staff
  if (rUpper === 'ITS' || rUpper === 'TM-2' || rUpper === '1') {
    return { domain: 'IT', baseRole: 'auditor' };
  }
  // FIS / TM-3 / 2: Financial Audit Staff
  if (rUpper === 'FIS' || rUpper === 'TM-3' || rUpper === '2') {
    return { domain: 'FinOps', baseRole: 'auditor' };
  }
  // ITT / TM-4 / 3: IT Team Coordinator
  if (rUpper === 'ITT' || rUpper === 'TM-4' || rUpper === '3') {
    return { domain: 'IT', baseRole: 'team-coordinator' };
  }
  // FIT / TM-5 / 4: Financial Team Coordinator
  if (rUpper === 'FIT' || rUpper === 'TM-5' || rUpper === '4') {
    return { domain: 'FinOps', baseRole: 'team-coordinator' };
  }
  // ITM / TM-6 / 5: IT Audit Manager
  if (rUpper === 'ITM' || rUpper === 'TM-6' || rUpper === '5') {
    return { domain: 'IT', baseRole: 'manager' };
  }
  // FIM / TM-7 / 6: Financial Audit Manager
  if (rUpper === 'FIM' || rUpper === 'TM-7' || rUpper === '6') {
    return { domain: 'FinOps', baseRole: 'manager' };
  }
  // ITD / TM-8 / 7: IT Audit Director
  if (rUpper === 'ITD' || rUpper === 'TM-8' || rUpper === '7') {
    return { domain: 'IT', baseRole: 'director' };
  }
  // FID / TM-9 / 8: Financial Audit Director
  if (rUpper === 'FID' || rUpper === 'TM-9' || rUpper === '8') {
    return { domain: 'FinOps', baseRole: 'director' };
  }
  // ITV / TM-10 / 9: IT Vice President
  if (rUpper === 'ITV' || rUpper === 'TM-10' || rUpper === '9') {
    return { domain: 'IT', baseRole: 'vp' };
  }
  // FVP / TM-12 / 10: Financial Audit VP
  if (rUpper === 'FVP' || rUpper === 'TM-12' || rUpper === '10') {
    return { domain: 'FinOps', baseRole: 'vp' };
  }

  // 2. String-based matching for human-readable role labels and legacy role keys
  const isIT = rLower.includes('it-') || rLower.startsWith('it') || rLower.includes(' it');
  const isFinOps = rLower.includes('finops') || rLower.includes('fin') || rLower.startsWith('fi');
  const domain = isIT ? 'IT' : isFinOps ? 'FinOps' : 'All';

  let baseRole = 'unknown';
  if (rLower.includes('auditor') || rLower.includes('staff')) baseRole = 'auditor';
  else if (rLower.includes('coordinator') || rLower.includes('team-coordinator') || rLower.includes('tc')) baseRole = 'team-coordinator';
  else if (rLower.includes('manager') || rLower.includes('mgr')) baseRole = 'manager';
  else if (rLower.includes('director') || rLower.includes('dir')) baseRole = 'director';
  else if (rLower.includes('vp') || rLower.includes('president')) baseRole = 'vp';
  else if (rLower.includes('business') || rLower.includes('contact') || rLower.includes('owner')) baseRole = 'primary-business-contact';

  return { domain, baseRole };
};

export const isITIssue = (iss: any): boolean => {
  if (!iss) return false;
  const func = (iss.function || iss.functionType || iss.tech || '').trim().toUpperCase();
  if (func.includes('FINOPS') || func.includes('FIN')) return false;
  if (func.includes('IT')) return true;
  return false;
};

export const isManagerCompletedStatus = (status?: string | null): boolean => {
  const s = String(status || '').toLowerCase().trim();
  return (
    s === 'manager completed' ||
    s === 'review completed manager' ||
    s.includes('review completed manager') ||
    s.includes('manager completed (waiting') ||
    s.includes('waiting for other') ||
    s.includes('ready for director')
  );
};

export const isDirectorCompletedStatus = (status?: string | null): boolean => {
  const s = String(status || '').toLowerCase().trim();
  return s === 'director completed';
};

export const isSameFunctionForRole = (issue: any, userRole?: string): boolean => {
  if (!issue || !userRole) return true;
  const { domain } = getRoleDetails(userRole);
  if (domain === 'IT') return isITIssue(issue);
  if (domain === 'FinOps') return !isITIssue(issue);
  return true;
};

export const derivePendingStatusForRole = (userRole?: string): string => {
  const { baseRole } = getRoleDetails(userRole);
  if (baseRole === 'vp') return 'Pending VP';
  if (baseRole === 'director') return 'Pending Director';
  if (baseRole === 'manager') return 'Pending Manager';
  if (baseRole === 'team-coordinator') return 'Pending TC';
  return 'Pending Staff';
};

export const deriveInProgressStatusForRole = (userRole?: string): string => {
  const { baseRole } = getRoleDetails(userRole);
  if (baseRole === 'vp') return 'In progress VP';
  if (baseRole === 'director') return 'In progress Director';
  if (baseRole === 'manager') return 'In Progress Manager';
  if (baseRole === 'team-coordinator') return 'In progress TC';
  return 'In progress Staff';
};

export const deriveReevaluationStatusForRole = (userRole?: string): string => {
  const { baseRole } = getRoleDetails(userRole);
  if (baseRole === 'vp') return 'Re-evaluation VP';
  if (baseRole === 'director') return 'Re-evaluation Director';
  if (baseRole === 'manager') return 'Re-evaluation Manager';
  if (baseRole === 'team-coordinator') return 'Re-evaluation TC';
  return 'Re-evaluation Staff';
};

export const isIssueNeedingUserAction = (iss: any, role?: string): boolean => {
  if (!iss) return false;
  const { domain, baseRole } = getRoleDetails(role);

  // Business role check: only issues pending with business (excluding soft-excluded)
  if (
    baseRole === 'primary-business-contact' ||
    (role || '').toLowerCase().includes('business') ||
    (role || '').toLowerCase().includes('contact')
  ) {
    if (isIssueExcluded(iss)) return false;
    const statusLower = (iss.status || '').toLowerCase();
    const levelLower = (iss.currentLevel || '').toLowerCase();
    const targetRole = (iss.currentRoleTarget || '').toLowerCase();
    return statusLower.includes('business') || levelLower.includes('business') || targetRole.includes('business');
  }

  // Completed, Excluded, Manager Completed, Director Completed, or Waiting issues do not require per-issue workpaper action
  const statusLower = (iss.status || '').toLowerCase().trim();
  const levelLower = (iss.currentLevel || '').toLowerCase().trim();
  if (
    isIssueExcluded(iss) ||
    statusLower === 'completed' ||
    statusLower === 'signed off' ||
    isManagerCompletedStatus(statusLower) ||
    isDirectorCompletedStatus(statusLower) ||
    (levelLower.includes('signed off') && baseRole !== 'vp')
  ) {
    return false;
  }

  // Pending Business Manager belongs exclusively to Business Contact, never Audit team
  if (statusLower.includes('business') || levelLower.includes('business')) {
    return false;
  }

  // Domain check (IT vs FinOps)
  const itIssue = isITIssue(iss);
  if (domain === 'IT' && !itIssue) return false;
  if (domain === 'FinOps' && itIssue) return false;

  // Role target check
  const targetRole = (iss.currentRoleTarget || '').toLowerCase();

  if (baseRole === 'auditor') {
    return (
      targetRole === 'auditor' ||
      levelLower.includes('auditor') ||
      levelLower.includes('draft') ||
      statusLower === 'drafting' ||
      statusLower === 'draft' ||
      statusLower.includes('staff')
    );
  }

  if (baseRole === 'team-coordinator') {
    return (
      targetRole === 'team-coordinator' ||
      targetRole === 'tc' ||
      (!statusLower.includes('manager') && (levelLower.includes('coordinator') || levelLower.includes('tc') || statusLower.includes('tc') || statusLower.includes('coordinator'))) ||
      statusLower === 'in review' ||
      statusLower === 'tc review'
    );
  }

  if (baseRole === 'manager') {
    return (
      targetRole === 'manager' ||
      statusLower === 'pending manager' ||
      statusLower === 'in progress manager' ||
      statusLower === 're-evaluation manager' ||
      statusLower === 'manager review' ||
      statusLower.includes('pending sign-off')
    );
  }

  if (baseRole === 'director') {
    return (
      targetRole === 'director' ||
      (!isManagerCompletedStatus(statusLower) &&
        !isDirectorCompletedStatus(statusLower) &&
        (levelLower.includes('director') || statusLower.includes('director'))) ||
      statusLower.includes('in executive review')
    );
  }

  if (baseRole === 'vp') {
    return (
      targetRole === 'vp' ||
      levelLower.includes('vp') ||
      statusLower.includes('vp') ||
      statusLower.includes('pending executive')
    );
  }

  return targetRole === baseRole;
};

export const isAuditNeedingAction = (
  job: any,
  role?: string,
  userEmail?: string,
  userId?: string,
  userName?: string
): boolean => {
  if (!job) return false;
  const { baseRole } = getRoleDetails(role);
  if (baseRole === 'unknown') return false;

  const wf = getEngagementWorkflowState(job);
  if (wf.status === ENGAGEMENT_STATUS.COMPLETED) return false;

  // 1. Not Started or Audit Report Inprogress with 0 active issues (e.g., all issues excluded):
  // Engagement needs Staff (or lowest assigned tier) drafting / Executive Summary action.
  if (
    wf.status === ENGAGEMENT_STATUS.NOT_STARTED ||
    (wf.status === ENGAGEMENT_STATUS.AUDIT_IN_PROGRESS && wf.issuesCount === 0)
  ) {
    if (wf.ownerAssignees.length > 0) {
      return wf.ownerAssignees.some(
        (owner) => getRoleDetails(owner.roleId || owner.roleName).baseRole === baseRole
      );
    }
    return baseRole === 'auditor';
  }

  // 2. Executive / Post-Audit Report stage alignment (Dual-Track IT + FinOps Queue Matching)
  if (wf.status === ENGAGEMENT_STATUS.EXEC_IN_PROGRESS || wf.status === ENGAGEMENT_STATUS.AUDIT_COMPLETED) {
    const execSummary = job.executiveReportSummary;
    const { domain } = getRoleDetails(role);
    const callerTrack: 'IT' | 'FinOps' = domain === 'FinOps' ? 'FinOps' : 'IT';
    if (
      execSummary &&
      (execSummary.itWorkflowStatusCode !== undefined || execSummary.finOpsWorkflowStatusCode !== undefined)
    ) {
      const trackStatusCode =
        callerTrack === 'IT' ? execSummary.itWorkflowStatusCode : execSummary.finOpsWorkflowStatusCode;
      if (trackStatusCode && trackStatusCode > 0) {
        const decodedTrack = decodeExecQueueCode(trackStatusCode, callerTrack);
        if (!decodedTrack.isCompleted && decodedTrack.baseRole === baseRole) {
          return true;
        }
        const normUserId = (userId || '').replace(/[{}]/g, '').toLowerCase().trim();
        const trackOwnerId = (
          (callerTrack === 'IT' ? execSummary.itCurrentOwnerId : execSummary.finOpsCurrentOwnerId) || ''
        )
          .replace(/[{}]/g, '')
          .toLowerCase()
          .trim();
        const trackOwnerName = (
          (callerTrack === 'IT' ? execSummary.itCurrentOwnerName : execSummary.finOpsCurrentOwnerName) || ''
        )
          .toLowerCase()
          .trim();
        const normUserName = (userName || '').toLowerCase().trim();
        const normUserEmail = (userEmail || '').toLowerCase().trim();
        if (!decodedTrack.isCompleted) {
          if (normUserId && trackOwnerId && normUserId === trackOwnerId) return true;
          if (normUserName && trackOwnerName && normUserName === trackOwnerName) return true;
          if (normUserEmail && trackOwnerName && normUserEmail === trackOwnerName) return true;
        }
        return false;
      }
    }
    if (wf.ownerAssignees.length > 0) {
      return wf.ownerAssignees.some((owner) => {
        const det = getRoleDetails(owner.roleId || owner.roleName);
        return det.baseRole === baseRole && (det.domain === callerTrack || det.domain === 'All' || det.domain === 'General');
      });
    }
    return baseRole === 'director';
  }

  // 3. Report-level batch readiness & per-issue action checks:
  // - Manager: keep engagement in "My Action Audits" when all active issues across IT + FinOps are Manager Completed (ready to Submit to Director)
  // - Director: keep engagement in "My Action Audits" when all active issues in Director's function are at Director stage / Director Completed (ready to Submit to VP / Sign Off)
  const activeIssues = (job.issuesList || []).filter((iss: any) => !isIssueExcluded(iss));
  if (
    baseRole === 'manager' &&
    activeIssues.length > 0 &&
    activeIssues.every((iss: any) => isManagerCompletedStatus(iss.status))
  ) {
    return true;
  }
  if (baseRole === 'director') {
    const fnActiveIssues = activeIssues.filter((iss: any) => isSameFunctionForRole(iss, role));
    if (
      fnActiveIssues.length > 0 &&
      fnActiveIssues.every((iss: any) => {
        const s = String(iss.status || '').toLowerCase().trim();
        return (
          s === 'pending director' ||
          s === 'in progress director' ||
          s === 're-evaluation director' ||
          s === 'director completed'
        );
      })
    ) {
      return true;
    }
  }
  return (job.issuesList || []).some((iss: any) => isIssueNeedingUserAction(iss, role));
};

const matchesExactUserIdentity = (
  u: any,
  targetEmail: string,
  targetId: string,
  targetName: string
): boolean => {
  if (!u) return false;
  const uEmail = String(u.email || u.internalemailaddress || u.useremailid || '').toLowerCase().trim();
  if (uEmail && targetEmail && uEmail === targetEmail) {
    return true;
  }
  const uId = String(u.id || u.systemUserId || u.systemuserid || u.asgId || '').toLowerCase().replace(/[{}]/g, '').trim();
  if (uId && targetId && uId === targetId) {
    return true;
  }
  const uName = String(u.name || u.displayName || u.fullname || '').toLowerCase().trim();
  if (uName && targetName && uName === targetName) {
    return true;
  }
  return false;
};

/**
 * Checks if a given user (by email, ID, or name) is assigned to the engagement,
 * either in iar_securityassignmentses roster, as lead owner, or as business contact.
 */
export const isUserAssignedToEngagement = (
  job: any,
  userEmail?: string,
  userId?: string,
  userName?: string
): boolean => {
  if (!job || (!userEmail && !userId && !userName)) return false;
  const targetEmail = (userEmail || '').toLowerCase().trim();
  const targetId = (userId || '').toLowerCase().replace(/[{}]/g, '').trim();
  const targetName = (userName || '').toLowerCase().trim();

  // 0. Check in live Dataverse assignedUsers on the job
  if (Array.isArray(job.assignedUsers) && job.assignedUsers.length > 0) {
    if (job.assignedUsers.some((u: any) => matchesExactUserIdentity(u, targetEmail, targetId, targetName))) {
      return true;
    }
  }

  // 0b. Check in live Dataverse roster
  if (Array.isArray(job.roster) && job.roster.length > 0) {
    const inRoster = job.roster.some((r: any) =>
      Array.isArray(r.users) && r.users.some((u: any) => matchesExactUserIdentity(u, targetEmail, targetId, targetName))
    );
    if (inRoster) return true;
  }

  const engId = job.jobId || job.id || job.engagementId;
  const asgs = getAssignmentsByEngagement(engId);

  // 1. Check in security assignments roster
  const inAssignments = asgs.some((a: any) => {
    if (a.userIds && targetId && a.userIds.some((id: string) => String(id).toLowerCase().replace(/[{}]/g, '').trim() === targetId)) return true;
    if (a.users && Array.isArray(a.users)) {
      return a.users.some((u: any) => matchesExactUserIdentity(u, targetEmail, targetId, targetName));
    }
    return false;
  });
  if (inAssignments) return true;

  // 2. Check in engagement direct metadata (leadOwner, businessContactId)
  if (job.businessContactId && targetId && String(job.businessContactId).toLowerCase().replace(/[{}]/g, '').trim() === targetId) return true;
  if (job.leadOwner) {
    const lo = String(job.leadOwner).toLowerCase().trim();
    if (targetEmail && lo === targetEmail) return true;
    if (targetName && lo === targetName) return true;
  }

  // 3. Check in engagement issues (primaryBusinessOwner, businessContactId)
  const issuesList: any[] = job.issuesList || getIssuesByEngagement(engId);
  const inIssues = issuesList.some((iss: any) => {
    if (iss.businessContactId && targetId && String(iss.businessContactId).toLowerCase().replace(/[{}]/g, '').trim() === targetId) return true;
    if (iss.primaryBusinessOwner) {
      const pbo = String(iss.primaryBusinessOwner).toLowerCase().trim();
      if (targetEmail && pbo === targetEmail) return true;
      if (targetName && pbo === targetName) return true;
    }
    return false;
  });

  return inIssues;
};

/**
 * Returns the specific role assigned to a user on an engagement (e.g. 'it-auditor', 'it-manager').
 */
export const getUserRoleOnEngagement = (
  job: any,
  userEmail?: string,
  userId?: string,
  userName?: string
): string | null => {
  if (!job || (!userEmail && !userId && !userName)) return null;
  const targetEmail = (userEmail || '').toLowerCase().trim();
  const targetId = (userId || '').toLowerCase().replace(/[{}]/g, '').trim();
  const targetName = (userName || '').toLowerCase().trim();

  // 0. Check in live Dataverse assignedUsers on the job
  if (Array.isArray(job.assignedUsers) && job.assignedUsers.length > 0) {
    const matched = job.assignedUsers.find((u: any) => matchesExactUserIdentity(u, targetEmail, targetId, targetName));
    if (matched) return matched.roleId || matched.roleName || null;
  }

  // 0b. Check in live Dataverse roster
  if (Array.isArray(job.roster) && job.roster.length > 0) {
    for (const r of job.roster) {
      if (Array.isArray(r.users)) {
        const matched = r.users.find((u: any) => matchesExactUserIdentity(u, targetEmail, targetId, targetName));
        if (matched) return matched.roleId || matched.roleName || r.role || null;
      }
    }
  }

  const engId = job.jobId || job.id || job.engagementId;
  const asgs = getAssignmentsByEngagement(engId);

  for (const a of asgs) {
    const isMatch =
      (a.userIds && targetId && a.userIds.some((id: string) => String(id).toLowerCase().replace(/[{}]/g, '').trim() === targetId)) ||
      (a.users && a.users.some((u: any) => matchesExactUserIdentity(u, targetEmail, targetId, targetName)));
    if (isMatch) {
      return a.roleId || a.roleName || null;
    }
  }

  if (job.businessContactId && targetId && String(job.businessContactId).toLowerCase().replace(/[{}]/g, '').trim() === targetId) return 'business-contact';
  return null;
};

export interface EngagementAssignee {
  id: string;
  name: string;
  displayName: string;
  email: string;
  initials: string;
  roleId: string;
  roleName: string;
  roleAbbr: string;
}

export const getRoleAbbreviation = (roleIdOrName?: any): string => {
  if (roleIdOrName === undefined || roleIdOrName === null || roleIdOrName === '') {
    return Iar_tmrolesesiar_rolename[828900000];
  }
  const r = String(roleIdOrName).trim();

  // Direct Dataverse Choice numeric value lookup (828900000..828900009)
  const numericChoice = Number(r);
  if (!Number.isNaN(numericChoice) && (Iar_tmrolesesiar_rolename as Record<number, string>)[numericChoice]) {
    return (Iar_tmrolesesiar_rolename as Record<number, string>)[numericChoice];
  }

  const rUpper = r.toUpperCase();
  const rLower = r.toLowerCase();

  // 1. Direct Dataverse LogicKey & TM ID lookups -> Dataverse Choice labels (Iar_tmrolesesiar_rolename)
  if (rUpper === 'ITS' || rUpper === 'TM-2' || rUpper === '1') return Iar_tmrolesesiar_rolename[828900000]; // IT Staff
  if (rUpper === 'FIS' || rUpper === 'TM-3' || rUpper === '2') return Iar_tmrolesesiar_rolename[828900001]; // FIN Staff
  if (rUpper === 'ITT' || rUpper === 'TM-4' || rUpper === '3') return Iar_tmrolesesiar_rolename[828900002]; // IT TC
  if (rUpper === 'FIT' || rUpper === 'TM-5' || rUpper === '4') return Iar_tmrolesesiar_rolename[828900003]; // FIN TC
  if (rUpper === 'ITM' || rUpper === 'TM-6' || rUpper === '5') return Iar_tmrolesesiar_rolename[828900004]; // IT MGR
  if (rUpper === 'FIM' || rUpper === 'TM-7' || rUpper === '6') return Iar_tmrolesesiar_rolename[828900005]; // FIN MGR
  if (rUpper === 'ITD' || rUpper === 'TM-8' || rUpper === '7') return Iar_tmrolesesiar_rolename[828900006]; // IT DIR
  if (rUpper === 'FID' || rUpper === 'TM-9' || rUpper === '8') return Iar_tmrolesesiar_rolename[828900007]; // FIN DIR
  if (rUpper === 'ITV' || rUpper === 'TM-10' || rUpper === '9') return Iar_tmrolesesiar_rolename[828900008]; // IT VP
  if (rUpper === 'FVP' || rUpper === 'TM-12' || rUpper === '10') return Iar_tmrolesesiar_rolename[828900009]; // FIN VP

  // 2. String-based matching -> Dataverse Choice labels
  const isFin = rLower.includes('fin') || rLower.includes('financial');

  if (rLower.includes('vp') || rLower.includes('president')) {
    return isFin ? Iar_tmrolesesiar_rolename[828900009] : Iar_tmrolesesiar_rolename[828900008];
  }
  if (rLower.includes('director') || rLower.includes('dir')) {
    return isFin ? Iar_tmrolesesiar_rolename[828900007] : Iar_tmrolesesiar_rolename[828900006];
  }
  if (rLower.includes('manager') || rLower.includes('mgr')) {
    return isFin ? Iar_tmrolesesiar_rolename[828900005] : Iar_tmrolesesiar_rolename[828900004];
  }
  if (rLower.includes('coordinator') || rLower.includes('tc')) {
    return isFin ? Iar_tmrolesesiar_rolename[828900003] : Iar_tmrolesesiar_rolename[828900002];
  }
  if (rLower.includes('auditor') || rLower.includes('staff')) {
    return isFin ? Iar_tmrolesesiar_rolename[828900001] : Iar_tmrolesesiar_rolename[828900000];
  }
  if (rLower.includes('business') || rLower.includes('contact') || rLower.includes('owner')) return 'BIZ';

  return Iar_tmrolesesiar_rolename[828900000];
};

export const getEngagementAssignees = (job: any): EngagementAssignee[] => {
  const seenUserIds = new Set<string>();
  const assignees: EngagementAssignee[] = [];

  // 1. Live Dataverse assigned users from iar_securityassignmentses & systemusers
  if (Array.isArray(job?.assignedUsers) && job.assignedUsers.length > 0) {
    for (const u of job.assignedUsers) {
      const uKey = (u.id || u.email || u.name || '').toLowerCase().trim();
      if (uKey && !seenUserIds.has(uKey)) {
        seenUserIds.add(uKey);
        if (u.email) seenUserIds.add(u.email.toLowerCase().trim());
        if (u.name) seenUserIds.add(u.name.toLowerCase().trim());
        const roleAbbr = u.roleAbbr || getRoleAbbreviation(u.roleId || u.roleName);
        const displayName = u.displayName || u.name;
        assignees.push({
          id: u.id || '',
          name: u.name,
          displayName,
          email: u.email || '',
          initials: u.initials || (u.name ? u.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() : 'U'),
          roleId: u.roleId || 'it-auditor',
          roleName: u.roleName || 'Auditor',
          roleAbbr
        });
      }
    }
  }

  // 2. Live Dataverse roster from the engagement
  if (Array.isArray(job?.roster) && job.roster.length > 0) {
    for (const r of job.roster) {
      if (Array.isArray(r.users)) {
        for (const u of r.users) {
          const uKey = (u.id || u.email || u.name || '').toLowerCase().trim();
          if (uKey && !seenUserIds.has(uKey)) {
            seenUserIds.add(uKey);
            if (u.email) seenUserIds.add(u.email.toLowerCase().trim());
            if (u.name) seenUserIds.add(u.name.toLowerCase().trim());
            const roleAbbr = u.roleAbbr || getRoleAbbreviation(u.roleId || u.roleName || r.role);
            const displayName = u.displayName || u.name;
            assignees.push({
              id: u.id || '',
              name: u.name,
              displayName,
              email: u.email || '',
              initials: u.initials || (u.name ? u.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() : 'U'),
              roleId: u.roleId || 'it-auditor',
              roleName: u.roleName || r.role || 'Auditor',
              roleAbbr
            });
          }
        }
      } else if (r.name) {
        const uKey = (r.id || r.email || r.name).toLowerCase().trim();
        if (!seenUserIds.has(uKey)) {
          seenUserIds.add(uKey);
          const roleAbbr = getRoleAbbreviation(r.role);
          const displayName = r.displayName || r.name;
          assignees.push({
            id: r.id || r.name,
            name: r.name,
            displayName,
            email: r.email || '',
            initials: r.avatar || r.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase(),
            roleId: r.role || 'it-auditor',
            roleName: r.role || 'Auditor',
            roleAbbr
          });
        }
      }
    }
  }

  // 3. Fallback to static assignments lookup if applicable
  const engId = job?.jobId || job?.id || job?.engagementId;
  const asgs = getAssignmentsByEngagement(engId);
  for (const asg of asgs) {
    const roleId = asg.roleId || 'it-auditor';
    const roleName = asg.roleName || 'Auditor';
    const roleAbbr = getRoleAbbreviation(roleId || roleName);

    if (Array.isArray(asg.users)) {
      for (const u of asg.users) {
        const uKey = (u.id || u.email || u.name || '').toLowerCase().trim();
        if (uKey && !seenUserIds.has(uKey)) {
          seenUserIds.add(uKey);
          const displayName = u.displayName || u.name;
          assignees.push({
            id: u.id || '',
            name: u.name,
            displayName,
            email: u.email || '',
            initials: u.initials || (u.name ? u.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() : 'U'),
            roleId,
            roleName,
            roleAbbr
          });
        }
      }
    }
  }

  return assignees;
};

export const resolveEngagementQueueAvatars = (
  job: any,
  currentUser: { email?: string; userId?: string; name?: string; avatar?: string; role?: string },
  auditTab: 'my-actions' | 'all-associated',
  workflowState: any
) => {
  const wf = workflowState || getEngagementWorkflowState(job);
  if (wf?.queue === 'Closed') {
    return {
      primaryUser: {
        name: '',
        displayName: '',
        initials: '',
        roleAbbr: '',
      },
      remainingAssignees: [],
    };
  }

  const rawActiveOwners: EngagementAssignee[] = Array.isArray(wf?.ownerAssignees)
    ? wf.ownerAssignees
    : [];
  const activeOwners = dedupeOwnerAssignees(rawActiveOwners).filter(
    (a) => (a.displayName || a.name || '').toLowerCase() !== 'unassigned'
  );

  if (activeOwners.length === 0) {
    return {
      primaryUser: {
        name: 'Unassigned',
        displayName: 'Unassigned',
        initials: 'U',
        roleAbbr: '',
      },
      remainingAssignees: [],
    };
  }

  const currentEmail = (currentUser?.email || '').toLowerCase().trim();
  const currentId = String(currentUser?.userId || '').toLowerCase().replace(/[{}]/g, '').trim();
  const currentName = (currentUser?.name || '').toLowerCase().trim();

  const matchingCurrentOwner = activeOwners.find(
    (a) =>
      (a.email && currentEmail && a.email.toLowerCase().trim() === currentEmail) ||
      (a.id && currentId && a.id.toLowerCase().replace(/[{}]/g, '').trim() === currentId) ||
      (a.name && currentName && a.name.toLowerCase().trim() === currentName) ||
      (a.displayName && currentName && a.displayName.toLowerCase().trim() === currentName)
  );

  if (auditTab === 'my-actions') {
    const engRole = getUserRoleOnEngagement(
      job,
      currentUser?.email,
      currentUser?.userId,
      currentUser?.name
    ) || currentUser?.role || '';
    const fallbackMyUser: EngagementAssignee | undefined =
      matchingCurrentOwner ||
      (currentUser?.name
        ? {
            id: currentUser.userId || '',
            name: currentUser.name,
            displayName: currentUser.name,
            email: currentUser.email || '',
            initials:
              currentUser.avatar ||
              currentUser.name
                .split(' ')
                .filter(Boolean)
                .map((n: string) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() ||
              'U',
            roleId: engRole,
            roleName: engRole,
            roleAbbr: getRoleAbbreviation(engRole),
          }
        : undefined);

    if (fallbackMyUser) {
      return {
        primaryUser: fallbackMyUser,
        remainingAssignees: [],
      };
    }
  }

  let primary: EngagementAssignee;
  if (matchingCurrentOwner) {
    primary = matchingCurrentOwner;
  } else {
    const sortedAlphabetical = [...activeOwners].sort((a, b) =>
      a.displayName.localeCompare(b.displayName)
    );
    primary = sortedAlphabetical[0];
  }

  if (auditTab === 'my-actions') {
    return {
      primaryUser: primary,
      remainingAssignees: [],
    };
  }

  const primaryKey = getAssigneeKey(primary);
  const remaining = activeOwners
    .filter((a) => getAssigneeKey(a) !== primaryKey)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  return {
    primaryUser: primary,
    remainingAssignees: remaining,
  };
};

export const getIssueBreakdown = (job: any, userRole?: string, forMyActionsOnly: boolean = false) => {
  // Always omit soft-excluded findings from queue breakdown counts and metrics
  let issuesList: any[] = (job.issuesList || []).filter((iss: any) => !isIssueExcluded(iss));
  const { baseRole } = getRoleDetails(userRole);
  const isBusinessRole = baseRole === 'primary-business-contact';

  if (isBusinessRole) {
    issuesList = issuesList.filter((iss: any) => (iss.status || '').toLowerCase().includes('business'));
  } else if (forMyActionsOnly) {
    issuesList = issuesList.filter((iss: any) => isIssueNeedingUserAction(iss, userRole));
  }

  const total = issuesList.length;
  const totalIT = issuesList.filter((iss: any) => isITIssue(iss)).length;
  const totalFin = total - totalIT;

  const isCompletedStatus = (iss: any) => {
    const s = (iss.status || '').toLowerCase();
    const lvl = (iss.currentLevel || '').toLowerCase();
    return s === 'completed' || s === 'signed off' || lvl === 'completed' || lvl === 'signed off';
  };

  const inProgressList = issuesList.filter((iss: any) => !isCompletedStatus(iss));
  const inProgress = inProgressList.length;
  const inProgressIT = inProgressList.filter((iss: any) => isITIssue(iss)).length;
  const inProgressFin = inProgress - inProgressIT;

  const completedList = issuesList.filter((iss: any) => isCompletedStatus(iss));
  const completed = completedList.length;
  const completedIT = completedList.filter((iss: any) => isITIssue(iss)).length;
  const completedFin = completed - completedIT;

  return {
    total,
    totalIT,
    totalFin,
    inProgress,
    inProgressIT,
    inProgressFin,
    completed,
    completedIT,
    completedFin
  };
};

export const getCategoryFilteredIssues = (job: any, categoryTabKey: string, userRole?: string, onlyMyActions: boolean = false) => {
  // Excluded issues are omitted from the Audit Queue expanded table
  let issuesList: any[] = (job.issuesList || []).filter((iss: any) => !isIssueExcluded(iss));
  const { baseRole } = getRoleDetails(userRole);
  const isBusinessRole = baseRole === 'primary-business-contact';

  if (isBusinessRole) {
    return issuesList.filter((iss: any) => (iss.status || '').toLowerCase().includes('business'));
  }
  if (onlyMyActions) {
    issuesList = issuesList.filter((iss: any) => isIssueNeedingUserAction(iss, userRole));
  }
  if (categoryTabKey === 'it') {
    return issuesList.filter((iss: any) => isITIssue(iss));
  }
  if (categoryTabKey === 'finops') {
    return issuesList.filter((iss: any) => !isITIssue(iss));
  }
  if (categoryTabKey === 'completed') {
    return issuesList.filter(
      (iss: any) =>
        (iss.status || '').toLowerCase() === 'completed' ||
        (iss.status || '').toLowerCase() === 'signed off' ||
        (iss.currentLevel || '').toLowerCase() === 'completed' ||
        (iss.currentLevel || '').toLowerCase() === 'signed off'
    );
  }
  return issuesList;
};

export const ROLE_STAGES = [
  { id: 'Auditor Drafting', label: 'Auditor Drafting', role: 'Auditor', color: '#1E293B', bg: '#F1F5F9' },
  { id: 'Manager Review', label: 'Manager Review', role: 'Manager', color: '#D97706', bg: '#FEF3C7' },
  { id: 'Director Review', label: 'Director Review', role: 'Director', color: '#7C3AED', bg: '#F3E8FF' },
  { id: 'VP Sign-Off', label: 'VP Sign-Off', role: 'VP', color: '#059669', bg: '#ECFDF5' }
];

export const getAvailableNextStages = (currentLevel?: string) => {
  const levelStr = (currentLevel || '').toLowerCase();
  const curIdx = ROLE_STAGES.findIndex(stg =>
    levelStr.includes(stg.id.toLowerCase()) ||
    levelStr.includes(stg.role.toLowerCase())
  );
  if (curIdx === -1) {
    if (levelStr.includes('tc')) return ROLE_STAGES.slice(1);
    return ROLE_STAGES.slice(1);
  }
  return ROLE_STAGES.slice(curIdx + 1);
};

/**
 * Unified finding editability & Read-Only state evaluator shared between Pane 1 (FindingNavigator)
 * and Pane 2 (FindingWorkpaperCard) so card badges and workpaper fields stay 100% consistent.
 */
export function evaluateIssueStageEditability(
  item: any,
  userRole?: string,
  options?: { isUnassignedAdmin?: boolean; isStaffedAdmin?: boolean }
): {
  isReadOnly: boolean;
  isStageEditable: boolean;
  isFurtherStage: boolean;
  userTier: number;
  issueTier: number;
  reason: string | null;
} {
  const isExcluded = isIssueExcluded(item);
  const statusRaw = String(item?.status || '').trim();
  const statusNorm = statusRaw.toLowerCase();

  const issueTier = (() => {
    if (isExcluded || statusNorm === 'excluded') return -1;
    if (!statusNorm || statusNorm.includes('staff') || statusNorm === 'draft' || statusNorm === 'drafting' || statusNorm.includes('auditor')) return 1;
    if ((statusNorm.includes('tc') || statusNorm.includes('coordinator')) && !statusNorm.includes('manager')) return 2;
    if (statusNorm.includes('business')) return 3.5;
    if (
      statusNorm.includes('ready for director') ||
      statusNorm.includes('review completed manager') ||
      statusNorm.includes('manager') ||
      statusNorm.includes('mgr') ||
      statusNorm.includes('waiting for other')
    ) {
      return 3;
    }
    if (isDirectorCompletedStatus(statusNorm)) return 4.5;
    if (statusNorm.includes('director')) return 4;
    if (statusNorm.includes('vp')) return 5;
    if (statusNorm === 'completed' || statusNorm === 'signed off') return 6;
    return 1;
  })();

  const userTier = (() => {
    if (options?.isUnassignedAdmin) return 0;
    const rLower = (userRole || '').trim().toLowerCase();
    if (rLower.includes('admin')) return 99;
    const { baseRole } = getRoleDetails(userRole);
    if (baseRole === 'admin') return 99;
    if (baseRole === 'vp') return 5;
    if (baseRole === 'director') return 4;
    if (baseRole === 'manager') return 3;
    if (baseRole === 'team-coordinator') return 2;
    if (baseRole === 'primary-business-contact') return 0;
    return 1;
  })();

  if (isExcluded || statusNorm === 'excluded') {
    return {
      isReadOnly: false,
      isStageEditable: false,
      isFurtherStage: false,
      userTier,
      issueTier,
      reason: null,
    };
  }

  if (options?.isUnassignedAdmin) {
    return {
      isReadOnly: true,
      isStageEditable: false,
      isFurtherStage: false,
      userTier,
      issueTier,
      reason: 'Administrator Oversight Mode (Read-Only): Use "Impersonate User" to edit findings.',
    };
  }

  const isCompletedStatus = statusNorm === 'completed' || statusNorm === 'signed off';
  const isBusinessStage = statusNorm.includes('business');
  const isManagerCompletedStage = isManagerCompletedStatus(statusNorm);
  const isDirectorCompletedStage = isDirectorCompletedStatus(statusNorm);

  const isFurtherStage = userTier !== 99 && issueTier > userTier && issueTier > 0;

  if (isCompletedStatus) {
    return {
      isReadOnly: true,
      isStageEditable: false,
      isFurtherStage,
      userTier,
      issueTier,
      reason: `Finding is ${statusRaw || 'Completed'} and locked for editing.`,
    };
  }

  if (isBusinessStage) {
    return {
      isReadOnly: true,
      isStageEditable: false,
      isFurtherStage,
      userTier,
      issueTier,
      reason: `In ${statusRaw || 'Pending Business Manager'} — awaiting Business response (audit team can respond on behalf from workpaper).`,
    };
  }

  if (isManagerCompletedStage || isDirectorCompletedStage) {
    return {
      isReadOnly: true,
      isStageEditable: false,
      isFurtherStage,
      userTier,
      issueTier,
      reason: isDirectorCompletedStage
        ? 'Director Completed — awaiting Director / VP report action.'
        : 'Manager Completed — awaiting remaining findings before Submit to Director.',
    };
  }

  const isStaffActiveStage =
    !statusNorm ||
    statusNorm === 'draft' ||
    statusNorm === 'drafting' ||
    statusNorm === 'pending staff' ||
    statusNorm === 'in progress staff' ||
    statusNorm === 're-evaluation staff' ||
    ((statusNorm.includes('staff') || statusNorm.includes('auditor')) &&
      !isManagerCompletedStage &&
      !isBusinessStage);

  const isTcActiveStage =
    statusNorm === 'pending tc' ||
    statusNorm === 'in progress tc' ||
    statusNorm === 're-evaluation tc' ||
    ((statusNorm.includes('tc') || statusNorm.includes('coordinator')) &&
      !statusNorm.includes('manager') &&
      !isManagerCompletedStage &&
      !isBusinessStage);

  const isManagerActiveStage =
    !isManagerCompletedStage &&
    !isBusinessStage &&
    (statusNorm === 'pending manager' ||
      statusNorm === 'in progress manager' ||
      statusNorm === 're-evaluation manager' ||
      statusNorm.includes('manager') ||
      statusNorm.includes('mgr'));

  const isDirectorActiveStage =
    !isDirectorCompletedStage &&
    !isManagerCompletedStage &&
    (statusNorm === 'pending director' ||
      statusNorm === 'in progress director' ||
      statusNorm === 're-evaluation director' ||
      statusNorm.includes('director'));

  const isVpActiveStage =
    statusNorm === 'pending vp' ||
    statusNorm === 'in progress vp' ||
    statusNorm === 're-evaluation vp' ||
    statusNorm.includes('vp');

  const isStageEditable =
    userTier === 99 ||
    (userTier === 1 && isStaffActiveStage) ||
    (userTier === 2 && isTcActiveStage) ||
    (userTier === 3 && isManagerActiveStage) ||
    (userTier === 4 && isDirectorActiveStage) ||
    (userTier === 5 && isVpActiveStage);

  if (!isStageEditable) {
    return {
      isReadOnly: true,
      isStageEditable: false,
      isFurtherStage,
      userTier,
      issueTier,
      reason: isFurtherStage
        ? `In ${statusRaw} — Higher review tier. Call back to edit.`
        : `In ${statusRaw || 'current stage'} — Not editable in your active review stage.`,
    };
  }

  return {
    isReadOnly: false,
    isStageEditable: true,
    isFurtherStage: false,
    userTier,
    issueTier,
    reason: null,
  };
}
