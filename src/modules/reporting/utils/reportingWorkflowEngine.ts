import { stripHtmlToText } from '../../../utils/richTextUtils';
import { isIssueExcluded } from './issueOrdering';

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
  if (!engagementIdOrJobId) return engagementAssignments['REP-2026-001'] || [];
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

export const getEngagementWorkflowState = (job: any) => {
  if (!job) {
    return {
      status: ENGAGEMENT_STATUS.NOT_STARTED,
      queue: 'Staff',
      queueList: ['Staff'],
      queueVariant: 'staff',
      owners: ['Unassigned'],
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
  const rawSubStatus = (job.subStatus || '').toLowerCase();

  if (
    rawStatus === 'completed' ||
    rawSubStatus.includes('executive report completed') ||
    job.assessmentStatus === 'Closed'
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

  // Assigned fallback names from real Dataverse users on the job
  const assignedFallback = (Array.isArray(job.assignedUsers) && job.assignedUsers.length > 0)
    ? job.assignedUsers.map((u: any) => u.displayName || u.name)
    : (job.leadOwner ? [job.leadOwner] : []);

  const defaultStaff = staffUsers.length > 0 ? staffUsers.map((u: any) => u.displayName || u.name) : (assignedFallback.length > 0 ? assignedFallback : ['Unassigned']);
  const defaultTC = tcUsers.length > 0 ? tcUsers.map((u: any) => u.displayName || u.name) : (assignedFallback.length > 0 ? assignedFallback : ['Unassigned']);
  const defaultMgr = mgrUsers.length > 0 ? mgrUsers.map((u: any) => u.displayName || u.name) : (assignedFallback.length > 0 ? assignedFallback : ['Unassigned']);
  const defaultDir = dirUsers.length > 0 ? dirUsers.map((u: any) => u.displayName || u.name) : (assignedFallback.length > 0 ? assignedFallback : ['Unassigned']);
  const defaultVP = vpUsers.length > 0 ? vpUsers.map((u: any) => u.displayName || u.name) : (assignedFallback.length > 0 ? assignedFallback : ['Unassigned']);
  const defaultBiz = bizUsers.length > 0 ? bizUsers.map((u: any) => u.displayName || u.name) : (assignedFallback.length > 0 ? assignedFallback : ['Business Contact']);

  // Rule A: Completed -> Closed / Finalized
  if (status === ENGAGEMENT_STATUS.COMPLETED) {
    return {
      status,
      queue: 'Closed',
      queueList: ['Closed'],
      queueVariant: 'completed',
      owners: ['QA Archive'],
      ownerText: 'QA Archive',
      ownersByRole: { Closed: ['QA Archive'] },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  // Rule A.2: Audit Report Completed -> Ready for Executive Report
  if (status === ENGAGEMENT_STATUS.AUDIT_COMPLETED) {
    return {
      status,
      queue: 'Executive Report',
      queueList: ['Executive Report'],
      queueVariant: 'audit-completed',
      owners: defaultDir,
      ownerText: defaultDir.join(', '),
      ownersByRole: { Director: defaultDir },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  // Rule B.1: Executive Report In Progress (including Zero-Issue audits)
  if (status === ENGAGEMENT_STATUS.EXEC_IN_PROGRESS) {
    return {
      status: ENGAGEMENT_STATUS.EXEC_IN_PROGRESS,
      queue: 'Executive Report',
      queueList: ['Executive Report'],
      queueVariant: 'exec-inprogress',
      owners: defaultDir,
      ownerText: defaultDir.join(', '),
      ownersByRole: { Director: defaultDir },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  // Rule B.2: Not Started -> Staff
  if (status === ENGAGEMENT_STATUS.NOT_STARTED || engIssues.length === 0) {
    return {
      status: ENGAGEMENT_STATUS.NOT_STARTED,
      queue: 'Staff',
      queueList: ['Staff'],
      queueVariant: 'staff',
      owners: defaultStaff,
      ownerText: defaultStaff.join(', '),
      ownersByRole: { Staff: defaultStaff },
      isPendingBusiness: false,
      issuesCount: 0
    };
  }

  // Rule C: Report-Level Executive Review Gates (VP & Director)
  const isAllVP = engIssues.length > 0 && engIssues.every((iss: any) => (iss.status || '').toLowerCase().includes('vp'));
  if (isAllVP) {
    return {
      status,
      queue: 'Vice President',
      queueList: ['Vice President'],
      queueVariant: 'vp',
      owners: defaultVP,
      ownerText: defaultVP.join(', '),
      ownersByRole: { 'Vice President': defaultVP },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  const isAllDirector = engIssues.length > 0 && engIssues.every((iss: any) => {
    const s = (iss.status || '').toLowerCase();
    return s.includes('pending director') || (s.includes('director') && !s.includes('ready'));
  });
  if (isAllDirector) {
    return {
      status,
      queue: 'Director',
      queueList: ['Director'],
      queueVariant: 'director',
      owners: defaultDir,
      ownerText: defaultDir.join(', '),
      ownersByRole: { Director: defaultDir },
      isPendingBusiness: false,
      issuesCount: engIssues.length
    };
  }

  // Rule E: Pre-Director Distributed Issue Workflow
  const ROLE_ORDER = ['Staff', 'Team Coordinator', 'Manager', 'Business Contact'];
  const activeRolesSet = new Set<string>();
  const bizContactNames: string[] = [];

  engIssues.forEach((iss: any) => {
    const s = ((iss.status || '') + ' ' + (iss.currentLevel || '')).toLowerCase();
    if (s === 'completed' || s.includes('waiting other') || s.includes('waiting on other')) {
      return;
    }
    if (s.includes('business') || s.includes('auditee')) {
      activeRolesSet.add('Business Contact');
      const contact = iss.accountableContact || iss.primaryContact;
      if (contact) bizContactNames.push(contact);
    } else if (s.includes('ready for director') || s.includes('manager') || s.includes('mgr')) {
      activeRolesSet.add('Manager');
    } else if (s.includes('tc') || s.includes('team coordinator') || s.includes('coordinator')) {
      activeRolesSet.add('Team Coordinator');
    } else {
      activeRolesSet.add('Staff');
    }
  });

  if (activeRolesSet.size === 0) {
    activeRolesSet.add('Manager');
  }

  const queueList = ROLE_ORDER.filter(role => activeRolesSet.has(role));
  const queueText = queueList.join(', ');

  const resolvedOwners: string[] = [];
  const ownersByRole: Record<string, string[]> = {};

  queueList.forEach(role => {
    let roleOwners: string[] = [];
    if (role === 'Staff') roleOwners = defaultStaff;
    else if (role === 'Team Coordinator') roleOwners = defaultTC;
    else if (role === 'Manager') roleOwners = defaultMgr;
    else if (role === 'Business Contact') {
      roleOwners = bizContactNames.length > 0 ? Array.from(new Set(bizContactNames)) : defaultBiz;
    }

    ownersByRole[role] = roleOwners;
    roleOwners.forEach(name => {
      if (!resolvedOwners.includes(name)) {
        resolvedOwners.push(name);
      }
    });
  });

  const queueVariant = queueList.length === 1 ? queueList[0].toLowerCase().replace(' ', '-') : 'multi-role';

  return {
    status,
    queue: queueText,
    queueList,
    queueVariant,
    owners: resolvedOwners,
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

  let baseRole = 'manager';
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

  const acct = (iss.accountableFunction || '').toUpperCase();
  if (acct.includes('FINOPS') || acct.includes('FINANCE')) return false;
  if (acct.includes('IT')) return true;

  const title = stripHtmlToText(iss.title || iss.header || '').toLowerCase();
  return (
    title.includes('firmware') ||
    title.includes('software') ||
    title.includes('sox') ||
    title.includes('telemetry') ||
    title.includes('bluetooth') ||
    title.includes('robotics') ||
    title.includes('access') ||
    title.includes('network')
  );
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

  // Completed, Excluded, Review Completed Manager, or Waiting issues do not require user action
  const statusLower = (iss.status || '').toLowerCase().trim();
  const levelLower = (iss.currentLevel || '').toLowerCase().trim();
  if (
    isIssueExcluded(iss) ||
    statusLower === 'completed' ||
    statusLower === 'signed off' ||
    statusLower.includes('waiting for other') ||
    statusLower.includes('review completed manager') ||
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
      statusLower === 'ready for director submission' ||
      statusLower.includes('pending sign-off')
    );
  }

  if (baseRole === 'director') {
    return (
      targetRole === 'director' ||
      (!statusLower.includes('ready for director') && (levelLower.includes('director') || statusLower.includes('director'))) ||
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
  const wf = getEngagementWorkflowState(job);

  const activeIssues = Array.isArray(job.issuesList)
    ? job.issuesList.filter((iss: any) => !iss.isExcluded && iss.status !== 'Excluded' && iss.status !== 822500009)
    : [];

  const rawStatus = (job.status || '').toLowerCase().trim();
  const rawSubStatus = (job.subStatus || '').toLowerCase().trim();
  const rawWorkflowStatus = (job.workflowStatus || '').toLowerCase().trim();
  const wfStatus = (wf.status || '').toLowerCase().trim();

  const isNotStarted =
    rawStatus === 'not started' ||
    rawSubStatus === 'not started' ||
    rawWorkflowStatus === 'not started' ||
    wfStatus === 'not started' ||
    activeIssues.length === 0;

  // 1. Staff Auditor: When engagement is Not Started or has 0 active issues, it is in drafting phase and needs Staff action
  if (baseRole === 'auditor') {
    if (isNotStarted) return true;
  }

  // 2. Queue-based alignment: If current queue belongs to the user's role level
  if (wf.queue === 'Staff' && baseRole === 'auditor') {
    return true;
  }
  if (wf.queue === 'Team Coordinator' && baseRole === 'team-coordinator') {
    return true;
  }
  if (wf.queue === 'Manager' && baseRole === 'manager') {
    return true;
  }
  if (wf.queue === 'Director' && baseRole === 'director') {
    return true;
  }
  if (wf.queue === 'Vice President' && baseRole === 'vp') {
    return true;
  }

  // 2b. Direct owner match in the current queue
  if (Array.isArray(wf.owners) && (userName || userEmail || userId)) {
    const targetEmail = (userEmail || '').toLowerCase().trim();
    const targetPrefix = targetEmail.includes('@') ? targetEmail.split('@')[0].trim() : targetEmail;
    const targetName = (userName || '').toLowerCase().trim();
    const targetId = (userId || '').toLowerCase().replace(/[{}]/g, '').trim();
    const isDirectOwner = wf.owners.some((own: string) => {
      const o = (own || '').toLowerCase().trim();
      return (targetName && (o === targetName || o.includes(targetName) || targetName.includes(o))) ||
             (targetEmail && o.includes(targetEmail)) ||
             (targetPrefix && o.includes(targetPrefix)) ||
             (targetId && o.includes(targetId));
    });
    if (isDirectOwner) return true;
  }

  // 3. Check if any individual issue requires action by this role
  return (job.issuesList || []).some((iss: any) => isIssueNeedingUserAction(iss, role));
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
  const targetPrefix = targetEmail.includes('@') ? targetEmail.split('@')[0].trim() : targetEmail;
  const targetId = (userId || '').toLowerCase().replace(/[{}]/g, '').trim();
  const targetName = (userName || '').toLowerCase().trim();

  const matchesUser = (u: any): boolean => {
    if (!u) return false;
    const uEmail = String(u.email || u.internalemailaddress || u.useremailid || '').toLowerCase().trim();
    if (uEmail && targetEmail && (uEmail === targetEmail || (targetPrefix && uEmail.split('@')[0].trim() === targetPrefix))) {
      return true;
    }
    const uId = String(u.id || u.systemUserId || u.systemuserid || u.asgId || '').toLowerCase().replace(/[{}]/g, '').trim();
    if (uId && targetId && (uId === targetId || uId.includes(targetId) || targetId.includes(uId))) {
      return true;
    }
    const uName = String(u.name || u.displayName || u.fullname || '').toLowerCase().trim();
    if (uName && targetName && (uName === targetName || uName.includes(targetName) || targetName.includes(uName))) {
      return true;
    }
    return false;
  };

  // 0. Check in live Dataverse assignedUsers on the job
  if (Array.isArray(job.assignedUsers) && job.assignedUsers.length > 0) {
    if (job.assignedUsers.some(matchesUser)) return true;
  }

  // 0b. Check in live Dataverse roster
  if (Array.isArray(job.roster) && job.roster.length > 0) {
    const inRoster = job.roster.some((r: any) =>
      Array.isArray(r.users) && r.users.some(matchesUser)
    );
    if (inRoster) return true;
  }

  const engId = job.jobId || job.id || job.engagementId;
  const asgs = getAssignmentsByEngagement(engId);

  // 1. Check in security assignments roster
  const inAssignments = asgs.some((a: any) => {
    if (a.userIds && targetId && a.userIds.some((id: string) => String(id).toLowerCase().replace(/[{}]/g, '').includes(targetId))) return true;
    if (a.users && Array.isArray(a.users)) {
      return a.users.some(matchesUser);
    }
    return false;
  });
  if (inAssignments) return true;

  // 2. Check in engagement direct metadata (leadOwner, businessContactId)
  if (job.businessContactId && targetId && String(job.businessContactId).toLowerCase().replace(/[{}]/g, '') === targetId) return true;
  if (job.leadOwner) {
    const lo = String(job.leadOwner).toLowerCase().trim();
    if (targetEmail && lo.includes(targetEmail)) return true;
    if (targetPrefix && lo.includes(targetPrefix)) return true;
    if (targetName && lo.includes(targetName)) return true;
  }

  // 3. Check in engagement issues (primaryBusinessOwner, businessContactId)
  const issuesList: any[] = job.issuesList || getIssuesByEngagement(engId);
  const inIssues = issuesList.some((iss: any) => {
    if (iss.businessContactId && targetId && String(iss.businessContactId).toLowerCase().replace(/[{}]/g, '') === targetId) return true;
    if (iss.primaryBusinessOwner) {
      const pbo = String(iss.primaryBusinessOwner).toLowerCase().trim();
      if (targetEmail && pbo.includes(targetEmail)) return true;
      if (targetPrefix && pbo.includes(targetPrefix)) return true;
      if (targetName && pbo.includes(targetName)) return true;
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
  const targetPrefix = targetEmail.includes('@') ? targetEmail.split('@')[0].trim() : targetEmail;
  const targetId = (userId || '').toLowerCase().replace(/[{}]/g, '').trim();
  const targetName = (userName || '').toLowerCase().trim();

  const matchesUser = (u: any): boolean => {
    if (!u) return false;
    const uEmail = String(u.email || u.internalemailaddress || u.useremailid || '').toLowerCase().trim();
    if (uEmail && targetEmail && (uEmail === targetEmail || (targetPrefix && uEmail.split('@')[0].trim() === targetPrefix))) {
      return true;
    }
    const uId = String(u.id || u.systemUserId || u.systemuserid || u.asgId || '').toLowerCase().replace(/[{}]/g, '').trim();
    if (uId && targetId && (uId === targetId || uId.includes(targetId) || targetId.includes(uId))) {
      return true;
    }
    const uName = String(u.name || u.displayName || u.fullname || '').toLowerCase().trim();
    if (uName && targetName && (uName === targetName || uName.includes(targetName) || targetName.includes(uName))) {
      return true;
    }
    return false;
  };

  // 0. Check in live Dataverse assignedUsers on the job
  if (Array.isArray(job.assignedUsers) && job.assignedUsers.length > 0) {
    const matched = job.assignedUsers.find(matchesUser);
    if (matched) return matched.roleId || matched.roleName || null;
  }

  // 0b. Check in live Dataverse roster
  if (Array.isArray(job.roster) && job.roster.length > 0) {
    for (const r of job.roster) {
      if (Array.isArray(r.users)) {
        const matched = r.users.find(matchesUser);
        if (matched) return matched.roleId || matched.roleName || r.role || null;
      }
    }
  }

  const engId = job.jobId || job.id || job.engagementId;
  const asgs = getAssignmentsByEngagement(engId);

  for (const a of asgs) {
    const isMatch =
      (a.userIds && targetId && a.userIds.some((id: string) => String(id).toLowerCase().replace(/[{}]/g, '').includes(targetId))) ||
      (a.users && a.users.some(matchesUser));
    if (isMatch) {
      return a.roleId || a.roleName || null;
    }
  }

  if (job.businessContactId && targetId && String(job.businessContactId).toLowerCase().replace(/[{}]/g, '') === targetId) return 'business-contact';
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
  if (!roleIdOrName) return 'AUD';
  const r = String(roleIdOrName).trim();
  const rUpper = r.toUpperCase();
  const rLower = r.toLowerCase();

  // 1. Direct Dataverse LogicKey & TM ID lookups
  if (rUpper === 'ITS' || rUpper === 'TM-2' || rUpper === '1') return 'IT AUD';
  if (rUpper === 'FIS' || rUpper === 'TM-3' || rUpper === '2') return 'FIN AUD';
  if (rUpper === 'ITT' || rUpper === 'TM-4' || rUpper === '3') return 'IT TC';
  if (rUpper === 'FIT' || rUpper === 'TM-5' || rUpper === '4') return 'FIN TC';
  if (rUpper === 'ITM' || rUpper === 'TM-6' || rUpper === '5') return 'IT MGR';
  if (rUpper === 'FIM' || rUpper === 'TM-7' || rUpper === '6') return 'FIN MGR';
  if (rUpper === 'ITD' || rUpper === 'TM-8' || rUpper === '7') return 'IT DIR';
  if (rUpper === 'FID' || rUpper === 'TM-9' || rUpper === '8') return 'FIN DIR';
  if (rUpper === 'ITV' || rUpper === 'TM-10' || rUpper === '9') return 'IT VP';
  if (rUpper === 'FVP' || rUpper === 'TM-12' || rUpper === '10') return 'FIN VP';

  // 2. String-based matching
  const isFin = rLower.includes('fin') || rLower.includes('financial');

  if (rLower.includes('vp') || rLower.includes('president')) return isFin ? 'FIN VP' : 'IT VP';
  if (rLower.includes('director') || rLower.includes('dir')) return isFin ? 'FIN DIR' : 'IT DIR';
  if (rLower.includes('manager') || rLower.includes('mgr')) return isFin ? 'FIN MGR' : 'IT MGR';
  if (rLower.includes('coordinator') || rLower.includes('tc')) return isFin ? 'FIN TC' : 'IT TC';
  if (rLower.includes('auditor') || rLower.includes('staff')) return isFin ? 'FIN AUD' : 'IT AUD';
  if (rLower.includes('business') || rLower.includes('contact') || rLower.includes('owner')) return 'BIZ';

  return 'AUD';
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
  const allAssignees = getEngagementAssignees(job);

  if (allAssignees.length === 0) {
    const rawOwner = job?.leadOwner || '';
    const defaultName = rawOwner || (auditTab === 'my-actions' ? (currentUser?.name || 'Unassigned') : 'Unassigned');
    const defaultInitials = defaultName !== 'Unassigned'
      ? defaultName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
      : 'UA';
    const defaultRoleAbbr = rawOwner
      ? 'MGR'
      : (currentUser?.role ? getRoleAbbreviation(currentUser.role) : 'AUD');

    return {
      primaryUser: {
        name: defaultName,
        displayName: defaultName,
        initials: defaultInitials,
        roleAbbr: defaultName !== 'Unassigned' ? defaultRoleAbbr : ''
      },
      remainingAssignees: []
    };
  }

  const currentEmail = (currentUser?.email || '').toLowerCase().trim();
  const currentId = currentUser?.userId || '';
  const currentName = (currentUser?.name || '').toLowerCase().trim();

  const userAssignee = allAssignees.find(a =>
    (a.email && a.email.toLowerCase().trim() === currentEmail) ||
    (a.id && a.id === currentId) ||
    (a.name && currentName && a.name.toLowerCase().trim() === currentName)
  );

  const isUserInCurrentQueue = Boolean(
    userAssignee && (
      (workflowState?.owners || []).some((o: string) =>
        o.toLowerCase().includes(userAssignee.name.toLowerCase()) ||
        userAssignee.name.toLowerCase().includes(o.toLowerCase())
      ) ||
      (workflowState?.queueList || []).some((qRole: string) => {
        const qLower = qRole.toLowerCase();
        const aRoleLower = (userAssignee.roleName || userAssignee.roleId).toLowerCase();
        if (qLower.includes('staff') || qLower.includes('auditor')) return aRoleLower.includes('auditor');
        if (qLower.includes('coordinator') || qLower.includes('tc')) return aRoleLower.includes('coordinator') || aRoleLower.includes('tc');
        if (qLower.includes('manager')) return aRoleLower.includes('manager');
        if (qLower.includes('director')) return aRoleLower.includes('director');
        if (qLower.includes('vp')) return aRoleLower.includes('vp');
        if (qLower.includes('business')) return aRoleLower.includes('business');
        return false;
      })
    )
  );

  let primary: EngagementAssignee;

  if (auditTab === 'my-actions') {
    // "In the Audit Queue's 'My Action Audits' tab, the logged-in user is always the primary visible avatar."
    if (userAssignee) {
      primary = userAssignee;
    } else {
      primary = {
        id: currentId,
        name: currentUser?.name || 'Logged In User',
        displayName: currentUser?.name || 'Logged In User',
        email: currentEmail,
        initials: currentUser?.avatar || 'TN',
        roleId: 'admin',
        roleName: currentUser?.role || 'Admin',
        roleAbbr: getRoleAbbreviation(currentUser?.role || 'IT Manager')
      };
    }
  } else {
    // "In 'All Associated', the logged-in user is shown if they are part of the current queue of any active issue, or otherwise the first assigned user alphabetically."
    if (userAssignee && isUserInCurrentQueue) {
      primary = userAssignee;
    } else {
      const sortedAlphabetical = [...allAssignees].sort((a, b) => a.displayName.localeCompare(b.displayName));
      primary = sortedAlphabetical[0];
    }
  }

  // "The multi-user popover (+ more users) lists all assignees alphabetically with their role name appended in parentheses (e.g. Tamilselvan (IT MGR))."
  const remaining = allAssignees
    .filter(a => a.id !== primary.id && a.name.toLowerCase() !== primary.name.toLowerCase())
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  return {
    primaryUser: primary,
    remainingAssignees: remaining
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

  const isCompletedStatus = (iss: any) =>
    (iss.status || '').toLowerCase() === 'completed' ||
    (iss.status || '').toLowerCase() === 'signed off' ||
    (iss.currentLevel || '').toLowerCase() === 'completed';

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

export const getPersonaAuditState = (job: any, role?: string) => {
  const issuesList: any[] = job.issuesList || [];
  const roleLower = (role || 'manager').toLowerCase();

  const pendingIssues = issuesList.filter((iss: any) => {
    if (roleLower.includes('business') || roleLower.includes('contact')) {
      return (
        (iss.status || '').toLowerCase().includes('business') ||
        (iss.currentLevel || '').toLowerCase().includes('business') ||
        (iss.currentRoleTarget || '').toLowerCase().includes('business')
      );
    }
    if (roleLower.includes('auditor')) return iss.currentRoleTarget === 'auditor' || iss.status === 'Drafting' || iss.status === 'Pending Staff';
    if (roleLower.includes('coordinator') || roleLower.includes('tc')) return iss.currentRoleTarget === 'team-coordinator' || iss.status === 'In Review' || iss.status === 'Pending TC';
    if (roleLower.includes('manager')) return iss.currentRoleTarget === 'manager' || iss.status === 'Manager Review' || iss.status === 'Pending Manager';
    if (roleLower.includes('director')) return iss.currentRoleTarget === 'director' || iss.status === 'Director Sign-Off' || iss.status === 'Pending Director';
    if (roleLower.includes('vp')) return iss.currentRoleTarget === 'vp' || iss.status === 'VP Review' || iss.status === 'Pending VP';
    return iss.currentRoleTarget === roleLower;
  });

  const myContributions = issuesList.filter((iss: any) => {
    if (roleLower.includes('auditor')) {
      return iss.createdRole === 'auditor' || (iss.createdBy && (iss.createdBy.includes('Rachel') || iss.createdBy.includes('Carlos') || iss.createdBy.includes('Marcus')));
    }
    return true;
  });

  const isPendingWithMe = pendingIssues.length > 0 || (roleLower.includes('auditor') && job.status === 'Not Started');
  const isMyContribution = myContributions.length > 0;

  return {
    isPendingWithMe,
    pendingCount: pendingIssues.length || (roleLower.includes('auditor') && job.status === 'Not Started' ? 1 : 0),
    isMyContribution,
    pendingIssues,
    myContributions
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

export const getInitialReportingJobs = (): any[] => {
  return engagements.map((eng: any) => {
    const engId = eng.id || eng.jobId;
    const issuesList = getIssuesByEngagement(engId);
    const testProceduresList = getTestProceduresByEngagement(engId);
    const asgs = getAssignmentsByEngagement(engId);
    const wf = getEngagementWorkflowState({ ...eng, issuesList });

    let status = eng.status || 'Not Started';
    let subStatus = eng.subStatus || (status === 'Not Started' ? 'Not Started' : 'Audit Report In Progress');
    if (wf.status === ENGAGEMENT_STATUS.NOT_STARTED) {
      status = 'Not Started';
      subStatus = 'Not Started';
    } else if (wf.status === ENGAGEMENT_STATUS.COMPLETED) {
      status = 'Completed';
      subStatus = 'Executive Report Completed';
    } else if (wf.status === ENGAGEMENT_STATUS.EXEC_IN_PROGRESS) {
      status = 'In Progress';
      subStatus = 'Executive Report In Progress';
    } else if (wf.status === ENGAGEMENT_STATUS.AUDIT_COMPLETED) {
      status = 'In Progress';
      subStatus = 'Audit Report Completed';
    } else if (wf.status === ENGAGEMENT_STATUS.AUDIT_IN_PROGRESS) {
      status = 'In Progress';
      subStatus = 'Audit Report In Progress';
    }

    return {
      id: eng.id,
      jobId: eng.jobId,
      reportId: eng.id,
      fileName: eng.fileName || eng.engagementName || eng.title,
      engagement: eng.engagementName || eng.title,
      engagementName: eng.engagementName || eng.title,
      plant: eng.plant || eng.plantLocation || 'Global Operations',
      year: eng.year || 2026,
      assessmentId: eng.assessmentId || 'ASM-2026',
      assessmentName: eng.assessmentName || '2026 Internal Audit Assessments',
      assessmentStatus: eng.assessmentStatus || 'Open',
      leadOwner: eng.leadOwner || 'Unassigned',
      businessContactId: eng.businessContactId || 'USR-013',
      status: status,
      subStatus: subStatus,
      workflowStatus: wf.status,
      executionStatus: eng.executionStatus || (status === 'Completed' ? 'Completed' : (status === 'Not Started' ? 'Pending' : 'Running')),
      currentQueue: wf.queue,
      currentQueueList: wf.queueList,
      currentOwner: wf.ownerText,
      currentOwners: wf.owners,
      ownersByRole: wf.ownersByRole,
      queueVariant: wf.queueVariant,
      aging: status === 'Not Started' ? '1 day 2.15 Hours' : (status === 'Completed' ? '11 days 4.00 Hours' : '3 days 5.20 Hours'),
      lastUpdated: status === 'Completed' ? '2026-07-31 16:20:00' : '2026-08-04 14:30:00',
      discussionPoints: {
        count: issuesList.length,
        status: status === 'Completed' ? 'Completed' : (issuesList.length > 0 ? 'Active' : 'Active'),
        startDateTime: '2026-08-01 08:30:00',
        endDateTime: '2026-08-04 14:30:00'
      },
      auditReport: {
        executionStatus: status === 'Completed' ? 'Completed' : (status === 'Not Started' ? 'Pending' : 'Running'),
        validationStatus: status === 'Completed' ? 'Approved' : (status === 'Not Started' ? 'Not Started' : 'In Progress'),
        genAiExtractionDateTime: '2026-08-01 09:00:00',
        validationStartDateTime: '2026-08-01 10:00:00',
        validationEndDateTime: '2026-08-04 14:00:00'
      },
      executiveSummaryReport: {
        executionStatus: status === 'Completed' ? 'Completed' : 'Pending',
        validationStatus: status === 'Completed' ? 'Approved' : 'Not Started',
        genAiExtractionDateTime: '2026-08-01 09:30:00',
        validationStartDateTime: '2026-08-01 10:30:00',
        validationEndDateTime: '2026-08-04 14:15:00'
      },
      issuesList: issuesList,
      testProcedures: testProceduresList,
      roster: asgs.map((a: any) => ({
        role: a.roleName || a.roleId,
        name: a.users && a.users.length > 0 ? a.users.map((u: any) => u.name).join(', ') : 'Unassigned',
        avatar: a.users && a.users.length > 0 ? a.users[0].name.split(' ').map((n: string) => n[0]).join('') : 'U',
        status: (a.roleName || '').includes('Auditor') ? 'Assigned' : 'Reviewer'
      }))
    };
  });
};
