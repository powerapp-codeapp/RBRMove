import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Plus,
  Minus,
  Download,
  Send,
  GitBranch,
  GitCompareArrows,
  History,
  CheckCircle2,
  FileText,
  PanelLeftOpen,
  PanelRightOpen,
  MessageSquare,
  Eye,
  Save,
  Lock,
  Unlock,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { useEngagement } from '../../../context/EngagementContext';
import { useNavigation } from '../../../context/NavigationContext';
import { useUserSession } from '../../../context/UserSessionContext';
import {
  convertRecordToExecutiveSummaryData,
  createEmptyExecutiveRecord,
  type ExecutiveSummaryData,
} from '../utils/execReportData';
import {
  getRoleDetails,
  getUserRoleOnEngagement,
  isUserAssignedToEngagement,
} from '../utils/reportingWorkflowEngine';
import {
  analyzeEngagementExecAssignments,
  analyzeExecutivePreFlight,
  decodeExecTrackStatus,
  doesEngagementHaveCriticalIssues,
  evaluateExecutiveTrackPermissions,
  EXEC_COMPARE_SECTION_SPECS,
  mapRoleNameToExecTrackTier,
  validateManualFieldsForManagerSubmit,
  type ExecutiveCompareSectionKey,
} from '../utils/executiveWorkflowEngine';
import {
  PageHeader,
  SharedButton,
  SharedSelectButton,
  SharedAiTextInput,
  SharedAiRichTextInput,
  SharedTooltip,
  SharedToast,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from '../../../components/shared';
import { ExecutiveProcessMatrixEditor } from '../components/executive/ExecutiveProcessMatrixEditor';
import { ExecutiveIssueBundleSection } from '../components/executive/ExecutiveIssueBundleSection';
import { ExecutiveReportPreviewPane } from '../components/executive/ExecutiveReportPreviewPane';
import { ExecutivePreFlightPromptDialog } from '../components/executive/ExecutivePreFlightPromptDialog';
import { ExecutiveAiCompareModal } from '../components/executive/ExecutiveAiCompareModal';
import {
  ExecutiveWorkflowActionModal,
  type ExecutiveWorkflowModalAction,
} from '../components/executive/ExecutiveWorkflowActionModal';
import { useInactivityLockWatchdog } from '../hooks/useInactivityLockWatchdog';
import { WorkflowModal } from '../components/WorkflowModal';
import { IssueLogsDialog } from '../components/IssueLogsDialog';
import { FieldCommentPopover, type CommentUser } from '../components/FieldCommentPopover';
import { UnsavedLeaveConfirmModal } from '../components/UnsavedLeaveConfirmModal';
import type {
  AuditTrailLog,
  ExecutiveAiFieldChoiceCode,
  ExecutiveComment,
  ExecutiveCommentFieldCode,
  ExecutiveIssueEligibilityItem,
  ExecutivePersonaTier,
  ExecutivePreFlightAnalysis,
  ExecutiveSummaryRecord,
  ExecutiveTrack,
  IssueComment,
} from '../../../types/dataverse.types';
import {
  extractCleanGuid,
  fetchAiFormattingContexts,
  isGuid,
  reformatFieldTextWithAi,
} from '../../../services/dataverseReportingService';
import {
  acquireExecutiveLock,
  createExecutiveComment,
  fetchExecutiveComments,
  fetchExecutiveReportByEngagement,
  fetchLatestExecutiveAiFieldLogs,
  logExecutiveAiFieldEdit,
  logExecutiveAuditEvent,
  pushExecutiveReportToTeamMate,
  releaseExecutiveLock,
  resolveExecutiveComment,
  runExecutiveAiGenerationOrRegeneration,
  saveExecutiveAiFieldRemark,
  saveExecutiveReportDraft,
  transitionExecutiveTrackWorkflow,
} from '../../../services/executiveReportService';
import {
  downloadExecutiveReportDocx,
  downloadExecutiveReportPdf,
} from '../utils/executiveReportExport';
import { isIssueExcluded } from '../utils/issueOrdering';

const EXEC_COMMENT_FIELD_META: Record<
  string,
  { code: ExecutiveCommentFieldCode; label: string; section: 'scope' | 'insights' | 'issues' }
> = {
  scope_assessmentPeriod: { code: 1, label: 'Assessment Period', section: 'scope' },
  scope_entitySector: { code: 2, label: 'Entity Sector', section: 'scope' },
  scope_entityLocation: { code: 3, label: 'Entity Location', section: 'scope' },
  scope_metric: { code: 4, label: 'Metric', section: 'scope' },
  scope_objective: { code: 5, label: 'Objective', section: 'scope' },
  processMatrix: { code: 6, label: 'Process Area', section: 'scope' },
  scope_background: { code: 7, label: 'Background', section: 'scope' },
  insights_narrative: { code: 8, label: 'Audit Insights', section: 'insights' },
  issues_it_critical: { code: 9, label: 'IT Issue Critical', section: 'issues' },
  issues_it_major: { code: 10, label: 'IT Issue Major', section: 'issues' },
  issues_finops_critical: { code: 11, label: 'Fin Issue Critical', section: 'issues' },
  issues_finops_major: { code: 12, label: 'Fin Issue Major', section: 'issues' },
};

const CODE_TO_EXEC_FIELD_KEY: Record<ExecutiveCommentFieldCode, string> = {
  1: 'scope_assessmentPeriod',
  2: 'scope_entitySector',
  3: 'scope_entityLocation',
  4: 'scope_metric',
  5: 'scope_objective',
  6: 'processMatrix',
  7: 'scope_background',
  8: 'insights_narrative',
  9: 'issues_it_critical',
  10: 'issues_it_major',
  11: 'issues_finops_critical',
  12: 'issues_finops_major',
};

function mapExecCommentToIssueComment(c: ExecutiveComment): IssueComment {
  return {
    commentId: c.commentId,
    issueId: c.executiveReportId,
    fieldKey: CODE_TO_EXEC_FIELD_KEY[c.fieldCode] || 'scope_objective',
    content: c.content,
    authorId: c.authorId,
    authorName: c.authorName,
    taggedUserId: c.taggedUserId || undefined,
    taggedUserName: c.taggedUserName || undefined,
    isResolved: c.isResolved,
    resolvedById: c.resolvedById || undefined,
    resolvedByName: c.resolvedByName || undefined,
    resolvedAt: c.resolvedAt || undefined,
    createdAt: c.createdAt,
  };
}

export const ExecutiveStudioView: React.FC = () => {
  const {
    selectedEngagementId,
    setActiveReportingView,
    activeEngagement,
    executiveTransitionState,
    setExecutiveTransitionState,
  } = useEngagement();
  const { setCurrentPhase, registerBeforePhaseChangeGuard } = useNavigation();
  const { currentUser, isAdmin, isImpersonating } = useUserSession();
  const effectiveIsAdmin = !isImpersonating && Boolean(currentUser?.isAdmin || isAdmin);

  const isEngagementHydrated = useMemo(() => {
    if (!activeEngagement) return false;
    if (!selectedEngagementId) return true;
    const selNorm = (extractCleanGuid(selectedEngagementId) || selectedEngagementId).toLowerCase();
    const engNorm = (
      extractCleanGuid((activeEngagement as any).id || (activeEngagement as any).reportId) ||
      String((activeEngagement as any).id || '')
    ).toLowerCase();
    return Boolean(engNorm && engNorm === selNorm);
  }, [activeEngagement, selectedEngagementId]);

  const isAssignedToThisEngagement = useMemo(() => {
    if (!isEngagementHydrated || !activeEngagement) return false;
    return isUserAssignedToEngagement(activeEngagement, currentUser.email, currentUser.userId, currentUser.name);
  }, [isEngagementHydrated, activeEngagement, currentUser.email, currentUser.userId, currentUser.name]);

  const isUnassignedAdmin = isEngagementHydrated && effectiveIsAdmin && !isAssignedToThisEngagement;

  // Dynamically resolve user's role on this active engagement (FRD Section 2.3)
  const userRole = useMemo(() => {
    if (isEngagementHydrated && activeEngagement) {
      const assignedRole = getUserRoleOnEngagement(activeEngagement, currentUser.email, currentUser.userId, currentUser.name);
      if (assignedRole) return assignedRole;
    }
    if (isUnassignedAdmin) {
      return 'Global Audit Administrator';
    }
    return '';
  }, [isEngagementHydrated, activeEngagement, currentUser.email, currentUser.userId, currentUser.name, isUnassignedAdmin]);

  const initialEngId = selectedEngagementId || (activeEngagement as any)?.id || '';
  const initialEngName =
    (activeEngagement as any)?.engagementName ||
    (activeEngagement as any)?.fileName ||
    'Executive Summary';

  const [execRecord, setExecRecord] = useState<ExecutiveSummaryRecord>(() =>
    executiveTransitionState?.record ||
    createEmptyExecutiveRecord(initialEngId, initialEngName)
  );
  const [isLoadingExecRecord, setIsLoadingExecRecord] = useState<boolean>(false);
  const [aiFormattingOptions, setAiFormattingOptions] = useState<AiFormattingMenuOption[]>([]);
  const [aiFieldLogIds, setAiFieldLogIds] = useState<Partial<Record<ExecutiveAiFieldChoiceCode, string>>>(
    () => executiveTransitionState?.fieldLogIdMap || {}
  );
  const [aiRemarks, setAiRemarks] = useState<Partial<Record<ExecutiveAiFieldChoiceCode, string>>>({});

  // Post-Regeneration Compare Modal State (Phase 3C)
  const [previousRecordBeforeRegen, setPreviousRecordBeforeRegen] = useState<ExecutiveSummaryRecord | null>(
    () => executiveTransitionState?.previousRecordBeforeRegen || null
  );
  const [regenEligibleIssuesUsed, setRegenEligibleIssuesUsed] = useState<ExecutiveIssueEligibilityItem[]>(
    () => executiveTransitionState?.eligibleIssuesUsed || []
  );
  const [regenRemovedCount, setRegenRemovedCount] = useState<number>(
    () => executiveTransitionState?.removedIssueCount || 0
  );
  const [hasPendingPostRegenCompare, setHasPendingPostRegenCompare] = useState<boolean>(
    () => Boolean(executiveTransitionState?.hasPendingPostRegenCompare)
  );
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [isApplyingCompare, setIsApplyingCompare] = useState(false);

  // Direct Entry Pre-Flight Prompt (e.g. entering from AuditReportStudioView when ungenerated or stale)
  const [directPreFlightState, setDirectPreFlightState] = useState<{
    engagementName: string;
    existingRecord: ExecutiveSummaryRecord | null;
    analysis: ExecutivePreFlightAnalysis;
    callerIsStaff: boolean;
  } | null>(null);
  const [isRunningDirectAi, setIsRunningDirectAi] = useState(false);
  const [directPreFlightError, setDirectPreFlightError] = useState<string | null>(null);

  const [isDirty, setIsDirty] = useState(false);
  const savedBaselineRef = useRef<ExecutiveSummaryRecord>(execRecord);
  const latestRecordRef = useRef<ExecutiveSummaryRecord>(execRecord);
  const isDirtyRef = useRef(false);
  const lockAcquirePendingRef = useRef(false);

  const execData: ExecutiveSummaryData = useMemo(
    () => convertRecordToExecutiveSummaryData(execRecord, initialEngName),
    [execRecord, initialEngName]
  );

  const latestTransitionRef = useRef(executiveTransitionState);
  const fetchedRemoteEngRef = useRef<{ engNorm: string; record: ExecutiveSummaryRecord | null } | null>(null);
  const preFlightCheckedEngRef = useRef<string>('');

  useEffect(() => {
    latestTransitionRef.current = executiveTransitionState;
    if (!executiveTransitionState) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const currentNorm = (extractCleanGuid(engId) || String(engId)).toLowerCase();
    const transNorm = (
      extractCleanGuid(executiveTransitionState.engagementId) ||
      executiveTransitionState.engagementId
    ).toLowerCase();
    if (transNorm && transNorm === currentNorm) {
      setExecRecord(executiveTransitionState.record);
      savedBaselineRef.current = executiveTransitionState.record;
      fetchedRemoteEngRef.current = { engNorm: currentNorm, record: executiveTransitionState.record };
      preFlightCheckedEngRef.current = currentNorm;
      setIsDirty(false);
      setIsLoadingExecRecord(false);
      setAiFieldLogIds(executiveTransitionState.fieldLogIdMap || {});
      setPreviousRecordBeforeRegen(executiveTransitionState.previousRecordBeforeRegen || null);
      setRegenEligibleIssuesUsed(executiveTransitionState.eligibleIssuesUsed || []);
      setRegenRemovedCount(executiveTransitionState.removedIssueCount || 0);
      setHasPendingPostRegenCompare(Boolean(executiveTransitionState.hasPendingPostRegenCompare));
      setDirectPreFlightState(null);
    }
  }, [executiveTransitionState, selectedEngagementId, activeEngagement]);

  useEffect(() => {
    let cancelled = false;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const cleanGuid = extractCleanGuid(engId);
    const engName =
      (activeEngagement as any)?.engagementName ||
      (activeEngagement as any)?.fileName ||
      'Executive Summary';

    fetchAiFormattingContexts()
      .then((contexts) => {
        if (cancelled) return;
        setAiFormattingOptions(
          contexts.map((c) => ({
            id: c.id,
            formattingId: c.formattingId,
            action: c.action,
            label: c.label,
            instruction: c.instruction,
          }))
        );
      })
      .catch(() => {});

    // Skip remote overwrite if AuditQueueView handed off a completed AI result for this engagement
    const activeTransition = latestTransitionRef.current;
    const transNorm = activeTransition?.engagementId
      ? (extractCleanGuid(activeTransition.engagementId) || activeTransition.engagementId).toLowerCase()
      : '';
    const currentNorm = (cleanGuid || String(engId)).toLowerCase();

    if (activeTransition && transNorm && transNorm === currentNorm) {
      setIsLoadingExecRecord(false);
      return () => {
        cancelled = true;
      };
    }

    // Do not wipe already-fetched Dataverse record when activeEngagement finishes rehydrating for the same engagement
    if (fetchedRemoteEngRef.current && fetchedRemoteEngRef.current.engNorm === currentNorm) {
      if (engName && engName !== 'Executive Summary') {
        setExecRecord((prev) => (prev.engagementName === engName ? prev : { ...prev, engagementName: engName }));
      }
      return () => {
        cancelled = true;
      };
    }

    const emptySeed = createEmptyExecutiveRecord(cleanGuid || engId, engName);
    setExecRecord(emptySeed);
    savedBaselineRef.current = emptySeed;
    setIsDirty(false);
    setAiFieldLogIds({});
    setAiRemarks({});
    preFlightCheckedEngRef.current = '';

    if (cleanGuid && cleanGuid.includes('-')) {
      setIsLoadingExecRecord(true);
      fetchExecutiveReportByEngagement(cleanGuid, engName)
        .then((remoteRecord) => {
          if (cancelled) return;
          fetchedRemoteEngRef.current = { engNorm: currentNorm, record: remoteRecord };
          if (remoteRecord) {
            setExecRecord(remoteRecord);
            savedBaselineRef.current = remoteRecord;
            setIsDirty(false);
            if (isGuid(remoteRecord.id)) {
              fetchLatestExecutiveAiFieldLogs(remoteRecord.id)
                .then(({ fieldLogIdMap, remarksMap }) => {
                  if (cancelled) return;
                  if (Object.keys(fieldLogIdMap).length > 0) {
                    setAiFieldLogIds(fieldLogIdMap);
                  }
                  if (Object.keys(remarksMap).length > 0) {
                    setAiRemarks(remarksMap);
                  }
                })
                .catch(() => {});
            }
          }
        })
        .catch((err) => {
          console.warn('[ExecutiveStudioView] Notice fetching executive record:', err);
          if (!cancelled) {
            setToastMessage({
              title: 'Load Notice',
              message: err?.message || 'Unable to load Executive Summary from Dataverse.',
              severity: 'error',
            });
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsLoadingExecRecord(false);
          }
        });
    } else {
      fetchedRemoteEngRef.current = { engNorm: currentNorm, record: null };
      setIsLoadingExecRecord(false);
    }

    return () => {
      cancelled = true;
    };
  }, [activeEngagement?.id, selectedEngagementId]);

  // Evaluate direct-entry Pre-Flight once BOTH Dataverse Executive record & activeEngagement assignees have loaded
  useEffect(() => {
    if (!isEngagementHydrated || !activeEngagement || isLoadingExecRecord) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const cleanGuid = extractCleanGuid(engId);
    const currentNorm = (cleanGuid || String(engId)).toLowerCase();
    if (!currentNorm || !fetchedRemoteEngRef.current || fetchedRemoteEngRef.current.engNorm !== currentNorm) {
      return;
    }
    if (preFlightCheckedEngRef.current === currentNorm) return;
    preFlightCheckedEngRef.current = currentNorm;

    if (isUnassignedAdmin) {
      if (!fetchedRemoteEngRef.current.record) {
        setToastMessage({
          title: 'Administrator Oversight (Read-Only)',
          message:
            'This Executive Summary has not been generated yet. Use Impersonate User to generate on behalf of an assigned team member.',
          severity: 'warning',
        });
      }
      return;
    }
    const activeTransition = latestTransitionRef.current;
    const transNorm = activeTransition?.engagementId
      ? (extractCleanGuid(activeTransition.engagementId) || activeTransition.engagementId).toLowerCase()
      : '';
    if (activeTransition && transNorm === currentNorm) return;

    const remoteRecord = fetchedRemoteEngRef.current.record;
    const assignees = Array.isArray((activeEngagement as any).assignedUsers)
      ? (activeEngagement as any).assignedUsers
      : [];
    const issues = Array.isArray((activeEngagement as any).issuesList)
      ? (activeEngagement as any).issuesList
      : [];
    const analysis = analyzeExecutivePreFlight({
      assignees,
      issues,
      existingRecord: remoteRecord,
    });
    if (!analysis.hasAnyAssignments || analysis.isFirstGeneration || analysis.requiresRegeneration) {
      const engName =
        (activeEngagement as any)?.engagementName ||
        (activeEngagement as any)?.fileName ||
        'Executive Summary';
      const roleOnEng = getUserRoleOnEngagement(
        activeEngagement,
        currentUser.email,
        currentUser.userId,
        currentUser.name
      );
      const callerIsStaff = roleOnEng ? getRoleDetails(roleOnEng).baseRole === 'auditor' : false;
      setDirectPreFlightState({
        engagementName: engName,
        existingRecord: remoteRecord,
        analysis,
        callerIsStaff,
      });
    }
  }, [
    isEngagementHydrated,
    activeEngagement,
    isLoadingExecRecord,
    isUnassignedAdmin,
    selectedEngagementId,
    currentUser.email,
    currentUser.userId,
    currentUser.name,
  ]);

  // Section Accordion State
  const [expandedSection, setExpandedSection] = useState<'scope' | 'insights' | 'issues' | null>('scope');

  // Dual-Track / Concurrency Lock / Auto-Save State (Phase 3D)
  const [selectedUserTrack, setSelectedUserTrack] = useState<ExecutiveTrack | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSubmittingWorkflow, setIsSubmittingWorkflow] = useState(false);
  const [isSigningOff, setIsSigningOff] = useState(false);
  const [isPushingToTeamMate, setIsPushingToTeamMate] = useState(false);
  const [isZeroIssuePushConfirmOpen, setIsZeroIssuePushConfirmOpen] = useState(false);
  const [workflowActionModal, setWorkflowActionModal] = useState<{
    action: ExecutiveWorkflowModalAction;
    track: ExecutiveTrack;
    callerTier: ExecutivePersonaTier | null;
    availableTiers: ExecutivePersonaTier[];
    defaultTargetTier: ExecutivePersonaTier | null;
  } | null>(null);
  const [isExecutingModalAction, setIsExecutingModalAction] = useState(false);
  const [workflowModalError, setWorkflowModalError] = useState<string | null>(null);

  useEffect(() => {
    latestRecordRef.current = execRecord;
    isDirtyRef.current = isDirty;
  }, [execRecord, isDirty]);

  // Resizable Splitter State (Default: 55% Pane 1, 45% Pane 2)
  const [leftWidth, setLeftWidth] = useState<number>(55);
  const [isLeftCollapsed, setIsLeftCollapsed] = useState<boolean>(false);
  const [isRightCollapsed, setIsRightCollapsed] = useState<boolean>(false);
  const [isDraggingSplitter, setIsDraggingSplitter] = useState<boolean>(false);
  const [isHoveredSplitter, setIsHoveredSplitter] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Zoom & Preview State
  const [previewZoom, setPreviewZoom] = useState<number>(100);

  // Dialog States
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [isLogsModalOpen, setIsLogsModalOpen] = useState(false);

  // Field Level & Section Comments State (Live Dataverse iar_executivereportcommentses)
  const [activeCommentField, setActiveCommentField] = useState<string | null>(null);
  const [popoverPlacement, setPopoverPlacement] = useState<'up' | 'down'>('down');
  const [comments, setComments] = useState<IssueComment[]>([]);

  const [auditLogs, setAuditLogs] = useState<AuditTrailLog[]>([]);

  const [toastMessage, setToastMessage] = useState<{
    title?: string;
    message: string;
    severity: 'success' | 'info' | 'warning' | 'error';
  } | null>(null);

  // Available users for tagging in comments (scoped strictly to users assigned to this engagement)
  const availableUsers: CommentUser[] = useMemo(() => {
    const colors = ['#000099', '#eb1700', '#059669', '#0D9488', '#D97706', '#7C3AED'];
    const engAssigned = (activeEngagement as any)?.assignedUsers;
    if (Array.isArray(engAssigned) && engAssigned.length > 0) {
      const seen = new Set<string>();
      const engagementMembers: CommentUser[] = [];
      engAssigned.forEach((u: any, idx: number) => {
        const cleanName = (u.displayName || u.name || '').trim();
        if (!cleanName) return;
        const uniqueKey = (u.email || u.userId || u.id || cleanName).toLowerCase().trim();
        if (seen.has(uniqueKey)) return;
        seen.add(uniqueKey);
        const initials =
          u.initials ||
          cleanName
            .split(' ')
            .map((p: string) => p[0])
            .filter(Boolean)
            .join('')
            .slice(0, 2)
            .toUpperCase() ||
          'U';
        engagementMembers.push({
          userId:
            extractCleanGuid(u.systemUserId || u.userId || u.id || '') ||
            u.userId ||
            u.id ||
            u.email ||
            `ENG-USR-${idx + 1}`,
          name: cleanName,
          email: u.email || undefined,
          role: u.roleName || u.roleAbbr || u.roleId || 'Auditor',
          avatar: initials,
          avatarBg: colors[engagementMembers.length % colors.length],
        });
      });
      if (engagementMembers.length > 0) {
        return engagementMembers;
      }
    }
    return [];
  }, [activeEngagement]);

  // Hydrate live field comments from iar_executivereportcommentses whenever persisted Executive Report loads
  useEffect(() => {
    if (!isGuid(execRecord.id)) {
      setComments([]);
      return;
    }
    let active = true;
    fetchExecutiveComments(execRecord.id)
      .then((liveComments) => {
        if (active) {
          setComments(liveComments.map(mapExecCommentToIssueComment));
        }
      })
      .catch((err) => {
        console.warn('[ExecutiveStudioView] Notice loading executive comments:', err);
      });
    return () => {
      active = false;
    };
  }, [execRecord.id]);

  // Expand target accordion automatically when deep-linked from NotificationDrawer
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ engagementId?: string; fieldKey?: string }>).detail;
      if (!detail?.fieldKey) return;
      const needle = detail.fieldKey.trim().toLowerCase();
      const matched = Object.entries(EXEC_COMMENT_FIELD_META).find(
        ([k, meta]) => k.toLowerCase() === needle || meta.label.toLowerCase() === needle
      );
      if (matched) {
        setExpandedSection(matched[1].section);
      }
    };
    window.addEventListener('iar:focus-exec-field', handler);
    return () => window.removeEventListener('iar:focus-exec-field', handler);
  }, []);

  // Track status helpers (computed safely for status strip)
  const itTrackDisplay = useMemo(
    () => decodeExecTrackStatus(execRecord.itWorkflowStatusCode, 'IT'),
    [execRecord.itWorkflowStatusCode]
  );
  const finTrackDisplay = useMemo(
    () => decodeExecTrackStatus(execRecord.finOpsWorkflowStatusCode, 'FinOps'),
    [execRecord.finOpsWorkflowStatusCode]
  );
  const bothTracksCompleted =
    Number(execRecord.itWorkflowStatusCode) === 16 &&
    Number(execRecord.finOpsWorkflowStatusCode) === 16;

  const hasAnyIssueBundles = useMemo(() => {
    return (
      (execRecord.criticalIssuesIT?.length || 0) > 0 ||
      (execRecord.majorIssuesIT?.length || 0) > 0 ||
      (execRecord.criticalIssuesFinOps?.length || 0) > 0 ||
      (execRecord.majorIssuesFinOps?.length || 0) > 0
    );
  }, [execRecord]);

  const activeEngagementIssues = useMemo(() => {
    const rawList = Array.isArray((activeEngagement as any)?.issuesList)
      ? (activeEngagement as any).issuesList
      : [];
    return rawList.filter((iss: any) => !isIssueExcluded(iss));
  }, [activeEngagement]);

  // Check if zero-issue mode (FRD zero-issue executive summary)
  const isZeroIssue = useMemo(() => {
    if (!hasAnyIssueBundles && execData?.isZeroIssue) {
      return activeEngagementIssues.length === 0;
    }
    return false;
  }, [hasAnyIssueBundles, execData?.isZeroIssue, activeEngagementIssues.length]);

  useEffect(() => {
    if (!hasAnyIssueBundles && expandedSection === 'issues') {
      setExpandedSection('scope');
    }
  }, [hasAnyIssueBundles, expandedSection]);

  // Check if report has even one active (non-excluded) critical issue
  const hasCriticalIssues = useMemo(() => {
    if (isZeroIssue) return false;
    const engAny = activeEngagement as any;
    if (engAny?.issuesList && engAny.issuesList.length > 0) {
      return doesEngagementHaveCriticalIssues(engAny.issuesList);
    }
    if (execData?.scopeSummary?.processMatrix) {
      return execData.scopeSummary.processMatrix.some((r) => (r.critical || 0) > 0);
    }
    return false;
  }, [isZeroIssue, activeEngagement, execData]);

  // Zero unused legacy submission config cleanly replaced by activeTrackPerms in Phase 3D

  // Splitter mouse move & mouse up listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingSplitter || !containerRef.current) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      const mouseX = e.clientX - containerRect.left;
      const newPct = Math.min(Math.max((mouseX / containerRect.width) * 100, 25), 80);
      setLeftWidth(Math.round(newPct));
    };

    const handleMouseUp = () => {
      setIsDraggingSplitter(false);
    };

    if (isDraggingSplitter) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplitter]);

  // Close active comment popover on click outside (unless popped out to side drawer)
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      // If drawer mode is active, do not dismiss on click outside
      if (document.querySelector('[data-field-comment-drawer="true"]')) {
        return;
      }
      const target = e.target as HTMLElement;
      if (!target.closest('[data-field-comment-container]')) {
        setActiveCommentField(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Field change log recorder
  const recordFieldChange = (fieldName: string, oldVal: any, newVal: any) => {
    const newLog: AuditTrailLog = {
      logId: `EXEC-LIVE-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      entityName: 'iar_executivereports',
      recordId: execData.id,
      action: 'FIELD_EDIT',
      previousState: String(oldVal ?? '-'),
      newState: String(newVal ?? '-'),
      performedByUserId: currentUser?.userId || '',
      performedByUserName: currentUser?.name || 'Auditor',
      userRole: currentUser?.role || 'Internal Auditor',
      timestamp: new Date().toISOString(),
      remarks: `Modified ${fieldName}`,
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  // Unified field update handler on ExecutiveSummaryRecord (a-l)
  const updateExecRecordField = <K extends keyof ExecutiveSummaryRecord>(
    fieldKey: K,
    label: string,
    val: ExecutiveSummaryRecord[K]
  ) => {
    const oldVal = execRecord[fieldKey];
    const serializedOld = typeof oldVal === 'object' ? JSON.stringify(oldVal) : String(oldVal ?? '');
    const serializedNew = typeof val === 'object' ? JSON.stringify(val) : String(val ?? '');
    if (serializedOld !== serializedNew) {
      recordFieldChange(label, serializedOld, serializedNew);
    }
    setExecRecord((prev) => ({
      ...prev,
      [fieldKey]: val,
    }));
    setIsDirty(true);
  };

  // AI formatting handler for Executive Summary fields (Q4 / Phase 3B)
  const handleAiFormatExecField = async (
    inputField: string,
    action: AiRewriteAction,
    inputText: string,
    option?: AiFormattingMenuOption
  ): Promise<string> => {
    try {
      const engGuid = extractCleanGuid(selectedEngagementId || (activeEngagement as any)?.id || '');
      const result = await reformatFieldTextWithAi({
        auditableEntity: (activeEngagement as any)?.auditableEntity || initialEngName,
        engagementId: engGuid || execRecord.engagementId,
        jobId: (activeEngagement as any)?.jobId || execRecord.executiveReportId,
        issueId: execRecord.id || engGuid || 'EXEC-DRAFT',
        inputField,
        inputText,
        action,
        instruction: option?.instruction,
        formattingContextId: option?.id,
        module: 'executive',
      });
      const aiFormatFieldMap: Record<string, ExecutiveAiFieldChoiceCode> = {
        Objective: 822500005,
        'Process Breakdown Matrix': 822500003,
        Background: 822500006,
        'Audit Insights': 822500007,
        'Major Issues - IT': 822500008,
        'Critical Issues - IT': 822500009,
        'Major Issues - FinOps': 822500010,
        'Critical Issues - FinOps': 822500011,
      };
      const matchedAiCode = aiFormatFieldMap[inputField];
      if (matchedAiCode && aiFieldLogIds[matchedAiCode]) {
        void logExecutiveAiFieldEdit({
          aiExecutiveFieldLogId: aiFieldLogIds[matchedAiCode],
          fieldCode: matchedAiCode,
          editType: 1, // 1: Formatted by AI
          fromText: inputText,
          editedText: result,
        });
      }
      setToastMessage({
        title: 'AI Formatting Applied',
        message: `Refined "${inputField}". Review inline changes and click Accept to apply.`,
        severity: 'info',
      });
      return result;
    } catch (err: any) {
      setToastMessage({
        title: 'AI Formatting Notice',
        message: err?.message || 'Unable to format text via AITextFormatting service.',
        severity: 'warning',
      });
      throw err;
    }
  };

  // AI feedback remark handler persisted to iar_aiexecutivefieldlogses (Q26)
  const handleSaveAiFeedback = async (
    fieldCode: ExecutiveAiFieldChoiceCode,
    fieldLabel: string,
    remark: string
  ) => {
    const fieldLogId = aiFieldLogIds[fieldCode];
    if (!fieldLogId) {
      setToastMessage({
        title: 'AI Feedback Unavailable',
        message: `Unable to save feedback for "${fieldLabel}": no AI generation field log found in Dataverse.`,
        severity: 'warning',
      });
      return;
    }
    const saved = await saveExecutiveAiFieldRemark(fieldLogId, remark);
    if (!saved) {
      setToastMessage({
        title: 'AI Feedback Failed',
        message: `Unable to save feedback for "${fieldLabel}" in Dataverse.`,
        severity: 'error',
      });
      return;
    }
    setAiRemarks((prev) => ({ ...prev, [fieldCode]: remark }));
    setToastMessage({
      title: 'AI Feedback Saved',
      message: `Saved feedback on "${fieldLabel}".`,
      severity: 'success',
    });
  };

  const clearPendingPostRegenCompare = useCallback(() => {
    setHasPendingPostRegenCompare(false);
    setExecutiveTransitionState(null);
  }, [setExecutiveTransitionState]);

  const engagementAssignees = useMemo(
    () => (Array.isArray((activeEngagement as any)?.assignedUsers) ? (activeEngagement as any).assignedUsers : []),
    [activeEngagement]
  );

  const assignmentProfile = useMemo(
    () => analyzeEngagementExecAssignments(engagementAssignees),
    [engagementAssignees]
  );

  const effectiveCurrentUserGuid = useMemo(() => {
    const rawId = extractCleanGuid(currentUser?.userId);
    if (isGuid(rawId)) return rawId;
    const myEmail = (currentUser?.email || '').toLowerCase().trim();
    const match = engagementAssignees.find(
      (a: any) => (a.email || '').toLowerCase().trim() === myEmail && isGuid(extractCleanGuid(a.id))
    );
    return match ? extractCleanGuid(match.id) : currentUser?.userId || '';
  }, [currentUser?.userId, currentUser?.email, engagementAssignees]);

  const currentCommentUser: CommentUser = useMemo(
    () => ({
      userId: effectiveCurrentUserGuid || currentUser?.userId || '',
      name: currentUser?.name || 'Auditor',
      email: currentUser?.email || undefined,
      role: userRole || currentUser?.role || 'Internal Audit',
      avatar: (currentUser?.name || 'CA').split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase(),
      avatarBg: '#000099',
    }),
    [effectiveCurrentUserGuid, currentUser, userRole]
  );

  const callerTrackRoles = useMemo(() => {
    const roles: Array<{ track: ExecutiveTrack; tier: ExecutivePersonaTier; roleName: string }> = [];
    const myEmail = (currentUser?.email || '').toLowerCase().trim();
    const myId = extractCleanGuid(effectiveCurrentUserGuid).toLowerCase();

    for (const a of engagementAssignees) {
      const aEmail = (a.email || '').toLowerCase().trim();
      const aId = extractCleanGuid(a.id).toLowerCase();
      if ((myEmail && aEmail === myEmail) || (myId && aId === myId)) {
        const mapped = mapRoleNameToExecTrackTier(a.roleName || a.roleAbbr || a.roleId);
        if (mapped) {
          roles.push({ track: mapped.track, tier: mapped.tier, roleName: a.roleName || mapped.roleLabel });
        }
      }
    }

    return roles;
  }, [engagementAssignees, currentUser?.email, effectiveCurrentUserGuid]);

  const itTrackPerms = useMemo(
    () =>
      evaluateExecutiveTrackPermissions({
        track: 'IT',
        record: execRecord,
        profile: assignmentProfile,
        userRoles: callerTrackRoles,
        currentUserId: effectiveCurrentUserGuid,
        isAdminReadOnly: isUnassignedAdmin,
        hasCriticalIssues,
      }),
    [execRecord, assignmentProfile, callerTrackRoles, effectiveCurrentUserGuid, isUnassignedAdmin, hasCriticalIssues]
  );

  const finTrackPerms = useMemo(
    () =>
      evaluateExecutiveTrackPermissions({
        track: 'FinOps',
        record: execRecord,
        profile: assignmentProfile,
        userRoles: callerTrackRoles,
        currentUserId: effectiveCurrentUserGuid,
        isAdminReadOnly: isUnassignedAdmin,
        hasCriticalIssues,
      }),
    [execRecord, assignmentProfile, callerTrackRoles, effectiveCurrentUserGuid, isUnassignedAdmin, hasCriticalIssues]
  );

  const hasItRole = callerTrackRoles.some((r) => r.track === 'IT');
  const hasFinOpsRole = callerTrackRoles.some((r) => r.track === 'FinOps');

  const activeTrack: ExecutiveTrack = useMemo(() => {
    if (selectedUserTrack === 'IT' && hasItRole) return 'IT';
    if (selectedUserTrack === 'FinOps' && hasFinOpsRole) return 'FinOps';
    if (itTrackPerms.canEdit) return 'IT';
    if (finTrackPerms.canEdit) return 'FinOps';
    if (hasItRole) return 'IT';
    if (hasFinOpsRole) return 'FinOps';
    return 'IT';
  }, [selectedUserTrack, hasItRole, hasFinOpsRole, itTrackPerms.canEdit, finTrackPerms.canEdit]);

  const activeTrackPerms = activeTrack === 'IT' ? itTrackPerms : finTrackPerms;

  const isStudioEditable = useMemo(() => {
    if (
      !isEngagementHydrated ||
      isLoadingExecRecord ||
      isUnassignedAdmin ||
      execRecord.isPushedToTeamMate ||
      activeTrackPerms.isLockedByOther ||
      !isGuid(execRecord.id)
    ) {
      return false;
    }
    return activeTrackPerms.canEdit;
  }, [
    isEngagementHydrated,
    isLoadingExecRecord,
    isUnassignedAdmin,
    execRecord.isPushedToTeamMate,
    execRecord.id,
    activeTrackPerms.isLockedByOther,
    activeTrackPerms.canEdit,
  ]);

  const isLockedByCurrentUser = useMemo(() => {
    if (!execRecord.isLocked || !isGuid(execRecord.id)) return false;
    return !activeTrackPerms.isLockedByOther && isStudioEditable;
  }, [execRecord.isLocked, execRecord.id, activeTrackPerms.isLockedByOther, isStudioEditable]);

  const canSelectCompareVersion =
    isEngagementHydrated &&
    !isUnassignedAdmin &&
    !execRecord.isPushedToTeamMate &&
    (itTrackPerms.canEdit || finTrackPerms.canEdit);

  const actorUserPayload = useMemo(
    () => ({
      userId: effectiveCurrentUserGuid || currentUser?.userId,
      name: currentUser?.name,
      email: currentUser?.email,
      roleName: userRole,
    }),
    [effectiveCurrentUserGuid, currentUser?.userId, currentUser?.name, currentUser?.email, userRole]
  );

  const performSaveDraft = useCallback(
    async (isAutoSave: boolean): Promise<ExecutiveSummaryRecord | null> => {
      const latest = latestRecordRef.current;
      if (!isGuid(latest.id)) {
        if (!isAutoSave) {
          setToastMessage({
            title: 'Save Unavailable',
            message: 'A persisted Dataverse Executive Summary record is required before saving.',
            severity: 'warning',
          });
        }
        return null;
      }

      if (!isAutoSave) setIsSavingDraft(true);
      try {
        const updated = await saveExecutiveReportDraft({
          previousRecord: savedBaselineRef.current,
          nextRecord: latest,
          activeTrack,
          actorUser: actorUserPayload,
          isAutoSave,
          aiFieldLogIdMap: aiFieldLogIds,
        });
        setExecRecord(updated);
        savedBaselineRef.current = updated;
        setIsDirty(false);
        clearPendingPostRegenCompare();
        if (!isAutoSave) {
          setToastMessage({
            title: 'Executive Summary Saved',
            message: 'Changes saved and activity logged to audit trail.',
            severity: 'success',
          });
        }
        return updated;
      } catch (err: any) {
        if (!isAutoSave) {
          setToastMessage({
            title: 'Save Validation Error',
            message: err?.message || 'Unable to save Executive Summary.',
            severity: 'error',
          });
        }
        return null;
      } finally {
        if (!isAutoSave) setIsSavingDraft(false);
      }
    },
    [activeTrack, actorUserPayload, aiFieldLogIds, clearPendingPostRegenCompare]
  );

  const handleAcquireEditLockOnFocus = useCallback(async () => {
    const latest = latestRecordRef.current;
    if (!isStudioEditable || !isGuid(latest.id)) return;
    if (isLockedByCurrentUser || lockAcquirePendingRef.current) return;

    lockAcquirePendingRef.current = true;
    try {
      const locked = await acquireExecutiveLock({
        record: latest,
        actorUser: actorUserPayload,
        activeTrack,
      });
      setExecRecord((prev) => ({
        ...prev,
        isLocked: locked.isLocked,
        lockedByUserId: locked.lockedByUserId,
        lockedByName: locked.lockedByName,
        lockedDateTime: locked.lockedDateTime,
        itWorkflowStatusCode: locked.itWorkflowStatusCode,
        itWorkflowStatusLabel: locked.itWorkflowStatusLabel,
        finOpsWorkflowStatusCode: locked.finOpsWorkflowStatusCode,
        finOpsWorkflowStatusLabel: locked.finOpsWorkflowStatusLabel,
      }));
      savedBaselineRef.current = {
        ...savedBaselineRef.current,
        isLocked: locked.isLocked,
        lockedByUserId: locked.lockedByUserId,
        lockedByName: locked.lockedByName,
        lockedDateTime: locked.lockedDateTime,
        itWorkflowStatusCode: locked.itWorkflowStatusCode,
        itWorkflowStatusLabel: locked.itWorkflowStatusLabel,
        finOpsWorkflowStatusCode: locked.finOpsWorkflowStatusCode,
        finOpsWorkflowStatusLabel: locked.finOpsWorkflowStatusLabel,
      };
    } catch (err: any) {
      setToastMessage({
        title: 'Summary Locked',
        message: err?.message || 'Another reviewer currently holds the editing lock.',
        severity: 'warning',
      });
      const cleanEng = extractCleanGuid(latest.engagementId || selectedEngagementId || '');
      if (isGuid(cleanEng)) {
        const refreshed = await fetchExecutiveReportByEngagement(cleanEng, initialEngName).catch(() => null);
        if (refreshed) {
          setExecRecord(refreshed);
          savedBaselineRef.current = refreshed;
          setIsDirty(false);
        }
      }
    } finally {
      lockAcquirePendingRef.current = false;
    }
  }, [isStudioEditable, isLockedByCurrentUser, actorUserPayload, activeTrack, selectedEngagementId, initialEngName]);

  const handleReleaseEditLock = useCallback(
    async (isAutoUnlock = false) => {
      const latest = latestRecordRef.current;
      if (!isGuid(latest.id) || !latest.isLocked) return;
      try {
        if (isAutoUnlock && isDirtyRef.current) {
          await performSaveDraft(true);
        }
        const unlocked = await releaseExecutiveLock({
          record: latestRecordRef.current,
          actorUser: actorUserPayload,
          isAutoUnlock,
        });
        setExecRecord(unlocked);
        savedBaselineRef.current = unlocked;
      } catch (err) {
        console.warn('[ExecutiveStudioView] Lock release notice:', err);
      }
    },
    [actorUserPayload, performSaveDraft]
  );

  // 30-Minute Inactivity Auto-Unlock Watchdog (Q33: 29m idle + 60s countdown)
  const {
    isWarningOpen: isInactivityWarningOpen,
    secondsRemaining: inactivitySecondsRemaining,
    handleKeepWorking: handleKeepWorkingInactivity,
    handleManualUnlock: handleManualUnlockInactivity,
  } = useInactivityLockWatchdog({
    isLockedByCurrentUser,
    issueId: isGuid(execRecord.id) ? execRecord.id : null,
    idleWarningMs: 29 * 60 * 1000,
    countdownDurationSec: 60,
    onAutoUnlock: async () => {
      await handleReleaseEditLock(true);
      setToastMessage({
        title: 'Auto-Unlocked',
        message: 'Executive Summary automatically unlocked after 30 minutes of inactivity.',
        severity: 'info',
      });
    },
  });

  // 5-Minute Periodic Auto-Save when Dirty & Locked/Editable (Q25)
  useEffect(() => {
    if (!isStudioEditable || !isGuid(execRecord.id)) return;
    const interval = setInterval(() => {
      if (isDirtyRef.current) {
        void performSaveDraft(true);
      }
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [isStudioEditable, execRecord.id, performSaveDraft]);

  // Leave-Screen Unsaved Changes Confirmation & Clean Lock Release
  const [pendingLeaveConfirm, setPendingLeaveConfirm] = useState<{ proceed: () => void } | null>(null);
  const [isResolvingLeaveConfirm, setIsResolvingLeaveConfirm] = useState(false);
  const [leaveConfirmError, setLeaveConfirmError] = useState<string | null>(null);

  const isStudioEditableRef = useRef(isStudioEditable);
  const isLockedByCurrentUserRef = useRef(isLockedByCurrentUser);
  const actorUserPayloadRef = useRef(actorUserPayload);
  const activeTrackRef = useRef(activeTrack);
  const aiFieldLogIdsRef = useRef(aiFieldLogIds);
  useEffect(() => {
    isStudioEditableRef.current = isStudioEditable;
    isLockedByCurrentUserRef.current = isLockedByCurrentUser;
    actorUserPayloadRef.current = actorUserPayload;
    activeTrackRef.current = activeTrack;
    aiFieldLogIdsRef.current = aiFieldLogIds;
  }, [isStudioEditable, isLockedByCurrentUser, actorUserPayload, activeTrack, aiFieldLogIds]);

  const releaseExecLockForExit = useCallback(async (recordOverride?: ExecutiveSummaryRecord) => {
    const rec = recordOverride || latestRecordRef.current;
    if (!rec.isLocked || !isGuid(rec.id)) return;
    await releaseExecutiveLock({
      record: rec,
      actorUser: actorUserPayloadRef.current,
    }).catch(() => {});
    isLockedByCurrentUserRef.current = false;
  }, []);

  const handleNavigateOut = useCallback(
    async (targetView: 'queue' | 'audit-studio') => {
      const rec = latestRecordRef.current;
      const lockedByMe = Boolean(rec.isLocked && isLockedByCurrentUserRef.current && isGuid(rec.id));
      if (lockedByMe && isDirtyRef.current && isStudioEditableRef.current) {
        setLeaveConfirmError(null);
        setPendingLeaveConfirm({
          proceed: () => setActiveReportingView(targetView),
        });
        return;
      }
      if (lockedByMe) {
        await releaseExecLockForExit(rec);
      }
      setActiveReportingView(targetView);
    },
    [releaseExecLockForExit, setActiveReportingView]
  );

  // Guard Top Phase Navigation (Pre-Planning, Planning, Fieldwork, Wrap-up)
  useEffect(() => {
    registerBeforePhaseChangeGuard((nextPhase) => {
      const rec = latestRecordRef.current;
      const lockedByMe = Boolean(rec.isLocked && isLockedByCurrentUserRef.current && isGuid(rec.id));
      if (lockedByMe && isDirtyRef.current && isStudioEditableRef.current) {
        setLeaveConfirmError(null);
        setPendingLeaveConfirm({
          proceed: () => {
            registerBeforePhaseChangeGuard(null);
            setCurrentPhase(nextPhase);
          },
        });
        return true;
      }
      if (lockedByMe) {
        void releaseExecLockForExit(rec);
      }
      return false;
    });
    return () => registerBeforePhaseChangeGuard(null);
  }, [registerBeforePhaseChangeGuard, setCurrentPhase, releaseExecLockForExit]);

  const handleConfirmDiscardAndLeave = async () => {
    if (!pendingLeaveConfirm) return;
    setIsResolvingLeaveConfirm(true);
    setLeaveConfirmError(null);
    try {
      const baseline = savedBaselineRef.current;
      isDirtyRef.current = false;
      setIsDirty(false);
      setExecRecord(baseline);
      await releaseExecLockForExit(latestRecordRef.current);
      const next = pendingLeaveConfirm.proceed;
      setPendingLeaveConfirm(null);
      next();
    } finally {
      setIsResolvingLeaveConfirm(false);
    }
  };

  const handleConfirmSaveAndLeave = async () => {
    if (!pendingLeaveConfirm) return;
    setIsResolvingLeaveConfirm(true);
    setLeaveConfirmError(null);
    try {
      const saved = await performSaveDraft(false);
      if (!saved) {
        setLeaveConfirmError('Unable to save changes to Dataverse. Please fix any validation issues or discard changes.');
        return;
      }
      isDirtyRef.current = false;
      await releaseExecLockForExit(saved);
      const next = pendingLeaveConfirm.proceed;
      setPendingLeaveConfirm(null);
      next();
    } catch (err: any) {
      setLeaveConfirmError(err?.message || 'Unable to save changes before leaving.');
    } finally {
      setIsResolvingLeaveConfirm(false);
    }
  };

  // Browser tab close / refresh warning when locked with unsaved edits + lock release on unload/unmount
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const rec = latestRecordRef.current;
      if (isLockedByCurrentUserRef.current && isDirtyRef.current && isStudioEditableRef.current && isGuid(rec.id)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const handlePageHide = () => {
      const rec = latestRecordRef.current;
      if (rec.isLocked && isLockedByCurrentUserRef.current && isGuid(rec.id)) {
        void releaseExecutiveLock({
          record: rec,
          actorUser: actorUserPayloadRef.current,
        }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  // Release whole-report lock if component unmounts or selected engagement changes
  useEffect(() => {
    return () => {
      const rec = latestRecordRef.current;
      if (!isGuid(rec.id)) return;
      if (rec.isLocked && isLockedByCurrentUserRef.current) {
        void releaseExecutiveLock({
          record: rec,
          actorUser: actorUserPayloadRef.current,
        }).catch(() => {});
      }
    };
  }, [selectedEngagementId]);

  const handleConfirmDirectPreFlight = async (
    selectedEligibleIssues: ExecutiveIssueEligibilityItem[]
  ) => {
    if (!directPreFlightState) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const cleanGuid = extractCleanGuid(engId);
    if (!cleanGuid || !cleanGuid.includes('-')) return;

    const mode: 'generate' | 'regenerate' = directPreFlightState.analysis.isFirstGeneration
      ? 'generate'
      : 'regenerate';
    const assignees = Array.isArray((activeEngagement as any)?.assignedUsers)
      ? (activeEngagement as any).assignedUsers
      : [];

    setIsRunningDirectAi(true);
    setDirectPreFlightError(null);
    try {
      const res = await runExecutiveAiGenerationOrRegeneration({
        mode,
        engagementId: cleanGuid,
        engagementName: directPreFlightState.engagementName,
        assignees,
        selectedEligibleIssues,
        existingRecord: directPreFlightState.existingRecord,
        actorUser: {
          userId: currentUser?.userId,
          name: currentUser?.name,
          email: currentUser?.email,
          roleName: userRole,
        },
      });
      setExecRecord(res.record);
      savedBaselineRef.current = res.record;
      fetchedRemoteEngRef.current = { engNorm: cleanGuid.toLowerCase(), record: res.record };
      preFlightCheckedEngRef.current = cleanGuid.toLowerCase();
      setIsDirty(false);
      setAiFieldLogIds(res.fieldLogIdMap);
      setAiRemarks({});
      setPreviousRecordBeforeRegen(res.previousRecordBeforeRegen);
      setRegenEligibleIssuesUsed(selectedEligibleIssues);
      setRegenRemovedCount(directPreFlightState.analysis.removedCount);
      setHasPendingPostRegenCompare(mode === 'regenerate');
      setDirectPreFlightState(null);
      setToastMessage({
        title: mode === 'generate' ? 'Executive Summary Generated' : 'Executive Summary Regenerated',
        message:
          mode === 'generate'
            ? 'Initial Executive Summary created and all engagement reviewers notified.'
            : 'Regenerated Executive Summary applied cleanly and all engagement reviewers notified.',
        severity: 'success',
      });
    } catch (err: any) {
      setDirectPreFlightError(err?.message || 'Unable to execute Executive Summary AI flow.');
    } finally {
      setIsRunningDirectAi(false);
    }
  };

  const handleApplyCompareSelections = async (
    selections: Partial<Record<ExecutiveCompareSectionKey, 'previous' | 'current'>>
  ) => {
    if (!previousRecordBeforeRegen) {
      setIsCompareModalOpen(false);
      return;
    }

    setIsApplyingCompare(true);
    try {
      const updatedDraft: ExecutiveSummaryRecord = { ...execRecord };
      for (const spec of EXEC_COMPARE_SECTION_SPECS) {
        const chosen = selections[spec.key] || 'current';
        const prevVal = previousRecordBeforeRegen[spec.key];
        const currVal = execRecord[spec.key];
        const serialize = (v: any) => (typeof v === 'string' ? v : JSON.stringify(v || []));
        if (serialize(prevVal) === serialize(currVal)) continue;

        if (chosen === 'previous') {
          (updatedDraft as any)[spec.key] = prevVal;
          await logExecutiveAiFieldEdit({
            aiExecutiveFieldLogId: aiFieldLogIds[spec.fieldCode],
            fieldCode: spec.fieldCode,
            editType: 3, // 3: Keep Previous
            fromText: serialize(currVal),
            editedText: serialize(prevVal),
          });
        } else {
          await logExecutiveAiFieldEdit({
            aiExecutiveFieldLogId: aiFieldLogIds[spec.fieldCode],
            fieldCode: spec.fieldCode,
            editType: 4, // 4: Use Current
            fromText: serialize(prevVal),
            editedText: serialize(currVal),
          });
        }
      }

      const anyPrev = Object.values(selections).some((v) => v === 'previous');
      setExecRecord(updatedDraft);
      if (anyPrev) setIsDirty(true);
      setIsCompareModalOpen(false);
      setToastMessage({
        title: 'Compare Selection Applied',
        message: 'Selected versions applied to your active Executive Summary draft.',
        severity: 'success',
      });
    } finally {
      setIsApplyingCompare(false);
    }
  };

  const executeWorkflowTransition = async (params: {
    action: 'submit' | 'sign_off' | 'complete_both' | 'pull' | 'call_back' | 'send_to';
    track: ExecutiveTrack;
    targetTierOverride?: ExecutivePersonaTier;
    remarks?: string;
  }) => {
    const latest = latestRecordRef.current;
    if (!isGuid(latest.id)) {
      throw new Error('A valid Dataverse Executive Summary record GUID is required for workflow transitions.');
    }

    // Flush dirty field changes before changing queue ownership
    let workingRecord = latest;
    if (
      isDirtyRef.current &&
      isStudioEditable &&
      (params.action === 'submit' || params.action === 'sign_off' || params.action === 'send_to')
    ) {
      const saved = await performSaveDraft(true);
      if (!saved) return;
      workingRecord = saved;
    }

    const updated = await transitionExecutiveTrackWorkflow({
      record: workingRecord,
      action: params.action,
      track: params.track,
      assignees: engagementAssignees,
      actorUser: actorUserPayload,
      targetTierOverride: params.targetTierOverride,
      remarks: params.remarks,
    });
    setExecRecord(updated);
    savedBaselineRef.current = updated;
    setIsDirty(false);
    clearPendingPostRegenCompare();

    const actionLabels: Record<typeof params.action, string> = {
      submit: `${params.track} Executive Summary Submitted`,
      sign_off: `${params.track} Executive Summary Signed Off`,
      complete_both: 'Executive Summary Completed (IT & FinOps)',
      pull: `${params.track} Executive Summary Pulled Forward`,
      call_back: `${params.track} Executive Summary Called Back`,
      send_to: `${params.track} Executive Summary Routed`,
    };
    setToastMessage({
      title: actionLabels[params.action],
      message: 'Workflow state updated, logged to audit trail, and notifications dispatched.',
      severity: 'success',
    });
  };

  // Primary Submit Button Handler (Enforces Q23 Manager Gate & Unassigned Upper Confirmation)
  const handlePrimarySubmit = async () => {
    if (activeTrackPerms.currentTrackStage.tier === 'Manager') {
      const check = validateManualFieldsForManagerSubmit(execRecord);
      if (!check.valid) {
        setExpandedSection('scope');
        setToastMessage({
          title: 'Mandatory Scope Fields Required',
          message: `Audit Manager must complete: ${check.missingLabels.join(', ')} before submitting.`,
          severity: 'error',
        });
        return;
      }
    }

    if (activeTrackPerms.submit.willAutoCompleteMissingUpper) {
      setWorkflowModalError(null);
      setWorkflowActionModal({
        action: 'submit_complete_confirm',
        track: activeTrack,
        callerTier: activeTrackPerms.currentTrackStage.tier,
        availableTiers: [],
        defaultTargetTier: null,
      });
      return;
    }

    setIsSubmittingWorkflow(true);
    try {
      await executeWorkflowTransition({ action: 'submit', track: activeTrack });
    } catch (err: any) {
      setToastMessage({
        title: 'Submit Failed',
        message: err?.message || 'Unable to submit Executive Summary.',
        severity: 'error',
      });
    } finally {
      setIsSubmittingWorkflow(false);
    }
  };

  // Dedicated Direct Sign-Off Handler
  const handlePrimarySignOff = async () => {
    setIsSigningOff(true);
    try {
      await executeWorkflowTransition({ action: 'sign_off', track: activeTrack });
    } catch (err: any) {
      setToastMessage({
        title: 'Sign-Off Failed',
        message: err?.message || 'Unable to execute Sign-Off.',
        severity: 'error',
      });
    } finally {
      setIsSigningOff(false);
    }
  };

  // VP-Only Push to TeamMate Permanent Seal (Q21 + PushToTeammate flow)
  const executePushToTeamMate = async (skipFlowForZeroIssues = false) => {
    if (!isGuid(execRecord.id)) return;
    setIsPushingToTeamMate(true);
    try {
      const updated = await pushExecutiveReportToTeamMate({
        record: execRecord,
        assignees: engagementAssignees,
        actorUser: actorUserPayload,
        engagementCode: String((activeEngagement as any)?.jobId || ''),
        issues: activeEngagementIssues,
        skipFlowForZeroIssues,
      });
      setExecRecord(updated);
      savedBaselineRef.current = updated;
      setIsDirty(false);
      clearPendingPostRegenCompare();
      setIsZeroIssuePushConfirmOpen(false);
      if (activeEngagement) {
        (activeEngagement as any).executiveReportSummary = {
          ...(activeEngagement as any).executiveReportSummary,
          id: updated.id,
          isPushedToTeamMate: true,
        };
      }
      setToastMessage({
        title: 'Pushed to TeamMate',
        message: 'Executive Summary and Audit Report are now permanently sealed as Pushed to Teammate.',
        severity: 'success',
      });
    } catch (err: any) {
      const failedRecord: ExecutiveSummaryRecord = {
        ...execRecord,
        teammateStatusCode: 1,
        teammateStatusLabel: 'Failed',
        isPushedToTeamMate: false,
      };
      setExecRecord(failedRecord);
      savedBaselineRef.current = failedRecord;
      setToastMessage({
        title: 'Push to TeamMate Failed',
        message: err?.message || 'Unable to complete Push to TeamMate. You can retry pushing again.',
        severity: 'error',
      });
    } finally {
      setIsPushingToTeamMate(false);
    }
  };

  const handlePrimaryPushToTeamMate = async () => {
    if (!isGuid(execRecord.id)) return;
    if (activeEngagementIssues.length === 0) {
      setIsZeroIssuePushConfirmOpen(true);
      return;
    }
    await executePushToTeamMate(false);
  };

  const handleConfirmWorkflowActionModal = async (payload: {
    targetTier?: ExecutivePersonaTier;
    remarks: string;
  }) => {
    if (!workflowActionModal) return;
    setIsExecutingModalAction(true);
    setWorkflowModalError(null);
    try {
      const mappedAction =
        workflowActionModal.action === 'submit_complete_confirm' ? 'submit' : workflowActionModal.action;
      await executeWorkflowTransition({
        action: mappedAction,
        track: workflowActionModal.track,
        targetTierOverride:
          mappedAction === 'pull' || mappedAction === 'call_back'
            ? workflowActionModal.callerTier || payload.targetTier
            : payload.targetTier,
        remarks: payload.remarks,
      });
      setWorkflowActionModal(null);
    } catch (err: any) {
      setWorkflowModalError(err?.message || 'Unable to execute workflow action.');
    } finally {
      setIsExecutingModalAction(false);
    }
  };

  const execCompleted =
    bothTracksCompleted || Number(execRecord.execStatusCode) === 3;

  const canCommentOnExecutive = !execRecord.isPushedToTeamMate && !isUnassignedAdmin;

  const handleDownloadExecutiveReport = async (format: 'pdf' | 'docx') => {
    const engTitle =
      (activeEngagement as any)?.engagementName ||
      (activeEngagement as any)?.fileName ||
      initialEngName;
    const entityName =
      (activeEngagement as any)?.auditableEntity ||
      (activeEngagement as any)?.plant ||
      execData.auditableEntity ||
      engTitle;

    try {
      const result =
        format === 'pdf'
          ? downloadExecutiveReportPdf({
              execData,
              engagementTitle: engTitle,
              auditableEntityName: entityName,
            })
          : await downloadExecutiveReportDocx({
              execData,
              engagementTitle: engTitle,
              auditableEntityName: entityName,
            });

      if (result.downloaded && isGuid(execRecord.engagementId)) {
        void logExecutiveAuditEvent({
          engagementId: execRecord.engagementId,
          logType: 2,
          logSubType: 6, // 6: Report Download
          fieldReference: 'Executive Summary Export',
          fromData: execRecord.execStatusLabel || 'In Progress',
          toData: format === 'pdf' ? `PDF (${result.fileName})` : `Word (${result.fileName})`,
          actorUser: actorUserPayload,
          remarks: `Downloaded ${format.toUpperCase()} Executive Summary`,
        });
      }

      setToastMessage({
        title: format === 'pdf' ? 'PDF Downloaded' : 'Word Document Downloaded',
        message: `Saved ${result.fileName || 'Executive Summary'} cleanly.`,
        severity: 'success',
      });
    } catch (err: any) {
      setToastMessage({
        title: 'Export Failed',
        message: err?.message || `Unable to export ${format.toUpperCase()} report.`,
        severity: 'error',
      });
    }
  };

  // Field Level & Row Level Comments Trigger Renderer
  const renderFieldCommentTrigger = (fieldKey: string, fieldLabel: string, isRowLevel = false) => {
    const commentsList = comments.filter((c) => c.fieldKey === fieldKey);
    const isOpen = activeCommentField === fieldKey;
    const unresolvedCount = commentsList.filter((c) => !c.isResolved).length;
    const isAllResolved = commentsList.length > 0 && unresolvedCount === 0;
    const latestComment = commentsList.length > 0 ? commentsList[commentsList.length - 1] : null;

    const handleToggleComment = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isOpen) {
        setActiveCommentField(null);
      } else {
        const rect = e.currentTarget.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        setPopoverPlacement(spaceBelow < 330 ? 'up' : 'down');
        setActiveCommentField(fieldKey);
      }
    };

    return (
      <div data-field-comment-container="true" style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
        {commentsList.length > 0 ? (
          <button
            type="button"
            onClick={handleToggleComment}
            aria-label={`Comments on ${fieldLabel}: ${commentsList.length} comment(s), ${unresolvedCount} open`}
            title={`Comments on ${fieldLabel}\n${commentsList.length} comment(s) (${unresolvedCount} open). Click to view thread & reply.`}
            style={{
              padding: isRowLevel ? '2px 6px' : '2px 8px',
              fontSize: isRowLevel ? 'var(--type-caption-size, 9.5px)' : 'var(--type-caption-size, 10px)',
              fontWeight: 700,
              borderRadius: '12px',
              border: isAllResolved
                ? isOpen
                  ? '1.5px solid #16A34A'
                  : '1px solid #BBF7D0'
                : isOpen
                ? '1.5px solid #000099'
                : '1px solid #BFDBFE',
              backgroundColor: isAllResolved
                ? isOpen
                  ? '#DCFCE7'
                  : '#F0FDF4'
                : isOpen
                ? '#DBEAFE'
                : '#EFF6FF',
              color: isAllResolved ? '#166534' : '#000099',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              boxShadow: isAllResolved ? '0 1px 2px rgba(22,163,74,0.08)' : '0 1px 2px rgba(0,0,153,0.08)',
              transition: 'all 0.15s ease',
              maxWidth: isRowLevel ? '70px' : '220px',
            }}
          >
            {isAllResolved ? (
              <>
                <CheckCircle2 style={{ width: '11px', height: '11px', color: '#16A34A' }} />
                <span style={{ fontSize: 'var(--type-caption-size, 9.5px)', fontWeight: 800 }}>
                  ✓ {isRowLevel ? commentsList.length : `Resolved (${commentsList.length})`}
                </span>
              </>
            ) : (
              <>
                <span
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    backgroundColor: '#000099',
                    color: '#ffffff',
                    fontSize: 'var(--type-caption-size, 8px)',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {latestComment?.authorName ? latestComment.authorName.charAt(0).toUpperCase() : 'U'}
                </span>

                {!isRowLevel && (
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: '110px',
                      fontSize: 'var(--type-caption-size, 9.5px)',
                      color: '#1E3A8A',
                    }}
                  >
                    <strong>{latestComment?.authorName ? latestComment.authorName.split(' ')[0] : 'Note'}:</strong> "{latestComment?.content || ''}"
                  </span>
                )}

                <span
                  style={{
                    backgroundColor: unresolvedCount > 0 ? '#000099' : '#16A34A',
                    color: '#ffffff',
                    borderRadius: '8px',
                    padding: '0 4px',
                    fontSize: 'var(--type-caption-size, 9px)',
                    fontWeight: 800,
                    lineHeight: '12px',
                  }}
                >
                  {unresolvedCount}
                </span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleToggleComment}
            aria-label={`Add comment on ${fieldLabel}`}
            title={`Add a comment on ${fieldLabel}`}
            style={{
              padding: isRowLevel ? '2px 5px' : '1px 6px',
              fontSize: 'var(--type-caption-size, 9.5px)',
              fontWeight: 600,
              borderRadius: '10px',
              border: isOpen ? '1px solid #000099' : '1px dashed #CBD5E1',
              backgroundColor: isOpen ? '#EFF6FF' : '#F8FAFC',
              color: isOpen ? '#000099' : '#64748B',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              transition: 'all 0.15s ease',
            }}
          >
            <MessageSquare style={{ width: '9px', height: '9px', color: isOpen ? '#000099' : '#94A3B8' }} />
            <span>{isRowLevel ? '' : '+ Comment'}</span>
          </button>
        )}

        <FieldCommentPopover
          isOpen={isOpen}
          onClose={() => setActiveCommentField(null)}
          engagementId={execData.id}
          fieldKey={fieldKey}
          fieldLabel={fieldLabel}
          comments={commentsList}
          currentUser={currentCommentUser}
          availableUsers={availableUsers}
          placement={popoverPlacement}
          canAddComment={canCommentOnExecutive}
          readOnlyMessage={
            execRecord.isPushedToTeamMate
              ? 'Comments are locked after Push to TeamMate.'
              : 'Administrator Oversight Mode (Read-Only): Use Impersonate User to post comments.'
          }
          onAddComment={(text, taggedUser) => {
            const meta = EXEC_COMMENT_FIELD_META[fieldKey] || {
              code: 5 as ExecutiveCommentFieldCode,
              label: fieldLabel,
              section: 'scope' as const,
            };
            const cleanExecId = extractCleanGuid(execRecord.id);
            const cleanEngId = extractCleanGuid(execRecord.engagementId || selectedEngagementId || '');
            const activeQueueOwners: Array<{ userId?: string; email?: string; name?: string }> = [];
            if (itTrackDisplay.family !== 'Completed' && execRecord.itCurrentOwnerId) {
              const itMatch = engagementAssignees.find(
                (a: any) =>
                  extractCleanGuid(a.systemUserId || a.userId || a.id).toLowerCase() ===
                  execRecord.itCurrentOwnerId?.toLowerCase()
              );
              activeQueueOwners.push({
                userId: execRecord.itCurrentOwnerId,
                email: itMatch?.email,
                name: execRecord.itCurrentOwnerName || itMatch?.displayName || itMatch?.name,
              });
            }
            if (finTrackDisplay.family !== 'Completed' && execRecord.finOpsCurrentOwnerId) {
              const finMatch = engagementAssignees.find(
                (a: any) =>
                  extractCleanGuid(a.systemUserId || a.userId || a.id).toLowerCase() ===
                  execRecord.finOpsCurrentOwnerId?.toLowerCase()
              );
              activeQueueOwners.push({
                userId: execRecord.finOpsCurrentOwnerId,
                email: finMatch?.email,
                name: execRecord.finOpsCurrentOwnerName || finMatch?.displayName || finMatch?.name,
              });
            }

            if (!isGuid(cleanExecId) || !isGuid(cleanEngId)) {
              setToastMessage({
                title: 'Comment Unavailable',
                message: 'Please wait for the Executive Summary record to finish loading from Dataverse.',
                severity: 'warning',
              });
              return;
            }
            void createExecutiveComment({
              executiveReportId: cleanExecId,
              engagementId: cleanEngId,
              engagementName: initialEngName,
              fieldCode: meta.code,
              content: text,
              actorUser: actorUserPayload,
              taggedUser: taggedUser
                ? {
                    userId: taggedUser.userId,
                    email: taggedUser.email,
                    name: taggedUser.name,
                  }
                : null,
              activeQueueOwners,
            })
              .then((savedComment) => {
                setComments((prev) => [mapExecCommentToIssueComment(savedComment), ...prev]);
                setToastMessage({
                  title: 'Comment Posted',
                  message: `Saved comment on ${fieldLabel} and notified reviewers.`,
                  severity: 'success',
                });
              })
              .catch((err: any) => {
                setToastMessage({
                  title: 'Comment Failed',
                  message: err?.message || 'Unable to save comment to Dataverse.',
                  severity: 'error',
                });
              });
          }}
          onResolveComment={(commentId) => {
            const cleanCmtId = extractCleanGuid(commentId);
            if (!isGuid(cleanCmtId)) {
              setToastMessage({
                title: 'Resolve Failed',
                message: 'Valid Dataverse comment GUID is required.',
                severity: 'error',
              });
              return;
            }
            void resolveExecutiveComment(cleanCmtId, actorUserPayload)
              .then(() => {
                setComments((prev) =>
                  prev.map((c) =>
                    c.commentId === commentId
                      ? {
                          ...c,
                          isResolved: true,
                          resolvedById: currentCommentUser.userId,
                          resolvedByName: currentCommentUser.name,
                          resolvedAt: new Date().toISOString(),
                        }
                      : c
                  )
                );
                setToastMessage({ title: 'Comment Resolved', message: 'Marked comment as done.', severity: 'success' });
              })
              .catch((err: any) => {
                setToastMessage({
                  title: 'Resolve Failed',
                  message: err?.message || 'Unable to resolve comment in Dataverse.',
                  severity: 'error',
                });
              });
          }}
        />
      </div>
    );
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - var(--header-total-height, 71px))',
        backgroundColor: '#ffffff',
        overflow: 'hidden',
      }}
    >
      {/* Studio Header Toolbar */}
      <PageHeader
        onBack={() => void handleNavigateOut('queue')}
        backTitle="Back to Reporting Queue"
        title={`Executive Summary — ${(activeEngagement as any)?.fileName || (activeEngagement as any)?.engagement || execData.fileName}`}
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {isUnassignedAdmin && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 12px',
                  borderRadius: '6px',
                  backgroundColor: '#FEF3C7',
                  border: '1px solid #FCD34D',
                  color: '#92400E',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
                title="Administrator Oversight Mode (Read-Only): You are viewing this engagement across the portfolio. To advance review tiers or edit, use Impersonate User to act on behalf of an assigned auditor."
              >
                <Eye size={14} color="#B45309" />
                <span>Administrator Oversight (Read-Only)</span>
              </div>
            )}

            {hasPendingPostRegenCompare && previousRecordBeforeRegen && (
              <SharedTooltip title="Compare Regenerated vs. Previous Version" placement="bottom">
                <button
                  type="button"
                  onClick={() => setIsCompareModalOpen(true)}
                  aria-label="Compare Regenerated vs. Previous Version"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px',
                    height: '30px',
                    padding: '0 10px',
                    borderRadius: '6px',
                    backgroundColor: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    color: '#000099',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <GitCompareArrows size={14} color="#000099" />
                  <span>Compare</span>
                </button>
              </SharedTooltip>
            )}

            {/* Primary Save Button */}
            {!execRecord.isPushedToTeamMate &&
              isEngagementHydrated &&
              isGuid(execRecord.id) &&
              activeTrackPerms.hasRoleOnTrack &&
              !isUnassignedAdmin && (
                <SharedTooltip
                  title={
                    !activeTrackPerms.canSave
                      ? activeTrackPerms.lockedByOtherMessage ||
                        `Read-only (${activeTrack} track is currently in ${activeTrackPerms.currentTrackStage.label})`
                      : isDirty
                        ? 'Save draft changes to Dataverse'
                        : 'Save Executive Summary draft'
                  }
                  placement="bottom"
                >
                  <span>
                    <SharedButton
                      variant="outline"
                      size="small"
                      disabled={isSavingDraft || !activeTrackPerms.canSave}
                      startIcon={
                        isSavingDraft ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Save size={13} />
                        )
                      }
                      onClick={() => void performSaveDraft(false)}
                    >
                      {isSavingDraft ? 'Saving...' : isDirty ? 'Save*' : 'Save'}
                    </SharedButton>
                  </span>
                </SharedTooltip>
              )}

            {/* Primary Submit Button (Dynamic Next Assigned Tier + Manager a-d Gate) */}
            {activeTrackPerms.submit.visible && (
              <SharedTooltip
                title={activeTrackPerms.submit.disabledTooltip || activeTrackPerms.submit.label}
                placement="bottom"
              >
                <span>
                  <SharedButton
                    variant="primary"
                    size="small"
                    disabled={!activeTrackPerms.submit.enabled || isSubmittingWorkflow}
                    startIcon={
                      isSubmittingWorkflow ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )
                    }
                    onClick={() => void handlePrimarySubmit()}
                  >
                    {isSubmittingWorkflow ? 'Submitting...' : activeTrackPerms.submit.label}
                  </SharedButton>
                </span>
              </SharedTooltip>
            )}

            {/* Primary Sign Off Button (Director with 0 Crit or missing VP; VP anytime active) */}
            {activeTrackPerms.signOff.visible && (
              <SharedTooltip
                title={activeTrackPerms.signOff.disabledTooltip || `Sign Off ${activeTrack} Track`}
                placement="bottom"
              >
                <span>
                  <SharedButton
                    variant="primary"
                    size="small"
                    disabled={!activeTrackPerms.signOff.enabled || isSigningOff}
                    startIcon={
                      isSigningOff ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={13} />
                      )
                    }
                    onClick={() => void handlePrimarySignOff()}
                  >
                    {isSigningOff ? 'Signing Off...' : 'Sign Off'}
                  </SharedButton>
                </span>
              </SharedTooltip>
            )}

            {/* VP-Only Permanent Push to TeamMate Action */}
            {activeTrackPerms.pushToTeamMate.visible && (
              <SharedTooltip
                title={
                  activeTrackPerms.pushToTeamMate.disabledTooltip ||
                  (execRecord.teammateStatusCode === 1
                    ? 'Previous Push to TeamMate attempt failed. Click to retry.'
                    : 'Finalize and seal report to TeamMate')
                }
                placement="bottom"
              >
                <span>
                  <SharedButton
                    variant={execRecord.isPushedToTeamMate ? 'outline' : 'primary'}
                    size="small"
                    disabled={!activeTrackPerms.pushToTeamMate.enabled || isPushingToTeamMate}
                    startIcon={
                      isPushingToTeamMate ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Send size={13} />
                      )
                    }
                    onClick={() => void handlePrimaryPushToTeamMate()}
                  >
                    {execRecord.isPushedToTeamMate
                      ? 'Pushed to Teammate'
                      : isPushingToTeamMate
                        ? 'Pushing...'
                        : execRecord.teammateStatusCode === 1
                          ? 'Retry Push to TeamMate'
                          : 'Push to TeamMate'}
                  </SharedButton>
                </span>
              </SharedTooltip>
            )}

            <SharedSelectButton
              label="Report Actions"
              size="small"
              menuWidth={250}
              title="Executive Report Actions"
              items={[
                ...(activeTrackPerms.pullSummary.visible
                  ? [
                      {
                        key: 'pull-summary',
                        label: 'Pull Summary',
                        disabled: !activeTrackPerms.pullSummary.enabled,
                        title:
                          activeTrackPerms.pullSummary.disabledTooltip ||
                          `Pull ${activeTrack} summary forward into your queue`,
                        icon: (
                          <ArrowDownLeft
                            style={{
                              width: '14px',
                              height: '14px',
                              color: activeTrackPerms.pullSummary.enabled ? '#000099' : '#94A3B8',
                            }}
                          />
                        ),
                        onClick: () => {
                          setWorkflowModalError(null);
                          setWorkflowActionModal({
                            action: 'pull',
                            track: activeTrack,
                            callerTier: activeTrackPerms.callerHighestTier,
                            availableTiers: activeTrackPerms.pullSummary.availableLowerTiers,
                            defaultTargetTier: activeTrackPerms.pullSummary.activeLowerTier,
                          });
                        },
                      },
                    ]
                  : []),
                ...(activeTrackPerms.callBack.visible
                  ? [
                      {
                        key: 'callback-summary',
                        label: 'Callback',
                        disabled: !activeTrackPerms.callBack.enabled,
                        title:
                          activeTrackPerms.callBack.disabledTooltip ||
                          `Call back ${activeTrack} summary for re-evaluation`,
                        icon: (
                          <ArrowUpRight
                            style={{
                              width: '14px',
                              height: '14px',
                              color: activeTrackPerms.callBack.enabled ? '#B45309' : '#94A3B8',
                            }}
                          />
                        ),
                        onClick: () => {
                          setWorkflowModalError(null);
                          setWorkflowActionModal({
                            action: 'call_back',
                            track: activeTrack,
                            callerTier: activeTrackPerms.callerHighestTier,
                            availableTiers: [],
                            defaultTargetTier: null,
                          });
                        },
                      },
                    ]
                  : []),
                ...(activeTrackPerms.sendTo.visible
                  ? [
                      {
                        key: 'send-to-summary',
                        label: 'Send To',
                        disabled: !activeTrackPerms.sendTo.enabled,
                        title:
                          activeTrackPerms.sendTo.disabledTooltip ||
                          `Route ${activeTrack} summary within ${activeTrack} function`,
                        icon: (
                          <Send
                            style={{
                              width: '14px',
                              height: '14px',
                              color: activeTrackPerms.sendTo.enabled ? '#000099' : '#94A3B8',
                            }}
                          />
                        ),
                        onClick: () => {
                          setWorkflowModalError(null);
                          setWorkflowActionModal({
                            action: 'send_to',
                            track: activeTrack,
                            callerTier: activeTrackPerms.callerHighestTier,
                            availableTiers: activeTrackPerms.sendTo.eligibleTargets,
                            defaultTargetTier: activeTrackPerms.sendTo.eligibleTargets[0] || null,
                          });
                        },
                      },
                    ]
                  : []),
                ...(activeTrackPerms.completeBoth.visible
                  ? [
                      {
                        key: 'complete-both-functions',
                        label: 'Mark Completed for Both Functions',
                        disabled: !activeTrackPerms.completeBoth.enabled,
                        title:
                          activeTrackPerms.completeBoth.disabledTooltip ||
                          'Complete Executive Summary for both IT and FinOps functions',
                        icon: (
                          <CheckCircle2
                            style={{
                              width: '14px',
                              height: '14px',
                              color: activeTrackPerms.completeBoth.enabled ? '#15803D' : '#94A3B8',
                            }}
                          />
                        ),
                        onClick: () => {
                          setWorkflowModalError(null);
                          setWorkflowActionModal({
                            action: 'complete_both',
                            track: activeTrack,
                            callerTier: activeTrackPerms.callerHighestTier,
                            availableTiers: [],
                            defaultTargetTier: null,
                          });
                        },
                        dividerAfter: true,
                      },
                    ]
                  : []),
                {
                  key: 'download-pdf',
                  label: 'Download PDF',
                  icon: <Download style={{ width: '14px', height: '14px', color: '#eb1700' }} />,
                  onClick: () => void handleDownloadExecutiveReport('pdf'),
                },
                ...(execCompleted
                  ? [
                      {
                        key: 'download-docx',
                        label: 'Download Word (.docx)',
                        icon: <Download style={{ width: '14px', height: '14px', color: '#000099' }} />,
                        onClick: () => void handleDownloadExecutiveReport('docx'),
                      },
                    ]
                  : []),
                {
                  key: 'audit-report',
                  label: 'Audit Report',
                  icon: <FileText style={{ width: '14px', height: '14px', color: '#000099' }} />,
                  onClick: () => void handleNavigateOut('audit-studio'),
                },
                {
                  key: 'workflow-stages',
                  label: 'Workflow',
                  icon: <GitBranch style={{ width: '14px', height: '14px', color: '#000099' }} />,
                  onClick: () => setIsWorkflowModalOpen(true),
                },
                {
                  key: 'track-changes',
                  label: 'Track Changes',
                  icon: <History style={{ width: '14px', height: '14px', color: '#eb1700' }} />,
                  onClick: () => setIsLogsModalOpen(true),
                },
              ]}
            />
          </div>
        }
      />

      {/* Concurrent Dual-Track Workflow & Whole-Report Lock Status Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '8px 24px',
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {isLoadingExecRecord && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 10px',
                borderRadius: '9999px',
                fontSize: '11.5px',
                fontWeight: 700,
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                color: '#000099',
              }}
            >
              <Loader2 size={12} className="animate-spin" />
              Loading Executive Summary...
            </span>
          )}
          {bothTracksCompleted ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 10px',
                borderRadius: '9999px',
                fontSize: '11.5px',
                fontWeight: 700,
                backgroundColor: '#DCFCE7',
                border: '1px solid #86EFAC',
                color: '#166534',
              }}
            >
              <CheckCircle2 size={13} />
              Completed (IT &amp; FinOps)
            </span>
          ) : (
            <>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '3px 10px',
                  borderRadius: '9999px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  backgroundColor:
                    itTrackDisplay.family === 'Completed'
                      ? '#DCFCE7'
                      : itTrackDisplay.family === 'In Progress' || itTrackDisplay.family === 'Re-evaluation'
                        ? '#FEF3C7'
                        : '#EFF6FF',
                  border: `1px solid ${
                    itTrackDisplay.family === 'Completed'
                      ? '#86EFAC'
                      : itTrackDisplay.family === 'In Progress' || itTrackDisplay.family === 'Re-evaluation'
                        ? '#FDE68A'
                        : '#BFDBFE'
                  }`,
                  color:
                    itTrackDisplay.family === 'Completed'
                      ? '#166534'
                      : itTrackDisplay.family === 'In Progress' || itTrackDisplay.family === 'Re-evaluation'
                        ? '#92400E'
                        : '#1E40AF',
                }}
              >
                <span>IT Track: {itTrackDisplay.label}</span>
                {execRecord.itCurrentOwnerName && itTrackDisplay.family !== 'Completed' && (
                  <span style={{ fontWeight: 500, opacity: 0.85 }}>
                    ({execRecord.itCurrentOwnerName})
                  </span>
                )}
              </span>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '3px 10px',
                  borderRadius: '9999px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  backgroundColor:
                    finTrackDisplay.family === 'Completed'
                      ? '#DCFCE7'
                      : finTrackDisplay.family === 'In Progress' || finTrackDisplay.family === 'Re-evaluation'
                        ? '#FEF3C7'
                        : '#ECFDF5',
                  border: `1px solid ${
                    finTrackDisplay.family === 'Completed'
                      ? '#86EFAC'
                      : finTrackDisplay.family === 'In Progress' || finTrackDisplay.family === 'Re-evaluation'
                        ? '#FDE68A'
                        : '#A7F3D0'
                  }`,
                  color:
                    finTrackDisplay.family === 'Completed'
                      ? '#166534'
                      : finTrackDisplay.family === 'In Progress' || finTrackDisplay.family === 'Re-evaluation'
                        ? '#92400E'
                        : '#065F46',
                }}
              >
                <span>FinOps Track: {finTrackDisplay.label}</span>
                {execRecord.finOpsCurrentOwnerName && finTrackDisplay.family !== 'Completed' && (
                  <span style={{ fontWeight: 500, opacity: 0.85 }}>
                    ({execRecord.finOpsCurrentOwnerName})
                  </span>
                )}
              </span>
            </>
          )}

          {execRecord.isPushedToTeamMate && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 10px',
                borderRadius: '9999px',
                fontSize: '11.5px',
                fontWeight: 700,
                backgroundColor: '#F3E8FF',
                border: '1px solid #D8B4FE',
                color: '#6B21A8',
              }}
            >
              Pushed to Teammate
            </span>
          )}

          {hasItRole && hasFinOpsRole && !bothTracksCompleted && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: '6px' }}>
              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Acting Track:</span>
              {(['IT', 'FinOps'] as ExecutiveTrack[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedUserTrack(t)}
                  style={{
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    backgroundColor: activeTrack === t ? '#000099' : '#FFFFFF',
                    color: activeTrack === t ? '#FFFFFF' : '#334155',
                    border: '1px solid #CBD5E1',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Whole-Report Lock Status Pill */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {execRecord.isLocked && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 10px',
                borderRadius: '9999px',
                fontSize: '11.5px',
                fontWeight: 600,
                backgroundColor: activeTrackPerms.isLockedByOther ? '#FEF2F2' : '#EFF6FF',
                border: `1px solid ${activeTrackPerms.isLockedByOther ? '#FECACA' : '#BFDBFE'}`,
                color: activeTrackPerms.isLockedByOther ? '#991B1B' : '#1E40AF',
              }}
            >
              <Lock size={12} />
              <span>
                {activeTrackPerms.isLockedByOther
                  ? `Locked for editing by ${execRecord.lockedByName || 'another user'} (Read-Only)`
                  : 'Editing Lock Held by You (Auto-saves every 5m & unlocks at 30m idle)'}
              </span>
              {isLockedByCurrentUser && (
                <button
                  type="button"
                  onClick={() => void handleReleaseEditLock(false)}
                  title="Release Editing Lock"
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #93C5FD',
                    borderRadius: '4px',
                    padding: '1px 6px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    color: '#1E40AF',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                >
                  <Unlock size={10} />
                  Unlock
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Studio Body: Left Form Panel | Resizable Splitter | Right Live HTML PDF Preview */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          overflow: 'hidden',
          position: 'relative',
          userSelect: isDraggingSplitter ? 'none' : 'auto',
          backgroundColor: '#F4F6F8',
        }}
      >
        {/* ========================================================================= */}
        {/* LEFT COLUMN: EDITABLE ACCORDION SECTIONS                                  */}
        {/* ========================================================================= */}
        {isLeftCollapsed ? (
          <div
            style={{
              width: '36px',
              minWidth: '36px',
              backgroundColor: '#F4F6F8',
              borderRight: 'none',
              boxShadow: '3px 0 10px rgba(0, 0, 0, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              paddingTop: '10px',
              gap: '16px',
              userSelect: 'none',
              flexShrink: 0,
              height: '100%',
            }}
          >
            <button
              onClick={() => setIsLeftCollapsed(false)}
              aria-label="Expand Executive Form Editor"
              title="Expand Executive Form Editor"
              style={{
                background: 'none',
                border: 'none',
                padding: '4px',
                color: '#64748B',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000099')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
            >
              <PanelLeftOpen style={{ width: '16px', height: '16px' }} />
            </button>
            <div
              style={{
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
                fontSize: 'var(--type-table-header-size, 11px)',
                fontWeight: 800,
                color: '#475569',
                letterSpacing: '1px',
                whiteSpace: 'nowrap',
              }}
            >
              EXECUTIVE FORM
            </div>
          </div>
        ) : (
          <div
            className="slim-light-scrollbar"
            style={{
              width: isRightCollapsed ? '100%' : `${leftWidth}%`,
              minWidth: '320px',
              maxWidth: isRightCollapsed ? '100%' : '85%',
              height: '100%',
              borderRight: 'none',
              backgroundColor: '#F4F6F8',
              boxShadow: '3px 0 10px rgba(0, 0, 0, 0.08)',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              zIndex: 10,
              position: 'relative',
              flexShrink: 0,
              transition: isDraggingSplitter ? 'none' : 'width 0.2s ease',
              scrollbarWidth: 'thin',
              scrollbarColor: '#CBD5E1 transparent',
            }}
          >
            <div style={{ padding: '18px 28px 24px 28px', display: 'flex', flexDirection: 'column', gap: '14px', flex: 1 }}>
              {/* SECTION 1 ACCORDION: Scope Summary & Process Matrix (Page 1) */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  overflow: expandedSection === 'scope' ? 'visible' : 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setExpandedSection(expandedSection === 'scope' ? null : 'scope')}
                  aria-expanded={expandedSection === 'scope'}
                  aria-controls="scope-section-content"
                  style={{
                    border: 'none',
                    borderBottom: 'none',
                    background: expandedSection === 'scope' ? '#EFF6FF' : '#ffffff',
                    color: '#0F172A',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: 'var(--type-section-title-size, 13px)',
                    fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    width: '100%',
                    textAlign: 'left',
                    borderTopLeftRadius: '8px',
                    borderTopRightRadius: '8px',
                    borderBottomLeftRadius: expandedSection === 'scope' ? '0' : '8px',
                    borderBottomRightRadius: expandedSection === 'scope' ? '0' : '8px',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = expandedSection === 'scope' ? '#E0EEFF' : '#F8FAFC';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = expandedSection === 'scope' ? '#EFF6FF' : '#ffffff';
                  }}
                >
                  <span
                    className="type-section-title"
                    style={{
                      fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                      fontSize: 'var(--type-section-title-size, 13px)',
                      fontWeight: 'var(--type-section-title-weight, 700)' as any,
                      color: 'var(--type-section-title-color, #0F172A)'
                    }}
                  >
                    Scope Summary &amp; Process Matrix
                  </span>
                  {expandedSection === 'scope' ? <Minus size={16} color="#0F172A" /> : <Plus size={16} color="#0F172A" />}
                </button>

                {expandedSection === 'scope' && (
                  <div id="scope-section-content" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {/* a. Assessment Period */}
                    <div id="field-Assessment Period">
                      <SharedAiTextInput
                        label="Assessment Period"
                        value={execRecord.assessmentPeriod}
                        onChange={(val) => updateExecRecordField('assessmentPeriod', 'Assessment Period', val)}
                        placeholder=""
                        maxLength={100}
                        readOnly={!isStudioEditable}
                        onFocus={() => void handleAcquireEditLockOnFocus()}
                        aiOptions={aiFormattingOptions}
                        onAiRewrite={(action, text, option) =>
                          handleAiFormatExecField(
                            'Assessment Period',
                            action,
                            text || execRecord.assessmentPeriod,
                            option
                          )
                        }
                        extraHeaderActions={renderFieldCommentTrigger('scope_assessmentPeriod', 'Assessment Period')}
                      />
                    </div>

                    {/* b. Entity Sector & c. Entity Location */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                      <div id="field-Entity Sector">
                        <SharedAiTextInput
                          label="Entity Sector"
                          value={execRecord.entitySector}
                          onChange={(val) => updateExecRecordField('entitySector', 'Entity Sector', val)}
                          placeholder=""
                          maxLength={100}
                          readOnly={!isStudioEditable}
                          onFocus={() => void handleAcquireEditLockOnFocus()}
                          aiOptions={aiFormattingOptions}
                          onAiRewrite={(action, text, option) =>
                            handleAiFormatExecField(
                              'Entity Sector',
                              action,
                              text || execRecord.entitySector,
                              option
                            )
                          }
                          extraHeaderActions={renderFieldCommentTrigger('scope_entitySector', 'Entity Sector')}
                        />
                      </div>

                      <div id="field-Entity Location">
                        <SharedAiTextInput
                          label="Entity Location"
                          value={execRecord.entityLocation}
                          onChange={(val) => updateExecRecordField('entityLocation', 'Entity Location', val)}
                          placeholder=""
                          maxLength={100}
                          readOnly={!isStudioEditable}
                          onFocus={() => void handleAcquireEditLockOnFocus()}
                          aiOptions={aiFormattingOptions}
                          onAiRewrite={(action, text, option) =>
                            handleAiFormatExecField(
                              'Entity Location',
                              action,
                              text || execRecord.entityLocation,
                              option
                            )
                          }
                          extraHeaderActions={renderFieldCommentTrigger('scope_entityLocation', 'Entity Location')}
                        />
                      </div>
                    </div>

                    {/* d. Metric */}
                    <div id="field-Metric">
                      <SharedAiTextInput
                        label="Metric"
                        value={execRecord.metric}
                        onChange={(val) => updateExecRecordField('metric', 'Metric', val)}
                        placeholder=""
                        maxLength={100}
                        readOnly={!isStudioEditable}
                        onFocus={() => void handleAcquireEditLockOnFocus()}
                        aiOptions={aiFormattingOptions}
                        onAiRewrite={(action, text, option) =>
                          handleAiFormatExecField('Metric', action, text || execRecord.metric, option)
                        }
                        extraHeaderActions={renderFieldCommentTrigger('scope_metric', 'Metric')}
                      />
                    </div>

                    {/* e. Objective (AI Rich Text + Feedback) */}
                    <div id="field-Objective">
                      <SharedAiRichTextInput
                        label="Objective"
                        value={execRecord.objective}
                        onChange={(val) => updateExecRecordField('objective', 'Objective', val)}
                        placeholder=""
                        rows={3}
                        readOnly={!isStudioEditable}
                        onFocus={() => void handleAcquireEditLockOnFocus()}
                        aiOptions={aiFormattingOptions}
                        onAiRewrite={(action, selected, option) =>
                          handleAiFormatExecField(
                            'Objective',
                            action,
                            selected || execRecord.objective,
                            option
                          )
                        }
                        showFeedback
                        remark={aiRemarks[822500005] || ''}
                        onRemarkChange={(remark) =>
                          handleSaveAiFeedback(822500005, 'Objective', remark)
                        }
                        extraHeaderActions={renderFieldCommentTrigger('scope_objective', 'Objective')}
                      />
                    </div>

                    {/* f. Process Breakdown Matrix (Editable Process Area text, AI counts, whole-matrix Comment + Feedback, no AI formatting) */}
                    <div id="field-Process Area">
                      <ExecutiveProcessMatrixEditor
                        rows={execRecord.processBreakdown}
                        onChange={(nextRows) =>
                          updateExecRecordField('processBreakdown', 'Process Breakdown Matrix', nextRows)
                        }
                        readOnly={!isStudioEditable}
                        onFocusField={() => void handleAcquireEditLockOnFocus()}
                        headerCommentTrigger={renderFieldCommentTrigger('processMatrix', 'Process Breakdown Matrix')}
                        remark={aiRemarks[822500003] || ''}
                        onRemarkChange={(remark) =>
                          handleSaveAiFeedback(822500003, 'Process Breakdown Matrix', remark)
                        }
                      />
                    </div>

                    {/* g. Background (AI Rich Text + Feedback) */}
                    <div id="field-Background">
                      <SharedAiRichTextInput
                        label="Background"
                        value={execRecord.background}
                        onChange={(val) => updateExecRecordField('background', 'Background', val)}
                        placeholder=""
                        rows={4}
                        readOnly={!isStudioEditable}
                        onFocus={() => void handleAcquireEditLockOnFocus()}
                        aiOptions={aiFormattingOptions}
                        onAiRewrite={(action, selected, option) =>
                          handleAiFormatExecField(
                            'Background',
                            action,
                            selected || execRecord.background,
                            option
                          )
                        }
                        showFeedback
                        remark={aiRemarks[822500006] || ''}
                        onRemarkChange={(remark) =>
                          handleSaveAiFeedback(822500006, 'Background', remark)
                        }
                        extraHeaderActions={renderFieldCommentTrigger('scope_background', 'Background')}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 2 ACCORDION: l. Audit Insights (Single Rich Text + Feedback + Comment) */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  overflow: expandedSection === 'insights' ? 'visible' : 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setExpandedSection(expandedSection === 'insights' ? null : 'insights')}
                  aria-expanded={expandedSection === 'insights'}
                  aria-controls="insights-section-content"
                  style={{
                    border: 'none',
                    borderBottom: 'none',
                    background: expandedSection === 'insights' ? '#EFF6FF' : '#ffffff',
                    color: '#0F172A',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: 'var(--type-section-title-size, 13px)',
                    fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    width: '100%',
                    textAlign: 'left',
                    borderTopLeftRadius: '8px',
                    borderTopRightRadius: '8px',
                    borderBottomLeftRadius: expandedSection === 'insights' ? '0' : '8px',
                    borderBottomRightRadius: expandedSection === 'insights' ? '0' : '8px',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = expandedSection === 'insights' ? '#E0EEFF' : '#F8FAFC';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = expandedSection === 'insights' ? '#EFF6FF' : '#ffffff';
                  }}
                >
                  <span
                    className="type-section-title"
                    style={{
                      fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                      fontSize: 'var(--type-section-title-size, 13px)',
                      fontWeight: 'var(--type-section-title-weight, 700)' as any,
                      color: 'var(--type-section-title-color, #0F172A)',
                    }}
                  >
                    Audit Insights
                  </span>
                  {expandedSection === 'insights' ? <Minus size={16} color="#0F172A" /> : <Plus size={16} color="#0F172A" />}
                </button>

                {expandedSection === 'insights' && (
                  <div id="insights-section-content" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div id="field-Audit Insights">
                      <SharedAiRichTextInput
                        label="Audit Insights"
                        value={execRecord.auditInsights}
                        onChange={(val) => updateExecRecordField('auditInsights', 'Audit Insights', val)}
                        placeholder=""
                        rows={6}
                        readOnly={!isStudioEditable}
                        onFocus={() => void handleAcquireEditLockOnFocus()}
                        aiOptions={aiFormattingOptions}
                        onAiRewrite={(action, selected, option) =>
                          handleAiFormatExecField(
                            'Audit Insights',
                            action,
                            selected || execRecord.auditInsights,
                            option
                          )
                        }
                        showFeedback
                        remark={aiRemarks[822500007] || ''}
                        onRemarkChange={(remark) =>
                          handleSaveAiFeedback(822500007, 'Audit Insights', remark)
                        }
                        extraHeaderActions={renderFieldCommentTrigger('insights_narrative', 'Audit Insights')}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 3 ACCORDION: h-k Critical & Major Issues (4 Function-Bucket Cards; hidden when 0 bundles exist) */}
              {hasAnyIssueBundles && (
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                    overflow: expandedSection === 'issues' ? 'visible' : 'hidden',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSection(expandedSection === 'issues' ? null : 'issues')}
                    aria-expanded={expandedSection === 'issues'}
                    aria-controls="issues-section-content"
                    style={{
                      border: 'none',
                      borderBottom: 'none',
                      background: expandedSection === 'issues' ? '#EFF6FF' : '#ffffff',
                      color: '#0F172A',
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: 'var(--type-section-title-size, 13px)',
                      fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      width: '100%',
                      textAlign: 'left',
                      borderTopLeftRadius: '8px',
                      borderTopRightRadius: '8px',
                      borderBottomLeftRadius: expandedSection === 'issues' ? '0' : '8px',
                      borderBottomRightRadius: expandedSection === 'issues' ? '0' : '8px',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = expandedSection === 'issues' ? '#E0EEFF' : '#F8FAFC';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = expandedSection === 'issues' ? '#EFF6FF' : '#ffffff';
                    }}
                  >
                    <span
                      className="type-section-title"
                      style={{
                        fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                        fontSize: 'var(--type-section-title-size, 13px)',
                        fontWeight: 'var(--type-section-title-weight, 700)' as any,
                        color: 'var(--type-section-title-color, #0F172A)',
                      }}
                    >
                      Critical Issues / Major Issues
                    </span>
                    {expandedSection === 'issues' ? <Minus size={16} color="#0F172A" /> : <Plus size={16} color="#0F172A" />}
                  </button>

                  {expandedSection === 'issues' && (
                    <div id="issues-section-content" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {/* h. Critical Issues - IT */}
                      <div id="field-IT Issue Critical">
                        <ExecutiveIssueBundleSection
                          sectionTitle="Critical Issues — IT"
                          severityTone="critical"
                          items={execRecord.criticalIssuesIT}
                          onChange={(nextItems) =>
                            updateExecRecordField('criticalIssuesIT', 'Critical Issues - IT', nextItems)
                          }
                          aiOptions={aiFormattingOptions}
                          onAiFormatField={(_boxKind, action, text, option) =>
                            handleAiFormatExecField('Critical Issues - IT', action, text, option)
                          }
                          remark={aiRemarks[822500009] || ''}
                          onRemarkChange={(remark) =>
                            handleSaveAiFeedback(822500009, 'Critical Issues - IT', remark)
                          }
                          headerCommentTrigger={renderFieldCommentTrigger('issues_it_critical', 'Critical Issues - IT')}
                          onFocusField={() => void handleAcquireEditLockOnFocus()}
                          readOnly={!isStudioEditable}
                        />
                      </div>

                      {/* i. Major Issues - IT */}
                      <div id="field-IT Issue Major">
                        <ExecutiveIssueBundleSection
                          sectionTitle="Major Issues — IT"
                          severityTone="major"
                          items={execRecord.majorIssuesIT}
                          onChange={(nextItems) =>
                            updateExecRecordField('majorIssuesIT', 'Major Issues - IT', nextItems)
                          }
                          aiOptions={aiFormattingOptions}
                          onAiFormatField={(_boxKind, action, text, option) =>
                            handleAiFormatExecField('Major Issues - IT', action, text, option)
                          }
                          remark={aiRemarks[822500008] || ''}
                          onRemarkChange={(remark) =>
                            handleSaveAiFeedback(822500008, 'Major Issues - IT', remark)
                          }
                          headerCommentTrigger={renderFieldCommentTrigger('issues_it_major', 'Major Issues - IT')}
                          onFocusField={() => void handleAcquireEditLockOnFocus()}
                          readOnly={!isStudioEditable}
                        />
                      </div>

                      {/* j. Critical Issues - FinOps */}
                      <div id="field-Fin Issue Critical">
                        <ExecutiveIssueBundleSection
                          sectionTitle="Critical Issues — FinOps"
                          severityTone="critical"
                          items={execRecord.criticalIssuesFinOps}
                          onChange={(nextItems) =>
                            updateExecRecordField('criticalIssuesFinOps', 'Critical Issues - FinOps', nextItems)
                          }
                          aiOptions={aiFormattingOptions}
                          onAiFormatField={(_boxKind, action, text, option) =>
                            handleAiFormatExecField('Critical Issues - FinOps', action, text, option)
                          }
                          remark={aiRemarks[822500011] || ''}
                          onRemarkChange={(remark) =>
                            handleSaveAiFeedback(822500011, 'Critical Issues - FinOps', remark)
                          }
                          headerCommentTrigger={renderFieldCommentTrigger('issues_finops_critical', 'Critical Issues - FinOps')}
                          onFocusField={() => void handleAcquireEditLockOnFocus()}
                          readOnly={!isStudioEditable}
                        />
                      </div>

                      {/* k. Major Issues - FinOps */}
                      <div id="field-Fin Issue Major">
                        <ExecutiveIssueBundleSection
                          sectionTitle="Major Issues — FinOps"
                          severityTone="major"
                          items={execRecord.majorIssuesFinOps}
                          onChange={(nextItems) =>
                            updateExecRecordField('majorIssuesFinOps', 'Major Issues - FinOps', nextItems)
                          }
                          aiOptions={aiFormattingOptions}
                          onAiFormatField={(_boxKind, action, text, option) =>
                            handleAiFormatExecField('Major Issues - FinOps', action, text, option)
                          }
                          remark={aiRemarks[822500010] || ''}
                          onRemarkChange={(remark) =>
                            handleSaveAiFeedback(822500010, 'Major Issues - FinOps', remark)
                          }
                          headerCommentTrigger={renderFieldCommentTrigger('issues_finops_major', 'Major Issues - FinOps')}
                          onFocusField={() => void handleAcquireEditLockOnFocus()}
                          readOnly={!isStudioEditable}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SPLITTER HANDLE */}
        {!isLeftCollapsed && !isRightCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-valuenow={leftWidth}
            aria-valuemin={25}
            aria-valuemax={80}
            tabIndex={0}
            aria-label="Adjust editor and preview panel widths"
            onMouseDown={(e) => {
              e.preventDefault();
              setIsDraggingSplitter(true);
            }}
            onMouseEnter={() => setIsHoveredSplitter(true)}
            onMouseLeave={() => setIsHoveredSplitter(false)}
            title="Click and drag to adjust width"
            style={{
              width: '6px',
              marginLeft: '-3px',
              marginRight: '-3px',
              backgroundColor: 'transparent',
              position: 'relative',
              cursor: 'col-resize',
              zIndex: 20,
              flexShrink: 0,
              height: '100%',
              outline: 'none',
            }}
          >
            {/* Interactive Adjust-Width Separator (visible on hover or drag) */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: '2px',
                width: '2px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor:
                  isDraggingSplitter || isHoveredSplitter ? '#000099' : 'transparent',
                transition: 'background-color 0.15s ease',
              }}
            >
              <div
                style={{
                  width: '2px',
                  height: '24px',
                  borderRadius: '1px',
                  backgroundColor: '#ffffff',
                  opacity: isDraggingSplitter || isHoveredSplitter ? 1 : 0,
                  transition: 'opacity 0.15s ease',
                }}
              />
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: LIVE HTML PDF PREVIEW (MATCHING BACKUP_JNJ_IAR VERBATIM)     */}
        {/* ========================================================================= */}
        {isRightCollapsed ? (
          <div
            style={{
              width: '36px',
              minWidth: '36px',
              backgroundColor: '#E8EDF2',
              borderLeft: 'none',
              boxShadow: '-2px 0 6px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              paddingTop: '10px',
              gap: '16px',
              userSelect: 'none',
              flexShrink: 0,
              height: '100%',
            }}
          >
            <button
              onClick={() => setIsRightCollapsed(false)}
              aria-label="Expand Report Preview"
              title="Expand Report Preview"
              style={{
                background: 'none',
                border: 'none',
                padding: '4px',
                color: '#64748B',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#000099')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
            >
              <PanelRightOpen style={{ width: '16px', height: '16px' }} />
            </button>
            <div
              style={{
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
                fontSize: 'var(--type-table-header-size, 11px)',
                fontWeight: 800,
                color: '#475569',
                letterSpacing: '1px',
                whiteSpace: 'nowrap',
              }}
            >
              REPORT PREVIEW
            </div>
          </div>
        ) : (
          <div
            className="slim-light-scrollbar"
            style={{
              flex: 1,
              width: isLeftCollapsed ? '100%' : `${100 - leftWidth}%`,
              height: '100%',
              backgroundColor: '#E8EDF2',
              padding: '20px',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              boxSizing: 'border-box',
              minWidth: '280px',
              scrollbarWidth: 'thin',
              scrollbarColor: '#CBD5E1 transparent',
              transition: isDraggingSplitter ? 'none' : 'width 0.2s ease',
            }}
          >
            <ExecutiveReportPreviewPane
              execData={execData}
              fileName={(activeEngagement as any)?.fileName || execData.fileName}
              previewZoom={previewZoom}
              onZoomChange={setPreviewZoom}
              onCollapse={() => setIsRightCollapsed(true)}
            />
          </div>
        )}
      </div>

      {/* Direct-Entry Pre-Flight Validation & AI Generation/Regeneration Modal */}
      {directPreFlightState && (
        <ExecutivePreFlightPromptDialog
          isOpen={Boolean(directPreFlightState)}
          onClose={() => {
            if (!isRunningDirectAi) {
              const wasBlockedOrUngenerated =
                !directPreFlightState.analysis.hasAnyAssignments ||
                directPreFlightState.analysis.isFirstGeneration;
              setDirectPreFlightState(null);
              setDirectPreFlightError(null);
              if (wasBlockedOrUngenerated) {
                setActiveReportingView('queue');
              }
            }
          }}
          engagementName={directPreFlightState.engagementName}
          analysis={directPreFlightState.analysis}
          callerIsStaff={directPreFlightState.callerIsStaff}
          isSubmitting={isRunningDirectAi}
          errorMessage={directPreFlightError}
          onConfirm={handleConfirmDirectPreFlight}
        />
      )}

      {/* Post-Regeneration Previous vs Current Compare Dialog */}
      {isCompareModalOpen && (
        <ExecutiveAiCompareModal
          isOpen={isCompareModalOpen}
          onClose={() => {
            if (!isApplyingCompare) setIsCompareModalOpen(false);
          }}
          engagementName={initialEngName}
          previousRecord={previousRecordBeforeRegen}
          currentRecord={execRecord}
          eligibleIssuesUsed={regenEligibleIssuesUsed}
          removedIssueCount={regenRemovedCount}
          canSelectVersion={canSelectCompareVersion}
          isApplying={isApplyingCompare}
          onApplySelections={handleApplyCompareSelections}
        />
      )}

      {/* Workflow Action Modal (Pull Summary, Callback, Send To, Complete Both, Submit Complete) */}
      {workflowActionModal && (
        <ExecutiveWorkflowActionModal
          isOpen={Boolean(workflowActionModal)}
          action={workflowActionModal.action}
          track={workflowActionModal.track}
          callerTier={workflowActionModal.callerTier}
          profile={assignmentProfile}
          availableTiers={workflowActionModal.availableTiers}
          defaultTargetTier={workflowActionModal.defaultTargetTier}
          isSubmitting={isExecutingModalAction}
          errorMessage={workflowModalError}
          onClose={() => {
            if (!isExecutingModalAction) {
              setWorkflowActionModal(null);
              setWorkflowModalError(null);
            }
          }}
          onConfirm={handleConfirmWorkflowActionModal}
        />
      )}

      {/* 30-Minute Inactivity Auto-Unlock Warning Countdown Modal (Q33) */}
      {isInactivityWarningOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '420px',
              padding: '20px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Clock size={20} color="#D97706" />
              <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 700, color: '#0F172A' }}>
                Inactivity Lock Expiring
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
              You have been idle for 29 minutes. To allow other reviewers to edit, your lock will
              automatically unlock in <strong>{inactivitySecondsRemaining}s</strong> (unsaved
              changes will be auto-saved).
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <SharedButton variant="outline" size="small" onClick={handleManualUnlockInactivity}>
                Unlock Now
              </SharedButton>
              <SharedButton variant="primary" size="small" onClick={handleKeepWorkingInactivity}>
                Keep Working
              </SharedButton>
            </div>
          </div>
        </div>
      )}

      {/* Workflow Modal */}
      <WorkflowModal
        isOpen={isWorkflowModalOpen}
        onClose={() => setIsWorkflowModalOpen(false)}
        job={activeEngagement}
        executiveRecord={execRecord}
        title="Executive Summary Workflow Pipeline"
        type="executive"
      />

      {/* Track Changes Logs Dialog */}
      <IssueLogsDialog
        open={isLogsModalOpen}
        onClose={() => setIsLogsModalOpen(false)}
        issueId={execData.id}
        issueTitle={(activeEngagement as any)?.fileName || execData.fileName}
        issues={(activeEngagement as any)?.issuesList || []}
        assignedUsers={(activeEngagement as any)?.assignedUsers || []}
        engagementId={(activeEngagement as any)?.id || ''}
        engagementTitle={(activeEngagement as any)?.engagementName || (activeEngagement as any)?.fileName || execData.fileName}
        initialScope="report"
        reportHeading="Executive Report Track Changes"
        moduleFilter="executive"
        logs={isGuid(execRecord.engagementId) ? undefined : auditLogs}
      />

      {/* Leave-Screen Unsaved Changes Confirmation Dialog */}
      <UnsavedLeaveConfirmModal
        isOpen={Boolean(pendingLeaveConfirm)}
        documentTitle="Executive Summary"
        isBusy={isResolvingLeaveConfirm}
        errorMessage={leaveConfirmError}
        onStay={() => {
          if (!isResolvingLeaveConfirm) {
            setPendingLeaveConfirm(null);
            setLeaveConfirmError(null);
          }
        }}
        onDiscardAndLeave={handleConfirmDiscardAndLeave}
        onSaveAndLeave={handleConfirmSaveAndLeave}
      />

      {/* Zero-Issue Engagement Confirmation Dialog before sealing as Pushed to TeamMate */}
      {isZeroIssuePushConfirmOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            zIndex: 1300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="zero-issue-push-teammate-title"
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '12px',
              width: '100%',
              maxWidth: '460px',
              padding: '22px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertTriangle size={20} color="#D97706" />
              <h3
                id="zero-issue-push-teammate-title"
                style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0F172A' }}
              >
                No Issues Attached — Submit to TeamMate?
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
              There are no issues attached to this engagement. Do you want to submit to TeamMate?
              Once submitted, this engagement will be permanently sealed and further edits will be
              stopped.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
              <SharedButton
                variant="outline"
                size="small"
                disabled={isPushingToTeamMate}
                onClick={() => setIsZeroIssuePushConfirmOpen(false)}
              >
                Cancel
              </SharedButton>
              <SharedButton
                variant="primary"
                size="small"
                disabled={isPushingToTeamMate}
                onClick={() => void executePushToTeamMate(true)}
              >
                {isPushingToTeamMate ? 'Submitting...' : 'Submit to TeamMate'}
              </SharedButton>
            </div>
          </div>
        </div>
      )}

      {/* Toast Feedback Notification (Componentised & Positioned Top-Right Underneath Global Header) */}
      <SharedToast
        open={!!toastMessage}
        onClose={() => setToastMessage(null)}
        title={toastMessage?.title}
        message={toastMessage?.message}
        severity={toastMessage?.severity}
        position="top-right"
        duration={4000}
      />
    </div>
  );
};
