import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useEngagement } from '../../../context/EngagementContext';
import { useNavigation } from '../../../context/NavigationContext';
import { useUserSession } from '../../../context/UserSessionContext';
import {
  deriveInProgressStatusForRole,
  derivePendingStatusForRole,
  getRoleDetails,
  getUserRoleOnEngagement,
  isDirectorCompletedStatus,
  isManagerCompletedStatus,
  isSameFunctionForRole,
  isUserAssignedToEngagement,
} from '../utils/reportingWorkflowEngine';
import {
  sortAndSequenceIssues as sortIssuesByRules,
  sequenceActiveAndExcludedIssues,
  insertIssueIntoCriticalityBucket,
  isIssueExcluded,
} from '../utils/issueOrdering';
import { dataverseService } from '../../../services/dataverseService';
import {
  createDataverseIssue,
  fetchIssuesForEngagement,
  fetchProceduresForEngagement,
  acquireIssueLock,
  releaseIssueLock,
  updateIssueCriticalityInDataverse,
  updateDataverseIssueFields,
  extractCleanGuid,
  type EngagementProcedureOption,
} from '../../../services/dataverseReportingService';
import { fetchExecutiveReportByEngagement } from '../../../services/executiveReportService';
import type { Issue, IssueComment, AuditTrailLog, IssueStatus } from '../../../types/dataverse.types';
import type { CommentUser } from '../components/FieldCommentPopover';
import { FindingNavigator } from '../components/FindingNavigator';
import { FindingWorkpaperCard } from '../components/FindingWorkpaperCard';
import { AuditReportPreviewPane } from '../components/AuditReportPreviewPane';
import { useInactivityLockWatchdog } from '../hooks/useInactivityLockWatchdog';
import { SharedToast } from '../../../components/shared';
import { AuditReportHeaderToolbar } from '../components/AuditReportHeaderToolbar';
import { StudioPaneSplitter } from '../components/StudioPaneSplitter';
import { StudioDialogContainer } from '../components/StudioDialogContainer';
import { UnsavedLeaveConfirmModal } from '../components/UnsavedLeaveConfirmModal';
import { stripHtmlToText } from '../../../utils/richTextUtils';
import {
  downloadAuditReportDocx,
  downloadAuditReportPdf,
} from '../utils/auditReportPdfGenerator';
import {
  validateBaseIssueGate,
  validateManagerCompletedGate,
  validatePullIssueFields,
  validateSubmitToBusinessGate,
} from '../utils/workflowValidation';

