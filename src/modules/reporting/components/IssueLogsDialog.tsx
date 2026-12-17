import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  History,
  Clock,
  ArrowRight,
  Sparkles,
  AlertCircle,
  Database,
} from 'lucide-react';
import { SharedTabs } from '../../../components/shared/tabs/SharedTabs';
import type { AuditTrailLog, Issue } from '../../../types/dataverse.types';
import {
  extractCleanGuid,
  fetchAuditTrailLogsForEngagement,
  fetchAuditTrailLogsForIssue,
  fetchExecutiveAuditTrailLogs,
} from '../../../services/dataverseReportingService';
import { stripHtmlToText } from '../../../utils/richTextUtils';

export type TrackChangesScope = 'issue' | 'report';

type LogBadgeType =
  | 'create'
  | 'workflow'
  | 'ai'
  | 'callback'
  | 'reroute'
  | 'function'
  | 'exclude'
  | 'include'
  | 'signoff'
  | 'response'
  | 'pull'
  | 'teammate'
  | 'download'
  | 'update';

type LogCategoryKey = 'WORKFLOW' | 'FIELD_EDIT' | 'AI';

interface WordDiffSegment {
  type: 'equal' | 'added' | 'removed';
  text: string;
}

/**
 * Word-level LCS diff returning tokens so additions render green,
 * deletions render red with strikethrough, and unchanged text renders black.
 */
