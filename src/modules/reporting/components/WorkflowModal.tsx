import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  GitBranch,
  ArrowRight,
  UserCheck,
  Calendar,
  Ban,
} from 'lucide-react';
import { SharedTabs } from '../../../components/shared/tabs/SharedTabs';
import { stripHtmlToText } from '../../../utils/richTextUtils';
import type {
  AuditTrailLog,
  ExecutivePersonaTier,
  ExecutiveSummaryRecord,
  ExecutiveTrack,
} from '../../../types/dataverse.types';
import {
  extractCleanGuid,
  fetchAuditTrailLogsForIssue,
  fetchExecutiveAuditTrailLogs,
  isGuid,
} from '../../../services/dataverseReportingService';
import { fetchExecutiveReportByEngagement } from '../../../services/executiveReportService';
import {
  analyzeEngagementExecAssignments,
  decodeExecTrackStatus,
  EXEC_TIER_ORDER,
} from '../utils/executiveWorkflowEngine';
import {
  getEngagementWorkflowState,
  getRoleDetails,
  isITIssue,
} from '../utils/reportingWorkflowEngine';
import { getCriticalityRank, isIssueExcluded } from '../utils/issueOrdering';

export interface WorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  job?: any;
  report?: any;
  issue?: any;
  issues?: any[];
  executiveRecord?: ExecutiveSummaryRecord | null;
  title?: string;
  type?: 'audit' | 'executive';
}

const ROLE_TIER_MAP: Record<string, number> = {
  auditor: 1,
  'team-coordinator': 2,
  manager: 3,
  director: 4,
  vp: 5,
};

const BYPASSED_STAGE = { label: 'Bypassed', color: '#64748B', bg: '#F1F5F9' };

function deriveOriginTierFromStatusText(statusText?: string | null): number | null {
  const s = String(statusText || '').toLowerCase().trim();
  if (!s) return null;
  if (s === 'pending vp' || s === 'in progress vp' || s === 're-evaluation vp') return 5;
  if (s === 'pending director' || s === 'in progress director' || s === 're-evaluation director' || s === 'director completed') return 4;
  if (
    s === 'pending manager' ||
    s === 'in progress manager' ||
    s === 'in progress mgr' ||
    s === 'manager completed' ||
    s === 'review completed manager' ||
    s === 're-evaluation manager' ||
    s.includes('waiting for other') ||
    s.includes('waiting on other') ||
    s.includes('waiting other') ||
    s.includes('ready for director') ||
    s.includes('business')
  ) {
    return 3;
  }
  if (s === 'pending tc' || s === 'in progress tc' || s === 're-evaluation tc') return 2;
  if (s === 'pending staff' || s === 'in progress staff' || s === 're-evaluation staff' || s === 'draft' || s === 'drafting') return 1;
  return null;
}

