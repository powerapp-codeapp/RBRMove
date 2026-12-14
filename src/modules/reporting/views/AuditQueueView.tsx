import React, { useState, useEffect, useMemo } from 'react';
import {
  Filter
} from 'lucide-react';
import { useEngagement } from '../../../context/EngagementContext';
import { useUserSession } from '../../../context/UserSessionContext';
import {
  getEngagementWorkflowState,
  isAuditNeedingAction,
  isUserAssignedToEngagement,
  getUserRoleOnEngagement,
  getRoleDetails,
} from '../utils/reportingWorkflowEngine';
import {
  fetchDataverseReportingData,
  getCachedReportingPayload,
  createDataverseIssue,
  extractCleanGuid,
} from '../../../services/dataverseReportingService';
import { sortAndSequenceIssues } from '../utils/issueOrdering';
import { CreateIssueDialog } from '../components/CreateIssueDialog';
import { AuditQueueCardRow } from '../components/AuditQueueCardRow';
import { AuditQueueHeader } from '../components/AuditQueueHeader';
import { ExecutivePreFlightPromptDialog } from '../components/executive/ExecutivePreFlightPromptDialog';
import { analyzeExecutivePreFlight } from '../utils/executiveWorkflowEngine';
import {
  fetchExecutiveReportByEngagement,
  runExecutiveAiGenerationOrRegeneration,
} from '../../../services/executiveReportService';
import type {
  ExecutiveIssueEligibilityItem,
  ExecutivePreFlightAnalysis,
  ExecutiveSummaryRecord,
} from '../../../types/dataverse.types';
import { stripHtmlToText } from '../../../utils/richTextUtils';
import { ENGAGEMENT_STATUS_OPTIONS } from '../constants/reportingConstants';
import {
  SharedTabs,
  type SharedTabItem,
  SharedFilterSelect,
  type FilterOption,
  SharedSearchInput,
  SharedTooltip,
  SharedButton,
  PageHeader,
  SharedToast,
  SharedAuditQueueSkeleton,
  SharedEmptyState,
  type ToastSeverity
} from '../../../components/shared';