function computeWordTokenDiff(oldText: string, newText: string): WordDiffSegment[] {
  const oldTokens = oldText.split(/(\s+)/).filter((t) => t.length > 0);
  const newTokens = newText.split(/(\s+)/).filter((t) => t.length > 0);

  if (oldTokens.length * newTokens.length > 90000) {
    return [
      { type: 'removed', text: oldText },
      { type: 'added', text: newText },
    ];
  }

  const m = oldTokens.length;
  const n = newTokens.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldTokens[i] === newTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const segments: WordDiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldTokens[i] === newTokens[j]) {
      segments.push({ type: 'equal', text: oldTokens[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      segments.push({ type: 'removed', text: oldTokens[i] });
      i++;
    } else {
      segments.push({ type: 'added', text: newTokens[j] });
      j++;
    }
  }
  while (i < m) {
    segments.push({ type: 'removed', text: oldTokens[i++] });
  }
  while (j < n) {
    segments.push({ type: 'added', text: newTokens[j++] });
  }

  // Coalesce adjacent same-type segments for cleaner DOM spans
  const merged: WordDiffSegment[] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

interface NormalizedLogEntry {
  id: string;
  issueId?: string;
  issueLabel?: string;
  engagementId?: string;
  timestamp: string;
  displayTime: string;
  actor: {
    userId: string;
    name: string;
    role: string;
  };
  category: LogCategoryKey;
  badgeType: LogBadgeType;
  actionTitle: string;
  fieldChanged?: string;
  oldValue?: string | null;
  newValue?: string | null;
  justificationReason?: string;
  reviewNote?: string;
  isAI?: boolean;
}

export interface IssueLogsDialogProps {
  open: boolean;
  onClose: () => void;
  issueId?: string;
  issueTitle?: string;
  issue?: Issue | null;
  issues?: Issue[];
  assignedUsers?: any[];
  engagementId?: string;
  engagementTitle?: string;
  initialScope?: TrackChangesScope;
  reportHeading?: string;
  moduleFilter?: 'audit_and_issues' | 'executive';
  logs?: AuditTrailLog[];
}

const FIELD_DISPLAY_LABELS: Record<string, string> = {
  iar_issuestatus: 'Workflow Status',
  iar_function: 'Function Track',
  iar_issuetitle: 'Issue/Finding Title',
  iar_description: 'Issue/Finding Narrative',
  iar_originalissue: 'Original Issue',
  iar_rootcause: 'Root Cause',
  iar_impact: 'Impact',
  iar_recommendation: 'Recommendation',
  iar_recommendationtitle: 'Recommendation Title',
  iar_recommendationdetails: 'Recommendation Details',
  iar_noncompliancereferences: 'References',
  iar_details: 'Details',
  iar_properties: 'Properties',
  iar_workflow: 'Workflow',
  iar_assignments: 'Assignments',
  iar_testprocedure: 'Test Procedure',
  iar_criticality: 'Criticality',
  'iar_criticality@odata.bind': 'Criticality',
  iar_issuecausetype: 'Issue Cause Type',
  iar_processarea: 'Process Area',
  iar_accountablefunction: 'Accountable Function',
  iar_keytheme: 'Key Theme',
  iar_repeatfinding: 'Repeat Finding',
  iar_soxreportable: 'SOX Reportable',
  iar_issuetype: 'Issue Type',
  iar_issuesource: 'Issue Source',
  iar_primarybusinessowner: 'Accountable Contact',
  iar_secondarybusinessowners: 'Supporting Contact(s)',
  iar_issuebusinessowners: 'Supporting Contact(s)',
  iar_supportingcontacts: 'Supporting Contact(s)',
  iar_complianceobserver: 'Compliance Observer',
  iar_findingowners: 'Issue/Finding Owner(s)',
  iar_issueowners: 'Issue/Finding Owner(s)',
  iar_businessmanagementreason: 'Reason for On-Behalf Response',
  iar_businessmanagementresponse: 'Business Management Response',
  iar_agreedremediationdate: 'Agreed Remediation Date',
  iar_revisedremeddate: 'Revised Remediation Date',
  iar_summaryfinding: 'Summary Finding',
  iar_mitigatingcontrol: 'Mitigating Control',
  iar_auditorresponse: 'Auditor Response',
  iar_exceptionremedcomments: 'Exception Remediation Comments',
  iar_exceptionremeddate: 'Revised Remediation Date',
  iar_itassetaccountablesector: 'IT Asset Accountable Sector',
  iar_impactedregion: 'Impacted Region',
  iar_impactedsector: 'Impacted Sector',
  iar_impactedmrc: 'Impacted MRC',
  iar_quarterimpacted: 'Quarter Impacted',
  iar_salesusd: 'Sales (USD)',
  iar_ibtusd: 'IBT (USD)',
  iar_netincomeusd: 'Net Income (USD)',
  iar_totalassetsusd: 'Total Assets (USD)',
  iar_lockstatus: 'Editing Lock',
  iar_reportreference: 'Report Reference',
  iar_reportstatus: 'Engagement Report Status',
};

const formatFriendlyField = (rawField?: string | null): string | undefined => {
  const clean = (rawField || '').trim();
  if (!clean) return undefined;
  return FIELD_DISPLAY_LABELS[clean.toLowerCase()] || clean;
};

const formatLogTimestamp = (raw?: string | null): string => {
  if (!raw) return '—';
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

export const IssueLogsDialog: React.FC<IssueLogsDialogProps> = ({
  open,
  onClose,
  issueId,
  issueTitle: _issueTitle,
  issue,
  issues = [],
  assignedUsers = [],
  engagementId,
  engagementTitle,
  initialScope = 'issue',
  reportHeading = 'Audit Report Track Changes',
  moduleFilter = 'audit_and_issues',
  logs,
}) => {
  const [activeFilter, setActiveFilter] = useState<'ALL' | LogCategoryKey>('ALL');
  const [activeScope, setActiveScope] = useState<TrackChangesScope>(initialScope);
  const [internalLogs, setInternalLogs] = useState<AuditTrailLog[]>([]);
  const [isLoadingLiveLogs, setIsLoadingLiveLogs] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      setActiveScope(initialScope);
      setActiveFilter('ALL');
    }
  }, [open, initialScope]);

  // Fetch live Dataverse logs from iar_issuelogses matching the active scope
  useEffect(() => {
    if (!open) {
      setInternalLogs([]);
      return;
    }

    if (activeScope === 'issue' && logs && logs.length > 0) {
      setInternalLogs([]);
      return;
    }

    let isSubscribed = true;
    const targetIssueId = issue?.id || issueId;

    if (activeScope === 'issue' && targetIssueId) {
      setIsLoadingLiveLogs(true);
      fetchAuditTrailLogsForIssue(targetIssueId, engagementId)
        .then((res) => {
          if (isSubscribed) setInternalLogs(res || []);
        })
        .catch((err) => {
          console.warn('[IssueLogsDialog] Live issue audit logs fetch notice:', err);
          if (isSubscribed) setInternalLogs([]);
        })
        .finally(() => {
          if (isSubscribed) setIsLoadingLiveLogs(false);
        });
    } else if (activeScope === 'report' && engagementId) {
      setIsLoadingLiveLogs(true);
      const fetcher =
        moduleFilter === 'executive'
          ? fetchExecutiveAuditTrailLogs(engagementId, assignedUsers)
          : fetchAuditTrailLogsForEngagement(engagementId);
      fetcher
        .then((res) => {
          if (isSubscribed) setInternalLogs(res || []);
        })
        .catch((err) => {
          console.warn('[IssueLogsDialog] Live engagement audit logs fetch notice:', err);
          if (isSubscribed) setInternalLogs([]);
        })
        .finally(() => {
          if (isSubscribed) setIsLoadingLiveLogs(false);
        });
    } else {
      setInternalLogs([]);
    }

    return () => {
      isSubscribed = false;
    };
  }, [open, logs, issue?.id, issueId, engagementId, activeScope, moduleFilter, assignedUsers]);

  // Build lookup maps from live engagement assignees & issues
  const assigneeRoleLookup = useMemo(() => {
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    if (!Array.isArray(assignedUsers)) return { byId, byName };
    assignedUsers.forEach((u: any) => {
      const roleLabel = u.roleName || u.role || u.roleAbbr || '';
      if (!roleLabel) return;
      const uid = extractCleanGuid(u.userId || u.id || '').toLowerCase();
      if (uid) byId.set(uid, roleLabel);
      const uName = (u.displayName || u.name || '').trim().toLowerCase();
      if (uName) byName.set(uName, roleLabel);
    });
    return { byId, byName };
  }, [assignedUsers]);

  const issueLookupByGuid = useMemo(() => {
    const map = new Map<string, Issue>();
    if (issue?.id) {
      map.set(extractCleanGuid(issue.id).toLowerCase(), issue);
    }
    if (Array.isArray(issues)) {
      issues.forEach((item) => {
        if (item?.id) {
          map.set(extractCleanGuid(item.id).toLowerCase(), item);
        }
      });
    }
    return map;
  }, [issue, issues]);

  const activeSourceLogs = useMemo(() => {
    const excludeComments = (list: AuditTrailLog[]) =>
      moduleFilter === 'executive'
        ? list.filter((l) => !String(l.fieldChanged || '').toLowerCase().includes('comment'))
        : list;

    if (activeScope === 'issue' && logs && logs.length > 0) return logs;
    if (activeScope === 'report' && logs && logs.length > 0) {
      const seen = new Set(internalLogs.map((l) => l.logId));
      const merged = [...logs.filter((l) => !seen.has(l.logId)), ...internalLogs];
      return excludeComments(merged).sort(
        (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
      );
    }
    return excludeComments(internalLogs);
  }, [activeScope, logs, internalLogs, moduleFilter]);

  const effectiveLogs: NormalizedLogEntry[] = useMemo(() => {
    if (!activeSourceLogs || activeSourceLogs.length === 0) return [];

    return activeSourceLogs.map((l, idx) => {
      const act = (l.action || '').toUpperCase();
      const fieldRaw = (l.fieldChanged || '').toLowerCase();
      const remarksStr = (l.remarks || '').trim();
      const remLower = remarksStr.toLowerCase();
      const prevStr = l.previousState || null;
      const nextStr = l.newState || null;
      const friendlyField = formatFriendlyField(l.fieldChanged);

      let badgeType: LogBadgeType = 'workflow';
      let category: LogCategoryKey = 'WORKFLOW';
      let actionTitle = 'Workflow Event Logged';
      let isJustification = false;

      if (act === 'CREATION' || Number(l.logSubType) === 9 || Number(l.logType) === 1) {
        badgeType = 'create';
        category = moduleFilter === 'executive' ? 'AI' : 'FIELD_EDIT';
        actionTitle =
          moduleFilter === 'executive'
            ? 'Executive Summary Generated'
            : 'Finding Created';
      } else if (act === 'EXEC_REGENERATED' || Number(l.logSubType) === 15) {
        badgeType = 'ai';
        category = 'AI';
        actionTitle = 'Executive Summary Regenerated';
      } else if (act === 'PULL_ISSUE' || act === 'PULL_SUMMARY' || Number(l.logSubType) === 11) {
        badgeType = 'pull';
        category = 'WORKFLOW';
        isJustification = true;
        const isExecPull =
          moduleFilter === 'executive' ||
          Number((l as any).module) === 822500002 ||
          String((l as any).module || '').toLowerCase().includes('exec') ||
          act === 'PULL_SUMMARY';
        actionTitle = isExecPull
          ? nextStr
            ? `Pulled Summary Forward (${nextStr})`
            : 'Summary Pulled Forward'
          : nextStr
            ? `Pulled Issue Forward (${nextStr})`
            : 'Issue Pulled Forward';
      } else if (act === 'COMPLETE_BOTH_FUNCTIONS' || Number(l.logSubType) === 13) {
        badgeType = 'signoff';
        category = 'WORKFLOW';
        actionTitle = 'Marked Completed for Both Functions';
      } else if (act === 'PUSH_TO_TEAMMATE' || Number(l.logSubType) === 14) {
        badgeType = 'teammate';
        category = 'WORKFLOW';
        actionTitle = 'Pushed & Sealed to TeamMate';
      } else if (act === 'SAVE' || Number(l.logSubType) === 16) {
        badgeType = 'update';
        category = 'FIELD_EDIT';
        actionTitle = 'Executive Summary Draft Saved';
      } else if (act === 'AUTO_UNLOCK' || Number(l.logSubType) === 17) {
        badgeType = 'update';
        category = 'WORKFLOW';
        actionTitle = 'Editing Lock Auto-Unlocked (30-Min Idle)';
      } else if (act === 'BUSINESS_RESPONSE' || Number(l.logSubType) === 10) {
        badgeType = 'response';
        category = 'WORKFLOW';
        actionTitle = 'Business Management Response Submitted';
      } else if (act === 'CALL_BACK' || Number(l.logSubType) === 2) {
        badgeType = 'callback';
        category = 'WORKFLOW';
        isJustification = true;
        actionTitle = nextStr
          ? `${moduleFilter === 'executive' ? 'Summary' : 'Finding'} Called Back (${nextStr})`
          : 'Called Back for Re-evaluation';
      } else if (act === 'SEND_TO' || Number(l.logSubType) === 3) {
        badgeType = 'reroute';
        category = 'WORKFLOW';
        isJustification = moduleFilter === 'executive';
        actionTitle = nextStr
          ? `${moduleFilter === 'executive' ? 'Summary' : 'Finding'} Re-routed via Send To (${nextStr})`
          : 'Re-routed via Send To';
      } else if (act === 'EXCLUSION' || Number(l.logSubType) === 5) {
        badgeType = 'exclude';
        category = 'WORKFLOW';
        isJustification = true;
        actionTitle = 'Finding Excluded from Audit Report';
      } else if (
        act === 'INCLUSION' ||
        (prevStr?.toLowerCase() === 'excluded' && nextStr) ||
        remLower.includes('re-included') ||
        remLower.includes('included in report')
      ) {
        badgeType = 'include';
        category = 'WORKFLOW';
        actionTitle = nextStr ? `Finding Included in Audit Report (${nextStr})` : 'Finding Included in Audit Report';
      } else if (act === 'LOCK_CHANGE' || Number(l.logSubType) === 4) {
        badgeType = 'update';
        category = 'WORKFLOW';
        actionTitle =
          moduleFilter === 'executive'
            ? nextStr?.toLowerCase().includes('locked by')
              ? 'Executive Summary Locked for Editing'
              : 'Executive Summary Lock Released'
            : nextStr === 'Locked'
              ? 'Workpaper Locked for Editing'
              : 'Workpaper Lock Released';
      } else if (fieldRaw === 'iar_function' || remLower.includes('not my function')) {
        badgeType = 'function';
        category = 'WORKFLOW';
        actionTitle = nextStr ? `Function Track Reassigned to ${nextStr}` : 'Function Track Reassigned';
      } else if (act === 'AI_FIELD_EDIT' || Number(l.logSubType) === 7 || act.includes('AI')) {
        badgeType = 'ai';
        category = 'AI';
        actionTitle = friendlyField ? `AI Content Updated (${friendlyField})` : 'AI Synthesis Updated';
      } else if (act === 'FIELD_EDIT' || Number(l.logSubType) === 8 || Number(l.logType) === 3) {
        badgeType = 'update';
        category = 'FIELD_EDIT';
        actionTitle = friendlyField ? `Updated ${friendlyField}` : 'Attributes Updated';
      } else if (
        act === 'SIGN_OFF' ||
        Number(l.logSubType) === 12 ||
        (nextStr || '').toLowerCase().includes('completed') ||
        (nextStr || '').toLowerCase().includes('signed off')
      ) {
        badgeType = 'signoff';
        category = 'WORKFLOW';
        actionTitle = nextStr ? `Report Signed Off (${nextStr})` : 'Report Signed Off';
      } else if (act === 'REPORT_DOWNLOAD' || Number(l.logSubType) === 6) {
        badgeType = 'download';
        category = 'WORKFLOW';
        actionTitle = nextStr ? `Report Downloaded (${nextStr})` : 'Official Report Downloaded';
      } else {
        badgeType = 'workflow';
        category = 'WORKFLOW';
        actionTitle = nextStr ? `Workflow Advanced to ${nextStr}` : 'Workflow Transition';
      }

      // Resolve actual actor role from engagement security assignments
      const actorGuid = extractCleanGuid(l.performedByUserId || '').toLowerCase();
      const actorNameClean = (l.performedByUserName || '').trim();
      const resolvedRole =
        assigneeRoleLookup.byId.get(actorGuid) ||
        assigneeRoleLookup.byName.get(actorNameClean.toLowerCase()) ||
        (badgeType === 'response' ? 'Business Owner' : l.userRole || 'Audit Team Member');

      // Resolve issue label when viewing Report-Level history
      const cleanRecGuid = extractCleanGuid(l.recordId || '').toLowerCase();
      const matchedIssue = issueLookupByGuid.get(cleanRecGuid);
      const matchedIssueTitle = stripHtmlToText(matchedIssue?.title);
      const issueLabel = matchedIssue
        ? `${matchedIssue.reportRef ? `Ref #${matchedIssue.reportRef}` : 'Finding'}${matchedIssueTitle ? ` — ${matchedIssueTitle}` : ''}`
        : undefined;

      const showRemarkBox =
        Boolean(remarksStr) && remarksStr.toLowerCase() !== actionTitle.toLowerCase();

      return {
        id: l.logId || `LOG-${idx + 1}`,
        issueId: l.recordId,
        issueLabel,
        engagementId: l.engagementId || engagementId,
        timestamp: l.timestamp,
        displayTime: formatLogTimestamp(l.timestamp),
        actor: {
          userId: l.performedByUserId || '',
          name: actorNameClean || 'Audit Team Member',
          role: resolvedRole,
        },
        category,
        badgeType,
        actionTitle,
        fieldChanged: friendlyField,
        oldValue: prevStr,
        newValue: nextStr,
        justificationReason: showRemarkBox && isJustification ? remarksStr : undefined,
        reviewNote: showRemarkBox && !isJustification ? remarksStr : undefined,
        isAI: badgeType === 'ai',
      };
    });
  }, [activeSourceLogs, assigneeRoleLookup, issueLookupByGuid, engagementId, moduleFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<'ALL' | LogCategoryKey, number> = {
      ALL: effectiveLogs.length,
      WORKFLOW: 0,
      FIELD_EDIT: 0,
      AI: 0,
    };
    effectiveLogs.forEach((l) => {
      counts[l.category] = (counts[l.category] || 0) + 1;
    });
    return counts;
  }, [effectiveLogs]);

  const filteredLogs = useMemo(() => {
    if (activeFilter === 'ALL') return effectiveLogs;
    return effectiveLogs.filter((l) => l.category === activeFilter);
  }, [effectiveLogs, activeFilter]);

  if (!open) return null;

  const resolvedRefBadge = issue?.reportRef
    ? `Ref #${issue.reportRef}`
    : issue?.isExcluded || issue?.status === 'Excluded'
      ? 'Excluded Finding'
      : issueId && issueId.length <= 16
        ? issueId
        : 'Finding';

  const resolvedEngName = engagementTitle || 'Audit Engagement';

  const modalTitle =
    activeScope === 'issue'
      ? 'Track Changes'
      : reportHeading;

  const renderBadge = (type: LogBadgeType) => {
    let bg = '#EFF6FF';
    let text = '#000099';
    let border = '#BFDBFE';
    let label = 'Updated';

    if (type === 'create') {
      bg = '#EFF6FF';
      text = '#000099';
      border = '#BFDBFE';
      label = 'Created';
    } else if (type === 'workflow') {
      bg = '#F0FDF4';
      text = '#087D0D';
      border = '#BBF7D0';
      label = 'Workflow';
    } else if (type === 'ai') {
      bg = '#EFF6FF';
      text = '#000099';
      border = '#BFDBFE';
      label = 'AI Update';
    } else if (type === 'callback') {
      bg = '#FFF1F0';
      text = '#eb1700';
      border = '#FECACA';
      label = 'Called Back';
    } else if (type === 'reroute') {
      bg = '#FEF3C7';
      text = '#B45309';
      border = '#FDE68A';
      label = 'Send To';
    } else if (type === 'function') {
      bg = '#F0FDF4';
      text = '#087D0D';
      border = '#BBF7D0';
      label = 'Function Switch';
    } else if (type === 'exclude') {
      bg = '#FFF1F0';
      text = '#eb1700';
      border = '#FECACA';
      label = 'Excluded';
    } else if (type === 'include') {
      bg = '#F0FDF4';
      text = '#087D0D';
      border = '#BBF7D0';
      label = 'Included';
    } else if (type === 'signoff') {
      bg = '#F0FDF4';
      text = '#087D0D';
      border = '#BBF7D0';
      label = 'Signed Off';
    } else if (type === 'response') {
      bg = '#F0F9FF';
      text = '#0284C7';
      border = '#BAE6FD';
      label = 'Biz Response';
    } else if (type === 'pull') {
      bg = '#EFF6FF';
      text = '#000099';
      border = '#BFDBFE';
      label = 'Pull Summary';
    } else if (type === 'teammate') {
      bg = '#F3E8FF';
      text = '#6B21A8';
      border = '#D8B4FE';
      label = 'TeamMate Sealed';
    } else if (type === 'download') {
      bg = '#F0FDF4';
      text = '#15803D';
      border = '#BBF7D0';
      label = 'Downloaded';
    } else if (type === 'update') {
      bg = '#F8FAFC';
      text = '#334155';
      border = '#CBD5E1';
      label = 'Updated';
    }

    return (
      <span
        style={{
          fontSize: '10.5px',
          fontWeight: 700,
          padding: '2px 8px',
          borderRadius: '999px',
          backgroundColor: bg,
          color: text,
          border: `1px solid ${border}`,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          whiteSpace: 'nowrap',
          fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
        }}
      >
        {type === 'ai' && <Sparkles style={{ width: '10px', height: '10px' }} />}
        {label}
      </span>
    );
  };

  const getActorInitials = (name = 'User') => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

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
      {/* Centered Clean Dialog Panel matching WorkflowModal */}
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
        {/* Clean White Header (matching WorkflowModal) */}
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
              <History style={{ width: '18px', height: '18px' }} />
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
                {modalTitle}
              </h3>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginTop: '4px',
                  fontSize: '12px',
                  color: '#64748B',
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  {activeScope === 'issue' ? resolvedRefBadge : resolvedEngName}
                </span>
                <span>•</span>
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
                  {effectiveLogs.length} Event{effectiveLogs.length === 1 ? '' : 's'}
                </span>
                {activeSourceLogs.length > 0 && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      color: '#087D0D',
                      backgroundColor: '#F0FDF4',
                      border: '1px solid #BBF7D0',
                      padding: '1px 7px',
                      borderRadius: '4px',
                    }}
                  >
                    <Database size={10} />
                    Live Dataverse
                  </span>
                )}
                {isLoadingLiveLogs && (
                  <span style={{ fontSize: '11px', color: '#64748B', fontStyle: 'italic' }}>
                    Loading from Dataverse...
                  </span>
                )}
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

        {/* SharedTabs Filter Bar (matching WorkflowModal) */}
        <div style={{ padding: '0 24px', backgroundColor: '#FFFFFF', borderBottom: '1px solid #E2E8F0' }}>
          <SharedTabs
            items={[
              { id: 'ALL', label: 'All Events', count: categoryCounts.ALL },
              { id: 'WORKFLOW', label: 'Workflow', count: categoryCounts.WORKFLOW },
              { id: 'FIELD_EDIT', label: 'Field Edits & Creation', count: categoryCounts.FIELD_EDIT },
              { id: 'AI', label: 'AI Updates', count: categoryCounts.AI },
            ]}
            value={activeFilter}
            onChange={(val) => setActiveFilter(val as 'ALL' | LogCategoryKey)}
            variant="primary"
            size="small"
            marginBottom="0px"
          />
        </div>

        {/* Scrollable Content Canvas */}
        <div
          style={{
            padding: '20px 24px 24px 24px',
            overflowY: 'auto',
            backgroundColor: '#F8FAFC',
            flex: 1,
          }}
        >
          {isLoadingLiveLogs && filteredLogs.length === 0 ? (
            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #E2E8F0',
                borderRadius: '10px',
                padding: '44px 20px',
                textAlign: 'center',
                color: '#64748B',
                fontSize: '12.5px',
              }}
            >
              Querying live audit trail history from Dataverse...
            </div>
          ) : filteredLogs.length === 0 ? (
            <div
              style={{
                backgroundColor: '#FFFFFF',
                border: '1px dashed #CBD5E1',
                borderRadius: '10px',
                padding: '44px 20px',
                textAlign: 'center',
                color: '#64748B',
              }}
            >
              <AlertCircle
                style={{ width: '28px', height: '28px', color: '#94A3B8', margin: '0 auto 8px auto' }}
              />
              <p style={{ margin: 0, fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                No audit trail events recorded yet
              </p>
              <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#64748B' }}>
                Events from Dataverse (`iar_issuelogses`) will appear here automatically as workflow actions occur.
              </p>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              {filteredLogs.map((log) => {
                const actorName = log.actor.name;
                const actorRole = log.actor.role;
                const actorInitials = getActorInitials(actorName);

                return (
                  <div
                    key={log.id}
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      padding: '14px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.03)',
                    }}
                  >
                    {/* Row 1: Actor + Role | Timestamp + Badge */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <span
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            backgroundColor: log.isAI ? '#000099' : '#1E293B',
                            color: '#FFFFFF',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '10px',
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          {log.isAI ? 'AI' : actorInitials}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                          {actorName}
                        </span>
                        {actorRole && (
                          <span style={{ fontSize: '11.5px', color: '#64748B' }}>({actorRole})</span>
                        )}
                      </div>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '11px',
                            color: '#64748B',
                            fontWeight: 500,
                          }}
                        >
                          <Clock style={{ width: '11.5px', height: '11.5px' }} />
                          {log.displayTime}
                        </span>
                        {renderBadge(log.badgeType)}
                      </div>
                    </div>

                    {/* Row 2: Issue Reference Pill (for Engagement / Report scope) & Action Headline */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {activeScope === 'report' && log.issueLabel && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            color: '#000099',
                          }}
                        >
                          {log.issueLabel}
                        </span>
                      )}
                      <p style={{ fontSize: '13px', fontWeight: 600, color: '#1E293B', margin: 0 }}>
                        {log.actionTitle}
                      </p>
                    </div>

                    {/* Row 3: Field Change Diff Box */}
                    {(log.fieldChanged || (log.oldValue && log.oldValue !== '-') || log.newValue) && (
                      <div
                        style={{
                          backgroundColor: '#F8FAFC',
                          border: '1px solid #E2E8F0',
                          borderRadius: '6px',
                          padding: '9px 12px',
                          fontSize: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                        }}
                      >
                        {log.fieldChanged && (
                          <span style={{ fontWeight: 600, color: '#64748B', fontSize: '11.5px' }}>
                            Field: <strong style={{ color: '#0F172A' }}>{log.fieldChanged}</strong>
                          </span>
                        )}

                        {(() => {
                          const cleanOld = stripHtmlToText(log.oldValue || '').trim();
                          const cleanNew = stripHtmlToText(log.newValue || '').trim();
                          const hasMeaningfulOld = Boolean(
                            cleanOld && cleanOld !== '-' && cleanOld !== '(Empty)'
                          );
                          if (hasMeaningfulOld && cleanNew && cleanOld !== cleanNew) {
                            const segments = computeWordTokenDiff(cleanOld, cleanNew);
                            return (
                              <div
                                style={{
                                  lineHeight: 1.55,
                                  wordBreak: 'break-word',
                                  whiteSpace: 'pre-wrap',
                                  color: '#0F172A',
                                }}
                              >
                                {segments.map((seg, sIdx) => {
                                  if (seg.type === 'removed') {
                                    return (
                                      <span
                                        key={sIdx}
                                        style={{
                                          color: '#DC2626',
                                          backgroundColor: '#FEF2F2',
                                          textDecoration: 'line-through',
                                          borderRadius: '2px',
                                          padding: '0 1px',
                                        }}
                                      >
                                        {seg.text}
                                      </span>
                                    );
                                  }
                                  if (seg.type === 'added') {
                                    return (
                                      <span
                                        key={sIdx}
                                        style={{
                                          color: '#15803D',
                                          backgroundColor: '#F0FDF4',
                                          fontWeight: 700,
                                          borderRadius: '2px',
                                          padding: '0 1px',
                                        }}
                                      >
                                        {seg.text}
                                      </span>
                                    );
                                  }
                                  return (
                                    <span key={sIdx} style={{ color: '#0F172A' }}>
                                      {seg.text}
                                    </span>
                                  );
                                })}
                              </div>
                            );
                          }
                          return (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap',
                              }}
                            >
                              {cleanOld && cleanOld !== '-' && (
                                <span
                                  style={{
                                    color: '#DC2626',
                                    backgroundColor: '#FEF2F2',
                                    textDecoration: 'line-through',
                                    padding: '1px 4px',
                                    borderRadius: '3px',
                                  }}
                                >
                                  {cleanOld}
                                </span>
                              )}
                              {cleanOld && cleanOld !== '-' && cleanNew && (
                                <ArrowRight style={{ width: '12px', height: '12px', color: '#94A3B8', flexShrink: 0 }} />
                              )}
                              {cleanNew && (
                                <span
                                  style={{
                                    color: '#15803D',
                                    backgroundColor: '#F0FDF4',
                                    fontWeight: 700,
                                    padding: '1px 4px',
                                    borderRadius: '3px',
                                  }}
                                >
                                  {cleanNew}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Row 4: Single Non-Duplicated Justification or Note */}
                    {log.justificationReason && (
                      <div
                        style={{
                          backgroundColor: '#FFF1F0',
                          border: '1px solid #FECACA',
                          borderRadius: '6px',
                          padding: '8px 12px',
                          fontSize: '12px',
                          color: '#991B1B',
                        }}
                      >
                        <strong>Mandatory Justification:</strong> {log.justificationReason}
                      </div>
                    )}

                    {log.reviewNote && (
                      <div
                        style={{
                          backgroundColor: '#EFF6FF',
                          border: '1px solid #BFDBFE',
                          borderRadius: '6px',
                          padding: '8px 12px',
                          fontSize: '12px',
                          color: '#000099',
                        }}
                      >
                        <strong>Note:</strong> {log.reviewNote}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