export const AuditReportStudioView: React.FC = () => {
  const {
    selectedEngagementId,
    setActiveReportingView,
    activeEngagement,
    setActiveEngagement,
    selectedIssueId: contextSelectedIssueId,
    setSelectedIssueId: setContextSelectedIssueId,
  } = useEngagement();
  const { setCurrentPhase, registerBeforePhaseChangeGuard } = useNavigation();
  const { currentUser, isAdmin, isImpersonating } = useUserSession();
  const effectiveIsAdmin = !isImpersonating && Boolean(currentUser?.isAdmin || isAdmin);

  // Check if current user is staffed on this specific active engagement
  const isAssignedToThisEngagement = useMemo(() => {
    if (!activeEngagement) return true;
    return isUserAssignedToEngagement(activeEngagement, currentUser.email, currentUser.userId, currentUser.name);
  }, [activeEngagement, currentUser.email, currentUser.userId, currentUser.name]);

  // Enforce Option A: An Admin who is NOT staffed on this engagement operates strictly in Read-Only Oversight Mode
  const isUnassignedAdmin = effectiveIsAdmin && !isAssignedToThisEngagement;

  // Dynamically resolve user's role on this active engagement (FRD Section 2.3)
  const currentRole = useMemo(() => {
    // 1. Resolve assigned role on active engagement for current / impersonated user
    if (activeEngagement) {
      const assignedRole = getUserRoleOnEngagement(activeEngagement, currentUser.email, currentUser.userId, currentUser.name);
      if (assignedRole) return assignedRole;
    }
    if (isUnassignedAdmin) {
      return 'Global Audit Administrator';
    }
    // 2. Fallback to user's primary role if running standalone without assignment
    if (currentUser?.role && currentUser.role !== 'Global Audit Administrator') {
      return currentUser.role;
    }
    return '';
  }, [activeEngagement, currentUser.email, currentUser.userId, currentUser.name, currentUser.role, isUnassignedAdmin]);

  const engagementActorUser = useMemo(
    () => ({
      ...currentUser,
      role: currentRole || currentUser?.role || '',
    }),
    [currentUser, currentRole]
  );

  // Dynamic test procedures from active engagement (lazy-loaded per engagement)
  const [engagementProcedures, setEngagementProcedures] = useState<EngagementProcedureOption[] | null>(null);
  const engagementProceduresRef = useRef<EngagementProcedureOption[] | null>(null);
  engagementProceduresRef.current = engagementProcedures;

  const testProcedureOptions = useMemo(() => {
    const procs =
      engagementProcedures !== null
        ? engagementProcedures
        : (activeEngagement as any)?.testProcedures;
    if (Array.isArray(procs) && procs.length > 0) {
      return procs.map((tp: any) => {
        const procId = String(tp.id || tp.iar_proceduresid || '').trim();
        const code = String(tp.iar_procedurecode || tp.code || tp.name || '').trim();
        const name = String(tp.iar_procedurename || tp.title || tp.name || '').trim();
        const label =
          code && name && name.toLowerCase() !== code.toLowerCase() && !name.toLowerCase().startsWith(code.toLowerCase())
            ? `${code}: ${name}`
            : (name || code || procId || 'Audit Procedure');
        return {
          value: code || procId,
          label,
          id: procId,
          code,
          name,
        };
      });
    }
    return [];
  }, [engagementProcedures, activeEngagement]);

  const [issues, setIssues] = useState<Issue[]>([]);
  const [isSealedByTeamMate, setIsSealedByTeamMate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const rawEng = selectedEngagementId || (activeEngagement as any)?.id || '';
    const cleanEng = extractCleanGuid(rawEng);
    if (!cleanEng || !cleanEng.includes('-')) {
      setIsSealedByTeamMate(false);
      return;
    }
    fetchExecutiveReportByEngagement(cleanEng)
      .then((execRec) => {
        if (!cancelled) {
          setIsSealedByTeamMate(
            Boolean(execRec?.isPushedToTeamMate || execRec?.teammateStatusCode === 2)
          );
        }
      })
      .catch(() => {
        if (!cancelled) setIsSealedByTeamMate(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedEngagementId, activeEngagement?.id]);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const autoSelectedEngRef = useRef<string | null>(null);
  const [comments, setComments] = useState<IssueComment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditTrailLog[]>([]);

  // 3-Pane Widths & Collapse States
  // Pane 1 is fixed at 24% (collapsible to 36px) with no resizing.
  // Pane 2 defaults to 40% (resizing min: 20%, max: 60%).
  // Pane 3 defaults to 36% (consuming remaining space with min: 20%, max: 50%).
  const pane1WidthPct = 24;
  const [pane2Width, setPane2Width] = useState(40); // percentage (20% to 60%)

  const [isPane1Collapsed, setIsPane1Collapsed] = useState(false);
  const [isPane2Collapsed, setIsPane2Collapsed] = useState(false);
  const [isPane3Collapsed, setIsPane3Collapsed] = useState(false);

  const [isDraggingSplitter2, setIsDraggingSplitter2] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Dialog & Modal States
  const [isAiCompareOpen, setIsAiCompareOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isLogsOpen, setIsLogsOpen] = useState(false);
  const [logsScope, setLogsScope] = useState<'issue' | 'report'>('issue');
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [workflowScope, setWorkflowScope] = useState<'issue' | 'report'>('report');
  const [isCallbackModalOpen, setIsCallbackModalOpen] = useState(false);
  const [callbackIssueId, setCallbackIssueId] = useState<string | null>(null);
  const [isPullModalOpen, setIsPullModalOpen] = useState(false);
  const [pullIssueId, setPullIssueId] = useState<string | null>(null);
  const [isSendToModalOpen, setIsSendToModalOpen] = useState(false);
  const [sendToIssueId, setSendToIssueId] = useState<string | null>(null);
  const [isExcludeModalOpen, setIsExcludeModalOpen] = useState(false);
  const [issueToExclude, setIssueToExclude] = useState<Issue | null>(null);

  // Async States
  const [isAiSynthesizing, setIsAiSynthesizing] = useState(false);
  const [toastMessage, setToastMessage] = useState<{
    message: string;
    severity: 'success' | 'info' | 'warning' | 'error';
    title?: string;
  } | null>(null);

  // Splitter 2 drag event listeners (resizing between Pane 2 and Pane 3)
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current || !isDraggingSplitter2) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      const containerWidth = containerRect.width;

      const mouseX = e.clientX - containerRect.left;
      const pane1Px = isPane1Collapsed ? 36 : containerWidth * (pane1WidthPct / 100);
      const availablePx = mouseX - pane1Px;
      const pane2Pct = (availablePx / containerWidth) * 100;

      // Available percentage space for Pane 2 + Pane 3
      const remainingPct = 100 - (isPane1Collapsed ? (36 / containerWidth) * 100 : pane1WidthPct);
      // Constraints:
      // Pane 2: min 20%, max 60%
      // Pane 3: min 20%, max 50% => Pane 2 cannot exceed remainingPct - 20, nor fall below remainingPct - 50
      const minPane2 = Math.max(20, remainingPct - 50);
      const maxPane2 = Math.min(60, remainingPct - 20);
      const newPct = Math.min(Math.max(pane2Pct, minPane2), maxPane2);
      setPane2Width(Math.round(newPct));
    };

    const handleMouseUp = () => {
      setIsDraggingSplitter2(false);
    };

    if (isDraggingSplitter2) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplitter2, isPane1Collapsed]);

  // Helper to sort active issues by Ref # (with criticality bucket fallback) and excluded issues latest-to-oldest
  const sortAndSequenceIssues = useCallback((rawList: Issue[]): Issue[] => {
    return sortIssuesByRules(rawList);
  }, []);

  const activeEngagementRef = useRef(activeEngagement);
  activeEngagementRef.current = activeEngagement;
  const contextSelectedIssueIdRef = useRef(contextSelectedIssueId);
  contextSelectedIssueIdRef.current = contextSelectedIssueId;
  const issuesRef = useRef<Issue[]>(issues);
  issuesRef.current = issues;
  const activeEngIdRef = useRef<string | null>(null);
  const refreshSeqRef = useRef<number>(0);
  const issuesMutationEpochRef = useRef<number>(0);
  const lastRefreshAtRef = useRef<number>(0);
  const recentCreatedIssuesRef = useRef<Map<string, { issue: Issue; engId: string; createdAtMs: number }>>(new Map());
  const fieldSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIssueUpdateRef = useRef<{ issue: Issue; engId?: string } | null>(null);
  const inFlightSavePromiseRef = useRef<Promise<void> | null>(null);
  const flushPendingIssueSaveRef = useRef<() => Promise<void>>(async () => {});

  const persistedIssuesBaselineRef = useRef<Map<string, Issue>>(new Map());
  const pendingAiEditIssueIdsRef = useRef<Set<string>>(new Set());

  const getNormIssueKey = useCallback((id?: string | null) => {
    return (extractCleanGuid(id || '') || String(id || '')).toLowerCase();
  }, []);

  const syncPersistedBaseline = useCallback(
    (list: Issue[]) => {
      for (const iss of list) {
        const key = getNormIssueKey(iss?.id);
        if (key) {
          persistedIssuesBaselineRef.current.set(key, { ...iss });
        }
      }
    },
    [getNormIssueKey]
  );

  const markIssuesMutated = useCallback(() => {
    issuesMutationEpochRef.current += 1;
    refreshSeqRef.current += 1;
  }, []);

  const mergeRecentlyCreatedIssues = useCallback((engId: string, fetchedIssues: Issue[]): Issue[] => {
    const now = Date.now();
    const cleanTargetEng = (extractCleanGuid(engId) || engId || '').toLowerCase();
    const fetchedIds = new Set(
      fetchedIssues.map((i) => (extractCleanGuid(i.id) || String(i.id || '')).toLowerCase()).filter(Boolean)
    );
    const merged = [...fetchedIssues];

    for (const [key, entry] of recentCreatedIssuesRef.current.entries()) {
      const entryEng = (extractCleanGuid(entry.engId) || entry.engId || '').toLowerCase();
      if (now - entry.createdAtMs > 5 * 60 * 1000) {
        recentCreatedIssuesRef.current.delete(key);
        continue;
      }
      if (entryEng !== cleanTargetEng) continue;
      const normIssueId = (extractCleanGuid(entry.issue.id) || String(entry.issue.id || '')).toLowerCase();
      if (fetchedIds.has(normIssueId)) {
        // Dataverse has caught up and returned the newly created record
        recentCreatedIssuesRef.current.delete(key);
      } else {
        merged.push(entry.issue);
      }
    }

    return merged;
  }, []);

  const normalizeIssuesWithProcedures = useCallback(
    (list: Issue[], procs?: EngagementProcedureOption[] | null): Issue[] => {
      if (!Array.isArray(procs) || procs.length === 0) return list;
      const procById = new Map<string, EngagementProcedureOption>();
      for (const p of procs) {
        const pNorm = extractCleanGuid(p.id).toLowerCase();
        if (pNorm) procById.set(pNorm, p);
      }
      const matchByCodeOrName = (rawCode?: string, rawTitle?: string): EngagementProcedureOption | undefined => {
        const cLower = String(rawCode || '').trim().toLowerCase();
        const tLower = String(rawTitle || '').trim().toLowerCase();
        if (!cLower && !tLower) return undefined;
        return procs.find((p) => {
          const pc = String(p.code || p.iar_procedurecode || '').trim().toLowerCase();
          const pn = String(p.name || p.iar_procedurename || '').trim().toLowerCase();
          const combined = pc && pn ? `${pc}: ${pn}` : '';
          return (
            (cLower && (pc === cLower || pn === cLower || combined === cLower)) ||
            (tLower && (pn === tLower || pc === tLower || combined === tLower))
          );
        });
      };

      let anyChanged = false;
      const next = list.map((iss) => {
        const issProcGuid = extractCleanGuid((iss as any).testProcedureId).toLowerCase();
        const matched =
          (issProcGuid ? procById.get(issProcGuid) : undefined) ||
          matchByCodeOrName(iss.testProcedureCode, iss.testProcedureTitle);
        if (!matched) return iss;

        const nextCode = matched.code || matched.iar_procedurecode || matched.name || iss.testProcedureCode || '';
        const nextTitle = matched.name || matched.iar_procedurename || iss.testProcedureTitle || '';
        const nextId = matched.id || (iss as any).testProcedureId || '';
        if (
          iss.testProcedureCode === nextCode &&
          iss.testProcedureTitle === nextTitle &&
          ((iss as any).testProcedureId || '') === nextId
        ) {
          return iss;
        }
        anyChanged = true;
        return {
          ...iss,
          testProcedureId: nextId || (iss as any).testProcedureId,
          testProcedureCode: nextCode,
          testProcedureTitle: nextTitle,
        };
      });
      return anyChanged ? next : list;
    },
    []
  );

  // Load issues seamlessly from active engagement or Dataverse (and refresh on window focus / persona switch)
  const refreshIssuesFromDataverse = useCallback(
    (engId: string, engAny?: any) => {
      const reqSeq = ++refreshSeqRef.current;
      const startEpoch = issuesMutationEpochRef.current;
      lastRefreshAtRef.current = Date.now();

      fetchIssuesForEngagement(engId).then((data) => {
        // Discard stale/out-of-order responses or responses superseded by local creates/edits/transitions
        if (reqSeq !== refreshSeqRef.current) return;
        if (activeEngIdRef.current && activeEngIdRef.current !== engId) return;
        if (issuesMutationEpochRef.current !== startEpoch) return;
        if (pendingIssueUpdateRef.current || inFlightSavePromiseRef.current) return;

        const latestEngAny = (engAny || activeEngagementRef.current) as any;
        const targetContextIssueId = contextSelectedIssueIdRef.current;

        if (data && data.length > 0) {
          const mergedData = mergeRecentlyCreatedIssues(engId, data);
          const procNormalized = normalizeIssuesWithProcedures(
            mergedData,
            engagementProceduresRef.current || latestEngAny?.testProcedures
          );
          const sequenced = sortAndSequenceIssues(procNormalized);
          syncPersistedBaseline(sequenced);
          setIssues(sequenced);
          if (latestEngAny) {
            latestEngAny.issuesList = sequenced;
          }
          if (autoSelectedEngRef.current !== engId) {
            autoSelectedEngRef.current = engId;
            const preferredId =
              targetContextIssueId &&
              sequenced.some((i) => i.id === targetContextIssueId || extractCleanGuid(i.id).toLowerCase() === extractCleanGuid(targetContextIssueId).toLowerCase())
                ? (sequenced.find((i) => i.id === targetContextIssueId || extractCleanGuid(i.id).toLowerCase() === extractCleanGuid(targetContextIssueId).toLowerCase())?.id || sequenced[0].id)
                : sequenced[0].id;
            setSelectedIssueId((prev) => prev || preferredId);
            if (targetContextIssueId && preferredId === targetContextIssueId) {
              setContextSelectedIssueId(null);
            }
          }
          if (latestEngAny && (sequenced[0] as any).businessResponseRequested !== undefined) {
            latestEngAny.businessResponseRequested = Boolean((sequenced[0] as any).businessResponseRequested);
          }
        } else if (
          (!latestEngAny?.issuesList || latestEngAny.issuesList.length === 0) &&
          issuesRef.current.length === 0 &&
          recentCreatedIssuesRef.current.size === 0
        ) {
          dataverseService.getIssuesByEngagementId(engId).then((fallbackData) => {
            if (reqSeq !== refreshSeqRef.current) return;
            if (activeEngIdRef.current && activeEngIdRef.current !== engId) return;
            if (issuesMutationEpochRef.current !== startEpoch) return;
            if (pendingIssueUpdateRef.current || inFlightSavePromiseRef.current) return;

            if (fallbackData && fallbackData.length > 0) {
              const sequenced = sortAndSequenceIssues(fallbackData);
              setIssues(sequenced);
              if (autoSelectedEngRef.current !== engId) {
                autoSelectedEngRef.current = engId;
                const preferredId =
                  targetContextIssueId && sequenced.some((i) => i.id === targetContextIssueId)
                    ? targetContextIssueId
                    : sequenced[0].id;
                setSelectedIssueId((prev) => prev || preferredId);
                if (targetContextIssueId && preferredId === targetContextIssueId) {
                  setContextSelectedIssueId(null);
                }
              }
            } else {
              setIssues([]);
            }
          });
        }
      });
    },
    [sortAndSequenceIssues, mergeRecentlyCreatedIssues, setContextSelectedIssueId]
  );

  useEffect(() => {
    const engId = selectedEngagementId || activeEngagement?.id;
    if (!engId) return;
    activeEngIdRef.current = engId;

    // 1. If activeEngagement has issuesList in memory, seed immediately for instant UI responsiveness
    const engAny = activeEngagementRef.current as any;
    const targetContextIssueId = contextSelectedIssueIdRef.current;
    if (engAny?.issuesList && engAny.issuesList.length > 0) {
      const sequenced = sortAndSequenceIssues(engAny.issuesList);
      syncPersistedBaseline(sequenced);
      setIssues((prev) => (prev.length > 0 ? prev : sequenced));
      if (autoSelectedEngRef.current !== engId) {
        autoSelectedEngRef.current = engId;
        const preferredId =
          targetContextIssueId && sequenced.some((i) => i.id === targetContextIssueId)
            ? targetContextIssueId
            : sequenced[0].id;
        setSelectedIssueId((prev) => prev || preferredId);
      }
    }

    // 2. Always fetch live issues from Dataverse Reporting Service to ensure exact table values
    refreshIssuesFromDataverse(engId, engAny);

    // 2b. Lazy-load test procedures scoped strictly to this engagement
    let isProcCancelled = false;
    setEngagementProcedures(
      Array.isArray(engAny?.testProcedures) && engAny.testProcedures.length > 0 ? engAny.testProcedures : null
    );
    fetchProceduresForEngagement(
      engId,
      engAny?.jobId,
      engAny?.engagementName || engAny?.fileName || engAny?.engagement
    )
      .then((procs) => {
        if (isProcCancelled || !procs) return;
        setEngagementProcedures(procs);
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).testProcedures = procs;
        }
        if (procs.length > 0) {
          setIssues((prev) => {
            const next = normalizeIssuesWithProcedures(prev, procs);
            if (next !== prev) {
              // Keep persisted baseline aligned when there are no unsaved edits on that issue
              const pendingId = getNormIssueKey(pendingIssueUpdateRef.current?.issue?.id);
              for (const iss of next) {
                const key = getNormIssueKey(iss.id);
                if (key && key !== pendingId) {
                  persistedIssuesBaselineRef.current.set(key, { ...iss });
                }
              }
            }
            return next;
          });
        }
      })
      .catch(() => { });

    // 3. Flush pending edits when navigating away from the screen / browser tab; only re-fetch on return if no unsaved/in-flight edits exist
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && pendingIssueUpdateRef.current) {
        void flushPendingIssueSaveRef.current();
      }
    };
    const handlePageHide = () => {
      if (pendingIssueUpdateRef.current) {
        void flushPendingIssueSaveRef.current();
      }
    };
    const handleWindowBlur = () => {
      if (pendingIssueUpdateRef.current) {
        void flushPendingIssueSaveRef.current();
      }
    };
    const handleFocus = async () => {
      if (pendingIssueUpdateRef.current) {
        await flushPendingIssueSaveRef.current().catch(() => { });
        return;
      }
      if (inFlightSavePromiseRef.current) {
        try {
          await inFlightSavePromiseRef.current;
        } catch {
          // Ignore errors from background save tracking
        }
        return;
      }
      if (Date.now() - lastRefreshAtRef.current < 5000) return;
      if (pendingIssueUpdateRef.current || inFlightSavePromiseRef.current) return;
      refreshIssuesFromDataverse(engId, activeEngagementRef.current);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleFocus);
    return () => {
      isProcCancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleFocus);
    };
  }, [selectedEngagementId, activeEngagement?.id, currentUser?.userId, currentRole, refreshIssuesFromDataverse, sortAndSequenceIssues, setContextSelectedIssueId]);

  // Honor explicit issue deep-link or persisted route issue from EngagementContext
  useEffect(() => {
    if (contextSelectedIssueId && issues.some((i) => i.id === contextSelectedIssueId)) {
      if (contextSelectedIssueId !== selectedIssueId && pendingIssueUpdateRef.current) {
        void flushPendingIssueSaveRef.current().catch(() => { });
      }
      const engId = selectedEngagementId || activeEngagement?.id || null;
      autoSelectedEngRef.current = engId;
      setSelectedIssueId(contextSelectedIssueId);
    }
  }, [contextSelectedIssueId, selectedIssueId, issues, selectedEngagementId, activeEngagement?.id]);

  // Load comments & audit logs for active issue and engagement
  useEffect(() => {
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    if (selectedIssueId || engId) {
      dataverseService.getCommentsByIssueId(selectedIssueId || '', engId).then((comms) => {
        setComments(comms || []);
      });
      if (selectedIssueId) {
        dataverseService.getAuditTrailLogs('cr_issue', selectedIssueId).then((logs) => {
          setAuditLogs(logs || []);
        });
      }
    }
  }, [selectedIssueId, selectedEngagementId, activeEngagement]);

  const selectedIssue = selectedIssueId ? issues.find((i) => i.id === selectedIssueId) || null : null;

  // Filter active (non-excluded) issues for review progression
  const activeIssues = useMemo(
    () => issues.filter((i) => i.status !== 'Excluded' && !(i as any).isExcluded),
    [issues]
  );

  // Check if engagement has any active Critical finding
  const hasCriticalFinding = useMemo(
    () => activeIssues.some((i) => (i.criticality || (i as any).severity) === 'Critical'),
    [activeIssues]
  );


  // Role-based Issue Editability Check
  const checkIssueEditability = useCallback(
    (item: Issue | null) => {
      if (!item) return { canEdit: true, reason: null };

      if (isSealedByTeamMate) {
        return {
          canEdit: false,
          reason: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        };
      }

      // If Global Administrator is not staffed on this engagement, enforce Read-Only Oversight Mode
      if (isUnassignedAdmin) {
        return {
          canEdit: false,
          reason: 'Administrator Oversight Mode (Read-Only). You have full portfolio visibility, but to edit findings or advance review tiers, use "Impersonate User" to act on behalf of an assigned auditor.'
        };
      }

      const roleDetails = getRoleDetails(currentRole);
      if (roleDetails.domain === 'General') {
        return { canEdit: true, isCrossFunction: false, reason: null };
      }

      const fn = (item.function || (item as any).functionType || '').toUpperCase();
      let isIT = false;
      if (fn.includes('FINOPS') || fn.includes('FIN')) {
        isIT = false;
      } else if (fn.includes('IT')) {
        isIT = true;
      } else {
        const testProc = (item.testProcedureCode || (item as any).testProcedure || '').toUpperCase();
        const acct = (item.accountableFunction || '').toUpperCase();
        if (acct.includes('FINOPS') || acct.includes('FINANCE')) {
          isIT = false;
        } else if (acct.includes('IT')) {
          isIT = true;
        } else {
          isIT = testProc.includes('TP-101') || testProc.includes('TP-102') || testProc.includes('TP-110');
        }
      }

      const isITRole = roleDetails.domain === 'IT';
      const isFinOpsRole = roleDetails.domain === 'FinOps';
      const isCrossFunction = (isITRole && !isIT) || (isFinOpsRole && isIT);

      // Cross-function edit policy per user requirements:
      // Reviewers can edit peer-track findings at their tier or below, and save changes.
      // Submission is restricted to the native track reviewer.
      return {
        canEdit: true,
        isCrossFunction,
        reason: isCrossFunction
          ? `Cross-function review mode: You can edit and save changes. Submission is reserved for ${isIT ? 'IT' : 'FinOps'} reviewers.`
          : null,
      };
    },
    [currentRole, isSealedByTeamMate, isUnassignedAdmin]
  );

  const { canEdit, isCrossFunction, reason: editRestrictionReason } = checkIssueEditability(selectedIssue);

  // Synchronize active issues (1..N) and excluded issues (latest-first, no Ref #) with Dataverse
  const updateIssuesAndSync = (newIssues: Issue[]) => {
    markIssuesMutated();
    const sequenced = sequenceActiveAndExcludedIssues(newIssues);
    setIssues(sequenced);
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    if (activeEngagement) {
      (activeEngagement as any).issuesList = sequenced;
    }
    dataverseService.syncIssueReportReferences(sequenced, engId).catch(() => { });
  };

  const AUTO_SAVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
  const [persistedSaveTick, setPersistedSaveTick] = useState(0);

  const persistPendingTarget = useCallback(
    async (
      target: { issue: Issue; engId?: string },
      options: { includeStatus?: boolean; throwOnError?: boolean; skipAutoStatusTransition?: boolean } = {}
    ) => {
      // Base mandatory validation across Save & Auto-Save (Stream 2 SS-01):
      // Manual Save throws error if invalid; background Auto-Save silently skips persistence when invalid (V2).
      const baseGate = validateBaseIssueGate(target.issue);
      if (!baseGate.isValid) {
        if (options.throwOnError) {
          throw new Error(baseGate.errorMessage || 'Mandatory fields are missing.');
        }
        return;
      }

      let effectiveIssue = target.issue;
      let effectiveIncludeStatus = Boolean(options.includeStatus);

      // SS-01 / RE-01: Auto-Save transitions active Pending/Re-evaluation [Role] -> In progress [Role] preserving Function
      if (!options.includeStatus && !options.skipAutoStatusTransition) {
        const sLower = String(effectiveIssue.status || '').toLowerCase().trim();
        const isPendingOrReeval =
          sLower.startsWith('pending ') ||
          sLower.startsWith('re-evaluation ') ||
          sLower === 'draft' ||
          sLower === 'drafting';
        if (isPendingOrReeval && !sLower.includes('business')) {
          const { baseRole } = getRoleDetails(currentRole);
          if (baseRole !== 'admin' && baseRole !== 'unknown' && baseRole !== 'primary-business-contact') {
            const nextAutoStatus = deriveInProgressStatusForRole(currentRole) as IssueStatus;
            effectiveIssue = {
              ...effectiveIssue,
              status: nextAutoStatus,
              currentLevel: nextAutoStatus,
            };
            effectiveIncludeStatus = true;
          }
        }
      }

      const normKey = getNormIssueKey(effectiveIssue.id);
      const previousIssue = normKey ? persistedIssuesBaselineRef.current.get(normKey) : undefined;
      const isAiEdit = Boolean(normKey && pendingAiEditIssueIdsRef.current.has(normKey));
      if (normKey) pendingAiEditIssueIdsRef.current.delete(normKey);

      const savePromise = updateDataverseIssueFields(effectiveIssue, target.engId, {
        includeStatus: effectiveIncludeStatus,
        previousIssue,
        isAiEdit,
        throwOnError: options.throwOnError,
        actorUser: engagementActorUser,
      })
        .then(() => {
          if (normKey) {
            persistedIssuesBaselineRef.current.set(normKey, { ...effectiveIssue });
          }
          if (effectiveIncludeStatus && !options.includeStatus) {
            setIssues((prev) => {
              const next = prev.map((i) =>
                i.id === effectiveIssue.id
                  ? { ...i, status: effectiveIssue.status, currentLevel: effectiveIssue.status }
                  : i
              );
              if (activeEngagementRef.current) {
                (activeEngagementRef.current as any).issuesList = next;
              }
              return next;
            });
          }
          setPersistedSaveTick((t) => t + 1);
        })
        .catch((err) => {
          if (!pendingIssueUpdateRef.current) {
            pendingIssueUpdateRef.current = { ...target, issue: effectiveIssue };
          }
          throw err;
        });

      const tracked = savePromise.finally(() => {
        if (inFlightSavePromiseRef.current === tracked) {
          inFlightSavePromiseRef.current = null;
        }
      });
      inFlightSavePromiseRef.current = tracked;
      await savePromise;
    },
    [engagementActorUser, getNormIssueKey, currentRole]
  );

  const persistPendingTargetRef = useRef(persistPendingTarget);
  persistPendingTargetRef.current = persistPendingTarget;

  const flushPendingIssueSave = useCallback(
    async (
      overrideIssue?: Issue,
      includeStatus = false,
      extraOptions: { skipAutoStatusTransition?: boolean; throwOnError?: boolean } = {}
    ) => {
      if (fieldSaveTimeoutRef.current) {
        clearTimeout(fieldSaveTimeoutRef.current);
        fieldSaveTimeoutRef.current = null;
      }
      const target = overrideIssue
        ? { issue: overrideIssue, engId: selectedEngagementId || (activeEngagement as any)?.id }
        : pendingIssueUpdateRef.current;
      pendingIssueUpdateRef.current = null;
      if (target?.issue) {
        await persistPendingTargetRef.current(target, {
          includeStatus,
          throwOnError: extraOptions.throwOnError ?? includeStatus,
          skipAutoStatusTransition: extraOptions.skipAutoStatusTransition,
        });
      }
    },
    [selectedEngagementId, activeEngagement]
  );

  flushPendingIssueSaveRef.current = () => flushPendingIssueSave();

  const [pendingIssueLeaveConfirm, setPendingIssueLeaveConfirm] = useState<{ proceed: () => void } | null>(null);
  const [isResolvingIssueLeaveConfirm, setIsResolvingIssueLeaveConfirm] = useState(false);
  const [issueLeaveConfirmError, setIssueLeaveConfirmError] = useState<string | null>(null);
  const isSelectedIssueLockedByMeRef = useRef(false);

  const releaseCurrentIssueLockForExit = useCallback(
    async (reason: string) => {
      const activeId = prevIssueIdRef.current;
      if (!activeId || !isSelectedIssueLockedByMeRef.current) return;
      const engId = selectedEngagementId || (activeEngagement as any)?.id;
      isSelectedIssueLockedByMeRef.current = false;
      await releaseIssueLock(activeId, engId, currentUser, reason).catch(() => {});
      setIssues((prev) =>
        prev.map((i) => (i.id === activeId ? { ...i, isLocked: false, lockedBy: null, lockedAt: null } : i))
      );
    },
    [selectedEngagementId, activeEngagement, currentUser]
  );

  const handleNavigateAwayFromStudio = useCallback(
    async (targetView: 'queue' | 'executive-studio') => {
      if (isSelectedIssueLockedByMeRef.current && pendingIssueUpdateRef.current) {
        setIssueLeaveConfirmError(null);
        setPendingIssueLeaveConfirm({
          proceed: () => setActiveReportingView(targetView),
        });
        return;
      }
      if (pendingIssueUpdateRef.current) {
        await flushPendingIssueSave().catch(() => { });
      } else if (inFlightSavePromiseRef.current) {
        await inFlightSavePromiseRef.current.catch(() => { });
      }
      if (isSelectedIssueLockedByMeRef.current) {
        await releaseCurrentIssueLockForExit('Navigated away from Audit Report');
      }
      setActiveReportingView(targetView);
    },
    [flushPendingIssueSave, releaseCurrentIssueLockForExit, setActiveReportingView]
  );

  // Guard Top Phase Navigation when holding an active lock with unsaved changes
  useEffect(() => {
    registerBeforePhaseChangeGuard((nextPhase) => {
      if (isSelectedIssueLockedByMeRef.current && pendingIssueUpdateRef.current) {
        setIssueLeaveConfirmError(null);
        setPendingIssueLeaveConfirm({
          proceed: () => {
            registerBeforePhaseChangeGuard(null);
            setCurrentPhase(nextPhase);
          },
        });
        return true;
      }
      if (isSelectedIssueLockedByMeRef.current) {
        void releaseCurrentIssueLockForExit('Navigated to another phase');
      }
      return false;
    });
    return () => registerBeforePhaseChangeGuard(null);
  }, [registerBeforePhaseChangeGuard, setCurrentPhase, releaseCurrentIssueLockForExit]);

  const handleConfirmDiscardAuditLeave = async () => {
    if (!pendingIssueLeaveConfirm) return;
    setIsResolvingIssueLeaveConfirm(true);
    setIssueLeaveConfirmError(null);
    try {
      if (fieldSaveTimeoutRef.current) {
        clearTimeout(fieldSaveTimeoutRef.current);
        fieldSaveTimeoutRef.current = null;
      }
      pendingIssueUpdateRef.current = null;
      await releaseCurrentIssueLockForExit('Discarded unsaved edits and left Audit Report');
      const next = pendingIssueLeaveConfirm.proceed;
      setPendingIssueLeaveConfirm(null);
      next();
    } finally {
      setIsResolvingIssueLeaveConfirm(false);
    }
  };

  const handleConfirmSaveAuditLeave = async () => {
    if (!pendingIssueLeaveConfirm) return;
    setIsResolvingIssueLeaveConfirm(true);
    setIssueLeaveConfirmError(null);
    try {
      if (pendingIssueUpdateRef.current) {
        const pendingBaseGate = validateBaseIssueGate(pendingIssueUpdateRef.current.issue);
        if (!pendingBaseGate.isValid && pendingBaseGate.errorMessage) {
          setIssueLeaveConfirmError(pendingBaseGate.errorMessage);
          return;
        }
        await flushPendingIssueSave(pendingIssueUpdateRef.current.issue, false, {
          throwOnError: true,
        });
      } else if (inFlightSavePromiseRef.current) {
        await inFlightSavePromiseRef.current;
      }
      await releaseCurrentIssueLockForExit('Saved edits and left Audit Report');
      const next = pendingIssueLeaveConfirm.proceed;
      setPendingIssueLeaveConfirm(null);
      next();
    } catch (err: any) {
      setIssueLeaveConfirmError(err?.message || 'Unable to save finding before leaving.');
    } finally {
      setIsResolvingIssueLeaveConfirm(false);
    }
  };

  // Flush any buffered edits on unmount or engagement change
  useEffect(() => {
    return () => {
      if (fieldSaveTimeoutRef.current) {
        clearTimeout(fieldSaveTimeoutRef.current);
        fieldSaveTimeoutRef.current = null;
      }
      const pending = pendingIssueUpdateRef.current;
      pendingIssueUpdateRef.current = null;
      if (pending?.issue) {
        void persistPendingTargetRef.current(pending).catch(() => { });
      }
    };
  }, [selectedEngagementId]);

  const handleUpdateIssue = (updated: Issue) => {
    markIssuesMutated();
    const prevIssue = issues.find((i) => i.id === updated.id);
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    const criticalityChanged = Boolean(prevIssue && updated.criticality !== prevIssue.criticality);

    let nextUpdated = updated;
    if (criticalityChanged) {
      if (updated.criticality) {
        updateIssueCriticalityInDataverse(updated.id, updated.criticality, engId).catch(() => { });
      }
      if (!isIssueExcluded(updated)) {
        const activeOrdered = sortIssuesByRules(issues).filter((i) => !isIssueExcluded(i));
        const { nextActiveIssues, insertedIndex } = insertIssueIntoCriticalityBucket(activeOrdered, updated);
        nextUpdated = nextActiveIssues[insertedIndex] || updated;
        const excludedPart = issues.filter((i) => isIssueExcluded(i));
        const sequenced = sequenceActiveAndExcludedIssues([...nextActiveIssues, ...excludedPart]);
        setIssues(sequenced);
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = sequenced;
        }
        if (activeEngagement) {
          (activeEngagement as any).issuesList = sequenced;
        }
        dataverseService.syncIssueReportReferences(sequenced, engId).catch(() => { });
      }
    }

    pendingIssueUpdateRef.current = { issue: nextUpdated, engId };
    // Schedule 5-minute periodic auto-save from the first unsaved edit (do not reset on subsequent edits)
    if (!fieldSaveTimeoutRef.current) {
      fieldSaveTimeoutRef.current = setTimeout(() => {
        fieldSaveTimeoutRef.current = null;
        const pending = pendingIssueUpdateRef.current;
        pendingIssueUpdateRef.current = null;
        if (pending?.issue) {
          void persistPendingTargetRef.current(pending).catch(() => { });
        }
      }, AUTO_SAVE_INTERVAL_MS);
    }
    if (!criticalityChanged || isIssueExcluded(updated)) {
      setIssues((prev) => {
        const next = prev.map((i) => (i.id === nextUpdated.id ? nextUpdated : i));
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = next;
        }
        if (activeEngagement) {
          (activeEngagement as any).issuesList = next;
        }
        return next;
      });
    }
  };

  const handleSaveWorkpaperDraft = async (updated: Issue) => {
    const baseGate = validateBaseIssueGate(updated);
    if (!baseGate.isValid) {
      const errMsg = baseGate.errorMessage || 'Mandatory fields are missing.';
      setToastMessage({
        title: baseGate.dateError ? 'Invalid Remediation Date' : 'Mandatory Fields Required',
        message: errMsg,
        severity: 'warning',
      });
      throw new Error(errMsg);
    }

    markIssuesMutated();
    setIssues((prev) => {
      const next = prev.map((i) => (i.id === updated.id ? updated : i));
      if (activeEngagementRef.current) {
        (activeEngagementRef.current as any).issuesList = next;
      }
      if (activeEngagement) {
        (activeEngagement as any).issuesList = next;
      }
      return next;
    });
    try {
      await flushPendingIssueSave(updated, true);
      setToastMessage({
        message: `Finding saved (${updated.status}).`,
        severity: 'success',
      });
    } catch (err: any) {
      setToastMessage({
        title: 'Save Failed',
        message: err?.message || 'Unable to persist changes to Dataverse. Please try again.',
        severity: 'error',
      });
      throw err;
    }
  };

  const handleSelectIssueWithFlush = useCallback(
    (issueId: string | null) => {
      if (issueId !== selectedIssueId && pendingIssueUpdateRef.current) {
        flushPendingIssueSave();
      }
      setSelectedIssueId(issueId);
      setContextSelectedIssueId(issueId);
    },
    [selectedIssueId, flushPendingIssueSave, setContextSelectedIssueId]
  );

  // Reorder Handler: always accepts reorder, showing warning toast across criticalities or success toast within same bucket
  const handleReorderIssues = (
    newIssues: Issue[],
    isCrossPriority?: boolean,
    fromCrit?: string,
    toCrit?: string
  ) => {
    updateIssuesAndSync(newIssues);

    if (isCrossPriority) {
      setToastMessage({
        title: 'Priority Alignment Notice',
        message: `You moved an issue across rating levels (${fromCrit || 'Unassigned'} ➔ ${toCrit || 'Unassigned'}). Report reference numbers have been realigned.`,
        severity: 'warning',
      });
    } else {
      setToastMessage({
        title: 'Issues Reordered',
        message: 'Finding order updated and report reference numbers realigned.',
        severity: 'success',
      });
    }
  };

  // Exclude Issue Handler - Opens modal for mandatory justification
  const handleMarkExcludeIssue = (issueId: string) => {
    if (isSealedByTeamMate) {
      setToastMessage({
        message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        severity: 'warning',
      });
      return;
    }
    const cleanId = extractCleanGuid(issueId).toLowerCase();
    const target = issues.find((i) => i.id === issueId || (cleanId && extractCleanGuid(i.id).toLowerCase() === cleanId));
    if (!target) return;
    setIssueToExclude(target);
    setIsExcludeModalOpen(true);
  };

  // Confirm Exclusion with full Dataverse persistence & GxP audit logging
  const handleConfirmExclude = async (issueId: string, reason: string) => {
    const cleanId = extractCleanGuid(issueId).toLowerCase();
    const target = issues.find((i) => i.id === issueId || (cleanId && extractCleanGuid(i.id).toLowerCase() === cleanId));
    if (!target) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';

    try {
      if (target.isLocked) {
        await releaseIssueLock(
          target.id,
          engId,
          currentUser,
          `Lock released upon exclusion`
        );
      }

      const remainingActive = sortIssuesByRules(
        issues.filter((i) => i.id !== issueId && extractCleanGuid(i.id).toLowerCase() !== cleanId && !isIssueExcluded(i))
      );
      const existingExcluded = sortIssuesByRules(
        issues.filter((i) => i.id !== issueId && extractCleanGuid(i.id).toLowerCase() !== cleanId && isIssueExcluded(i))
      );

      const updated = await dataverseService.excludeIssue(
        issueId,
        engId,
        engagementActorUser,
        reason
      );

      const nowIso = new Date().toISOString();
      const updatedTarget: Issue = {
        ...target,
        ...updated,
        isExcluded: true,
        previousStatus: target.status !== 'Excluded' ? target.status : target.previousStatus || 'Pending TC',
        status: 'Excluded',
        currentLevel: 'Excluded',
        reportRef: undefined,
        reportReference: undefined,
        workflowRemarks: reason,
        excludedBy:
          updated.excludedBy ||
          engagementActorUser?.name ||
          currentUser?.name ||
          '',
        lastEditedBy:
          engagementActorUser?.name ||
          currentUser?.name ||
          target.lastEditedBy,
        excludedTimestamp: nowIso,
        excludedAt: new Date(nowIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isLocked: false,
        lockedBy: null,
        lockedAt: null,
      };

      const newIssues = [...remainingActive, updatedTarget, ...existingExcluded];
      setSelectedIssueId(issueId);
      updateIssuesAndSync(newIssues);

      setToastMessage({
        message: `Finding "${stripHtmlToText(target.title)}" excluded and moved to the Excluded section.`,
        severity: 'info',
      });
    } catch (err: any) {
      setToastMessage({
        message: err?.message || 'Failed to exclude issue in Dataverse.',
        severity: 'error',
      });
    }
  };

  // Include Issue Handler (IN-01, IN-02, E2): restores into In progress [Actor Role], enforces same-function guard, unbundles higher siblings if lower tier restores
  const handleIncludeIssue = async (issueId: string) => {
    if (isSealedByTeamMate) {
      setToastMessage({
        message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        severity: 'warning',
      });
      return;
    }
    if (isUnassignedAdmin) {
      setToastMessage({
        message: 'Administrator Oversight Mode (Read-Only): Use Impersonate User to restore an excluded finding.',
        severity: 'info',
      });
      return;
    }
    const cleanId = extractCleanGuid(issueId).toLowerCase();
    const target = issues.find((i) => i.id === issueId || (cleanId && extractCleanGuid(i.id).toLowerCase() === cleanId));
    if (!target) return;

    if (!isSameFunctionForRole(target, currentRole)) {
      setToastMessage({
        message: `Cross-function restriction: only ${target.function || (target.tech === 'FinOps' ? 'FinOps' : 'IT')} reviewers can restore this finding.`,
        severity: 'warning',
      });
      return;
    }

    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
    const targetRestoreStatus = deriveInProgressStatusForRole(currentRole) as IssueStatus;

    try {
      const active = sortIssuesByRules(
        issues.filter((i) => i.id !== issueId && extractCleanGuid(i.id).toLowerCase() !== cleanId && !isIssueExcluded(i))
      );
      const excluded = sortIssuesByRules(
        issues.filter((i) => i.id !== issueId && extractCleanGuid(i.id).toLowerCase() !== cleanId && isIssueExcluded(i))
      );

      const newRefNumber = active.length + 1;

      const updated = await (dataverseService as any).includeIssue(
        issueId,
        engId,
        engagementActorUser,
        `Restored and included in report by ${currentUser?.name || 'Reviewer'}`,
        targetRestoreStatus,
        assignedUsers,
        target,
        newRefNumber,
        issues
      );

      const unbundledSiblings = (updated as any)?.unbundledSiblings || [];
      const unbundledMap = new Map<string, Issue>(
        unbundledSiblings.map((u: Issue) => [(extractCleanGuid(u.id) || u.id).toLowerCase(), u])
      );
      const syncSibList = (list: Issue[]) =>
        list.map((sib) => {
          const sibMatch = unbundledMap.get((extractCleanGuid(sib.id) || sib.id).toLowerCase());
          return sibMatch
            ? {
                ...sib,
                status: sibMatch.status,
                currentLevel: sibMatch.status,
                currentOwner: sibMatch.currentOwner || sib.currentOwner,
                currentOwnerId: sibMatch.currentOwnerId ?? sib.currentOwnerId,
                currentOwnerEmail: sibMatch.currentOwnerEmail ?? sib.currentOwnerEmail,
                workflowRemarks: sibMatch.workflowRemarks,
                isLocked: false,
                lockedBy: null,
                lockedAt: null,
              }
            : sib;
        });

      const restoredTarget: Issue = {
        ...target,
        ...updated,
        isExcluded: false,
        status: (updated?.status || targetRestoreStatus) as IssueStatus,
        currentLevel: updated?.status || targetRestoreStatus,
        currentOwner: updated.currentOwner || currentUser?.name || target.currentOwner,
        currentOwnerId: (updated as any)?.currentOwnerId ?? (target as any).currentOwnerId,
        currentOwnerEmail: (updated as any)?.currentOwnerEmail ?? (target as any).currentOwnerEmail,
        owner: updated.currentOwner || (target as any).owner,
        reportRef: newRefNumber,
        reportReference: newRefNumber,
        excludedBy: null,
        excludedAt: null,
        excludedTimestamp: null,
        isLocked: false,
        lockedBy: null,
        lockedAt: null,
      };

      const prevSubStatusLower = String(
        (activeEngagement as any)?.subStatus || (activeEngagement as any)?.workflowStatus || ''
      ).toLowerCase();
      const wasCompletedOrExecEng =
        prevSubStatusLower.includes('completed') || prevSubStatusLower.includes('executive');

      const newIssues = [...syncSibList(active), restoredTarget, ...excluded];
      if ((unbundledSiblings.length > 0 || wasCompletedOrExecEng) && activeEngagement) {
        (activeEngagement as any).subStatus = 'Audit Report Inprogress';
        (activeEngagement as any).workflowStatus = 'Audit Report Inprogress';
      }
      setSelectedIssueId(issueId);
      updateIssuesAndSync(newIssues);

      const fnLabel = (restoredTarget.function || (restoredTarget as any).tech || 'IT') === 'FinOps' ? 'FinOps' : 'IT';
      setToastMessage({
        message: `Finding "${stripHtmlToText(target.title)}" restored as Ref #${newRefNumber} in ${restoredTarget.status} (${fnLabel}).`,
        severity: 'success',
      });
    } catch (err: any) {
      setToastMessage({
        message: err?.message || 'Failed to restore issue in Dataverse.',
        severity: 'error',
      });
    }
  };

  // User Identity & Lock State Helpers
  const currentUserName = (currentUser?.name || '').trim().toLowerCase();
  const currentUserId = (currentUser?.userId || (currentUser as any)?.id || '').trim().toLowerCase();
  const currentUserEmail = (currentUser?.email || '').trim().toLowerCase();

  const isSelectedIssueLockedByMe = useMemo(() => {
    if (!selectedIssue || !selectedIssue.isLocked) return false;
    const lName = (selectedIssue.lockedBy?.name || '').trim().toLowerCase();
    const lId = (selectedIssue.lockedBy?.userId || '').trim().toLowerCase();
    const lEmail = (selectedIssue.lockedBy?.email || '').trim().toLowerCase();
    return Boolean(
      (currentUserId && lId && currentUserId === lId) ||
      (currentUserEmail && lEmail && currentUserEmail === lEmail) ||
      (currentUserName && lName && currentUserName === lName)
    );
  }, [selectedIssue, currentUserId, currentUserEmail, currentUserName]);

  useEffect(() => {
    isSelectedIssueLockedByMeRef.current = isSelectedIssueLockedByMe;
  }, [isSelectedIssueLockedByMe]);

  const applyIssueLockPatch = useCallback(
    (issueId: string, lockPatch: Pick<Issue, 'isLocked' | 'lockedBy' | 'lockedAt'>) => {
      const cleanTarget = getNormIssueKey(issueId);
      setIssues((prev) => {
        const next = prev.map((item) =>
          item.id === issueId || (cleanTarget && getNormIssueKey(item.id) === cleanTarget)
            ? { ...item, ...lockPatch }
            : item
        );
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = next;
        }
        if (activeEngagement) {
          (activeEngagement as any).issuesList = next;
        }
        return next;
      });
      if (
        pendingIssueUpdateRef.current?.issue &&
        (pendingIssueUpdateRef.current.issue.id === issueId ||
          (cleanTarget && getNormIssueKey(pendingIssueUpdateRef.current.issue.id) === cleanTarget))
      ) {
        pendingIssueUpdateRef.current = {
          ...pendingIssueUpdateRef.current,
          issue: { ...pendingIssueUpdateRef.current.issue, ...lockPatch },
        };
      }
      const baseline = cleanTarget ? persistedIssuesBaselineRef.current.get(cleanTarget) : undefined;
      if (baseline) {
        persistedIssuesBaselineRef.current.set(cleanTarget, { ...baseline, ...lockPatch });
      }
    },
    [activeEngagement, getNormIssueKey]
  );

  // Stale Lock Check & Eviction upon issue selection (> 1 hour old without active session)
  useEffect(() => {
    if (selectedIssue && selectedIssue.isLocked && selectedIssue.lockedAt) {
      const lockAge = Date.now() - new Date(selectedIssue.lockedAt).getTime();
      if (lockAge > 3600000) {
        console.info('[AuditReportStudioView] Evicting stale lock on selected issue:', selectedIssue.id);
        const engId = selectedEngagementId || (activeEngagement as any)?.id;
        releaseIssueLock(selectedIssue.id, engId, currentUser, 'Stale lock evicted (>1 hour idle lease)').then(() => {
          applyIssueLockPatch(selectedIssue.id, {
            isLocked: false,
            lockedBy: null,
            lockedAt: null,
          });
          setToastMessage({
            message: `Previous editing session on Finding #${selectedIssue.reportRef || selectedIssue.id} expired (>1 hour) and was automatically released.`,
            severity: 'info',
          });
        });
      }
    }
  }, [selectedIssue?.id, selectedIssue?.isLocked, selectedIssue?.lockedAt, applyIssueLockPatch]);

  // Release lock on navigation away (switching issues)
  const prevIssueIdRef = useRef<string | null>(null);
  useEffect(() => {
    const prevId = prevIssueIdRef.current;
    if (prevId && prevId !== selectedIssue?.id) {
      const prevIssue = issues.find((i) => i.id === prevId);
      const prevLockedByMe = Boolean(
        prevIssue?.isLocked && (
          (currentUserId && prevIssue.lockedBy?.userId?.toLowerCase() === currentUserId) ||
          (currentUserName && prevIssue.lockedBy?.name?.toLowerCase() === currentUserName)
        )
      );
      if (prevLockedByMe) {
        const engId = selectedEngagementId || (activeEngagement as any)?.id;
        releaseIssueLock(prevId, engId, currentUser, 'Navigated to another finding');
        setIssues((prev) =>
          prev.map((i) => (i.id === prevId ? { ...i, isLocked: false, lockedBy: null, lockedAt: null } : i))
        );
      }
    }
    prevIssueIdRef.current = selectedIssue?.id || null;
  }, [selectedIssue?.id, issues, currentUserId, currentUserName, selectedEngagementId, activeEngagement, currentUser]);

  // Prompt on browser close/refresh when holding lock with unsaved changes + release own lock on unload/unmount
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isSelectedIssueLockedByMeRef.current && pendingIssueUpdateRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const handlePageHideUnlock = () => {
      const activeId = prevIssueIdRef.current;
      if (activeId && isSelectedIssueLockedByMeRef.current) {
        const engId = selectedEngagementId || (activeEngagement as any)?.id;
        void releaseIssueLock(activeId, engId, currentUser, 'Browser window unloaded');
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHideUnlock);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHideUnlock);
      const activeId = prevIssueIdRef.current;
      if (activeId && isSelectedIssueLockedByMeRef.current) {
        const engId = selectedEngagementId || (activeEngagement as any)?.id;
        void releaseIssueLock(activeId, engId, currentUser, 'Closed or navigated away from studio view');
      }
    };
  }, [currentUser, selectedEngagementId, activeEngagement]);

  // Implicit Lock Acquisition (when active auditor modifies or focuses any field)
  const handleAcquireLock = async (issueId: string) => {
    const target = issues.find((i) => i.id === issueId);
    if (!target || target.isLocked) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    try {
      const lockRes = await acquireIssueLock(issueId, engId, engagementActorUser, (activeEngagement as any)?.assignedUsers);
      applyIssueLockPatch(issueId, {
        isLocked: true,
        lockedBy: lockRes.lockedBy,
        lockedAt: lockRes.lockedAt,
      });
    } catch (err) {
      console.warn('[AuditReportStudioView] Implicit lock acquisition failed:', err);
    }
  };

  // Lock Release Handler
  const handleReleaseLock = async (issueId: string, reason?: string) => {
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    try {
      await releaseIssueLock(issueId, engId, currentUser, reason);
      applyIssueLockPatch(issueId, {
        isLocked: false,
        lockedBy: null,
        lockedAt: null,
      });
    } catch (err) {
      console.warn('[AuditReportStudioView] Lock release failed:', err);
    }
  };

  // 1-Hour Inactivity Watchdog with 59-min Countdown Warning Alert
  const {
    isWarningOpen,
    secondsRemaining,
    handleKeepWorking,
    handleManualUnlock,
  } = useInactivityLockWatchdog({
    isLockedByCurrentUser: isSelectedIssueLockedByMe,
    issueId: selectedIssue?.id || null,
    onAutoUnlock: async () => {
      if (selectedIssue?.id) {
        await handleReleaseLock(selectedIssue.id, 'Auto-unlocked due to 1-hour inactivity');
        setToastMessage({
          message: 'Finding automatically unlocked due to 1 hour of inactivity.',
          severity: 'info',
        });
      }
    },
  });

  // Lock / Unlock Toggle Handler
  const handleToggleLock = async (issueId: string) => {
    const target = issues.find((i) => i.id === issueId);
    if (!target) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id;

    if (target.isLocked) {
      const tLockedByName = (target.lockedBy?.name || '').trim().toLowerCase();
      const tLockedById = (target.lockedBy?.userId || '').trim().toLowerCase();
      const isHolder = Boolean(
        (currentUserId && tLockedById && currentUserId === tLockedById) ||
        (currentUserName && tLockedByName && currentUserName === tLockedByName)
      );
      if (!isHolder) {
        setToastMessage({
          message: `Cannot unlock: finding is currently locked by ${target.lockedBy?.name || 'another auditor'}.`,
          severity: 'warning',
        });
        return;
      }

      await releaseIssueLock(
        issueId,
        engId,
        currentUser,
        'Auditor unlocked'
      );
      applyIssueLockPatch(issueId, {
        isLocked: false,
        lockedBy: null,
        lockedAt: null,
      });
      setToastMessage({
        message: `Finding #${target.reportRef || issueId} has been unlocked.`,
        severity: 'info',
      });
    } else {
      const lockRes = await acquireIssueLock(issueId, engId, engagementActorUser, (activeEngagement as any)?.assignedUsers);
      applyIssueLockPatch(issueId, {
        isLocked: true,
        lockedBy: lockRes.lockedBy,
        lockedAt: lockRes.lockedAt,
      });
      setToastMessage({
        message: `Finding #${target.reportRef || issueId} is now locked for editing.`,
        severity: 'info',
      });
    }
  };

  // Mark Not My Function Issue Handler - Toggles function track between IT and FinOps and routes issue to target-function Pending Staff
  const handleMarkNotAnIssue = async (issueId: string) => {
    if (isSealedByTeamMate) {
      setToastMessage({
        message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        severity: 'warning',
      });
      return;
    }
    const cleanId = extractCleanGuid(issueId).toLowerCase();
    const target = issues.find((i) => i.id === issueId || (cleanId && extractCleanGuid(i.id).toLowerCase() === cleanId));
    if (!target) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];

    const currentFn = (target.function || (target.tech === 'FinOps' ? 'FinOps' : 'IT')) as 'IT' | 'FinOps';
    const nextFn: 'IT' | 'FinOps' = currentFn === 'IT' ? 'FinOps' : 'IT';

    const matchedStaffUser = assignedUsers.find((u: any) => {
      const { baseRole, domain } = getRoleDetails(u.roleId || u.roleName || u.roleAbbr);
      return baseRole === 'auditor' && domain === nextFn;
    });
    const fallbackStaffOwnerName = matchedStaffUser?.displayName || matchedStaffUser?.name || 'Unassigned';

    // Cancel any pending debounced auto-save for this issue before switching function & stage
    if (
      pendingIssueUpdateRef.current &&
      (pendingIssueUpdateRef.current.issue.id === issueId ||
        (cleanId && extractCleanGuid(pendingIssueUpdateRef.current.issue.id).toLowerCase() === cleanId))
    ) {
      if (fieldSaveTimeoutRef.current) {
        clearTimeout(fieldSaveTimeoutRef.current);
        fieldSaveTimeoutRef.current = null;
      }
      pendingIssueUpdateRef.current = null;
    }

    try {
      const res = await dataverseService.toggleIssueFunction(
        issueId,
        engId,
        engagementActorUser,
        nextFn,
        issues,
        assignedUsers
      );
      const nextOwnerName = res?.currentOwner || fallbackStaffOwnerName;
      const unbundled = res?.unbundledSiblings || [];

      markIssuesMutated();
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          const itemGuid = extractCleanGuid(item.id).toLowerCase();
          if (item.id === issueId || (cleanId && itemGuid === cleanId)) {
            return {
              ...item,
              function: nextFn,
              tech: nextFn,
              status: 'Pending Staff' as any,
              currentLevel: 'Pending Staff',
              currentOwner: nextOwnerName,
              currentOwnerId: res?.currentOwnerId || (matchedStaffUser as any)?.systemUserId || matchedStaffUser?.userId || '',
              currentOwnerEmail: res?.currentOwnerEmail || matchedStaffUser?.email || '',
              workflowRemarks: `Function re-assigned from ${currentFn} to ${nextFn} via "Mark Not My Function"; routed to Pending Staff (${nextOwnerName}).`,
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          const unbundledMatch = unbundled.find(
            (u) => u.id === item.id || (itemGuid && extractCleanGuid(u.id).toLowerCase() === itemGuid)
          );
          if (unbundledMatch) {
            return {
              ...item,
              status: unbundledMatch.status,
              currentLevel: unbundledMatch.status,
              currentOwner: unbundledMatch.currentOwner || item.currentOwner,
              currentOwnerId: unbundledMatch.currentOwnerId ?? item.currentOwnerId,
              currentOwnerEmail: unbundledMatch.currentOwnerEmail ?? item.currentOwnerEmail,
              workflowRemarks: unbundledMatch.workflowRemarks || `Report unbundled: returned to ${unbundledMatch.status} following "Mark Not My Function" by ${currentUser?.name || 'Reviewer'}`,
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          return item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      if (unbundled.length > 0 && activeEngagement) {
        (activeEngagement as any).subStatus = 'Audit Report Inprogress';
        (activeEngagement as any).workflowStatus = 'Audit Report Inprogress';
      }

      setToastMessage({
        message:
          unbundled.length > 0
            ? `Function switched to ${nextFn} and routed to Pending Staff (${nextOwnerName}). ${unbundled.length} sibling findings reverted to Manager review.`
            : `Function updated to ${nextFn} and moved to Pending Staff (Owner: ${nextOwnerName}).`,
        severity: 'success',
      });
    } catch (err: any) {
      console.error('[AuditReportStudioView] Failed toggling function in Dataverse:', err);
      setToastMessage({
        title: 'Function Update Failed',
        message: err?.message || 'Unable to update issue function in Dataverse. Please try again.',
        severity: 'error',
      });
    }
  };

  // Call Back Handlers
  const handleOpenCallback = (issueId: string) => {
    if (isSealedByTeamMate) {
      setToastMessage({
        message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        severity: 'warning',
      });
      return;
    }
    setCallbackIssueId(issueId);
    setIsCallbackModalOpen(true);
  };

  const handleConfirmCallback = async (issueId: string, reason: string, targetStatus: string) => {
    try {
      const engId = selectedEngagementId || (activeEngagement as any)?.id;
      const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
      const targetBeforeCb = issues.find(
        (i) => i.id === issueId || extractCleanGuid(i.id) === extractCleanGuid(issueId)
      );
      const wasTargetCompletedBeforeCb =
        String(targetBeforeCb?.status || '').toLowerCase().trim() === 'completed';
      const updated = await dataverseService.callBackIssue(
        issueId,
        engId,
        engagementActorUser,
        reason,
        targetStatus,
        issues,
        assignedUsers
      );
      const unbundled = updated.unbundledSiblings || [];
      markIssuesMutated();
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          if (item.id === issueId || extractCleanGuid(item.id) === extractCleanGuid(issueId)) {
            return {
              ...item,
              status: updated.status,
              currentLevel: updated.status,
              currentOwner: currentUser?.name || 'Reviewer',
              currentOwnerId: currentUser?.userId || '',
              currentOwnerEmail: currentUser?.email || '',
              workflowRemarks: reason,
              callbackReason: reason,
              callbackTimestamp: new Date().toISOString(),
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          const unbundledMatch = unbundled.find(
            (u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id)
          );
          if (unbundledMatch) {
            return {
              ...item,
              status: unbundledMatch.status,
              currentLevel: unbundledMatch.status,
              currentOwner: unbundledMatch.currentOwner || item.currentOwner,
              currentOwnerId: unbundledMatch.currentOwnerId ?? item.currentOwnerId,
              currentOwnerEmail: unbundledMatch.currentOwnerEmail ?? item.currentOwnerEmail,
              workflowRemarks: unbundledMatch.workflowRemarks || `Report unbundled: returned to ${unbundledMatch.status} following Call Back by ${currentUser?.name || 'Reviewer'}`,
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          return item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      if ((unbundled.length > 0 || wasTargetCompletedBeforeCb) && activeEngagement) {
        (activeEngagement as any).subStatus = 'Audit Report Inprogress';
        (activeEngagement as any).workflowStatus = 'Audit Report Inprogress';
      }
      setToastMessage({
        message: unbundled.length > 0
          ? `Issue called back to ${updated.status}. ${unbundled.length} sibling findings updated to ${unbundled[0]?.status || 'Manager Completed'}.`
          : `Issue called back to ${updated.status}: "${reason}"`,
        severity: 'info',
      });
    } catch (err: any) {
      setToastMessage({
        message: err?.message || 'Failed to call back issue.',
        severity: 'error',
      });
    }
  };

  // Pull Issue Forward Handlers (US 103, 104, 105, 137)
  const handleOpenPullIssue = (issueId: string) => {
    if (isSealedByTeamMate) {
      setToastMessage({
        message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        severity: 'warning',
      });
      return;
    }
    const target = issues.find(
      (i) => i.id === issueId || extractCleanGuid(i.id) === extractCleanGuid(issueId)
    );
    if (!target) return;

    const { baseRole } = getRoleDetails(currentRole);
    const callerTier =
      baseRole === 'vp'
        ? 5
        : baseRole === 'director'
          ? 4
          : baseRole === 'manager'
            ? 3
            : baseRole === 'team-coordinator'
              ? 2
              : 1;

    const pullValidation = validatePullIssueFields(target, callerTier);
    if (!pullValidation.isValid) {
      setToastMessage({
        title: 'Pull Issue Blocked',
        message: pullValidation.errorMessage || 'Mandatory fields are empty.',
        severity: 'warning',
      });
      return;
    }

    setPullIssueId(issueId);
    setIsPullModalOpen(true);
  };

  const handleConfirmPullIssue = async (issueId: string, reason: string) => {
    try {
      const engId = selectedEngagementId || (activeEngagement as any)?.id;
      const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
      const updated = await dataverseService.pullIssue(
        issueId,
        engId,
        engagementActorUser,
        reason,
        issues,
        assignedUsers
      );
      markIssuesMutated();
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          if (item.id === issueId || extractCleanGuid(item.id) === extractCleanGuid(issueId)) {
            return {
              ...item,
              status: updated.status,
              currentLevel: updated.status,
              currentOwner: currentUser?.name || 'Reviewer',
              currentOwnerId: currentUser?.userId || '',
              currentOwnerEmail: currentUser?.email || '',
              workflowRemarks: reason,
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          return item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      setToastMessage({
        message: `Issue pulled forward to ${updated.status}: "${reason}"`,
        severity: 'info',
      });
    } catch (err: any) {
      setToastMessage({
        message: err?.message || 'Failed to pull issue forward.',
        severity: 'error',
      });
    }
  };

  // Send To Peer Handlers
  const handleOpenSendTo = (issueId: string) => {
    if (isSealedByTeamMate) {
      setToastMessage({
        message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
        severity: 'warning',
      });
      return;
    }
    setSendToIssueId(issueId);
    setIsSendToModalOpen(true);
  };

  const handleConfirmSendTo = async (issueId: string, recipient: any, remarks: string) => {
    try {
      const engId = selectedEngagementId || (activeEngagement as any)?.id;
      const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
      const updated = await dataverseService.sendToPeer(
        issueId,
        engId,
        engagementActorUser,
        recipient,
        remarks,
        issues,
        assignedUsers
      );
      const unbundled = updated.unbundledSiblings || [];
      markIssuesMutated();
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          if (item.id === issueId || extractCleanGuid(item.id) === extractCleanGuid(issueId)) {
            return {
              ...item,
              status: updated.status,
              currentLevel: updated.status,
              currentOwner: recipient.displayName || recipient.name,
              currentOwnerId: (recipient as any).systemUserId || recipient.userId || recipient.id || '',
              currentOwnerEmail: recipient.email || '',
              workflowRemarks: remarks,
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          const unbundledMatch = unbundled.find(
            (u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id)
          );
          if (unbundledMatch) {
            return {
              ...item,
              status: unbundledMatch.status,
              currentLevel: unbundledMatch.status,
              currentOwner: unbundledMatch.currentOwner || item.currentOwner,
              currentOwnerId: unbundledMatch.currentOwnerId ?? item.currentOwnerId,
              currentOwnerEmail: unbundledMatch.currentOwnerEmail ?? item.currentOwnerEmail,
              workflowRemarks: unbundledMatch.workflowRemarks || `Report unbundled: returned to ${unbundledMatch.status} following handover by ${currentUser?.name || 'Reviewer'}`,
              isLocked: false,
              lockedBy: null,
              lockedAt: null,
            };
          }
          return item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      if (unbundled.length > 0 && unbundled[0]?.status === 'Manager Completed' && activeEngagement) {
        (activeEngagement as any).subStatus = 'Audit Report Inprogress';
        (activeEngagement as any).workflowStatus = 'Audit Report Inprogress';
      }
      setToastMessage({
        message: unbundled.length > 0
          ? `Issue handed over to ${recipient.displayName || recipient.name} (${updated.status}). Sibling findings updated to ${unbundled[0]?.status || 'Manager Completed'}.`
          : `Issue successfully handed over to ${recipient.displayName || recipient.name} (${updated.status}).`,
        severity: 'success',
      });
    } catch (err: any) {
      setToastMessage({
        message: err?.message || 'Failed to send issue to peer.',
        severity: 'error',
      });
    }
  };

  const handleAdvanceWorkflow = async (targetStatus: IssueStatus, remarks?: string): Promise<boolean> => {
    if (!selectedIssue) return false;
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    const roleDetails = getRoleDetails(currentRole);
    const isMgr = roleDetails.baseRole === 'manager';

    const isBusinessResponseSubmit =
      roleDetails.baseRole === 'primary-business-contact' ||
      ((selectedIssue.status || '').toLowerCase().includes('business') && targetStatus === 'Pending Manager');
    if (!isBusinessResponseSubmit) {
      const targetGate =
        targetStatus === 'Pending Business Manager'
          ? validateSubmitToBusinessGate(selectedIssue)
          : isMgr && (targetStatus === 'Manager Completed' || isManagerCompletedStatus(targetStatus))
            ? validateManagerCompletedGate(selectedIssue)
            : validateBaseIssueGate(selectedIssue);
      if (!targetGate.isValid) {
        setToastMessage({
          title: targetGate.dateError ? 'Invalid Remediation Date' : 'Mandatory Fields Required',
          message: targetGate.errorMessage || 'Mandatory fields are missing.',
          severity: 'warning',
        });
        return false;
      }
    }

    try {
      // Flush pending field edits first (skipAutoStatusTransition=true so status only advances once below)
      const pendingKey = getNormIssueKey(selectedIssue.id);
      if (
        pendingIssueUpdateRef.current &&
        getNormIssueKey(pendingIssueUpdateRef.current.issue?.id) === pendingKey
      ) {
        await flushPendingIssueSave(pendingIssueUpdateRef.current.issue, false, {
          skipAutoStatusTransition: true,
        });
      } else if (fieldSaveTimeoutRef.current) {
        clearTimeout(fieldSaveTimeoutRef.current);
        fieldSaveTimeoutRef.current = null;
        pendingIssueUpdateRef.current = null;
      }

      if (selectedIssue.isLocked) {
        await releaseIssueLock(
          selectedIssue.id,
          engId,
          currentUser,
          `Workflow advanced to ${targetStatus}`
        );
      }

      // SC-04 / SS-03: Manager submitting issue completes strictly to Manager Completed (no batch promotion)
      const isManagerWorkflowSubmission =
        isMgr &&
        targetStatus !== 'Pending Business Manager' &&
        targetStatus !== 'In progress Manager' &&
        targetStatus !== 'In Progress Manager' &&
        (selectedIssue.status === 'Pending Manager' ||
          selectedIssue.status === 'In Progress Manager' ||
          selectedIssue.status === 'In progress Manager' ||
          selectedIssue.status === 'Re-evaluation Manager' ||
          selectedIssue.status === 'Pending Staff' ||
          selectedIssue.status === 'Pending TC' ||
          targetStatus === 'Manager Completed' ||
          isManagerCompletedStatus(targetStatus));

      const assignedUsers = (activeEngagement as any)?.assignedUsers || [];

      if (isManagerWorkflowSubmission) {
        const result = await dataverseService.managerSubmitIssueWorkflow(
          selectedIssue.id,
          engId,
          issues,
          remarks,
          engagementActorUser,
          assignedUsers
        );
        markIssuesMutated();
        setIssues((prev) =>
          prev.map((item) => {
            const found = result.updatedIssues.find(
              (u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id)
            );
            return found
              ? {
                ...item,
                ...found,
                title: found.title || item.title,
                criticality: found.criticality || item.criticality,
                testProcedureCode: found.testProcedureCode || item.testProcedureCode,
                status: (found.status || 'Manager Completed') as any,
                currentOwner: found.currentOwner || item.currentOwner,
                isLocked: false,
                lockedBy: null,
              }
              : item;
          })
        );
        setToastMessage({
          message: 'Issue submitted by Manager (Manager Completed).',
          severity: 'success',
        });
        return true;
      }

      // Single issue workflow advancement (Staff -> Pending TC, TC -> Pending Manager, Business -> Pending Manager)
      const updated = await dataverseService.advanceIssueWorkflow(
        selectedIssue.id,
        engId,
        targetStatus,
        remarks,
        engagementActorUser,
        assignedUsers,
        selectedIssue
      );
      markIssuesMutated();
      setIssues((prev) =>
        prev.map((item) =>
          item.id === selectedIssue.id || extractCleanGuid(item.id) === extractCleanGuid(selectedIssue.id)
            ? {
              ...item,
              ...updated,
              title: updated.title || item.title,
              criticality: updated.criticality || item.criticality,
              testProcedureCode: updated.testProcedureCode || item.testProcedureCode,
              status: targetStatus,
              currentOwner: updated.currentOwner || item.currentOwner,
              currentOwnerId: (updated as any).currentOwnerId ?? (updated.currentOwner && updated.currentOwner !== item.currentOwner ? '' : (item as any).currentOwnerId),
              currentOwnerEmail: (updated as any).currentOwnerEmail ?? (updated.currentOwner && updated.currentOwner !== item.currentOwner ? '' : (item as any).currentOwnerEmail),
              isLocked: false,
              lockedBy: null,
              workflowRemarks: remarks
            }
            : item
        )
      );
      setToastMessage({ message: `Workflow status advanced to ${targetStatus}`, severity: 'success' });
      return true;
    } catch (err: any) {
      console.error('[AuditReportStudioView] Error advancing workflow:', err);
      setToastMessage({
        title: 'Submit Failed',
        message: err?.message || `Unable to submit finding to ${targetStatus} in Dataverse. Please try again.`,
        severity: 'error',
      });
      return false;
    }
  };

  const handleTriggerAiSynthesis = () => {
    if (!selectedIssue) return;
    setIsAiSynthesizing(true);
    setTimeout(() => {
      setIsAiSynthesizing(false);
      setIsAiCompareOpen(true);
    }, 1200);
  };

  const handleApplyAiMerge = (mergedFields: Partial<Issue>) => {
    if (!selectedIssue) return;
    const normKey = getNormIssueKey(selectedIssue.id);
    if (normKey) pendingAiEditIssueIdsRef.current.add(normKey);
    const updated = {
      ...selectedIssue,
      ...mergedFields,
      activeAiVersionNumber: (selectedIssue.activeAiVersionNumber || 1) + 1,
    };
    handleUpdateIssue(updated);
    setToastMessage({ message: `Adopted AI synthesis (v${updated.activeAiVersionNumber})`, severity: 'success' });
  };

  const handleCreateNewIssue = async (newIssueData: Partial<Issue>, statusAction?: 'draft' | 'submit'): Promise<boolean> => {
    try {
      const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
      const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
      const orderedExisting = sortIssuesByRules(issues);
      const currentActiveIssues = orderedExisting.filter((i) => !isIssueExcluded(i));
      const currentExcludedIssues = orderedExisting.filter((i) => isIssueExcluded(i));
      const { insertedRefNumber } = insertIssueIntoCriticalityBucket(currentActiveIssues, {
        criticality: newIssueData.criticality,
      } as Issue);

      const created = await createDataverseIssue(
        {
          engagementId: engId,
          ...newIssueData,
          reportRef: insertedRefNumber,
          function: (newIssueData.function === 'FinOps' ? 'FinOps' : 'IT') as 'IT' | 'FinOps'
        } as any,
        currentUser,
        assignedUsers
      );

      const targetStatus = (newIssueData.status as any) || derivePendingStatusForRole(currentRole);
      const rawFn = String(newIssueData.function || 'IT').toUpperCase();
      const targetDomain = rawFn.includes('FIN') ? 'FinOps' : 'IT';
      const resolveRoleAssignee = (roleType: string, domainOverride?: 'IT' | 'FinOps') => {
        const effDomain = domainOverride || targetDomain;
        return (
          assignedUsers.find((u: any) => {
            const { baseRole, domain } = getRoleDetails(u.roleId || u.roleName);
            return baseRole === roleType && domain === effDomain;
          }) ||
          assignedUsers.find((u: any) => {
            const { baseRole, domain } = getRoleDetails(u.roleId || u.roleName);
            return baseRole === roleType && (domain === 'All' || domain === 'General');
          })
        );
      };
      const resolveRoleOwner = (roleType: string, domainOverride?: 'IT' | 'FinOps') => {
        const match = resolveRoleAssignee(roleType, domainOverride);
        return match?.displayName || match?.name;
      };
      const fallbackOwner =
        (targetStatus.includes('Business') && ((newIssueData as any).primaryBusinessOwnerName || (newIssueData as any).accountableContact || 'Business Contact')) ||
        (targetStatus.includes('Ready for Director') && resolveRoleOwner('manager')) ||
        (targetStatus.includes('TC') && resolveRoleOwner('team-coordinator')) ||
        (targetStatus.includes('Manager') && resolveRoleOwner('manager')) ||
        (targetStatus.includes('Director') && resolveRoleOwner('director')) ||
        (targetStatus.includes('VP') && resolveRoleOwner('vp')) ||
        resolveRoleOwner('auditor') ||
        'Unassigned';

      const issueToAdd: Issue = created?.issue || {
        id: created?.iar_issuesid || `ISSUE-${Date.now().toString().slice(-4)}`,
        jobId: engId,
        engagementId: engId,
        title: newIssueData.title || 'New Audit Finding',
        testProcedureCode: newIssueData.testProcedureCode || '',
        criticality: (newIssueData.criticality || '') as any,
        status: targetStatus,
        currentLevel: targetStatus,
        currentOwner: created?.currentOwner || fallbackOwner,
        issueNarrative: (newIssueData as any).issueNarrative || '',
        rootCause: (newIssueData as any).rootCause || '',
        impact: (newIssueData as any).impact || '',
        recommendation: (newIssueData as any).recommendation || '',
        accountableContact: (newIssueData as any).accountableContact || '',
        agreedRemediationDate: (newIssueData as any).agreedRemediationDate || '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        activeAiVersionNumber: newIssueData.activeAiVersionNumber || 1,
        reportRef: insertedRefNumber,
        reportReference: insertedRefNumber,
        ...newIssueData,
      };

      const unbundledSet = new Set(
        (created?.unbundledSiblingIds || []).map((id: string) => id.toLowerCase())
      );

      const syncedCurrentActive = currentActiveIssues.map((sib) => {
        const sibId = String(sib.id || '').replace(/[{}]/g, '').toLowerCase();
        if (unbundledSet.has(sibId)) {
          const sibDomain: 'IT' | 'FinOps' =
            String(sib.function || (sib as any).tech || '').toUpperCase().includes('FIN')
              ? 'FinOps'
              : 'IT';
          const sibMgr = resolveRoleAssignee('manager', sibDomain);
          return {
            ...sib,
            status: 'Manager Completed' as any,
            currentLevel: 'Manager Completed',
            currentOwner: (sibMgr?.displayName || sibMgr?.name) || sib.currentOwner,
            currentOwnerId: (sibMgr as any)?.systemUserId || sibMgr?.userId || sib.currentOwnerId,
            currentOwnerEmail: sibMgr?.email || sib.currentOwnerEmail,
            isLocked: false,
            lockedBy: null,
            lockedAt: null,
          };
        }
        return sib;
      });
      if (unbundledSet.size > 0 && activeEngagement) {
        (activeEngagement as any).subStatus = 'Audit Report Inprogress';
        (activeEngagement as any).workflowStatus = 'Audit Report Inprogress';
      }

      const { nextActiveIssues } = insertIssueIntoCriticalityBucket(syncedCurrentActive, issueToAdd);
      const newIssues = [...nextActiveIssues, ...currentExcludedIssues];
      const normNewId = (extractCleanGuid(issueToAdd.id) || String(issueToAdd.id || '')).toLowerCase();
      if (normNewId) {
        recentCreatedIssuesRef.current.set(normNewId, {
          issue: issueToAdd,
          engId,
          createdAtMs: Date.now(),
        });
      }
      syncPersistedBaseline(newIssues);
      updateIssuesAndSync(newIssues);
      setSelectedIssueId(issueToAdd.id);

      if (activeEngagement) {
        setActiveEngagement({
          ...activeEngagement,
          issuesList: newIssues,
          status: (activeEngagement as any).status === 'Not Started' ? 'In Progress' : (activeEngagement as any).status,
          subStatus: 'Audit Report Inprogress',
          workflowStatus: 'Audit Report Inprogress'
        } as any);
      }

      const isSubmitted = statusAction === 'submit';
      setToastMessage({
        title: isSubmitted ? 'Finding Submitted Successfully' : 'Finding Added to Queue',
        message: `Finding #${issueToAdd.id} (${stripHtmlToText(issueToAdd.title)}) recorded in ${targetStatus}.`,
        severity: 'success',
      });
      return true;
    } catch (err: any) {
      console.error('[AuditReportStudioView] Error creating finding in Dataverse:', err);
      setToastMessage({
        title: 'Error Saving Finding',
        message: err?.message || 'Could not persist finding to Dataverse.',
        severity: 'error',
      });
      return false;
    }
  };

  const handleAddComment = async (fieldKey: string, fieldLabel: string, content: string, taggedUser?: CommentUser) => {
    if (!selectedIssue) return;

    const engUsers: any[] = Array.isArray((activeEngagement as any)?.assignedUsers)
      ? (activeEngagement as any).assignedUsers
      : [];
    const cEmail = (currentUser?.email || '').trim().toLowerCase();
    const cId = (currentUser?.userId || '').replace(/[{}]/g, '').trim().toLowerCase();
    const cName = (currentUser?.name || '').trim().toLowerCase();
    const matchedEngUser = engUsers.find((u: any) => {
      const uEmail = String(u.email || '').trim().toLowerCase();
      const uId = String(u.systemUserId || u.userId || u.id || '').replace(/[{}]/g, '').trim().toLowerCase();
      const uName = String(u.displayName || u.name || '').trim().toLowerCase();
      return (cEmail && uEmail === cEmail) || (cId && uId === cId) || (cName && uName === cName);
    });
    const resolvedEngCommentRole = matchedEngUser?.roleName || currentRole || undefined;

    try {
      const newComment = await dataverseService.addComment({
        issueId: selectedIssue.id,
        engagementId: activeEngagement?.id || selectedIssue.engagementId,
        fieldKey,
        content,
        authorId: currentUser?.userId || 'USR-001',
        authorName: currentUser?.name || 'Current Auditor',
        authorEmail: currentUser?.email,
        authorRole: resolvedEngCommentRole,
        taggedUserId: taggedUser?.userId,
        taggedUserName: taggedUser?.name,
        taggedUserEmail: (taggedUser as any)?.email,
        engagementName: (activeEngagement as any)?.engagementName || activeEngagement?.engagement || (activeEngagement as any)?.fileName,
        issueTitle: selectedIssue.title,
      });

      setComments((prev) => [
        ...prev,
        {
          ...newComment,
          authorRole: (newComment as any).authorRole || resolvedEngCommentRole,
        },
      ]);
      setToastMessage({ message: `Comment posted on ${fieldLabel}`, severity: 'info' });
    } catch (err: any) {
      console.error('[AuditReportStudioView] Error adding comment:', err);
      setToastMessage({ message: `Failed to post comment: ${err?.message || 'Dataverse error'}`, severity: 'error' });
    }
  };

  const handleResolveComment = async (commentId: string) => {
    try {
      const resolved = await dataverseService.resolveComment(
        commentId,
        currentUser?.userId || 'USR-001',
        currentUser?.name || 'Reviewer'
      );
      setComments((prev) =>
        prev.map((c) =>
          c.commentId === commentId
            ? {
              ...c,
              isResolved: true,
              resolvedById: resolved.resolvedById || currentUser?.userId || 'USR-001',
              resolvedByName: currentUser?.name || resolved.resolvedByName || 'Reviewer',
              resolvedAt: resolved.resolvedAt || new Date().toISOString(),
            }
            : c
        )
      );
      setToastMessage({ message: 'Comment thread marked as done', severity: 'info' });
    } catch (err: any) {
      console.error('[AuditReportStudioView] Error resolving comment:', err);
      setToastMessage({ message: `Failed to resolve comment: ${err?.message || 'Dataverse error'}`, severity: 'error' });
    }
  };

  // Report-Level Action Handlers
  const [reportRemarksConfig, setReportRemarksConfig] = useState<{
    isOpen: boolean;
    title: string;
    actionLabel: string;
    currentStatus?: string;
    targetStatus: string;
    actionType: 'submit-director' | 'submit-business' | 'submit-vp' | 'sign-off';
  } | null>(null);

  const validateReportBatchGate = (batchIssues: Issue[], actionLabel: string): boolean => {
    for (const iss of batchIssues) {
      const res = validateManagerCompletedGate(iss);
      if (!res.isValid) {
        const refLabel = iss.reportRef || (iss as any).reportReference || iss.id;
        setToastMessage({
          title: `Cannot ${actionLabel}`,
          message: `Ref #${refLabel} (${stripHtmlToText(iss.title) || 'Finding'}): ${res.errorMessage || 'Mandatory fields are missing.'}`,
          severity: 'warning',
        });
        return false;
      }
    }
    return true;
  };

  const flushPendingWorkpaperBeforeBatch = async () => {
    if (pendingIssueUpdateRef.current) {
      await flushPendingIssueSave(pendingIssueUpdateRef.current.issue, false, {
        skipAutoStatusTransition: true,
        throwOnError: false,
      });
    } else if (fieldSaveTimeoutRef.current) {
      clearTimeout(fieldSaveTimeoutRef.current);
      fieldSaveTimeoutRef.current = null;
    }
    if (inFlightSavePromiseRef.current) {
      await inFlightSavePromiseRef.current.catch(() => {});
    }
  };

  const handleManagerSubmitToDirector = async (remarks?: string): Promise<boolean> => {
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
    if (!validateReportBatchGate(activeIssues, 'Submit to Director')) {
      return false;
    }
    await flushPendingWorkpaperBeforeBatch();
    try {
      const updatedList = await dataverseService.batchAdvanceEngagementIssues(
        engId,
        activeIssues,
        'Pending Director',
        remarks || `Audit Report batch submitted to Audit Director by ${currentUser?.name || 'Manager'}`,
        engagementActorUser,
        assignedUsers
      );
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          const found = updatedList.find((u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id));
          return found
            ? {
              ...item,
              ...found,
              title: found.title || item.title,
              criticality: found.criticality || item.criticality,
              testProcedureCode: found.testProcedureCode || item.testProcedureCode,
              status: 'Pending Director' as IssueStatus,
              currentLevel: 'Pending Director',
              currentOwner: found.currentOwner || item.currentOwner,
              currentOwnerId: (found as any).currentOwnerId ?? item.currentOwnerId,
              currentOwnerEmail: (found as any).currentOwnerEmail ?? item.currentOwnerEmail,
              isLocked: false,
              lockedBy: null,
              lockedAt: null
            }
            : item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      setToastMessage({
        message: 'Audit Report successfully submitted to Audit Director for review.',
        severity: 'success',
      });
      return true;
    } catch (err: any) {
      setToastMessage({
        message: `Failed to submit to Director: ${err?.message || 'Dataverse error'}`,
        severity: 'error',
      });
      return false;
    }
  };

  const handleDirectorSubmitToBusiness = async (remarks?: string): Promise<boolean> => {
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
    try {
      const updatedList = await dataverseService.batchAdvanceEngagementIssues(
        engId,
        issues,
        'Pending Business',
        remarks || `Audit findings submitted to Business Management by ${currentUser?.name || 'Director'}`,
        engagementActorUser,
        assignedUsers
      );
      setIssues((prev) =>
        prev.map((item) => {
          const found = updatedList.find((u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id));
          return found
            ? {
              ...item,
              ...found,
              title: found.title || item.title,
              criticality: found.criticality || item.criticality,
              testProcedureCode: found.testProcedureCode || item.testProcedureCode,
              status: 'Pending Business',
              currentOwner: found.currentOwner || item.primaryBusinessOwnerName || item.accountableContact || 'Business Owner',
              businessResponseStatus: 'Pending with Business',
              businessResponseRequested: true,
              workflowRemarks: remarks || 'Submitted to Business Management',
              isLocked: false,
              lockedBy: null
            } as any
            : item;
        })
      );
      if (activeEngagement) {
        (activeEngagement as any).businessResponseRequested = true;
      }
      setToastMessage({
        message: 'Findings submitted to Business Management for formal response.',
        severity: 'success',
      });
      return true;
    } catch (err: any) {
      setToastMessage({
        message: `Failed to submit to Business: ${err?.message || 'Dataverse error'}`,
        severity: 'error',
      });
      return false;
    }
  };

  // Business Management Response On-Behalf Submission Handler
  const handleSaveBusinessResponseOnBehalf = async (
    issueId: string,
    responseData: { reason: string; response: string; attachment?: string; attachmentFile?: File | null }
  ) => {
    const cleanId = extractCleanGuid(issueId).toLowerCase();
    const target = issues.find((i) => i.id === issueId || (cleanId && extractCleanGuid(i.id).toLowerCase() === cleanId));
    if (!target) return;
    const engId = selectedEngagementId || (activeEngagement as any)?.id || '';
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];

    try {
      // Flush any queued field edits first so they don't later overwrite the on-behalf response
      if (
        pendingIssueUpdateRef.current &&
        getNormIssueKey(pendingIssueUpdateRef.current.issue?.id) === getNormIssueKey(issueId)
      ) {
        await flushPendingIssueSave(pendingIssueUpdateRef.current.issue, false);
      }

      const updated = await dataverseService.saveBusinessResponseOnBehalf(
        issueId,
        engId,
        engagementActorUser,
        {
          businessManagementResponse: responseData.response,
          businessManagementReason: responseData.reason,
          businessManagementAttachment: responseData.attachment,
          attachmentFile: responseData.attachmentFile || null,
        },
        target,
        assignedUsers
      );

      markIssuesMutated();
      setIssues((prev) => {
        const next = prev.map((i) =>
          i.id === issueId || (cleanId && extractCleanGuid(i.id).toLowerCase() === cleanId)
            ? updated
            : i
        );
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = next;
        }
        if (activeEngagement) {
          (activeEngagement as any).issuesList = next;
        }
        return next;
      });
      syncPersistedBaseline([updated]);
      setPersistedSaveTick((t) => t + 1);

      const isPendingBiz =
        target.status === 'Pending Business' ||
        target.status === 'Pending Business Manager' ||
        (target as any).currentLevel === 'Pending Business' ||
        (target as any).currentLevel === 'Pending Business Manager';
      setToastMessage({
        message: isPendingBiz
          ? 'Business response saved on-behalf. Finding moved to In Progress Manager.'
          : 'Business response saved on-behalf successfully.',
        severity: 'success',
      });
    } catch (err: any) {
      console.error('[AuditReportStudioView] Failed saving business response on behalf:', err);
      setToastMessage({
        title: 'Save Failed',
        message: err?.message || 'Unable to save business response in Dataverse. Please try again.',
        severity: 'error',
      });
      throw err;
    }
  };

  const handleDirectorSubmitToVP = async (remarks?: string): Promise<boolean> => {
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
    const scopedIssues = activeIssues.filter((i) => isSameFunctionForRole(i, currentRole));
    if (scopedIssues.length === 0 || !validateReportBatchGate(scopedIssues, 'Submit to VP')) {
      return false;
    }
    await flushPendingWorkpaperBeforeBatch();
    try {
      const updatedList = await dataverseService.batchAdvanceEngagementIssues(
        engId,
        scopedIssues,
        'Pending VP',
        remarks || `Escalated to Vice President by ${currentUser?.name || 'Director'}`,
        engagementActorUser,
        assignedUsers
      );
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          const found = updatedList.find((u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id));
          return found
            ? {
              ...item,
              ...found,
              title: found.title || item.title,
              criticality: found.criticality || item.criticality,
              testProcedureCode: found.testProcedureCode || item.testProcedureCode,
              status: 'Pending VP' as IssueStatus,
              currentLevel: 'Pending VP',
              currentOwner: found.currentOwner || item.currentOwner,
              currentOwnerId: (found as any).currentOwnerId ?? item.currentOwnerId,
              currentOwnerEmail: (found as any).currentOwnerEmail ?? item.currentOwnerEmail,
              isLocked: false,
              lockedBy: null,
              lockedAt: null
            }
            : item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      setToastMessage({
        message: `${roleDetails.domain !== 'All' && roleDetails.domain !== 'General' ? `${roleDetails.domain} ` : ''}Audit Report findings successfully escalated to Vice President for sign-off.`,
        severity: 'success',
      });
      return true;
    } catch (err: any) {
      setToastMessage({
        message: `Failed to submit to VP: ${err?.message || 'Dataverse error'}`,
        severity: 'error',
      });
      return false;
    }
  };

  const handleSignOffAuditReport = async (remarks?: string): Promise<boolean> => {
    const engId = selectedEngagementId || (activeEngagement as any)?.id;
    const assignedUsers = (activeEngagement as any)?.assignedUsers || [];
    const scopedIssues = activeIssues.filter((i) => isSameFunctionForRole(i, currentRole));
    if (scopedIssues.length === 0 || !validateReportBatchGate(scopedIssues, 'Sign Off')) {
      return false;
    }
    await flushPendingWorkpaperBeforeBatch();
    const isExecStarted = Boolean(
      String((activeEngagement as any)?.subStatus || '').toLowerCase().includes('executive') ||
        String((activeEngagement as any)?.workflowStatus || '').toLowerCase().includes('executive')
    );
    try {
      const { updatedIssues, allEngagementCompleted, reportStatus } = await dataverseService.signOffAuditReport(
        engId,
        scopedIssues,
        engagementActorUser,
        remarks || `Audit report officially completed and signed off by ${currentUser?.name || 'Reviewer'}`,
        assignedUsers,
        isExecStarted,
        issues
      );
      setIssues((prev) => {
        const nextList = prev.map((item) => {
          const found = updatedIssues.find((u) => u.id === item.id || extractCleanGuid(u.id) === extractCleanGuid(item.id));
          return found
            ? {
              ...item,
              ...found,
              title: found.title || item.title,
              criticality: found.criticality || item.criticality,
              testProcedureCode: found.testProcedureCode || item.testProcedureCode,
              status: 'Completed' as IssueStatus,
              currentLevel: 'Completed',
              currentOwner: found.currentOwner || 'QA Archive',
              currentOwnerId: '',
              currentOwnerEmail: '',
              isLocked: false,
              lockedBy: null,
              lockedAt: null
            }
            : item;
        });
        if (activeEngagementRef.current) {
          (activeEngagementRef.current as any).issuesList = nextList;
        }
        return nextList;
      });
      if (allEngagementCompleted && activeEngagement) {
        const nextEngLabel = reportStatus === 822500002 ? 'Executive Report Inprogress' : 'Audit Report Completed';
        (activeEngagement as any).subStatus = nextEngLabel;
        (activeEngagement as any).workflowStatus = nextEngLabel;
      }
      const fnDomain = roleDetails.domain !== 'All' && roleDetails.domain !== 'General' ? roleDetails.domain : '';
      setToastMessage({
        message: allEngagementCompleted
          ? 'Audit Report officially signed off for all functions!'
          : `${fnDomain || 'Track'} Audit Report signed off! Waiting for remaining function track to complete.`,
        severity: 'success',
      });
      return true;
    } catch (err: any) {
      setToastMessage({
        message: `Failed to sign off report: ${err?.message || 'Dataverse error'}`,
        severity: 'error',
      });
      return false;
    }
  };

  // Calculate field comment counts for the selected issue
  const commentCounts = comments.reduce<Record<string, number>>((acc, c) => {
    if (!c.isResolved) {
      acc[c.fieldKey] = (acc[c.fieldKey] || 0) + 1;
    }
    return acc;
  }, {});

  const roleDetails = getRoleDetails(currentRole);
  const isDirector = roleDetails.baseRole === 'director';
  const isVP = roleDetails.baseRole === 'vp';
  const isManager = roleDetails.baseRole === 'manager';

  // RL-01 / RL3 / MR2:
  // - Manager Submit to Director checks ALL active issues across IT + FinOps strictly = Manager Completed (not beyond)
  // - Director & VP actions scope strictly to caller's Function (IT vs FinOps) across Pending/In progress/Re-evaluation (+ Director Completed for Director)
  const functionIssues = useMemo(
    () => activeIssues.filter((i) => isSameFunctionForRole(i, currentRole)),
    [activeIssues, currentRole]
  );
  const functionHasCritical = useMemo(
    () =>
      functionIssues.some(
        (i) => String(i.criticality || (i as any).severity || '').trim().toLowerCase() === 'critical'
      ),
    [functionIssues]
  );

  const allReadyForDirector =
    activeIssues.length > 0 &&
    activeIssues.every((i) => isManagerCompletedStatus(i.status));
  const hasHigherTierBlockingReport = activeIssues.some((i) => {
    const s = String(i.status || '').toLowerCase().trim();
    return (
      s.includes('director') ||
      isDirectorCompletedStatus(s) ||
      s.includes('vp') ||
      s === 'completed' ||
      s === 'signed off'
    );
  });

  const allFunctionAtDirectorStage =
    functionIssues.length > 0 &&
    functionIssues.every((i) => {
      const s = String(i.status || '').toLowerCase().trim();
      return (
        s === 'pending director' ||
        s === 'in progress director' ||
        s === 're-evaluation director' ||
        s === 'director completed'
      );
    });

  const allFunctionAtVpStage =
    functionIssues.length > 0 &&
    functionIssues.every((i) => {
      const s = String(i.status || '').toLowerCase().trim();
      return (
        s === 'pending vp' ||
        s === 'in progress vp' ||
        s === 're-evaluation vp'
      );
    });

  const allCompleted =
    activeIssues.length > 0 &&
    activeIssues.every((i) => i.status === 'Completed' || i.status === 'Signed Off');
  const isCallerFunctionCompleted =
    !allCompleted &&
    functionIssues.length > 0 &&
    functionIssues.every((i) => i.status === 'Completed' || i.status === 'Signed Off');
  const callerDomainLabel =
    roleDetails.domain === 'IT' || roleDetails.domain === 'FinOps' ? roleDetails.domain : '';

  const readyIssuesCount = activeIssues.filter((i) => isManagerCompletedStatus(i.status)).length;
  const isPreDirectorStage = activeIssues.length === 0 || !allCompleted;

  const callbackTargetIssue = issues.find((i) => i.id === callbackIssueId) || null;
  const pullTargetIssue = issues.find((i) => i.id === pullIssueId) || null;
  const sendToTargetIssue = issues.find((i) => i.id === sendToIssueId) || null;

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
      <AuditReportHeaderToolbar
        onBack={() => { void handleNavigateAwayFromStudio('queue'); }}
        engagementTitle={
          (activeEngagement as any)?.fileName ||
          (activeEngagement as any)?.engagement ||
          selectedEngagementId ||
          'Audit Report'
        }
        isUnassignedAdmin={isUnassignedAdmin}
        isManager={isManager}
        isDirector={isDirector}
        isVP={isVP}
        isPreDirectorStage={isPreDirectorStage}
        allReadyForDirector={allReadyForDirector}
        hasHigherTierBlockingReport={hasHigherTierBlockingReport}
        allFunctionAtDirectorStage={allFunctionAtDirectorStage}
        allFunctionAtVpStage={allFunctionAtVpStage}
        isCallerFunctionCompleted={isCallerFunctionCompleted}
        callerDomainLabel={callerDomainLabel}
        allCompleted={allCompleted}
        hasCriticalFinding={isDirector || isVP ? functionHasCritical : hasCriticalFinding}
        readyIssuesCount={readyIssuesCount}
        totalActiveIssuesCount={activeIssues.length}
        onManagerSubmitToDirector={() => {
          if (isSealedByTeamMate) {
            setToastMessage({
              message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
              severity: 'warning',
            });
            return false;
          }
          if (allReadyForDirector) {
            return handleManagerSubmitToDirector();
          }
          setToastMessage({
            message: hasHigherTierBlockingReport
              ? 'Call Back any Director/VP findings first so every active issue is Manager Completed before submitting to Director.'
              : `Cannot submit batch yet: Complete Manager review on all active issues first (${readyIssuesCount} of ${activeIssues.length} ready).`,
            severity: 'info',
          });
          return false;
        }}
        onOpenSubmitToDirectorRemarks={() => {
          if (isSealedByTeamMate) {
            setToastMessage({
              message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
              severity: 'warning',
            });
            return;
          }
          if (allReadyForDirector) {
            setReportRemarksConfig({
              isOpen: true,
              title: 'Submit Audit Report to Audit Director',
              actionLabel: 'Submit to Director',
              currentStatus: 'Manager Completed',
              targetStatus: 'Pending Director',
              actionType: 'submit-director',
            });
          } else {
            setToastMessage({
              message: hasHigherTierBlockingReport
                ? 'Call Back any Director/VP findings first so every active issue is Manager Completed before submitting to Director.'
                : `Cannot submit batch yet: Complete Manager review on all active issues first (${readyIssuesCount} of ${activeIssues.length} ready).`,
              severity: 'info',
            });
          }
        }}
        onDirectorSubmitToVP={() => {
          if (isSealedByTeamMate) {
            setToastMessage({
              message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
              severity: 'warning',
            });
            return false;
          }
          return handleDirectorSubmitToVP();
        }}
        onOpenSubmitToVPRemarks={() => {
          if (isSealedByTeamMate) {
            setToastMessage({
              message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
              severity: 'warning',
            });
            return;
          }
          setReportRemarksConfig({
            isOpen: true,
            title: 'Submit Audit Report to Vice President',
            actionLabel: 'Submit to VP',
            currentStatus: 'Pending Director',
            targetStatus: 'Pending VP',
            actionType: 'submit-vp',
          });
        }}
        onSignOffAuditReport={() => {
          if (isSealedByTeamMate) {
            setToastMessage({
              message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
              severity: 'warning',
            });
            return false;
          }
          return handleSignOffAuditReport();
        }}
        onOpenSignOffRemarks={() => {
          if (isSealedByTeamMate) {
            setToastMessage({
              message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
              severity: 'warning',
            });
            return;
          }
          setReportRemarksConfig({
            isOpen: true,
            title: isVP ? 'Executive Sign-Off & Seal (VP)' : 'Official Audit Report Sign-Off & Seal',
            actionLabel: 'Sign Off',
            currentStatus: isVP ? 'Pending VP' : 'Pending Director',
            targetStatus: 'Completed',
            actionType: 'sign-off',
          });
        }}
        hasSelectedIssue={Boolean(selectedIssue)}
        onDownloadReport={async (format) => {
          if (format === 'docx' && !allCompleted) {
            setToastMessage({
              message: 'Word (.docx) download is available once the Audit Report is Completed.',
              severity: 'warning',
            });
            return;
          }
          const engTitle =
            (activeEngagement as any)?.engagementName ||
            (activeEngagement as any)?.fileName ||
            (activeEngagement as any)?.engagement ||
            'Audit Report';
          const entityName =
            (activeEngagement as any)?.plant ||
            (activeEngagement as any)?.auditableEntity ||
            (activeEngagement as any)?.plantLocation ||
            engTitle ||
            'GA&A Internal Audit';
          try {
            const result =
              format === 'pdf'
                ? downloadAuditReportPdf({
                    issues,
                    selectedIssue,
                    engagementTitle: engTitle,
                    auditableEntityName: entityName,
                  })
                : await downloadAuditReportDocx({
                    issues,
                    selectedIssue,
                    engagementTitle: engTitle,
                    auditableEntityName: entityName,
                  });
            if (!result.downloaded) {
              setToastMessage({
                message: result.reason || `Unable to download Audit Report ${format.toUpperCase()}.`,
                severity: 'warning',
              });
            } else {
              setToastMessage({
                title: format === 'pdf' ? 'PDF Downloaded' : 'Word Document Downloaded',
                message: `Downloaded ${result.fileName} (${result.count} ${result.count === 1 ? 'issue' : 'issues'}).`,
                severity: 'success',
              });
            }
          } catch (err: any) {
            console.error(`[AuditReportStudioView] ${format.toUpperCase()} download failed:`, err);
            setToastMessage({
              message: err?.message || `Failed to generate Audit Report ${format.toUpperCase()}.`,
              severity: 'error',
            });
          }
        }}
        onOpenExecutiveReport={() => { void handleNavigateAwayFromStudio('executive-studio'); }}
        onOpenWorkflowModal={() => {
          setWorkflowScope('report');
          setIsWorkflowModalOpen(true);
        }}
        onOpenAuditTrailLogs={() => {
          setLogsScope('report');
          setIsLogsOpen(true);
        }}
      />

      {/* Main Studio Body: 3-Pane Layout */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          overflow: 'hidden',
          position: 'relative',
          userSelect: isDraggingSplitter2 ? 'none' : 'auto',
          backgroundColor: '#F4F6F8',
        }}
      >
        {/* ============================================================== */}
        {/* PANE 1: Master Issue Cards List (Fixed 24%, Collapsible to 36px) */}
        {/* ============================================================== */}
        <div
          style={{
            flexGrow: isPane2Collapsed && isPane3Collapsed ? 1 : 0,
            flexShrink: 0,
            flexBasis: isPane1Collapsed
              ? '36px'
              : isPane2Collapsed && isPane3Collapsed
                ? 'auto'
                : `${pane1WidthPct}%`,
            width: isPane1Collapsed
              ? '36px'
              : isPane2Collapsed && isPane3Collapsed
                ? 'auto'
                : `${pane1WidthPct}%`,
            minWidth: isPane1Collapsed ? '36px' : '180px',
            maxWidth: isPane2Collapsed && isPane3Collapsed ? 'none' : `${pane1WidthPct}%`,
            height: '100%',
            overflow: 'hidden',
            backgroundColor: '#F4F6F8',
            boxShadow: '3px 0 10px rgba(0, 0, 0, 0.10)',
            zIndex: 10,
            position: 'relative',
          }}
        >
          <FindingNavigator
            issues={issues}
            selectedIssueId={selectedIssueId}
            onSelectIssue={handleSelectIssueWithFlush}
            onReorderIssues={handleReorderIssues}
            onOpenCreateDialog={() => {
              if (isSealedByTeamMate) {
                setToastMessage({
                  message: 'Locked permanently: Executive Summary has been Pushed to Teammate.',
                  severity: 'warning',
                });
                return;
              }
              if (isUnassignedAdmin) {
                setToastMessage({
                  message: 'Administrator Oversight Mode (Read-Only): To add a finding, use "Impersonate User" to act on behalf of an assigned auditor.',
                  severity: 'info'
                });
                return;
              }
              setIsCreateOpen(true);
            }}
            onIncludeIssue={handleIncludeIssue}
            canReorder={!isUnassignedAdmin && !isSealedByTeamMate}
            userRole={currentRole}
            isUnassignedAdmin={isUnassignedAdmin}
            isAdmin={false}
            isCollapsed={isPane1Collapsed}
            onToggleCollapse={setIsPane1Collapsed}
          />
        </div>

        {/* ============================================================== */}
        {/* PANE 2: Form Editor / Finding Workpaper Card                   */}
        {/* ============================================================== */}
        <div
          style={{
            flexGrow: isPane3Collapsed ? 1 : 0,
            flexShrink: isPane3Collapsed ? 1 : 0,
            flexBasis: isPane2Collapsed
              ? '36px'
              : isPane3Collapsed
                ? 'auto'
                : `${pane2Width}%`,
            width: isPane2Collapsed
              ? '36px'
              : isPane3Collapsed
                ? 'auto'
                : `${pane2Width}%`,
            minWidth: isPane2Collapsed ? '36px' : '220px',
            height: '100%',
            maxHeight: '100%',
            minHeight: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: '#ffffff',
            boxShadow: '2px 0 8px rgba(0, 0, 0, 0.05)',
            zIndex: 5,
            position: 'relative',
          }}
        >
          {selectedIssue ? (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', height: '100%', maxHeight: '100%', overflow: 'hidden', backgroundColor: '#ffffff' }}>
              <FindingWorkpaperCard
                issue={selectedIssue}
                onUpdateIssue={handleUpdateIssue}
                onSaveWorkpaper={handleSaveWorkpaperDraft}
                persistedSaveTick={persistedSaveTick}
                onOpenAiCompare={() => setIsAiCompareOpen(true)}
                onOpenLogs={() => {
                  setLogsScope('issue');
                  setIsLogsOpen(true);
                }}
                onOpenWorkflow={() => {
                  setWorkflowScope('issue');
                  setIsWorkflowModalOpen(true);
                }}
                comments={comments}
                onAddComment={handleAddComment}
                onResolveComment={handleResolveComment}
                commentCounts={commentCounts}
                isAiSynthesizing={isAiSynthesizing}
                onTriggerAiSynthesis={handleTriggerAiSynthesis}
                canEdit={canEdit}
                isCrossFunction={isCrossFunction}
                editRestrictionReason={editRestrictionReason}
                onExcludeIssue={handleMarkExcludeIssue}
                onIncludeIssue={handleIncludeIssue}
                onToggleLock={handleToggleLock}
                onAcquireLock={handleAcquireLock}
                onOpenCallback={handleOpenCallback}
                onOpenPullIssue={handleOpenPullIssue}
                onOpenSendTo={handleOpenSendTo}
                onMarkNotAnIssue={handleMarkNotAnIssue}
                isCollapsed={isPane2Collapsed}
                onToggleCollapse={setIsPane2Collapsed}
                currentUser={currentUser || undefined}
                assignedUsers={(activeEngagement as any)?.assignedUsers || []}
                isAdmin={false}
                onAdvanceWorkflow={handleAdvanceWorkflow}
                userRole={currentRole}
                hasCriticalFinding={hasCriticalFinding}
                testProcedureOptions={testProcedureOptions}
                onSaveBusinessResponseOnBehalf={handleSaveBusinessResponseOnBehalf}
              />
            </div>
          ) : issues.length === 0 ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
              No findings available in this engagement. Click &ldquo;Add Finding&rdquo; to create one.
            </div>
          ) : (
            <div
              style={{
                flex: 1,
                backgroundColor: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px',
                textAlign: 'center',
                color: '#64748b',
                gap: '6px',
              }}
            >
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#1E293B' }}>
                No Finding Selected ({activeIssues.length} Active {activeIssues.length === 1 ? 'Issue' : 'Issues'} in Report)
              </div>
              <div style={{ fontSize: '12px', color: '#64748B' }}>
                Select a finding from the left pane to view or edit its workpaper, or inspect all {activeIssues.length} active {activeIssues.length === 1 ? 'issue' : 'issues'} in the report preview.
              </div>
            </div>
          )}
        </div>

        {/* SPLITTER 2 (between Pane 2 and Pane 3) */}
        {!isPane2Collapsed && !isPane3Collapsed && (
          <StudioPaneSplitter
            isDragging={isDraggingSplitter2}
            onMouseDown={(e) => {
              e.preventDefault();
              setIsDraggingSplitter2(true);
            }}
          />
        )}

        {/* ============================================================== */}
        {/* PANE 3: Live HTML PDF-Style Report Preview                      */}
        {/* ============================================================== */}
        <div
          style={{
            flexGrow: isPane3Collapsed ? 0 : 1,
            flexShrink: isPane3Collapsed ? 0 : 1,
            flexBasis: isPane3Collapsed ? '36px' : 'auto',
            width: isPane3Collapsed ? '36px' : 'auto',
            minWidth: isPane3Collapsed ? '36px' : '280px',
            maxWidth: isPane3Collapsed ? '36px' : 'none',
            height: '100%',
            overflow: 'hidden',
            backgroundColor: '#E8EDF2',
          }}
        >
          <AuditReportPreviewPane
            issues={issues}
            selectedIssue={selectedIssue}
            isCollapsed={isPane3Collapsed}
            onToggleCollapse={setIsPane3Collapsed}
            onIncludeIssue={handleIncludeIssue}
            canIncludeSelectedIssue={Boolean(
              selectedIssue &&
                canEdit &&
                !isUnassignedAdmin &&
                !isSealedByTeamMate &&
                isSameFunctionForRole(selectedIssue, currentRole)
            )}
            includeBlockedReason={
              isSealedByTeamMate
                ? 'Locked permanently: Executive Summary has been Pushed to Teammate.'
                : isUnassignedAdmin
                  ? 'Administrator Oversight Mode (Read-Only): Use Impersonate User to restore this finding.'
                  : selectedIssue && !isSameFunctionForRole(selectedIssue, currentRole)
                    ? `Include Issue is restricted to ${selectedIssue.function || (selectedIssue.tech === 'FinOps' ? 'FinOps' : 'IT')} reviewers.`
                    : undefined
            }
            engagementFileName={
              (activeEngagement as any)?.engagementName ||
              (activeEngagement as any)?.fileName ||
              (activeEngagement as any)?.engagement ||
              'Audit Report'
            }
            auditableEntityName={
              (activeEngagement as any)?.plant ||
              (activeEngagement as any)?.auditableEntity ||
              (activeEngagement as any)?.plantLocation ||
              (activeEngagement as any)?.engagementName ||
              'GA&A Internal Audit'
            }
          />
        </div>
      </div>

      {/* Studio Dialogs & Modals Container */}
      <StudioDialogContainer
        isWorkflowModalOpen={isWorkflowModalOpen}
        onCloseWorkflowModal={() => setIsWorkflowModalOpen(false)}
        workflowScope={workflowScope}
        activeEngagement={activeEngagement}
        selectedIssue={selectedIssue}
        issues={issues}
        isAiCompareOpen={isAiCompareOpen}
        onCloseAiCompare={() => setIsAiCompareOpen(false)}
        onApplyAiMerge={handleApplyAiMerge}
        isCreateOpen={isCreateOpen}
        onCloseCreate={() => setIsCreateOpen(false)}
        selectedEngagementId={selectedEngagementId}
        currentRole={currentRole}
        currentUser={currentUser}
        onCreateNewIssue={handleCreateNewIssue}
        isLogsOpen={isLogsOpen}
        onCloseLogs={() => setIsLogsOpen(false)}
        logsScope={logsScope}
        auditLogs={auditLogs}
        isCallbackModalOpen={isCallbackModalOpen}
        onCloseCallback={() => setIsCallbackModalOpen(false)}
        callbackTargetIssue={callbackTargetIssue}
        onConfirmCallback={handleConfirmCallback}
        isPullModalOpen={isPullModalOpen}
        onClosePullModal={() => setIsPullModalOpen(false)}
        pullTargetIssue={pullTargetIssue}
        onConfirmPullIssue={handleConfirmPullIssue}
        isSendToModalOpen={isSendToModalOpen}
        onCloseSendTo={() => setIsSendToModalOpen(false)}
        sendToTargetIssue={sendToTargetIssue}
        onConfirmSendTo={handleConfirmSendTo}
        isExcludeModalOpen={isExcludeModalOpen}
        onCloseExclude={() => {
          setIsExcludeModalOpen(false);
          setIssueToExclude(null);
        }}
        issueToExclude={issueToExclude}
        onConfirmExclude={handleConfirmExclude}
        isWarningOpen={isWarningOpen}
        secondsRemaining={secondsRemaining}
        onKeepWorking={handleKeepWorking}
        onManualUnlock={handleManualUnlock}
        reportRemarksConfig={reportRemarksConfig}
        onCloseReportRemarks={() => setReportRemarksConfig(null)}
        onConfirmReportRemarks={async (remarks) => {
          if (!reportRemarksConfig) return false;
          if (reportRemarksConfig.actionType === 'submit-director') {
            return await handleManagerSubmitToDirector(remarks);
          } else if (reportRemarksConfig.actionType === 'submit-business') {
            return await handleDirectorSubmitToBusiness(remarks);
          } else if (reportRemarksConfig.actionType === 'submit-vp') {
            return await handleDirectorSubmitToVP(remarks);
          } else if (reportRemarksConfig.actionType === 'sign-off') {
            return await handleSignOffAuditReport(remarks);
          }
          return true;
        }}
      />


      {/* Leave-Screen Unsaved Changes Confirmation Dialog */}
      <UnsavedLeaveConfirmModal
        isOpen={Boolean(pendingIssueLeaveConfirm)}
        documentTitle="Audit Report Finding"
        isBusy={isResolvingIssueLeaveConfirm}
        errorMessage={issueLeaveConfirmError}
        onStay={() => {
          if (!isResolvingIssueLeaveConfirm) {
            setPendingIssueLeaveConfirm(null);
            setIssueLeaveConfirmError(null);
          }
        }}
        onDiscardAndLeave={handleConfirmDiscardAuditLeave}
        onSaveAndLeave={handleConfirmSaveAuditLeave}
      />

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