export const AuditQueueView: React.FC = () => {
  const {
    setSelectedEngagementId,
    setActiveReportingView,
    setActiveEngagement,
    setSelectedIssueId,
    setExecutiveTransitionState,
  } = useEngagement();
  const { currentUser, isAdmin, isImpersonating } = useUserSession();
  const userRole =
    currentUser?.role && currentUser.role !== 'Global Audit Administrator'
      ? currentUser.role
      : (isImpersonating ? currentUser?.role || 'staff' : '');
  const userRoleDetails = useMemo(() => getRoleDetails(userRole || 'it-auditor'), [userRole]);
  const isBusinessRole = userRoleDetails.baseRole === 'primary-business-contact';

  const initialCachedPayload = useMemo(() => getCachedReportingPayload(), []);
  const hasWarmCache = Boolean(
    initialCachedPayload?.isLiveConnected &&
    Array.isArray(initialCachedPayload.jobs) &&
    initialCachedPayload.jobs.length > 0
  );

  const [jobs, setJobs] = useState<any[]>(() => (hasWarmCache ? initialCachedPayload!.jobs : []));
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(() => hasWarmCache);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() => !hasWarmCache);
  const [auditTab, setAuditTab] = useState<'my-actions' | 'all-associated'>('my-actions');

  // Load Dataverse tables on mount and when manually refreshed
  const loadLiveReportingData = async (showToast = false) => {
    setIsRefreshing(true);
    try {
      const payload = await fetchDataverseReportingData();
      setJobs(payload.jobs);
      setIsLiveConnected(payload.isLiveConnected);
      if (showToast) {
        setToastMessage({
          title: payload.isLiveConnected ? 'Connected to Dataverse' : 'Dataverse Disconnected',
          description: payload.isLiveConnected
            ? `Successfully synchronized ${payload.jobs.length} engagements from Microsoft Dataverse.`
            : 'Power Apps host session not detected or tables empty.',
          severity: payload.isLiveConnected ? 'success' : 'info'
        });
      }
    } catch (err) {
      console.warn('[AuditQueueView] Dataverse fetch error:', err);
    } finally {
      setIsRefreshing(false);
      setIsInitialLoading(false);
    }
  };

  useEffect(() => {
    loadLiveReportingData(false);
  }, []);

  // Filter Toolbar States (Driven by Shared Components)
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Enterprise full portfolio access when Admin is NOT impersonating another user
  const hasFullPortfolioAccess = isAdmin && !isImpersonating;

  // 1. Engagements visible to this user / persona (Admin has all; standard user has assigned only)
  const userAssociatedJobs = useMemo(() => {
    if (hasFullPortfolioAccess) {
      return jobs;
    }
    return jobs.filter((job) =>
      isUserAssignedToEngagement(job, currentUser.email, currentUser.userId, currentUser.name)
    );
  }, [jobs, hasFullPortfolioAccess, currentUser.email, currentUser.userId, currentUser.name]);

  // 2. Engagements requiring action for this user / persona (strictly per-engagement role)
  const userActionJobs = useMemo(() => {
    return userAssociatedJobs.filter((job) => {
      const roleOnEng = getUserRoleOnEngagement(job, currentUser.email, currentUser.userId, currentUser.name);
      if (!roleOnEng) return false;

      const { baseRole } = getRoleDetails(roleOnEng);
      if (baseRole === 'primary-business-contact') {
        return (
          (job.issuesList || []).some((iss: any) => (iss.status || '').toLowerCase().includes('business')) ||
          (job.status || '').toLowerCase().includes('business') ||
          (job.subStatus || '').toLowerCase().includes('business')
        );
      }
      return isAuditNeedingAction(job, roleOnEng, currentUser.email, currentUser.userId, currentUser.name);
    });
  }, [userAssociatedJobs, currentUser.email, currentUser.userId, currentUser.name]);

  const activeTabJobs = auditTab === 'my-actions' ? userActionJobs : userAssociatedJobs;

  const statusOptions: FilterOption[] = useMemo(() => {
    return ENGAGEMENT_STATUS_OPTIONS.map((opt) => {
      const optCount = activeTabJobs.filter((j) => getEngagementWorkflowState(j).status === opt.id).length;
      return {
        value: opt.id,
        label: opt.label,
        count: optCount,
        tagColor: { bg: opt.bg, text: opt.color, border: opt.border }
      };
    });
  }, [activeTabJobs]);

  // Workbench & Expansion States
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [expandedInnerTabs, setExpandedInnerTabs] = useState<Record<string, string>>({});

  // Sorting State
  const [sortField, setSortField] = useState<string>('lastUpdated');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  // Drawer & Dialog States
  const [isCreateDrawerOpen, setIsCreateDrawerOpen] = useState(false);
  const [selectedJobForIssue, setSelectedJobForIssue] = useState<any | null>(null);
  const [isCheckingExecPreFlight, setIsCheckingExecPreFlight] = useState(false);
  const [execPreFlightState, setExecPreFlightState] = useState<{
    job: any;
    engagementName: string;
    existingRecord: ExecutiveSummaryRecord | null;
    analysis: ExecutivePreFlightAnalysis;
    callerIsStaff: boolean;
  } | null>(null);
  const [isRunningExecAi, setIsRunningExecAi] = useState(false);
  const [execPreFlightError, setExecPreFlightError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{
    title: string;
    description: string;
    severity?: ToastSeverity;
  } | null>(null);

  // Navigation handlers
  const handleWorkOnReport = async (job: any, type: 'audit' | 'executive', targetIssueId?: string) => {
    if (type !== 'executive') {
      setSelectedEngagementId(job.id);
      setActiveEngagement(job);
      setSelectedIssueId(targetIssueId || null);
      setActiveReportingView('audit-studio');
      return;
    }

    if (isCheckingExecPreFlight) return;
    const assignees = Array.isArray(job.assignedUsers) ? job.assignedUsers : [];
    const issues = Array.isArray(job.issuesList) ? job.issuesList : [];
    const engName =
      job.fileName || job.engagementName || job.engagement || job.title || job.id || 'Audit Engagement';
    const cleanEngGuid = extractCleanGuid(job.id);

    setIsCheckingExecPreFlight(true);
    setExecPreFlightError(null);
    try {
      let existingRecord: ExecutiveSummaryRecord | null = null;
      if (cleanEngGuid && cleanEngGuid.includes('-')) {
        existingRecord = await fetchExecutiveReportByEngagement(cleanEngGuid, engName).catch(() => null);
      }

      const analysis = analyzeExecutivePreFlight({
        assignees,
        issues,
        existingRecord,
      });

      const roleOnJob = getUserRoleOnEngagement(
        job,
        currentUser.email,
        currentUser.userId,
        currentUser.name
      );
      const isRowUnassignedAdmin =
        hasFullPortfolioAccess &&
        !isUserAssignedToEngagement(job, currentUser.email, currentUser.userId, currentUser.name);
      const callerIsStaff = roleOnJob ? getRoleDetails(roleOnJob).baseRole === 'auditor' : false;

      if (!analysis.hasAnyAssignments) {
        setToastMessage({
          title: 'Cannot Create Executive Summary',
          description: 'Executive summary cannot be created since there are no assignments for this engagement.',
          severity: 'error',
        });
        setExecPreFlightState({
          job,
          engagementName: engName,
          existingRecord,
          analysis,
          callerIsStaff,
        });
        return;
      }

      // Segregation of Duties (Admin Oversight Read-Only):
      // Unassigned Administrators never run AI generation/regeneration; they view existing reports Read-Only or Impersonate.
      if (isRowUnassignedAdmin) {
        if (analysis.isFirstGeneration) {
          setToastMessage({
            title: 'Administrator Oversight (Read-Only)',
            description:
              'This Executive Summary has not been generated yet. Use Impersonate User to generate on behalf of an assigned team member.',
            severity: 'warning',
          });
          return;
        }
        setExecutiveTransitionState(null);
        setSelectedEngagementId(job.id);
        setActiveEngagement(job);
        setSelectedIssueId(null);
        setActiveReportingView('executive-studio');
        return;
      }

      if (!analysis.isFirstGeneration && !analysis.requiresRegeneration) {
        setExecutiveTransitionState(null);
        setSelectedEngagementId(job.id);
        setActiveEngagement(job);
        setSelectedIssueId(null);
        setActiveReportingView('executive-studio');
        return;
      }

      setExecPreFlightState({
        job,
        engagementName: engName,
        existingRecord,
        analysis,
        callerIsStaff,
      });
    } finally {
      setIsCheckingExecPreFlight(false);
    }
  };

  const handleConfirmExecPreFlight = async (
    selectedEligibleIssues: ExecutiveIssueEligibilityItem[]
  ) => {
    if (!execPreFlightState) return;
    const { job, engagementName, existingRecord, analysis } = execPreFlightState;
    const mode: 'generate' | 'regenerate' = analysis.isFirstGeneration ? 'generate' : 'regenerate';
    const cleanEngGuid = extractCleanGuid(job.id);
    const assignees = Array.isArray(job.assignedUsers) ? job.assignedUsers : [];
    const actorRoleName =
      getUserRoleOnEngagement(job, currentUser.email, currentUser.userId, currentUser.name) ||
      currentUser?.role ||
      '';

    setIsRunningExecAi(true);
    setExecPreFlightError(null);
    try {
      if (!cleanEngGuid || !cleanEngGuid.includes('-')) {
        throw new Error('A valid Dataverse Engagement GUID is required to generate Executive Summary.');
      }

      const result = await runExecutiveAiGenerationOrRegeneration({
        mode,
        engagementId: cleanEngGuid,
        engagementName,
        assignees,
        selectedEligibleIssues,
        existingRecord,
        actorUser: {
          userId: currentUser?.userId,
          name: currentUser?.name,
          email: currentUser?.email,
          roleName: actorRoleName,
        },
      });

      setExecutiveTransitionState({
        engagementId: cleanEngGuid,
        mode,
        record: result.record,
        fieldLogIdMap: result.fieldLogIdMap,
        aiGenerationLogId: result.aiGenerationLogId,
        previousRecordBeforeRegen: result.previousRecordBeforeRegen,
        eligibleIssuesUsed: selectedEligibleIssues,
        removedIssueCount: analysis.removedCount,
        hasPendingPostRegenCompare: mode === 'regenerate',
      });

      void loadLiveReportingData(false);

      setExecPreFlightState(null);
      setToastMessage({
        title: mode === 'generate' ? 'Executive Summary Generated' : 'Executive Summary Regenerated',
        description:
          mode === 'generate'
            ? `Initial Executive Summary created and all engagement reviewers notified.`
            : `Regenerated Executive Summary applied cleanly and all engagement reviewers notified.`,
        severity: 'success',
      });
      setSelectedEngagementId(job.id);
      setActiveEngagement(job);
      setSelectedIssueId(null);
      setActiveReportingView('executive-studio');
    } catch (err: any) {
      setExecPreFlightError(err?.message || 'Unable to run Executive Summary AI service.');
    } finally {
      setIsRunningExecAi(false);
    }
  };

  const handleOpenCreateForJob = (job: any) => {
    setSelectedJobForIssue(job);
    setIsCreateDrawerOpen(true);
  };

  const handleSaveNewIssue = async (newIssueData: any, statusAction?: 'draft' | 'submit'): Promise<boolean> => {
    if (selectedJobForIssue) {
      try {
        const created = await createDataverseIssue(
          {
            engagementId: selectedJobForIssue.id,
            ...newIssueData
          },
          currentUser,
          selectedJobForIssue.assignedUsers || []
        );

        const roleOnSelectedJob = getUserRoleOnEngagement(
          selectedJobForIssue,
          currentUser.email,
          currentUser.userId,
          currentUser.name
        );
        const roleDomainOnSelectedJob = roleOnSelectedJob ? getRoleDetails(roleOnSelectedJob).domain : '';

        const newIssue = created?.issue || {
          id: created?.iar_issuesid || `ISSUE-${Date.now().toString().slice(-4)}`,
          title: newIssueData.title || 'New Finding',
          header: newIssueData.title || 'New Finding',
          criticality: newIssueData.criticality || '',
          status: newIssueData.status || (statusAction === 'submit' ? 'Pending TC' : 'Pending Staff'),
          currentLevel: newIssueData.status || (statusAction === 'submit' ? 'Pending TC' : 'Pending Staff'),
          createdBy: currentUser?.name || 'Auditor',
          lastEditedBy: currentUser?.name || 'Auditor',
          lastUpdated: new Date().toISOString().split('T')[0],
          tech: newIssueData.function || (roleDomainOnSelectedJob === 'FinOps' ? 'FinOps' : 'IT'),
          ...newIssueData
        };

        setJobs(prev =>
          prev.map(j => {
            if (j.id === selectedJobForIssue.id) {
              const existingList = j.issuesList || [];
              const unbundledSet = new Set(
                (created?.unbundledSiblingIds || []).map((id: string) => id.toLowerCase())
              );
              const readyForDirSet = new Set(
                (created?.readyForDirectorSiblingIds || []).map((id: string) => id.toLowerCase())
              );
              const syncedSiblings = existingList.map((sib: any) => {
                const sibId = String(sib.id || '').replace(/[{}]/g, '').toLowerCase();
                if (unbundledSet.has(sibId)) {
                  return {
                    ...sib,
                    status: 'Review Completed Manager',
                    currentLevel: 'Review Completed Manager',
                  };
                }
                if (
                  readyForDirSet.has(sibId) ||
                  (newIssue.status === 'Ready for Director Submission' &&
                    (sib.status === 'Review Completed Manager' ||
                      sib.status === 'Manager Completed (Waiting for Other Issues)'))
                ) {
                  return {
                    ...sib,
                    status: 'Ready for Director Submission',
                    currentLevel: 'Ready for Director Submission',
                  };
                }
                return sib;
              });
              const normNewId = (extractCleanGuid(newIssue.id) || String(newIssue.id || '')).toLowerCase();
              const withoutDuplicateNew = syncedSiblings.filter((sib: any) => {
                const sibNorm = (extractCleanGuid(sib.id) || String(sib.id || '')).toLowerCase();
                return !normNewId || sibNorm !== normNewId;
              });
              const updatedIssues = sortAndSequenceIssues([...withoutDuplicateNew, newIssue]);
              return {
                ...j,
                status: j.status === 'Not Started' ? 'In Progress' : j.status,
                subStatus: 'Audit Report In Progress',
                workflowStatus: 'Audit Report In Progress',
                issuesList: updatedIssues
              };
            }
            return j;
          })
        );

        const engDisplayLabel =
          selectedJobForIssue.engagementName ||
          selectedJobForIssue.fileName ||
          selectedJobForIssue.engagement ||
          'the engagement';
        const isSubmitted = statusAction === 'submit' || (newIssue.status && !newIssue.status.includes('Draft') && !newIssue.status.includes('Staff'));
        setToastMessage({
          title: isSubmitted ? 'Issue Submitted to Review' : 'Issue Saved as Draft',
          description: isSubmitted
            ? `Issue "${stripHtmlToText(newIssue.title)}" submitted to review for ${engDisplayLabel}.`
            : `New draft issue "${stripHtmlToText(newIssue.title)}" saved in ${engDisplayLabel}.`,
          severity: 'success'
        });

        // Background sync to ensure exact state alignment
        loadLiveReportingData(false).catch(() => { });
        return true;
      } catch (err: any) {
        console.error('[AuditQueueView] Error saving issue to Dataverse:', err);
        setToastMessage({
          title: 'Error Saving Issue',
          description: err?.message || 'Could not persist issue to Dataverse.',
          severity: 'error'
        });
        return false;
      }
    }
    setIsCreateDrawerOpen(false);
    setSelectedJobForIssue(null);
    return true;
  };

  // Dynamic Badges counts for Primary Tabs
  const myActionAuditsCount = userActionJobs.length;
  const allAssociatedAuditsCount = userAssociatedJobs.length;

  const primaryTabItems: SharedTabItem<'my-actions' | 'all-associated'>[] = useMemo(() => [
    {
      id: 'my-actions',
      label: 'My Action Audits',
      count: myActionAuditsCount
    },
    {
      id: 'all-associated',
      label: 'All Associated Audits',
      count: allAssociatedAuditsCount
    }
  ], [myActionAuditsCount, allAssociatedAuditsCount]);

  // Filtering Logic
  const filteredJobs = useMemo(() => {
    const baseList = auditTab === 'my-actions' ? userActionJobs : userAssociatedJobs;

    return baseList
      .filter(job => {
        // Status Filter
        if (selectedStatuses.length > 0) {
          const wfState = getEngagementWorkflowState(job);
          if (!selectedStatuses.includes(wfState.status)) return false;
        }

        // Search Query (strictly engagement code & engagement name)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const match =
            (job.jobId && String(job.jobId).toLowerCase().includes(q)) ||
            (job.engagementName && String(job.engagementName).toLowerCase().includes(q)) ||
            (job.engagement && String(job.engagement).toLowerCase().includes(q)) ||
            (job.fileName && String(job.fileName).toLowerCase().includes(q));
          if (!match) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortField === 'lastUpdated') {
          const dateA = new Date((a.lastUpdated || '').replace(' ', 'T')).getTime() || 0;
          const dateB = new Date((b.lastUpdated || '').replace(' ', 'T')).getTime() || 0;
          return sortAsc ? dateA - dateB : dateB - dateA;
        }
        let valA: string, valB: string;
        if (sortField === 'engagement') {
          valA = a.fileName || a.engagement || '';
          valB = b.fileName || b.engagement || '';
        } else if (sortField === 'status' || sortField === 'subStatus') {
          valA = getEngagementWorkflowState(a).status;
          valB = getEngagementWorkflowState(b).status;
        } else if (sortField === 'currentQueue') {
          valA = getEngagementWorkflowState(a).queue;
          valB = getEngagementWorkflowState(b).queue;
        } else if (sortField === 'currentOwner') {
          valA = getEngagementWorkflowState(a).ownerText;
          valB = getEngagementWorkflowState(b).ownerText;
        } else {
          valA = (a[sortField] || '').toString();
          valB = (b[sortField] || '').toString();
        }
        valA = valA.toLowerCase();
        valB = valB.toLowerCase();
        if (valA < valB) return sortAsc ? -1 : 1;
        if (valA > valB) return sortAsc ? 1 : -1;
        return 0;
      });
  }, [
    userActionJobs,
    userAssociatedJobs,
    auditTab,
    selectedStatuses,
    searchQuery,
    sortField,
    sortAsc
  ]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const handleClearFilters = () => {
    setSelectedStatuses([]);
    setSearchQuery('');
  };

  const isFilterActive =
    selectedStatuses.length > 0 || searchQuery.trim() !== '';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        minHeight: '100%',
        flex: 1,
        backgroundColor: '#ffffff',
      }}
    >
      {/* Toast Feedback Notification (Componentised & Positioned Top-Right Underneath Global Header) */}
      <SharedToast
        open={!!toastMessage}
        onClose={() => setToastMessage(null)}
        title={toastMessage?.title}
        description={toastMessage?.description}
        severity={toastMessage?.severity || 'success'}
        position="top-right"
        duration={4500}
      />

      {/* Standardized PageHeader Action Toolbar with Primary Tab Selector */}
      <PageHeader
        tabs={
          <SharedTabs<'my-actions' | 'all-associated'>
            items={primaryTabItems}
            value={auditTab}
            onChange={(newTab) => setAuditTab(newTab)}
            ariaLabel="Audit Queue primary tabs"
            hasBottomBorder={false}
            marginBottom={0}
          />
        }
      />

      <div
        className="full-width-queue"
        style={{
          position: 'relative',
          width: '100%',
          paddingTop: 'var(--space-filter-margin-bottom, 16px)',
        }}
      >

        {/* Single-Row Filter Toolbar (Using Shared Components - Spanning Full Width) */}
        <div
          className="single-row-filter-panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            width: '100%',
            marginBottom: '22px',
            minHeight: 'var(--control-min-height-sm, 2.25rem)',
            flexWrap: 'wrap',
          }}
        >
          {/* 1. Search Engagements Input (Expands to occupy remaining width) */}
          <div style={{ flex: '1 1 auto', minWidth: '280px' }}>
            <SharedSearchInput
              value={searchQuery}
              onChange={(val) => setSearchQuery(val)}
              placeholder="Search engagement code or name..."
              size="small"
              clearable
              showDropdownArrow={false}
              fullWidth
            />
          </div>

          {/* 2. Status Multi-Select Filter (minWidth set to stably fit 'Executive Report Inprogress' without expanding) */}
          <SharedFilterSelect
            label="Status"
            placeholder="All Statuses"
            allOptionLabel="All Statuses"
            startIcon={<Filter size={13} />}
            options={statusOptions}
            value={selectedStatuses}
            onChange={(newVal) => setSelectedStatuses(newVal)}
            totalCount={activeTabJobs.length}
            minWidth={275}
            menuWidth={290}
          />

          {/* Always-present Clear Filters Icon Button with Componentized Tooltip */}
          <SharedTooltip
            title="Clear filters"
            placement="top"
          >
            <SharedButton
              variant="outline"
              size="small"
              onClick={handleClearFilters}
              disabled={!isFilterActive}
              aria-label="Clear filters"
              style={{
                width: '36px',
                height: '36px',
                minWidth: '36px',
                minHeight: '36px',
                boxSizing: 'border-box',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: isFilterActive ? '#EFF6FF' : '#FFFFFF',
                border: `1px solid ${isFilterActive ? '#BFDBFE' : '#CBD5E1'}`,
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                borderRadius: '4px',
                padding: 0,
                flexShrink: 0,
              }}
            >
              <svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="none"
                stroke={isFilterActive ? '#000099' : '#64748B'}
                strokeWidth={1.65}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  width: '18px',
                  height: '18px',
                  display: 'block',
                  flexShrink: 0,
                  opacity: isFilterActive ? 1 : 0.65,
                }}
                aria-hidden="true"
              >
                <path d="M3 4.5H19.5V6.2L13 13V20.5L9.5 18.2V13L3 6.2V4.5Z" />
                <circle
                  cx="17"
                  cy="16"
                  r="4.8"
                  fill={isFilterActive ? '#EFF6FF' : '#FFFFFF'}
                />
                <path d="M15.2 14.2L18.8 17.8M18.8 14.2L15.2 17.8" />
              </svg>
            </SharedButton>
          </SharedTooltip>
        </div>

        {/* Queue Table Layout with Header Grid & Expandable Cards */}
        <div className="audit-queue-scroll-container">
          <div className="audit-queue-table-layout">
            {/* Header Grid (Aligned with Card Summaries - Transparent background, no heavy borders) */}
            <AuditQueueHeader auditTab={auditTab} onSort={handleSort} />

            {/* Cards List, Loading Skeleton, or Empty State */}
            {isInitialLoading || (isRefreshing && jobs.length === 0) ? (
              <SharedAuditQueueSkeleton rows={6} auditTab={auditTab} />
            ) : filteredJobs.length === 0 ? (
              <SharedEmptyState
                icon={<Filter size={36} color="#CBD5E1" />}
                title={
                  jobs.length === 0 && isLiveConnected
                    ? 'No audit engagements found in Microsoft Dataverse'
                    : isFilterActive
                      ? 'No engagements match your filter criteria'
                      : auditTab === 'my-actions'
                        ? 'No audits currently requiring your action'
                        : 'No associated engagements found'
                }
                description={
                  jobs.length === 0 && isLiveConnected
                    ? 'The app is successfully connected to your Dataverse environment, but table iar_engagementses currently has 0 records. Synchronize from TeamMate or create an engagement to see records here.'
                    : isFilterActive
                      ? (isImpersonating
                          ? `${currentUser.name} (${currentUser.email}) has no assigned engagements matching your current search or status filters.`
                          : 'Try adjusting or clearing your search text or status filters.')
                      : auditTab !== 'my-actions'
                        ? (isImpersonating
                            ? `${currentUser.name} (${currentUser.email}) has no assigned engagements in this portfolio.`
                            : 'No engagements are currently assigned to you.')
                        : undefined
                }
                action={
                  isFilterActive ? (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      style={{
                        padding: '6px 14px',
                        backgroundColor: '#ffffff',
                        border: '1px solid #CBD5E1',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#000099',
                        cursor: 'pointer'
                      }}
                    >
                      Clear Filters
                    </button>
                  ) : auditTab === 'my-actions' && allAssociatedAuditsCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setAuditTab('all-associated')}
                      style={{
                        padding: '6px 14px',
                        backgroundColor: '#ffffff',
                        border: '1px solid #CBD5E1',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#000099',
                        cursor: 'pointer'
                      }}
                    >
                      Switch to All Associated Audits ({allAssociatedAuditsCount})
                    </button>
                  ) : undefined
                }
              />
            ) : (
              filteredJobs.map((job) => {
                const roleOnEng = getUserRoleOnEngagement(job, currentUser.email, currentUser.userId, currentUser.name);
                const rowUnassignedAdmin = Boolean(isAdmin && !isImpersonating && !roleOnEng);
                const rowIsBusiness = roleOnEng
                  ? getRoleDetails(roleOnEng).baseRole === 'primary-business-contact'
                  : isBusinessRole;
                return (
                  <AuditQueueCardRow
                    key={job.id}
                    job={job}
                    userRole={roleOnEng || (rowUnassignedAdmin ? '' : userRole)}
                    isBusinessRole={rowIsBusiness}
                    isUnassignedAdmin={rowUnassignedAdmin}
                    auditTab={auditTab}
                    isExpanded={expandedRowId === job.id}
                    onToggleExpand={() => setExpandedRowId((prev) => (prev === job.id ? null : job.id))}
                    expandedInnerTab={expandedInnerTabs[job.id] || 'all'}
                    onChangeInnerTab={(tabId) => setExpandedInnerTabs((prev) => ({ ...prev, [job.id]: tabId }))}
                    onWorkOnReport={handleWorkOnReport}
                    onOpenCreateForJob={handleOpenCreateForJob}
                  />
                );
              })
            )}
          </div>
        </div>

        {/* Assignment Notice (Bottom-Right Corner) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            marginTop: '14px',
          }}
        >
          <span
            style={{
              fontSize: '12px',
              color: '#64748B',
              fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
              lineHeight: 1.35,
              textAlign: 'right',
            }}
          >
            This list displays only the engagements assigned to you, please check the audit assignment for any missing audit
          </span>
        </div>

        {/* Create Issue Dialog */}
        {isCreateDrawerOpen && selectedJobForIssue && (
          <CreateIssueDialog
            open={isCreateDrawerOpen}
            onClose={() => {
              setIsCreateDrawerOpen(false);
              setSelectedJobForIssue(null);
            }}
            engagementId={selectedJobForIssue.id}
            job={selectedJobForIssue}
            engagementName={selectedJobForIssue.title || selectedJobForIssue.engagementName || selectedJobForIssue.name}
            userRole={
              getUserRoleOnEngagement(selectedJobForIssue, currentUser.email, currentUser.userId, currentUser.name) ||
              ''
            }
            currentUser={currentUser}
            onSave={handleSaveNewIssue}
          />
        )}

        {/* Pre-Flight Executive Summary Validation & AI Generation/Regeneration Modal */}
        {execPreFlightState && (
          <ExecutivePreFlightPromptDialog
            isOpen={Boolean(execPreFlightState)}
            onClose={() => {
              if (!isRunningExecAi) {
                setExecPreFlightState(null);
                setExecPreFlightError(null);
              }
            }}
            engagementName={execPreFlightState.engagementName}
            analysis={execPreFlightState.analysis}
            callerIsStaff={execPreFlightState.callerIsStaff}
            isSubmitting={isRunningExecAi}
            errorMessage={execPreFlightError}
            onConfirm={handleConfirmExecPreFlight}
          />
        )}
      </div>
    </div>
  );
};