function extractIssueWorkflowLogEvidence(
  issueLogs: AuditTrailLog[] = [],
  hasCriticalIssue = true
) {
  const sortedAsc = [...issueLogs].sort(
    (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
  );
  const sortedDesc = [...sortedAsc].reverse();

  const isCreatedEntry = (l: AuditTrailLog) =>
    l.logSubType === 9 ||
    l.logType === 1 ||
    String(l.previousState || '').toLowerCase().trim() === 'draft' ||
    String(l.fieldChanged || '').toLowerCase().trim() === 'issue';

  const createdLog = sortedAsc.find(isCreatedEntry);

  const findTransition = (
    targetStates: string[],
    predicate?: (l: AuditTrailLog, prevVal: string, nextVal: string) => boolean
  ) =>
    sortedDesc.find((l) => {
      const prevVal = String(l.previousState || '').toLowerCase();
      const nextVal = String(l.newState || '').toLowerCase();
      if (!targetStates.some((t) => nextVal.includes(t))) return false;
      return predicate ? predicate(l, prevVal, nextVal) : true;
    });

  // Staff completed drafting when transitioning to Pending TC / In Progress TC
  const staffLog = findTransition(['pending tc', 'in progress tc']);

  // TC completed review only when routing to Pending Manager (excluding Business Response return & Manager draft)
  const tcLog = findTransition(['pending manager'], (l, prevVal) => {
    if (l.logSubType === 10 || prevVal.includes('business')) return false;
    return true;
  });

  // Business Response log (logSubType 10 or transition from Pending Business -> Pending Manager)
  const bizLog = sortedDesc.find((l) => {
    const prevVal = String(l.previousState || '').toLowerCase();
    const nextVal = String(l.newState || '').toLowerCase();
    return l.logSubType === 10 || (prevVal.includes('business') && nextVal.includes('pending manager'));
  });

  // Manager completed review / routed to Business or Director
  const mgrLog = findTransition([
    'manager completed',
    'review completed manager',
    'waiting for other',
    'waiting on other',
    'ready for director',
    'pending director',
    'pending business',
  ]);

  const dirLog = findTransition(
    hasCriticalIssue
      ? ['pending vp', 'director completed']
      : ['pending vp', 'director completed', 'completed', 'signed off'],
    (_l, prevVal) => !prevVal.includes('vp')
  );

  const vpLog = findTransition(['completed', 'signed off'], (l, prevVal) => {
    if (prevVal.includes('director')) return false;
    if (prevVal.includes('vp')) return true;
    if (l.userRole) {
      return getRoleDetails(l.userRole).baseRole === 'vp';
    }
    return (
      hasCriticalIssue ||
      Boolean(dirLog && String(dirLog.newState || '').toLowerCase().includes('vp'))
    );
  });

  return { createdLog, staffLog, tcLog, bizLog, mgrLog, dirLog, vpLog };
}

function inferIssueOriginTier(
  issue: any,
  createdLog?: AuditTrailLog,
  assignedUsers: any[] = [],
  targetDomain?: 'IT' | 'FinOps'
): number {
  if (createdLog?.userRole) {
    const { baseRole } = getRoleDetails(createdLog.userRole);
    if (ROLE_TIER_MAP[baseRole]) return ROLE_TIER_MAP[baseRole];
  }

  if (createdLog?.newState) {
    const tierFromLog = deriveOriginTierFromStatusText(createdLog.newState);
    if (tierFromLog) return tierFromLog;
  }

  const creatorName = String(issue?.createdBy || '').trim().toLowerCase();
  if (creatorName && assignedUsers.length > 0) {
    const matchedCreator = assignedUsers.find((u: any) => {
      const uName = String(u.displayName || u.name || '').trim().toLowerCase();
      if (!uName || uName !== creatorName) return false;
      if (!targetDomain) return true;
      const { domain } = getRoleDetails(u.roleId || u.roleName);
      return domain === targetDomain || domain === 'All';
    });
    if (matchedCreator) {
      const { baseRole } = getRoleDetails(matchedCreator.roleId || matchedCreator.roleName);
      if (ROLE_TIER_MAP[baseRole]) return ROLE_TIER_MAP[baseRole];
    }
  }

  const s = String(issue?.status || '').toLowerCase().trim();
  if (s === 'pending vp' || s === 'in progress vp' || s === 're-evaluation vp') return 5;
  if (
    s === 'pending director' ||
    s === 'in progress director' ||
    s === 're-evaluation director' ||
    s === 'director completed'
  ) {
    return 4;
  }
  if (s.includes('in progress manager') || s.includes('in progress mgr')) return 3;
  if (s.includes('in progress tc')) return 2;
  return 1;
}

/**
 * Dynamically resolves an individual issue's progression status across each workflow stage:
 * Staff -> TC -> Manager -> Business Response -> Director -> VP Sign-Off (only if engagement has >= 1 Critical issue).
 * Marks lower stages as Bypassed when a finding originates at a higher tier (e.g. FinOps Manager) without lower-tier transitions.
 */
export const resolveIssueStageStatuses = (
  issue: any,
  hasCriticalIssue = true,
  options?: { issueLogs?: AuditTrailLog[]; assignedUsers?: any[] }
) => {
  const s = (issue.status || '').toLowerCase().trim();
  const isExcluded = isIssueExcluded(issue);
  const hasBizResponse = Boolean(
    (issue.businessManagementResponse || issue.managementResponse || '').trim()
  );
  const issueDomain: 'IT' | 'FinOps' = isITIssue(issue) ? 'IT' : 'FinOps';
  const evidence = extractIssueWorkflowLogEvidence(options?.issueLogs || [], hasCriticalIssue);
  const originTier = inferIssueOriginTier(
    issue,
    evidence.createdLog,
    options?.assignedUsers || [],
    issueDomain
  );

  const isStaffBypassed = !evidence.staffLog && originTier > 1;
  const isTcBypassed = !evidence.tcLog && originTier > 2;
  const isMgrBypassed = !evidence.mgrLog && originTier > 3;
  const isDirBypassed = !evidence.dirLog && originTier > 4;

  const completedStaffStage = isStaffBypassed
    ? BYPASSED_STAGE
    : { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' };
  const completedTcStage = isTcBypassed
    ? BYPASSED_STAGE
    : { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' };
  const completedMgrStage = isMgrBypassed
    ? BYPASSED_STAGE
    : { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' };
  const completedDirStage = isDirBypassed
    ? BYPASSED_STAGE
    : { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' };

  const vpEngaged = Boolean(
    hasCriticalIssue ||
      evidence.vpLog ||
      s.includes('vp') ||
      originTier >= 5 ||
      String(evidence.dirLog?.newState || '').toLowerCase().includes('vp')
  );

  // Baseline stage statuses
  let staff = completedStaffStage;
  let tc = { label: 'Pending', color: '#63666a', bg: '#F8FAFC' };
  let manager = { label: 'Pending', color: '#63666a', bg: '#F8FAFC' };
  let business = hasBizResponse
    ? { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' }
    : { label: 'Pending', color: '#63666a', bg: '#F8FAFC' };
  let director = { label: 'Pending', color: '#63666a', bg: '#F8FAFC' };
  let vp = vpEngaged
    ? { label: 'Pending', color: '#63666a', bg: '#F8FAFC' }
    : { label: 'Not Required', color: '#64748B', bg: '#F1F5F9' };

  if (isExcluded) {
    staff = { label: 'Excluded', color: '#64748B', bg: '#F1F5F9' };
    tc = { label: 'Excluded', color: '#64748B', bg: '#F1F5F9' };
    manager = { label: 'Excluded', color: '#64748B', bg: '#F1F5F9' };
    business = { label: 'Excluded', color: '#64748B', bg: '#F1F5F9' };
    director = { label: 'Excluded', color: '#64748B', bg: '#F1F5F9' };
    vp = { label: 'Excluded', color: '#64748B', bg: '#F1F5F9' };
  } else if (!s || s.includes('staff') || s === 'draft' || s === 'drafting') {
    staff = s.includes('re-evaluation')
      ? { label: '↺ Re-evaluation', color: '#B45309', bg: '#FEF3C7' }
      : { label: '⏳ In Progress', color: '#000099', bg: '#EFF6FF' };
  } else if ((s.includes('tc') || s.includes('coordinator')) && !s.includes('manager')) {
    staff = completedStaffStage;
    tc = s.includes('re-evaluation')
      ? { label: '↺ Re-evaluation', color: '#B45309', bg: '#FEF3C7' }
      : { label: '⏳ In Progress', color: '#B45309', bg: '#FEF3C7' };
  } else if (s.includes('business') || s.includes('response')) {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = { label: '⏳ Biz Response', color: '#0284C7', bg: '#F0F9FF' };
    business = { label: '⏳ In Progress', color: '#0284C7', bg: '#F0F9FF' };
  } else if (
    s.includes('review completed manager') ||
    s.includes('waiting on other') ||
    s.includes('waiting for other') ||
    s.includes('waiting other') ||
    s.includes('manager completed') ||
    s.includes('ready for director')
  ) {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = { label: '✓ Completed', color: '#087D0D', bg: '#ECFDF5' };
    business = hasBizResponse
      ? { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' }
      : BYPASSED_STAGE;
    director = { label: 'Pending', color: '#63666a', bg: '#F1F5F9' };
  } else if (s.includes('manager') || s.includes('mgr')) {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = s.includes('re-evaluation')
      ? { label: '↺ Re-evaluation', color: '#eb1700', bg: '#FFF1F0' }
      : { label: '⏳ In Progress', color: '#eb1700', bg: '#FFF1F0' };
  } else if (s === 'director completed') {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = completedMgrStage;
    business = hasBizResponse
      ? { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' }
      : BYPASSED_STAGE;
    director = { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' };
  } else if (s.includes('director')) {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = completedMgrStage;
    business = hasBizResponse
      ? { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' }
      : BYPASSED_STAGE;
    director = s.includes('re-evaluation')
      ? { label: '↺ Re-evaluation', color: '#B45309', bg: '#FEF3C7' }
      : { label: '⏳ In Progress', color: '#000099', bg: '#EFF6FF' };
  } else if (s.includes('vp')) {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = completedMgrStage;
    business = hasBizResponse
      ? { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' }
      : BYPASSED_STAGE;
    director = completedDirStage;
    vp = s.includes('re-evaluation')
      ? { label: '↺ Re-evaluation', color: '#B45309', bg: '#FEF3C7' }
      : { label: '⏳ In Review', color: '#000099', bg: '#EFF6FF' };
  } else if (s === 'signed off' || s === 'completed') {
    staff = completedStaffStage;
    tc = completedTcStage;
    manager = completedMgrStage;
    business = hasBizResponse
      ? { label: '✓ Completed', color: '#087D0D', bg: '#F0FDF4' }
      : BYPASSED_STAGE;
    director = vpEngaged
      ? completedDirStage
      : { label: '✓ Signed Off', color: '#087D0D', bg: '#F0FDF4' };
    vp = vpEngaged
      ? { label: '✓ Signed Off', color: '#087D0D', bg: '#F0FDF4' }
      : { label: 'Not Required', color: '#64748B', bg: '#F1F5F9' };
  } else if (s === 'called back') {
    manager = { label: '↺ Called Back', color: '#eb1700', bg: '#FFF1F0' };
  }

  return {
    staff,
    tc,
    manager,
    director,
    vp,
    business,
    isExcluded,
    originTier,
    evidence,
  };
};

const formatWorkflowTimestamp = (raw?: string | null): string => {
  if (!raw || !String(raw).trim()) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const WorkflowModal: React.FC<WorkflowModalProps> = ({
  isOpen,
  title,
  report,
  job,
  issue,
  issues: _issuesProp,
  executiveRecord,
  onClose,
  type = 'audit',
}) => {
  const [activeIssueTab, setActiveIssueTab] = useState<'graph' | 'details' | 'assignments'>('graph');
  const [issueLogs, setIssueLogs] = useState<AuditTrailLog[]>([]);
  const [execLogs, setExecLogs] = useState<AuditTrailLog[]>([]);
  const [loadedExecRecord, setLoadedExecRecord] = useState<ExecutiveSummaryRecord | null>(null);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  const currentJob = job || report || {};
  const jobId = currentJob.jobId || currentJob.id || currentJob.reportId || '';

  useEffect(() => {
    if (!isOpen) return;
    setActiveIssueTab('graph');

    if (issue?.id) {
      let active = true;
      setIsLoadingLogs(true);
      fetchAuditTrailLogsForIssue(issue.id, jobId)
        .then((logs) => {
          if (active) setIssueLogs(Array.isArray(logs) ? logs : []);
        })
        .catch(() => {
          if (active) setIssueLogs([]);
        })
        .finally(() => {
          if (active) setIsLoadingLogs(false);
        });
      return () => {
        active = false;
      };
    } else if (type === 'executive' && jobId) {
      let active = true;
      const cleanGuid = extractCleanGuid(jobId);
      const assignees = Array.isArray(currentJob.assignedUsers) ? currentJob.assignedUsers : [];
      if (isGuid(cleanGuid)) {
        setIsLoadingLogs(true);
        Promise.all([
          fetchExecutiveAuditTrailLogs(cleanGuid, assignees).catch(() => []),
          executiveRecord
            ? Promise.resolve(executiveRecord)
            : fetchExecutiveReportByEngagement(cleanGuid, currentJob.engagementName || currentJob.fileName).catch(() => null),
        ])
          .then(([logs, rec]) => {
            if (!active) return;
            setExecLogs(Array.isArray(logs) ? logs : []);
            setLoadedExecRecord(rec);
          })
          .finally(() => {
            if (active) setIsLoadingLogs(false);
          });
      }
      return () => {
        active = false;
      };
    } else {
      setIssueLogs([]);
      setExecLogs([]);
    }
  }, [isOpen, issue?.id, jobId, type, executiveRecord, currentJob.assignedUsers, currentJob.engagementName, currentJob.fileName]);

  // All engagement issues (strictly live from props or active engagement, never hardcoded mocks)
  const engagementIssues: any[] = useMemo(() => {
    if (Array.isArray(_issuesProp) && _issuesProp.length > 0) return _issuesProp;
    if (Array.isArray(currentJob.issuesList) && currentJob.issuesList.length > 0) return currentJob.issuesList;
    if (Array.isArray(currentJob.issues) && currentJob.issues.length > 0) return currentJob.issues;
    return issue ? [issue] : [];
  }, [_issuesProp, currentJob.issuesList, currentJob.issues, issue]);

  const hasCriticalIssue = useMemo(
    () =>
      engagementIssues
        .filter((iss) => !isIssueExcluded(iss))
        .some((iss) => getCriticalityRank(iss?.criticality || iss?.severity) === 1),
    [engagementIssues]
  );

  if (!isOpen) return null;

  const isIssueWorkflow = Boolean(issue);
  let auditTitle =
    currentJob.engagementName ||
    currentJob.fileName ||
    currentJob.fullName ||
    currentJob.engagement ||
    currentJob.title ||
    'Audit Engagement';
  auditTitle = String(auditTitle).replace(/_?pipeline/gi, '').trim();

  // Detect whether this is an Audit Report workflow or Executive Summary workflow
  const isAuditWorkflow =
    isIssueWorkflow ||
    type === 'audit' ||
    Boolean(title && title.toLowerCase().includes('audit report')) ||
    currentJob.type === 'audit';

  const defaultTitle = isIssueWorkflow
    ? 'Issue Workflow'
    : isAuditWorkflow
      ? 'Audit Report Workflow Pipeline'
      : 'Executive Summary Workflow';

  let displayTitle = (title || defaultTitle).replace(/\s*pipeline\s*/gi, ' ').trim();
  if (!displayTitle || displayTitle.toLowerCase() === 'workflow stages') {
    displayTitle = defaultTitle;
  }

  // Scope to single issue when opened from Issue Actions, or engagement dataset for Report Options
  const realIssues: any[] = isIssueWorkflow
    ? [issue]
    : engagementIssues;

  const activeRealIssues = realIssues.filter((i) => !isIssueExcluded(i));
  const excludedRealCount = realIssues.length - activeRealIssues.length;

  // Partition active issues by domain
  const itIssues = activeRealIssues.filter((i) => isITIssue(i));
  const finOpsIssues = activeRealIssues.filter((i) => !isITIssue(i));

  // Resolve team members assigned to this engagement from live Dataverse roster
  const workflowState = getEngagementWorkflowState(currentJob);
  const assignedUsers: any[] = Array.isArray(currentJob.assignedUsers)
    ? currentJob.assignedUsers
    : [];
  const findByRole = (rType: string, targetDomain?: 'IT' | 'FinOps') => {
    const found = targetDomain
      ? assignedUsers.find((u: any) => {
          const { baseRole, domain } = getRoleDetails(u.roleId || u.roleName);
          return baseRole === rType && (domain === targetDomain || domain === 'All');
        })
      : assignedUsers.find((u: any) => {
          const { baseRole } = getRoleDetails(u.roleId || u.roleName);
          return baseRole === rType;
        });
    return found?.displayName || found?.name;
  };

  // Helper to compute function-wise domain metrics across all stages (WG3)
  const computeDomainMetrics = (issueArray: any[]) => {
    const activeIssueArray = issueArray.filter((iss) => !iss.isExcluded && iss.status !== 'Excluded');
    const total = activeIssueArray.length;
    const domainHasCritical = activeIssueArray.some(
      (iss) => getCriticalityRank(iss?.criticality || iss?.severity) === 1
    );
    const domainVpRequested = activeIssueArray.some((iss) =>
      String(iss?.status || '').toLowerCase().includes('vp')
    );
    if (total === 0) {
      return {
        total: 0,
        domainHasCritical: false,
        domainVpRequested: false,
        staffCompleted: 0,
        staffActive: 0,
        tcCompleted: 0,
        tcActive: 0,
        mgrCompleted: 0,
        mgrActive: 0,
        dirCompleted: 0,
        dirActive: 0,
        bizCompleted: 0,
        bizActive: 0,
        vpCompleted: 0,
        vpActive: 0,
        isAllCleared: false,
      };
    }
    let staffCompleted = 0;
    let staffActive = 0;
    let tcCompleted = 0;
    let tcActive = 0;
    let mgrCompleted = 0;
    let mgrActive = 0;
    let dirCompleted = 0;
    let dirActive = 0;
    let bizCompleted = 0;
    let bizActive = 0;
    let vpCompleted = 0;
    let vpActive = 0;

    activeIssueArray.forEach((iss) => {
      const stage = resolveIssueStageStatuses(iss, domainHasCritical, { assignedUsers });
      const hasBizResp = Boolean((iss.businessManagementResponse || iss.managementResponse || '').trim());

      if (stage.staff.label.includes('Completed') || stage.staff.label === 'Bypassed') staffCompleted++;
      if (stage.staff.label.includes('In Progress') || stage.staff.label.includes('Re-evaluation')) staffActive++;

      if (stage.tc.label.includes('Completed') || stage.tc.label === 'Bypassed') tcCompleted++;
      if (stage.tc.label.includes('In Progress') || stage.tc.label.includes('Re-evaluation')) tcActive++;

      if (
        stage.manager.label.includes('Completed') ||
        stage.manager.label.includes('Cleared') ||
        stage.manager.label.includes('Ready for Director') ||
        stage.manager.label === 'Bypassed'
      )
        mgrCompleted++;
      if (
        stage.manager.label.includes('In Progress') ||
        stage.manager.label.includes('Re-evaluation') ||
        stage.manager.label.includes('Biz Response')
      )
        mgrActive++;

      if (
        stage.director.label.includes('Completed') ||
        stage.director.label.includes('Signed Off') ||
        stage.director.label === 'Bypassed'
      )
        dirCompleted++;
      if (stage.director.label.includes('In Progress') || stage.director.label.includes('Re-evaluation'))
        dirActive++;

      if (hasBizResp || stage.business.label.includes('Completed')) bizCompleted++;
      else if (stage.business.label.includes('In Progress')) bizActive++;

      if (stage.vp.label.includes('Signed Off') || stage.vp.label.includes('Completed')) vpCompleted++;
      if (stage.vp.label.includes('In Review') || stage.vp.label.includes('Re-evaluation')) vpActive++;
    });

    const isAllCleared = mgrCompleted === total && total > 0;

    return {
      total,
      domainHasCritical,
      domainVpRequested,
      staffCompleted,
      staffActive,
      tcCompleted,
      tcActive,
      mgrCompleted,
      mgrActive,
      dirCompleted,
      dirActive,
      bizCompleted,
      bizActive,
      vpCompleted,
      vpActive,
      isAllCleared,
    };
  };

  const itMetrics = computeDomainMetrics(itIssues);
  const finOpsMetrics = computeDomainMetrics(finOpsIssues);

  // Clean Pipeline Graph Renderer: Staff -> TC -> Manager -> Director (sub-route Manager <-> Business) -> VP
  const renderPipelineDiagram = ({
    domainLabel,
    metrics,
    themeColor,
    themeBg,
    themeBorder,
    icon: DomainIcon,
  }: {
    domainLabel: string;
    metrics: ReturnType<typeof computeDomainMetrics>;
    themeColor: string;
    themeBg: string;
    themeBorder: string;
    icon: React.ComponentType<any>;
  }) => {
    const {
      total,
      domainHasCritical,
      domainVpRequested,
      staffCompleted,
      staffActive,
      tcCompleted,
      tcActive,
      mgrCompleted,
      mgrActive,
      dirCompleted,
      dirActive,
      bizCompleted,
      bizActive,
      vpCompleted,
      vpActive,
      isAllCleared,
    } = metrics;
    const isDomainVpRequired = domainHasCritical || domainVpRequested || vpCompleted > 0 || vpActive > 0;

    if (total === 0) {
      return (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            padding: '18px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: '#64748B',
          }}
        >
          <DomainIcon style={{ width: '18px', height: '18px', color: themeColor }} />
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
              {domainLabel} Workflow
            </div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              No active findings mapped to this functional domain for this engagement.
            </div>
          </div>
        </div>
      );
    }

    const slug = domainLabel.replace(/[^a-zA-Z0-9]+/g, '-');
    const isStaffDone = staffCompleted === total;
    const isTcDone = tcCompleted === total;
    const isMgrDone = isAllCleared;
    const isDirDone = dirCompleted === total;
    const isVpDone = vpCompleted === total;
    const isBizDone = bizCompleted === total && total > 0;

    const topStages = [
      {
        step: 1,
        title: 'Staff',
        completed: staffCompleted,
        active: staffActive,
        isDone: isStaffDone,
        isActive: staffActive > 0,
      },
      {
        step: 2,
        title: 'TC',
        completed: tcCompleted,
        active: tcActive,
        isDone: isTcDone,
        isActive: tcActive > 0,
      },
      {
        step: 3,
        title: 'Manager',
        completed: mgrCompleted,
        active: mgrActive,
        isDone: isMgrDone,
        isActive: mgrActive > 0,
      },
      {
        step: 4,
        title: 'Director',
        completed: dirCompleted,
        active: dirActive,
        isDone: isDirDone,
        isActive: dirActive > 0,
      },
      {
        step: 5,
        title: 'VP',
        completed: vpCompleted,
        active: vpActive,
        isDone: isDomainVpRequired && isVpDone,
        isActive: isDomainVpRequired && vpActive > 0,
        subtitle: !isDomainVpRequired ? 'Not Required' : undefined,
      },
    ];

    const renderNodeCard = (node: {
      step: number | string;
      title: string;
      completed: number;
      active: number;
      isDone: boolean;
      isActive: boolean;
      subtitle?: string;
    }) => {
      const isSkipped = node.subtitle === 'Not Required';
      const borderColor = isSkipped
        ? '#E2E8F0'
        : node.isDone
          ? '#16A34A'
          : node.isActive
            ? '#000099'
            : '#CBD5E1';
      const headerBg = isSkipped
        ? '#F8FAFC'
        : node.isDone
          ? '#F0FDF4'
          : node.isActive
            ? '#EFF6FF'
            : '#F8FAFC';
      const statusText = isSkipped
        ? '0 Critical'
        : node.isDone
          ? 'Completed'
          : node.isActive
            ? 'In Progress'
            : node.completed > 0
              ? 'In Progress'
              : 'Pending';
      const statusColor = isSkipped
        ? '#64748B'
        : node.isDone
          ? '#087D0D'
          : node.isActive || node.completed > 0
            ? '#000099'
            : '#64748B';

      return (
        <div
          style={{
            width: '154px',
            backgroundColor: '#FFFFFF',
            border: `1.5px solid ${borderColor}`,
            borderRadius: '8px',
            overflow: 'hidden',
            boxShadow: node.isActive
              ? '0 4px 12px rgba(0, 0, 153, 0.1)'
              : '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div
            style={{
              padding: '8px 10px',
              backgroundColor: headerBg,
              borderBottom: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
              <span
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  backgroundColor: node.isDone
                    ? '#16A34A'
                    : node.isActive
                      ? '#000099'
                      : '#94A3B8',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {node.isDone ? (
                  <CheckCircle2 style={{ width: '12px', height: '12px' }} />
                ) : node.isActive ? (
                  <Clock style={{ width: '12px', height: '12px' }} />
                ) : (
                  node.step
                )}
              </span>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#0F172A',
                  whiteSpace: 'nowrap',
                }}
              >
                {node.title}
              </span>
            </div>

            <span
              style={{
                fontSize: '10.5px',
                fontWeight: 700,
                color: statusColor,
                backgroundColor: '#FFFFFF',
                border: `1px solid ${borderColor}`,
                padding: '1px 6px',
                borderRadius: '999px',
                flexShrink: 0,
              }}
            >
              {isSkipped ? 'N/A' : `${node.active}/${total}`}
            </span>
          </div>

          <div
            style={{
              padding: '7px 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
            }}
          >
            <span style={{ color: '#64748B', fontWeight: 500 }}>
              {node.subtitle || statusText}
            </span>
            <span style={{ fontWeight: 600, color: statusColor }}>
              {isSkipped ? 'Skipped' : `${node.completed} Done`}
            </span>
          </div>
        </div>
      );
    };

    return (
      <div
        style={{
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '10px',
          padding: '18px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Domain Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #F1F5F9',
            paddingBottom: '10px',
          }}
        >
          <div
            style={{
              fontSize: '13px',
              fontWeight: 700,
              color: '#0F172A',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <DomainIcon style={{ width: '16px', height: '16px', color: themeColor }} />
            <span>{domainLabel}</span>
          </div>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: themeColor,
              backgroundColor: themeBg,
              padding: '2px 10px',
              borderRadius: '999px',
              border: `1px solid ${themeBorder}`,
            }}
          >
            Total Active Findings: {total}
          </span>
        </div>

        {/* Graphical Flow Canvas: Top Row (Staff -> TC -> Manager -> Director -> VP) + Sub-route (Director -> Business -> Manager) */}
        <div style={{ display: 'flex', flexDirection: 'column', position: 'relative' }}>
          {/* Top Linear Row: Staff -> TC -> Manager -> Director -> VP */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              position: 'relative',
              zIndex: 2,
            }}
          >
            {topStages.map((stg, i) => (
              <React.Fragment key={stg.title}>
                {renderNodeCard(stg)}
                {i < topStages.length - 1 && (
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: stg.isDone ? '#16A34A' : '#CBD5E1',
                      minWidth: '18px',
                    }}
                  >
                    <div
                      style={{
                        height: '2px',
                        flex: 1,
                        backgroundColor: stg.isDone ? '#16A34A' : '#CBD5E1',
                      }}
                    />
                    <ArrowRight
                      style={{
                        width: '14px',
                        height: '14px',
                        marginLeft: '-4px',
                        flexShrink: 0,
                      }}
                    />
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Sub-Route Loop Row: Manager <-> Business */}
          <div
            style={{
              position: 'relative',
              height: '118px',
              marginTop: '4px',
            }}
          >
            <svg
              viewBox="0 0 860 118"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
              }}
            >
              <defs>
                <marker
                  id={`arrow-mgr-biz-${slug}`}
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path
                    d="M 0 0 L 10 5 L 0 10 z"
                    fill={bizActive > 0 || isBizDone ? '#000099' : '#94A3B8'}
                  />
                </marker>
                <marker
                  id={`arrow-biz-mgr-${slug}`}
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path
                    d="M 0 0 L 10 5 L 0 10 z"
                    fill={isBizDone ? '#16A34A' : '#94A3B8'}
                  />
                </marker>
              </defs>

              {/* Manager (x=462, y=2) down into Business (y=24) */}
              <path
                d="M 462 2 L 462 24"
                fill="none"
                stroke={bizActive > 0 || isBizDone ? '#000099' : '#CBD5E1'}
                strokeWidth="2"
                strokeDasharray={bizActive > 0 || isBizDone ? 'none' : '4,4'}
                markerEnd={`url(#arrow-mgr-biz-${slug})`}
              />

              {/* Business (x=398, y=26) back up into Manager (x=398, y=6) */}
              <path
                d="M 398 26 L 398 6"
                fill="none"
                stroke={isBizDone ? '#16A34A' : '#CBD5E1'}
                strokeWidth="2"
                strokeDasharray={isBizDone ? 'none' : '4,4'}
                markerEnd={`url(#arrow-biz-mgr-${slug})`}
              />
            </svg>

            {/* Sub-Route Node: Business (Centered directly under Manager) */}
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: '28px',
                transform: 'translateX(-50%)',
                zIndex: 2,
              }}
            >
              {renderNodeCard({
                step: 'B',
                title: 'Business',
                completed: bizCompleted,
                active: bizActive,
                isDone: isBizDone,
                isActive: bizActive > 0,
                subtitle: 'Mgr Sub-Route',
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (isIssueWorkflow && issue) {
    const issueDomain: 'IT' | 'FinOps' = isITIssue(issue) ? 'IT' : 'FinOps';
    const domainHasCritical = engagementIssues
      .filter((iss) => !isIssueExcluded(iss) && (isITIssue(iss) ? 'IT' : 'FinOps') === issueDomain)
      .some((iss) => getCriticalityRank(iss?.criticality || iss?.severity) === 1);
    const stages = resolveIssueStageStatuses(issue, domainHasCritical, {
      issueLogs,
      assignedUsers,
    });
    const funcLabel = issueDomain;

    // Resolve real engagement assignees from Dataverse security assignments (never hardcoded users or fake emails)
    const rawAssignments: Array<{
      persona: string;
      functionName: string;
      name: string;
      email: string;
    }> = [];

    if (Array.isArray(assignedUsers) && assignedUsers.length > 0) {
      assignedUsers.forEach((u: any) => {
        const { domain, baseRole } = getRoleDetails(u.roleId || u.roleName);
        const isFinOps = String(domain || '').toLowerCase().includes('fin');
        const personaMap: Record<string, string> = {
          auditor: 'Staff Auditor',
          'team-coordinator': 'Team Coordinator',
          manager: 'Audit Manager',
          director: 'Audit Director',
          vp: 'Vice President',
          'primary-business-contact': 'Primary Business Contact',
        };
        const uName = u.displayName || u.name || 'Unassigned';
        rawAssignments.push({
          persona: personaMap[baseRole] || u.roleName || 'Audit Team Member',
          functionName: isFinOps ? 'FinOps' : domain === 'All' ? 'All' : 'IT',
          name: uName,
          email: u.email || '',
        });
      });
    }

    const bizOwnerName =
      issue.primaryBusinessOwnerName ||
      issue.primaryContact ||
      issue.businessContactName ||
      issue.accountableContact;
    if (bizOwnerName) {
      rawAssignments.push({
        persona: 'Primary Business Owner',
        functionName: funcLabel,
        name: bizOwnerName,
        email: issue.primaryBusinessOwnerEmail || '',
      });
    }

    if (Array.isArray(issue.findingOwners)) {
      issue.findingOwners.forEach((fo: any) => {
        if (fo?.ownerName && fo.ownerName !== bizOwnerName) {
          rawAssignments.push({
            persona: 'Secondary Business Owner',
            functionName: funcLabel,
            name: fo.ownerName,
            email: fo.ownerEmail || '',
          });
        }
      });
    }

    const staffName = findByRole('auditor', issueDomain);
    const tcName = findByRole('team-coordinator', issueDomain);
    const mgrName = findByRole('manager', issueDomain);
    const dirName = findByRole('director', issueDomain);
    const vpName = findByRole('vp', issueDomain);
    const bizName =
      issue.businessResponseAddedOnBehalfBy ||
      issue.businessResponseProvidedBy ||
      bizOwnerName ||
      'Business Owner';

    const { staffLog, tcLog, bizLog, mgrLog, dirLog, vpLog } = stages.evidence;

    const hasBizResponse = Boolean(
      (issue.businessManagementResponse || issue.managementResponse || '').trim()
    );

    const isStageDone = (label: string) =>
      label.includes('Completed') ||
      label.includes('Cleared') ||
      label.includes('Ready for Director') ||
      label.includes('Signed Off');

    const isStageActive = (label: string) =>
      label.includes('In Progress') ||
      label.includes('In Review') ||
      label.includes('Re-evaluation') ||
      label.includes('Biz Response');

    const vpRowEngaged = isStageDone(stages.vp.label) || isStageActive(stages.vp.label) || stages.vp.label === 'Pending';
    // Exact workflow stage order: Staff -> TC -> Manager -> Business Response -> Director -> VP Sign-Off
    const issueStageRows = [
      {
        step: 1,
        stage: 'Staff Drafting',
        status: stages.staff.label.replace(/^[✓⏳↺]\s*/, ''),
        rawLabel: stages.staff.label,
        color: stages.staff.color,
        bg: stages.staff.bg,
        isDone: isStageDone(stages.staff.label),
        isActive: isStageActive(stages.staff.label),
        completedBy: isStageDone(stages.staff.label)
          ? staffLog?.performedByUserName || (stages.originTier === 1 ? issue.createdBy || staffName : staffName) || '—'
          : '—',
        completedAt: isStageDone(stages.staff.label)
          ? formatWorkflowTimestamp(staffLog?.timestamp || (stages.originTier === 1 ? issue.createdAt : null))
          : '—',
      },
      {
        step: 2,
        stage: 'TC Review',
        status: stages.tc.label.replace(/^[✓⏳↺]\s*/, ''),
        rawLabel: stages.tc.label,
        color: stages.tc.color,
        bg: stages.tc.bg,
        isDone: isStageDone(stages.tc.label),
        isActive: isStageActive(stages.tc.label),
        completedBy: isStageDone(stages.tc.label)
          ? tcLog?.performedByUserName || (stages.originTier === 2 ? issue.createdBy || tcName : tcName) || '—'
          : '—',
        completedAt: isStageDone(stages.tc.label)
          ? formatWorkflowTimestamp(tcLog?.timestamp || (stages.originTier === 2 ? issue.createdAt : null))
          : '—',
      },
      {
        step: 3,
        stage: 'Manager Review',
        status: stages.manager.label.replace(/^[✓⏳↺]\s*/, ''),
        rawLabel: stages.manager.label,
        color: stages.manager.color,
        bg: stages.manager.bg,
        isDone: isStageDone(stages.manager.label),
        isActive: isStageActive(stages.manager.label),
        completedBy: isStageDone(stages.manager.label)
          ? mgrLog?.performedByUserName || (stages.originTier === 3 ? issue.createdBy || mgrName : mgrName) || '—'
          : '—',
        completedAt: isStageDone(stages.manager.label)
          ? formatWorkflowTimestamp(mgrLog?.timestamp || (stages.originTier === 3 ? issue.createdAt : null))
          : '—',
      },
      {
        step: 4,
        stage: 'Business Response',
        status: stages.business.label.replace(/^[✓⏳↺]\s*/, ''),
        rawLabel: stages.business.label,
        color: stages.business.color,
        bg: stages.business.bg,
        isDone: !stages.isExcluded && hasBizResponse && isStageDone(stages.business.label),
        isActive: !stages.isExcluded && isStageActive(stages.business.label),
        completedBy:
          !stages.isExcluded && hasBizResponse && isStageDone(stages.business.label)
            ? bizName
            : '—',
        completedAt:
          !stages.isExcluded && hasBizResponse && isStageDone(stages.business.label)
            ? formatWorkflowTimestamp(
                issue.businessResponseAddedOnBehalfAt ||
                  issue.businessResponseProvidedAt ||
                  bizLog?.timestamp
              )
            : '—',
      },
      {
        step: 5,
        stage: 'Director Review',
        status: stages.director.label.replace(/^[✓⏳↺]\s*/, ''),
        rawLabel: stages.director.label,
        color: stages.director.color,
        bg: stages.director.bg,
        isDone: isStageDone(stages.director.label),
        isActive: isStageActive(stages.director.label),
        completedBy: isStageDone(stages.director.label)
          ? dirLog?.performedByUserName || (stages.originTier === 4 ? issue.createdBy || dirName : dirName) || '—'
          : '—',
        completedAt: isStageDone(stages.director.label)
          ? formatWorkflowTimestamp(dirLog?.timestamp || (!vpRowEngaged ? issue.updatedAt : null))
          : '—',
      },
      {
        step: 6,
        stage: 'VP Sign-Off',
        status: stages.vp.label.replace(/^[✓⏳↺]\s*/, ''),
        rawLabel: stages.vp.label,
        color: stages.vp.color,
        bg: stages.vp.bg,
        isDone: vpRowEngaged && isStageDone(stages.vp.label),
        isActive: vpRowEngaged && isStageActive(stages.vp.label),
        completedBy:
          vpRowEngaged && isStageDone(stages.vp.label)
            ? vpLog?.performedByUserName || (stages.originTier === 5 ? issue.createdBy || vpName : vpName) || '—'
            : '—',
        completedAt:
          vpRowEngaged && isStageDone(stages.vp.label)
            ? formatWorkflowTimestamp(vpLog?.timestamp || issue.updatedAt)
            : '—',
      },
    ];

    return (
      <div
        role="dialog"
        aria-modal="true"
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.5)',
          backdropFilter: 'blur(2px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          zIndex: 1500,
          fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
        }}
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '920px',
            maxWidth: '96vw',
            maxHeight: '86vh',
            backgroundColor: '#FFFFFF',
            borderRadius: '10px',
            boxShadow: '0 24px 48px rgba(0, 0, 0, 0.2)',
            border: '1px solid #E2E8F0',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Dialog Header */}
          <div
            style={{
              padding: '18px 24px 14px 24px',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '16px',
              backgroundColor: '#FFFFFF',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#000099',
                  flexShrink: 0,
                }}
              >
                <GitBranch style={{ width: '18px', height: '18px' }} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h3
                  className="type-modal-title"
                  style={{
                    margin: 0,
                    fontSize: 'var(--type-modal-title-size, 15px)',
                    fontWeight: 700,
                    color: '#0F172A',
                    lineHeight: 1.35,
                  }}
                >
                  {stripHtmlToText(issue.title || issue.header) || issue.id || 'Audit Finding'}
                </h3>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '4px',
                    fontSize: '12px',
                    color: '#64748B',
                  }}
                >
                  <span>Current Status:</span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#000099',
                      backgroundColor: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      padding: '1px 8px',
                      borderRadius: '4px',
                    }}
                  >
                    {issue.status || 'Pending Staff'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '6px',
                borderRadius: '6px',
                border: '1px solid #E2E8F0',
                backgroundColor: '#FFFFFF',
                color: '#64748B',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              title="Close Dialog"
            >
              <X style={{ width: '16px', height: '16px' }} />
            </button>
          </div>

          {/* 3-Tab Navigation Bar */}
          <div style={{ padding: '0 24px', backgroundColor: '#FFFFFF' }}>
            <SharedTabs
              items={[
                { id: 'graph', label: 'Workflow Graph' },
                { id: 'details', label: 'Workflow Details' },
                { id: 'assignments', label: 'Assignments', count: rawAssignments.length },
              ]}
              value={activeIssueTab}
              onChange={(val) => setActiveIssueTab(val)}
              variant="primary"
              size="small"
              marginBottom="0px"
            />
          </div>

          {/* Tab Body */}
          <div
            style={{
              padding: '20px 24px 24px 24px',
              overflowY: 'auto',
              backgroundColor: '#F8FAFC',
              flex: 1,
            }}
          >
            {/* TAB 1: WORKFLOW GRAPH (Graphical Stage Progression with Stage, Status, Who Completed, When Completed) */}
            {activeIssueTab === 'graph' && (
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                }}
              >
                {stages.isExcluded && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      backgroundColor: '#FEF2F2',
                      border: '1px solid #FECACA',
                      color: '#991B1B',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    <Ban style={{ width: '14px', height: '14px', flexShrink: 0 }} />
                    <span>
                      This finding is currently Excluded from active workflow progression. Use &ldquo;Include Issue&rdquo; to restore it.
                    </span>
                  </div>
                )}
                {isLoadingLogs && (
                  <div style={{ fontSize: '11.5px', color: '#64748B', fontStyle: 'italic' }}>
                    Syncing completion history from Dataverse audit logs...
                  </div>
                )}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '16px',
                  }}
                >
                  {issueStageRows.map((row, idx) => {
                    const borderColor = row.isDone
                      ? '#16A34A'
                      : row.isActive
                        ? '#000099'
                        : '#CBD5E1';
                    const headerBg = row.isDone
                      ? '#F0FDF4'
                      : row.isActive
                        ? '#EFF6FF'
                        : '#F8FAFC';

                    return (
                      <div
                        key={row.step}
                        style={{
                          position: 'relative',
                          display: 'flex',
                          alignItems: 'stretch',
                        }}
                      >
                        <div
                          style={{
                            flex: 1,
                            backgroundColor: '#FFFFFF',
                            border: `1.5px solid ${borderColor}`,
                            borderRadius: '8px',
                            overflow: 'hidden',
                            boxShadow: row.isActive
                              ? '0 4px 12px rgba(0, 0, 153, 0.1)'
                              : '0 1px 3px rgba(0, 0, 0, 0.04)',
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          {/* Stage Card Header: Stage & Status */}
                          <div
                            style={{
                              padding: '10px 12px',
                              backgroundColor: headerBg,
                              borderBottom: '1px solid #E2E8F0',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                              <span
                                style={{
                                  width: '22px',
                                  height: '22px',
                                  borderRadius: '50%',
                                  backgroundColor: row.isDone
                                    ? '#16A34A'
                                    : row.isActive
                                      ? '#000099'
                                      : '#94A3B8',
                                  color: '#FFFFFF',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  flexShrink: 0,
                                }}
                              >
                                {row.isDone ? (
                                  <CheckCircle2 style={{ width: '13px', height: '13px' }} />
                                ) : row.isActive ? (
                                  <Clock style={{ width: '13px', height: '13px' }} />
                                ) : (
                                  row.step
                                )}
                              </span>
                              <span
                                style={{
                                  fontSize: '12.5px',
                                  fontWeight: 700,
                                  color: '#0F172A',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {row.stage}
                              </span>
                            </div>

                            <span
                              style={{
                                fontSize: '10.5px',
                                fontWeight: 700,
                                color: row.color,
                                backgroundColor: '#FFFFFF',
                                border: `1px solid ${borderColor}`,
                                padding: '2px 7px',
                                borderRadius: '999px',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              {row.status}
                            </span>
                          </div>

                          {/* Stage Card Body: Who Completed & When Completed */}
                          <div
                            style={{
                              padding: '10px 12px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                              fontSize: '11.5px',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                              }}
                            >
                              <span
                                style={{
                                  color: '#64748B',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <UserCheck style={{ width: '12px', height: '12px', color: '#94A3B8' }} />
                                Who Completed
                              </span>
                              <span
                                style={{
                                  fontWeight: 600,
                                  color: row.completedBy !== '—' ? '#1E293B' : '#94A3B8',
                                }}
                              >
                                {row.completedBy}
                              </span>
                            </div>

                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                              }}
                            >
                              <span
                                style={{
                                  color: '#64748B',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <Calendar style={{ width: '12px', height: '12px', color: '#94A3B8' }} />
                                When Completed
                              </span>
                              <span
                                style={{
                                  fontWeight: 500,
                                  color: row.completedAt !== '—' ? '#334155' : '#94A3B8',
                                }}
                              >
                                {row.completedAt}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Connector Arrow to next stage in row */}
                        {idx % 3 !== 2 && idx < issueStageRows.length - 1 && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '16px',
                              marginRight: '-16px',
                              zIndex: 2,
                              color: row.isDone ? '#16A34A' : '#CBD5E1',
                            }}
                          >
                            <ArrowRight style={{ width: '14px', height: '14px' }} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: WORKFLOW DETAILS (Clean Table: Stage, Status, Who Completed, When Completed) */}
            {activeIssueTab === 'details' && (
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  overflow: 'hidden',
                }}
              >
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '12.5px',
                    textAlign: 'left',
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        backgroundColor: '#F8FAFC',
                        borderBottom: '1px solid #E2E8F0',
                        color: '#334155',
                      }}
                    >
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>Stage</th>
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>Status</th>
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>Who Completed</th>
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>When Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {issueStageRows.map((row, index) => (
                      <tr
                        key={row.step}
                        style={{
                          borderBottom:
                            index < issueStageRows.length - 1 ? '1px solid #F1F5F9' : 'none',
                          backgroundColor: '#FFFFFF',
                        }}
                      >
                        <td style={{ padding: '11px 16px', fontWeight: 600, color: '#0F172A' }}>
                          {row.step}. {row.stage}
                        </td>
                        <td style={{ padding: '11px 16px' }}>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color: row.color,
                              backgroundColor: row.bg,
                              padding: '3px 8px',
                              borderRadius: '4px',
                              display: 'inline-block',
                            }}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '11px 16px',
                            fontWeight: row.completedBy !== '—' ? 600 : 400,
                            color: row.completedBy !== '—' ? '#1E293B' : '#94A3B8',
                          }}
                        >
                          {row.completedBy}
                        </td>
                        <td
                          style={{
                            padding: '11px 16px',
                            color: row.completedAt !== '—' ? '#475569' : '#94A3B8',
                          }}
                        >
                          {row.completedAt}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* TAB 3: ASSIGNMENTS (Clean Table: Persona, Function, Name Assigned with Email) */}
            {activeIssueTab === 'assignments' && (
              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  overflow: 'hidden',
                }}
              >
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '12.5px',
                    textAlign: 'left',
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        backgroundColor: '#F8FAFC',
                        borderBottom: '1px solid #E2E8F0',
                        color: '#334155',
                      }}
                    >
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>Persona</th>
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>Function</th>
                      <th style={{ padding: '10px 16px', fontWeight: 700 }}>Assigned User</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rawAssignments.length === 0 ? (
                      <tr>
                        <td colSpan={3} style={{ padding: '20px 16px', textAlign: 'center', color: '#64748B' }}>
                          No users assigned to this engagement in Security Assignments.
                        </td>
                      </tr>
                    ) : rawAssignments.map((item, idx) => {
                      const isITRow = item.functionName.toLowerCase() === 'it';
                      return (
                        <tr
                          key={`${item.persona}-${item.name}-${idx}`}
                          style={{
                            borderBottom:
                              idx < rawAssignments.length - 1 ? '1px solid #F1F5F9' : 'none',
                            backgroundColor: '#FFFFFF',
                          }}
                        >
                          <td style={{ padding: '11px 16px', fontWeight: 600, color: '#0F172A' }}>
                            {item.persona}
                          </td>
                          <td style={{ padding: '11px 16px' }}>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '4px',
                                backgroundColor: isITRow ? '#EFF6FF' : '#F0FDF4',
                                color: isITRow ? '#000099' : '#087D0D',
                              }}
                            >
                              {item.functionName}
                            </span>
                          </td>
                          <td style={{ padding: '11px 16px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                              <span style={{ fontWeight: 600, color: '#1E293B' }}>{item.name}</span>
                              {item.email && (
                                <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                                  {item.email}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        zIndex: 1500,
        fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '960px',
          maxWidth: '96vw',
          maxHeight: '88vh',
          backgroundColor: '#FFFFFF',
          borderRadius: '10px',
          boxShadow: '0 24px 48px rgba(0, 0, 0, 0.2)',
          border: '1px solid #E2E8F0',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Dialog Header */}
        <div
          style={{
            padding: '18px 24px 14px 24px',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '16px',
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#000099',
                flexShrink: 0,
              }}
            >
              <GitBranch style={{ width: '18px', height: '18px' }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                className="type-modal-title"
                style={{
                  margin: 0,
                  fontSize: 'var(--type-modal-title-size, 15px)',
                  fontWeight: 700,
                  color: '#0F172A',
                  lineHeight: 1.35,
                }}
              >
                {displayTitle}
              </h3>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginTop: '4px',
                  fontSize: '12px',
                  color: '#64748B',
                }}
              >
                <span>
                  {auditTitle} ({activeRealIssues.length} Active {activeRealIssues.length === 1 ? 'Finding' : 'Findings'}
                  {excludedRealCount > 0 ? ` • ${excludedRealCount} Excluded` : ''})
                </span>
                <span>•</span>
                <span>Current Queue:</span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#000099',
                    backgroundColor: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    padding: '1px 8px',
                    borderRadius: '4px',
                  }}
                >
                  {(() => {
                    if (!isAuditWorkflow) {
                      const rec = executiveRecord || loadedExecRecord;
                      if (rec) {
                        const itLabel = decodeExecTrackStatus(rec.itWorkflowStatusCode || 1, 'IT').label;
                        const finLabel = decodeExecTrackStatus(rec.finOpsWorkflowStatusCode || 1, 'FinOps').label;
                        if (Number(rec.itWorkflowStatusCode) === 16 && Number(rec.finOpsWorkflowStatusCode) === 16) {
                          return 'Completed (IT & FinOps)';
                        }
                        return `${itLabel} | ${finLabel}`;
                      }
                    }
                    return workflowState.queue;
                  })()}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px',
              borderRadius: '6px',
              border: '1px solid #E2E8F0',
              backgroundColor: '#FFFFFF',
              color: '#64748B',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            title="Close Dialog"
          >
            <X style={{ width: '16px', height: '16px' }} />
          </button>
        </div>

        {/* Scrollable Workflow Graphs (No multiple tabs, only graph flow, no matrix, no governance parties section) */}
        <div
          style={{
            padding: '20px 24px 24px 24px',
            overflowY: 'auto',
            backgroundColor: '#F8FAFC',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          {isAuditWorkflow ? (
            <>
              {/* IT Issues Pipeline */}
              {renderPipelineDiagram({
                domainLabel: 'IT',
                metrics: itMetrics,
                themeColor: '#000099',
                themeBg: '#EFF6FF',
                themeBorder: '#BFDBFE',
                icon: Cpu,
              })}

              {/* FinOps Issues Pipeline */}
              {renderPipelineDiagram({
                domainLabel: 'FinOps',
                metrics: finOpsMetrics,
                themeColor: '#087D0D',
                themeBg: '#F0FDF4',
                themeBorder: '#A7F3D0',
                icon: Layers,
              })}
            </>
          ) : (
            /* EXECUTIVE SUMMARY 3-TAB WORKFLOW (GRAPH FOR IT + FINOPS, DETAILS TABLE, ASSIGNMENTS TABLE) */
            (() => {
              const resolvedExecRec = executiveRecord || loadedExecRecord;
              const execProfile = analyzeEngagementExecAssignments(assignedUsers);
              const tierIndexMap: Record<ExecutivePersonaTier, number> = {
                Staff: 0,
                TC: 1,
                Manager: 2,
                Director: 3,
                VP: 4,
              };

              const buildTrackStages = (track: ExecutiveTrack) => {
                const rawCode = resolvedExecRec
                  ? track === 'IT'
                    ? resolvedExecRec.itWorkflowStatusCode
                    : resolvedExecRec.finOpsWorkflowStatusCode
                  : undefined;
                const decoded = decodeExecTrackStatus(rawCode || 1, track);
                const trackTiers =
                  track === 'IT' ? execProfile.itTiers : execProfile.finOpsTiers;
                const activeIdx =
                  decoded.family === 'Completed'
                    ? 99
                    : decoded.tier
                      ? tierIndexMap[decoded.tier]
                      : 0;

                const currentOwnerName = resolvedExecRec
                  ? track === 'IT'
                    ? resolvedExecRec.itCurrentOwnerName
                    : resolvedExecRec.finOpsCurrentOwnerName
                  : undefined;

                const stages = EXEC_TIER_ORDER.map((tier, idx) => {
                  const isAssigned = trackTiers.has(tier);
                  const tierHolders =
                    execProfile.ownersByTrackTier[track]?.[tier] || [];
                  const holderNames = tierHolders
                    .map((h: any) => h.displayName || h.name)
                    .filter(Boolean)
                    .join(', ');
                  const matchingLog = execLogs.find((l) => {
                    const fRef = String(l.fieldChanged || '').toLowerCase();
                    const prevL = String(l.previousState || '').toLowerCase();
                    const toL = String(l.newState || '').toLowerCase();
                    return (
                      (fRef.includes(track.toLowerCase()) ||
                        fRef.includes('both')) &&
                      (prevL.includes(tier.toLowerCase()) ||
                        toL.includes(tier.toLowerCase()))
                    );
                  });

                  const isVpNotRequired =
                    tier === 'VP' &&
                    !hasCriticalIssue &&
                    decoded.tier !== 'VP';

                  let state: 'completed' | 'active' | 'pending' | 'skipped' =
                    'pending';
                  let statusText = 'Pending';

                  if (!isAssigned) {
                    state = decoded.family === 'Completed' ? 'completed' : 'skipped';
                    statusText =
                      decoded.family === 'Completed'
                        ? 'Completed (Unassigned)'
                        : 'Unassigned (Skipped)';
                  } else if (isVpNotRequired) {
                    state = decoded.family === 'Completed' ? 'completed' : 'skipped';
                    statusText =
                      decoded.family === 'Completed'
                        ? 'Not Required'
                        : 'Not Required (0 Critical)';
                  } else if (decoded.family === 'Completed' || idx < activeIdx) {
                    state = 'completed';
                    statusText = 'Completed';
                  } else if (idx === activeIdx) {
                    state = 'active';
                    statusText = `${decoded.family} ${track} ${tier}`;
                  } else {
                    state = 'pending';
                    statusText = 'Pending';
                  }

                  return {
                    track,
                    tier,
                    label: `${track} ${tier}`,
                    state,
                    statusText,
                    ownerName:
                      state === 'active'
                        ? currentOwnerName || holderNames || '—'
                        : holderNames || '—',
                    timestamp: matchingLog?.timestamp
                      ? formatWorkflowTimestamp(matchingLog.timestamp)
                      : '—',
                  };
                });

                return {
                  track,
                  decoded,
                  stages,
                };
              };

              const itPipeline = buildTrackStages('IT');
              const finOpsPipeline = buildTrackStages('FinOps');

              const execAssignments = assignedUsers.map((u: any) => {
                const { domain, baseRole } = getRoleDetails(u.roleId || u.roleName);
                const isFinOps = String(domain || '').toLowerCase().includes('fin');
                const personaMap: Record<string, string> = {
                  auditor: 'Staff Auditor',
                  'team-coordinator': 'Team Coordinator',
                  manager: 'Audit Manager',
                  director: 'Audit Director',
                  vp: 'Vice President',
                  'primary-business-contact': 'Primary Business Contact',
                };
                return {
                  persona: personaMap[baseRole] || u.roleName || 'Audit Team Member',
                  functionName: isFinOps ? 'FinOps' : domain === 'All' ? 'All' : 'IT',
                  name: u.displayName || u.name || 'Unassigned',
                  email: u.email || '',
                };
              });

              const detailRows = [...itPipeline.stages, ...finOpsPipeline.stages];

              const renderTrackGraphCard = (
                pipeline: ReturnType<typeof buildTrackStages>,
                accentColor: string,
                IconComp: typeof Cpu
              ) => (
                <div
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #F1F5F9',
                      paddingBottom: '10px',
                      flexWrap: 'wrap',
                      gap: '8px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        color: '#0F172A',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <IconComp style={{ width: '16px', height: '16px', color: accentColor }} />
                      <span>{pipeline.track} Executive Summary Pipeline</span>
                    </div>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        color:
                          pipeline.decoded.family === 'Completed'
                            ? '#166534'
                            : pipeline.decoded.family === 'In Progress' ||
                                pipeline.decoded.family === 'Re-evaluation'
                              ? '#92400E'
                              : '#1E40AF',
                        backgroundColor:
                          pipeline.decoded.family === 'Completed'
                            ? '#DCFCE7'
                            : pipeline.decoded.family === 'In Progress' ||
                                pipeline.decoded.family === 'Re-evaluation'
                              ? '#FEF3C7'
                              : '#EFF6FF',
                        padding: '2px 10px',
                        borderRadius: '999px',
                        border: `1px solid ${
                          pipeline.decoded.family === 'Completed'
                            ? '#86EFAC'
                            : pipeline.decoded.family === 'In Progress' ||
                                pipeline.decoded.family === 'Re-evaluation'
                              ? '#FDE68A'
                              : '#BFDBFE'
                        }`,
                      }}
                    >
                      {pipeline.decoded.label}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'stretch',
                      justifyContent: 'space-between',
                      gap: '6px',
                      overflowX: 'auto',
                      paddingBottom: '4px',
                    }}
                  >
                    {pipeline.stages.map((stg, idx, arr) => {
                      const isCompleted = stg.state === 'completed';
                      const isActive = stg.state === 'active';
                      const isSkipped = stg.state === 'skipped';
                      const borderColor = isCompleted
                        ? '#16A34A'
                        : isActive
                          ? '#D97706'
                          : isSkipped
                            ? '#E2E8F0'
                            : '#CBD5E1';
                      const headerBg = isCompleted
                        ? '#F0FDF4'
                        : isActive
                          ? '#FEF3C7'
                          : '#F8FAFC';
                      const circleBg = isCompleted
                        ? '#16A34A'
                        : isActive
                          ? '#D97706'
                          : '#94A3B8';
                      const statusColor = isCompleted
                        ? '#166534'
                        : isActive
                          ? '#B45309'
                          : '#64748B';

                      return (
                        <React.Fragment key={stg.label}>
                          <div
                            style={{
                              flex: '1 1 138px',
                              minWidth: '132px',
                              backgroundColor: '#FFFFFF',
                              border: `1.5px ${isSkipped ? 'dashed' : 'solid'} ${borderColor}`,
                              borderRadius: '8px',
                              overflow: 'hidden',
                              opacity: isSkipped ? 0.72 : 1,
                              boxShadow: isActive
                                ? '0 3px 10px rgba(217, 119, 6, 0.14)'
                                : '0 1px 2px rgba(0, 0, 0, 0.03)',
                            }}
                          >
                            <div
                              style={{
                                padding: '8px 10px',
                                backgroundColor: headerBg,
                                borderBottom: '1px solid #E2E8F0',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              <span
                                style={{
                                  width: '18px',
                                  height: '18px',
                                  borderRadius: '50%',
                                  backgroundColor: circleBg,
                                  color: '#FFFFFF',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  flexShrink: 0,
                                }}
                              >
                                {isCompleted ? (
                                  <CheckCircle2 style={{ width: '11px', height: '11px' }} />
                                ) : isActive ? (
                                  <Clock style={{ width: '11px', height: '11px' }} />
                                ) : (
                                  idx + 1
                                )}
                              </span>
                              <span
                                style={{
                                  fontSize: '11.5px',
                                  fontWeight: 700,
                                  color: '#0F172A',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {stg.label}
                              </span>
                            </div>
                            <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              <span style={{ fontSize: '11px', fontWeight: 700, color: statusColor }}>
                                {stg.statusText}
                              </span>
                              <span
                                style={{
                                  fontSize: '10.5px',
                                  color: '#64748B',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                                title={stg.ownerName}
                              >
                                {stg.ownerName}
                              </span>
                            </div>
                          </div>

                          {idx < arr.length - 1 && (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                color: isCompleted ? '#16A34A' : '#CBD5E1',
                                flexShrink: 0,
                              }}
                            >
                              <ArrowRight style={{ width: '14px', height: '14px' }} />
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              );

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ margin: '-20px -24px 0 -24px', padding: '0 24px', backgroundColor: '#FFFFFF', borderBottom: '1px solid #E2E8F0' }}>
                    <SharedTabs
                      items={[
                        { id: 'graph', label: 'Workflow Graph' },
                        { id: 'details', label: 'Workflow Details' },
                        { id: 'assignments', label: 'Assignments', count: execAssignments.length },
                      ]}
                      value={activeIssueTab}
                      onChange={(val) => setActiveIssueTab(val)}
                      variant="primary"
                      size="small"
                      marginBottom="0px"
                    />
                  </div>

                  {isLoadingLogs && (
                    <div style={{ fontSize: '11.5px', color: '#64748B', fontStyle: 'italic' }}>
                      Syncing dual-track status &amp; transition history from Dataverse...
                    </div>
                  )}

                  {activeIssueTab === 'graph' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {renderTrackGraphCard(itPipeline, '#000099', Cpu)}
                      {renderTrackGraphCard(finOpsPipeline, '#087D0D', Layers)}
                    </div>
                  )}

                  {activeIssueTab === 'details' && (
                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '8px',
                        overflow: 'hidden',
                      }}
                    >
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '12px',
                          textAlign: 'left',
                        }}
                      >
                        <thead>
                          <tr
                            style={{
                              backgroundColor: '#F8FAFC',
                              borderBottom: '1px solid #E2E8F0',
                              color: '#334155',
                            }}
                          >
                            <th style={{ padding: '10px 14px', fontWeight: 700 }}>Function</th>
                            <th style={{ padding: '10px 14px', fontWeight: 700 }}>Stage</th>
                            <th style={{ padding: '10px 14px', fontWeight: 700 }}>Status</th>
                            <th style={{ padding: '10px 14px', fontWeight: 700 }}>Owner(s)</th>
                            <th style={{ padding: '10px 14px', fontWeight: 700 }}>Timestamp</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailRows.map((row, idx) => (
                            <tr
                              key={`${row.track}-${row.tier}`}
                              style={{
                                borderBottom:
                                  idx < detailRows.length - 1 ? '1px solid #F1F5F9' : 'none',
                              }}
                            >
                              <td style={{ padding: '10px 14px' }}>
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    backgroundColor: row.track === 'IT' ? '#EFF6FF' : '#F0FDF4',
                                    color: row.track === 'IT' ? '#000099' : '#087D0D',
                                  }}
                                >
                                  {row.track}
                                </span>
                              </td>
                              <td style={{ padding: '10px 14px', fontWeight: 600, color: '#0F172A' }}>
                                {row.label}
                              </td>
                              <td style={{ padding: '10px 14px' }}>
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    backgroundColor:
                                      row.state === 'completed'
                                        ? '#DCFCE7'
                                        : row.state === 'active'
                                          ? '#FEF3C7'
                                          : '#F1F5F9',
                                    color:
                                      row.state === 'completed'
                                        ? '#166534'
                                        : row.state === 'active'
                                          ? '#B45309'
                                          : '#64748B',
                                  }}
                                >
                                  {row.statusText}
                                </span>
                              </td>
                              <td style={{ padding: '10px 14px', color: '#334155' }}>
                                {row.ownerName}
                              </td>
                              <td style={{ padding: '10px 14px', color: '#64748B' }}>
                                {row.timestamp}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {activeIssueTab === 'assignments' && (
                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '8px',
                        overflow: 'hidden',
                      }}
                    >
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '12.5px',
                          textAlign: 'left',
                        }}
                      >
                        <thead>
                          <tr
                            style={{
                              backgroundColor: '#F8FAFC',
                              borderBottom: '1px solid #E2E8F0',
                              color: '#334155',
                            }}
                          >
                            <th style={{ padding: '10px 16px', fontWeight: 700 }}>Persona</th>
                            <th style={{ padding: '10px 16px', fontWeight: 700 }}>Function</th>
                            <th style={{ padding: '10px 16px', fontWeight: 700 }}>Assigned User</th>
                          </tr>
                        </thead>
                        <tbody>
                          {execAssignments.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                style={{ padding: '20px 16px', textAlign: 'center', color: '#64748B' }}
                              >
                                No users assigned to this engagement in Security Assignments.
                              </td>
                            </tr>
                          ) : (
                            execAssignments.map((item, idx) => {
                              const isITRow = item.functionName.toLowerCase() === 'it';
                              return (
                                <tr
                                  key={`${item.persona}-${item.name}-${idx}`}
                                  style={{
                                    borderBottom:
                                      idx < execAssignments.length - 1 ? '1px solid #F1F5F9' : 'none',
                                  }}
                                >
                                  <td style={{ padding: '11px 16px', fontWeight: 600, color: '#0F172A' }}>
                                    {item.persona}
                                  </td>
                                  <td style={{ padding: '11px 16px' }}>
                                    <span
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        padding: '2px 8px',
                                        borderRadius: '4px',
                                        backgroundColor: isITRow ? '#EFF6FF' : '#F0FDF4',
                                        color: isITRow ? '#000099' : '#087D0D',
                                      }}
                                    >
                                      {item.functionName}
                                    </span>
                                  </td>
                                  <td style={{ padding: '11px 16px' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                                      <span style={{ fontWeight: 600, color: '#1E293B' }}>
                                        {item.name}
                                      </span>
                                      {item.email && (
                                        <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                                          {item.email}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
};
