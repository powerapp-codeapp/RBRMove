import React, { useState } from 'react';
import Collapse from '@mui/material/Collapse';
import {
  Plus,
  Minus,
  PlayCircle,
  ExternalLink
} from 'lucide-react';
import {
  SharedTabs,
  type SharedTabItem,
  SharedTable,
  type TableColumn,
  SharedTooltip,
  SharedButton,
  QueueRolePillGroup,
  UserTablePill,
  StatusDotPill
} from '../../../components/shared';
import { QueueMetricsBar } from './QueueMetricsBar';
import { FindingRowActions } from './FindingRowActions';
import { useUserSession } from '../../../context/UserSessionContext';
import { stripHtmlToText } from '../../../utils/richTextUtils';
import {
  getEngagementWorkflowState,
  getIssueBreakdown,
  getCategoryFilteredIssues,
  isITIssue,
  getRoleDetails,
  resolveEngagementQueueAvatars
} from '../utils/reportingWorkflowEngine';
import { WorkflowModal } from './WorkflowModal';
import { IssueLogsDialog } from './IssueLogsDialog';

export interface AuditQueueCardRowProps {
  job: any;
  userRole: string;
  isBusinessRole: boolean;
  isUnassignedAdmin?: boolean;
  auditTab: 'my-actions' | 'all-associated';
  isExpanded: boolean;
  onToggleExpand: () => void;
  expandedInnerTab: string;
  onChangeInnerTab: (tabId: string) => void;
  onWorkOnReport: (job: any, type: 'audit' | 'executive', targetIssueId?: string) => void;
  onOpenCreateForJob: (job: any) => void;
  onSelectReportingJob?: (jobId: string) => void;
}

export const AuditQueueCardRow: React.FC<AuditQueueCardRowProps> = ({
  job,
  userRole,
  isBusinessRole: _isBusinessRole,
  isUnassignedAdmin = false,
  auditTab,
  isExpanded,
  onToggleExpand,
  expandedInnerTab,
  onChangeInnerTab,
  onWorkOnReport,
  onOpenCreateForJob,
  onSelectReportingJob: _onSelectReportingJob,
}) => {
  const { currentUser } = useUserSession();
  const [workflowModalIssue, setWorkflowModalIssue] = useState<any | null>(null);
  const [trackChangesIssue, setTrackChangesIssue] = useState<any | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  const userRoleDetails = getRoleDetails(userRole);
  const userBaseRole = userRoleDetails.baseRole;

  // Action button permissions (Edit vs View):
  // Enforces Admin Read-Only Oversight, active review stage match, and cross-function same-tier edit access (FRD 2.3)
  const canEditIssue = (iss: any): boolean => {
    if (isUnassignedAdmin) return false;
    if (!userBaseRole || userBaseRole === 'unknown' || userBaseRole === 'primary-business-contact') {
      return false;
    }

    const statusLower = (iss.status || '').toLowerCase().trim();
    if (
      statusLower === 'completed' ||
      statusLower === 'signed off' ||
      statusLower === 'excluded' ||
      Boolean(iss.isExcluded) ||
      statusLower.includes('business') ||
      statusLower.includes('review completed manager') ||
      statusLower.includes('ready for director') ||
      statusLower.includes('waiting for other')
    ) {
      return false;
    }

    if (userBaseRole === 'auditor') {
      return (
        !statusLower ||
        statusLower === 'draft' ||
        statusLower === 'drafting' ||
        statusLower === 'pending staff' ||
        statusLower === 'in progress staff' ||
        statusLower === 're-evaluation staff'
      );
    }
    if (userBaseRole === 'team-coordinator') {
      return (
        statusLower === 'pending tc' ||
        statusLower === 'in progress tc' ||
        statusLower === 're-evaluation tc'
      );
    }
    if (userBaseRole === 'manager') {
      return (
        statusLower === 'pending manager' ||
        statusLower === 'in progress manager' ||
        statusLower === 're-evaluation manager'
      );
    }
    if (userBaseRole === 'director') {
      return statusLower === 'pending director' || statusLower === 're-evaluation director';
    }
    if (userBaseRole === 'vp') {
      return statusLower === 'pending vp' || statusLower === 're-evaluation vp';
    }
    return false;
  };

  const getIssueOwner = (iss: any, currentJob: any): string => {
    if (iss.currentOwner && typeof iss.currentOwner === 'string' && iss.currentOwner.trim()) {
      return iss.currentOwner;
    }
    if (iss.owner && typeof iss.owner === 'string' && iss.owner.trim()) {
      return iss.owner;
    }
    const s = (iss.status || '').toLowerCase();
    const lvl = (iss.currentLevel || '').toLowerCase();

    if (s === 'completed' || s === 'signed off' || lvl.includes('signed off') || lvl.includes('completed')) {
      return '-';
    }

    const assigned: any[] = Array.isArray(currentJob?.assignedUsers) ? currentJob.assignedUsers : [];
    const issueDomain = isITIssue(iss) ? 'IT' : 'FinOps';
    const findByRole = (roleType: string) => {
      const domainMatch = assigned.find((u: any) => {
        const { baseRole, domain } = getRoleDetails(u.roleId || u.roleName);
        return baseRole === roleType && domain === issueDomain;
      });
      const fallbackMatch =
        domainMatch ||
        assigned.find((u: any) => {
          const { baseRole } = getRoleDetails(u.roleId || u.roleName);
          return baseRole === roleType;
        });
      return fallbackMatch?.displayName || fallbackMatch?.name;
    };

    if (s.includes('vp') || lvl.includes('vp')) {
      return findByRole('vp') || 'Unassigned';
    }
    if (s.includes('ready for director') || lvl.includes('ready for director')) {
      return findByRole('manager') || 'Unassigned';
    }
    if (s.includes('director') || lvl.includes('director')) {
      return findByRole('director') || 'Unassigned';
    }
    if (s.includes('business') || lvl.includes('business')) {
      return iss.primaryBusinessOwnerName || iss.primaryContact || iss.accountableContact || 'Unassigned';
    }
    if (s.includes('manager') || lvl.includes('manager')) {
      return findByRole('manager') || 'Unassigned';
    }
    if (s.includes('tc') || lvl.includes('tc') || lvl.includes('coordinator')) {
      return findByRole('team-coordinator') || 'Unassigned';
    }
    return findByRole('auditor') || iss.createdBy || currentJob?.leadOwner || 'Unassigned';
  };

  const wf = getEngagementWorkflowState(job);
  const { primaryUser, remainingAssignees } = resolveEngagementQueueAvatars(job, currentUser, auditTab, wf);
  const isNotStarted = wf.status === 'Not Started';
  const bd = getIssueBreakdown(job, userRole, auditTab === 'my-actions');

  // Status / Strength Indication Dot Renderer
  const renderEngagementStatusPill = (statusText: string) => (
    <StatusDotPill status={statusText} />
  );

  // Issues Breakdown Cell (Used for Action Issues on My Actions or Total Issues on All Associated)
  const renderIssuesBreakdownCell = () => (
    <div style={{ textAlign: 'center' }}>
      {isNotStarted || (bd.total === 0 && (wf.status === 'Executive Report Inprogress' || wf.status === 'Completed')) ? (
        <span style={{ fontSize: 'var(--type-table-row-size, 12.5px)', fontWeight: 400, color: '#94A3B8' }}>-</span>
      ) : (
        <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
          <span style={{ fontSize: 'var(--type-table-row-size, 12.5px)', fontWeight: 400, color: '#334155' }}>
            {bd.total} {bd.total === 1 ? 'Issue' : 'Issues'}
          </span>
          {/* On My Action Audits: no split of IT and FinOps per user specification; show only on All Associated */}
          {auditTab === 'all-associated' && (
            <div style={{ display: 'flex', gap: '3px' }}>
              {bd.totalIT > 0 && (
                <span className="type-badge" style={{ padding: '1px 4px', borderRadius: '3px', fontSize: 'var(--type-badge-size, 9.5px)', fontWeight: 700, backgroundColor: '#f1f4ff', color: '#000099', border: '1px solid #c5dbfc' }}>
                  {bd.totalIT} IT
                </span>
              )}
              {bd.totalFin > 0 && (
                <span className="type-badge" style={{ padding: '1px 4px', borderRadius: '3px', fontSize: 'var(--type-badge-size, 9.5px)', fontWeight: 700, backgroundColor: '#fffbeb', color: '#92400e', border: '1px solid #fef3c7' }}>
                  {bd.totalFin} FinOps
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const currentTabKey = expandedInnerTab || 'all';
  const displayedIssues = getCategoryFilteredIssues(
    job,
    auditTab === 'my-actions' ? 'all' : currentTabKey,
    userRole,
    auditTab === 'my-actions'
  );

  const categoryTabs: SharedTabItem<string>[] = [
    { id: 'all', label: 'ALL', count: bd.total },
    { id: 'it', label: 'IT', count: bd.totalIT },
    { id: 'finops', label: 'FINOPS', count: bd.totalFin },
    { id: 'completed', label: 'COMPLETED', count: bd.completed }
  ];

  // Table columns definition for SharedTable: Issue Title, Function (IT/FinOps), Criticality, Stage, Owner, Action Buttons
  const issueColumns: TableColumn<any>[] = [
    {
      id: 'title',
      label: 'ISSUE TITLE',
      align: 'left',
      width: '280px',
      render: (iss: any) => (
        <span
          className="type-table-row-title"
          style={{
            fontSize: 'var(--type-table-row-title-size, 13px)',
            fontWeight: 400,
            color: 'var(--type-studio-title-color, #334155)',
            lineHeight: 'var(--type-table-row-title-leading, 1.4)' as any,
            display: 'block'
          }}
        >
          {stripHtmlToText(iss.title || iss.header) || iss.id}
        </span>
      )
    },
    {
      id: 'function',
      label: 'FUNCTION',
      align: 'center',
      width: '85px',
      render: (iss: any) => {
        const isIT = isITIssue(iss);
        return (
          <span
            className="type-table-cell"
            style={{
              fontSize: 'var(--type-table-row-size, 12.5px)',
              fontWeight: 400,
              color: '#334155'
            }}
          >
            {isIT ? 'IT' : 'FinOps'}
          </span>
        );
      }
    },
    {
      id: 'criticality',
      label: 'CRITICALITY',
      align: 'center',
      width: '105px',
      render: (iss: any) => {
        const crit = (iss.criticality || '').trim();
        if (!crit) {
          return (
            <span
              className="type-table-cell"
              style={{
                fontSize: 'var(--type-table-row-size, 12.5px)',
                fontWeight: 400,
                color: '#94A3B8'
              }}
            >
              —
            </span>
          );
        }
        const critLower = crit.toLowerCase();
        let color = '#087D0D'; // Minor green
        if (critLower.includes('crit') || critLower === 'high') {
          color = '#eb1700'; // Critical red
        } else if (
          critLower.includes('maj') ||
          critLower.includes('mod') ||
          critLower.includes('med') ||
          critLower.includes('amb')
        ) {
          color = '#ff8200'; // Major / Moderate amber
        }

        return (
          <span
            className="type-table-cell"
            style={{
              fontSize: 'var(--type-table-row-size, 12.5px)',
              fontWeight: 400,
              color: color
            }}
          >
            {crit}
          </span>
        );
      }
    },
    {
      id: 'stage',
      label: 'STAGE',
      align: 'left',
      width: '185px',
      render: (iss: any) => {
        const label = (iss.status || iss.currentLevel || 'Pending Staff').trim();

        return (
          <span
            className="type-table-cell"
            style={{
              fontSize: 'var(--type-table-row-size, 12.5px)',
              fontWeight: 400,
              color: '#334155',
              whiteSpace: 'nowrap'
            }}
          >
            {label}
          </span>
        );
      }
    },
    {
      id: 'owner',
      label: 'OWNER',
      align: 'left',
      width: '140px',
      render: (iss: any) => {
        const ownerName = getIssueOwner(iss, job);
        return (
          <span
            className="type-table-cell"
            style={{
              fontSize: 'var(--type-table-row-size, 12.5px)',
              fontWeight: 400,
              color: '#334155',
              whiteSpace: 'nowrap'
            }}
          >
            {ownerName}
          </span>
        );
      }
    },
    {
      id: 'actions',
      label: 'ACTIONS',
      align: 'right',
      width: '230px',
      render: (iss: any) => {
        const editable = canEditIssue(iss);
        return (
          <FindingRowActions
            editable={editable}
            onView={(e) => {
              e.stopPropagation();
              onWorkOnReport(job, 'audit', iss.id);
            }}
            onEdit={(e) => {
              e.stopPropagation();
              onWorkOnReport(job, 'audit', iss.id);
            }}
            onWorkflow={(e) => {
              e.stopPropagation();
              setWorkflowModalIssue(iss);
            }}
            onTrackChanges={(e) => {
              e.stopPropagation();
              setTrackChangesIssue(iss);
            }}
          />
        );
      }
    }
  ];

  // Action Buttons Group (Shared between Collapsed hover actions and Expanded permanent header actions)
  const renderActionButtons = (isExpandedMode: boolean) => {
    const hasZeroIssues = wf.issuesCount === 0;
    const isEngagementCompleted = wf.status === 'Completed';
    const canCreateIssue =
      !isUnassignedAdmin &&
      !isEngagementCompleted &&
      userBaseRole !== 'primary-business-contact';

    return (
      <div
        className={isExpandedMode ? 'audit-queue-row-actions-expanded' : 'audit-queue-row-actions'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          justifyContent: 'flex-end',
          flexWrap: 'nowrap',
          whiteSpace: 'nowrap',
          flexShrink: 0,
          ...(isExpandedMode ? { opacity: 1, visibility: 'visible', pointerEvents: 'auto', transform: 'none' } : {})
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {canCreateIssue && (
          <SharedTooltip title="Create New Issue" placement="top">
            <SharedButton
              variant="outline"
              size="small"
              startIcon={<Plus size={12} strokeWidth={2.5} style={{ flexShrink: 0 }} />}
              onClick={(e) => {
                e.stopPropagation();
                onOpenCreateForJob(job);
              }}
              className="audit-queue-action-btn"
              style={{
                padding: '4px 10px',
                fontSize: 'var(--type-caption-size, 11.5px)',
                fontWeight: 700,
                color: '#000099',
                backgroundColor: '#EFF6FF',
                borderColor: '#BFDBFE',
                borderRadius: '5px',
                minHeight: 'var(--control-min-height-compact, 1.625rem)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                flexShrink: 0,
                whiteSpace: 'nowrap'
              }}
              aria-label="Create New Issue"
            >
              Issue
            </SharedButton>
          </SharedTooltip>
        )}

        {!isNotStarted && !hasZeroIssues && (
        <SharedTooltip title="Open Audit Report" placement="top">
          <SharedButton
            variant="outline"
            size="small"
            startIcon={<PlayCircle size={13} style={{ flexShrink: 0 }} />}
            onClick={(e) => {
              e.stopPropagation();
              onWorkOnReport(job, 'audit');
            }}
            className="audit-queue-action-btn"
            style={{
              padding: '4px 11px',
              fontSize: 'var(--type-caption-size, 11.5px)',
              fontWeight: 700,
              color: '#000099',
              backgroundColor: '#EFF6FF',
              borderColor: '#BFDBFE',
              borderRadius: '5px',
              minHeight: 'var(--control-min-height-compact, 1.625rem)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              flexShrink: 0,
              whiteSpace: 'nowrap'
            }}
            aria-label="Open Audit Report"
          >
            <span className="audit-queue-btn-label-full">Audit Report</span>
            <span className="audit-queue-btn-label-compact">Audit</span>
          </SharedButton>
        </SharedTooltip>
      )}

      <SharedTooltip
        title={hasZeroIssues ? "Work on Executive Summary (Zero findings bypass Audit Report)" : "Open Executive Summary"}
        placement="top"
      >
        <SharedButton
          variant={hasZeroIssues ? "primary" : "outline"}
          size="small"
          startIcon={<ExternalLink size={12} style={{ flexShrink: 0 }} />}
          onClick={(e) => {
            e.stopPropagation();
            onWorkOnReport(job, 'executive');
          }}
          className="audit-queue-action-btn"
          style={{
            padding: hasZeroIssues ? '4px 12px' : '4px 10px',
            fontSize: 'var(--type-caption-size, 11.5px)',
            fontWeight: 700,
            color: hasZeroIssues ? '#FFFFFF' : '#000099',
            backgroundColor: hasZeroIssues ? '#000099' : '#EFF6FF',
            borderColor: hasZeroIssues ? '#000099' : '#BFDBFE',
            borderRadius: '5px',
            minHeight: 'var(--control-min-height-compact, 1.625rem)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            flexShrink: 0,
            whiteSpace: 'nowrap'
          }}
          aria-label={hasZeroIssues ? "Work on Executive Summary" : "Open Executive Summary"}
        >
          <span className="audit-queue-btn-label-full">
            {hasZeroIssues ? "Work on Executive Summary" : "Executive Summary"}
          </span>
          <span className="audit-queue-btn-label-compact">
            {hasZeroIssues ? "Work on Exec" : "Executive"}
          </span>
        </SharedButton>
      </SharedTooltip>
    </div>
  );
};

  return (
    <div className={`audit-queue-card-group ${isExpanded ? 'is-expanded' : ''}`}>
      {/* 
        Unified Header / Primary Row Card:
        Keeps its own closed border at the exact same position, whether collapsed or expanded.
      */}
      <div
        className={`audit-queue-card audit-queue-card-summary ${auditTab === 'my-actions' ? 'my-actions-layout' : 'all-associated-layout'} ${isExpanded ? 'is-expanded expanded' : ''}`}
        onClick={() => {
          setHasInteracted(true);
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          onToggleExpand();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setHasInteracted(true);
            onToggleExpand();
          }
        }}
        style={{
          marginBottom: isExpanded ? '10px' : '12px'
        }}
      >
        {/* 1. Red Plus / Minus Toggle Button (Column 1: 44px) - Clean button with subtle pulse animation */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button
            type="button"
            className="expand-btn"
            onClick={(e) => {
              e.stopPropagation();
              setHasInteracted(true);
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
              }
              onToggleExpand();
            }}
            aria-label={isExpanded ? 'Collapse findings workbench' : 'Expand findings workbench'}
          >
            {hasInteracted && (
              <span
                key={`pulse-${isExpanded}`}
                className="expand-btn-pulse-ring"
                aria-hidden="true"
              />
            )}
            <span
              key={hasInteracted ? `icon-${isExpanded}` : 'icon-static'}
              className={hasInteracted ? 'expand-btn-icon' : undefined}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {isExpanded ? (
                <Minus size={20} color="#eb1700" strokeWidth={2.8} />
              ) : (
                <Plus size={20} color="#eb1700" strokeWidth={2.8} />
              )}
            </span>
          </button>
        </div>

        {/* 2. Engagement Title (Matching AccordionGroup with Parent Header: 15px font-medium text-slate-700, truncated with ellipsis + SharedTooltip on hover) */}
        <div style={{ paddingRight: '12px', minWidth: 0, overflow: 'hidden' }}>
          <SharedTooltip
            title={job.fileName || job.engagement}
            placement="top"
            wrapperStyle={{ display: 'block', minWidth: 0, width: '100%', overflow: 'hidden' }}
          >
            <div
              className="type-studio-title"
              style={{
                fontWeight: 400,
                color: 'var(--type-studio-title-color, #334155)',
                fontSize: 'var(--type-studio-title-size, 15px)',
                lineHeight: 'var(--type-studio-title-leading, 1.3)' as any,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                minWidth: 0,
              }}
            >
              {job.fileName || job.engagement}
            </div>
          </SharedTooltip>
        </div>

        {/* 3. Strength Indication (Matching AccordionGroup with Parent Header: 13px font-medium text-slate-700) */}
        <div style={{ paddingRight: '8px' }}>
          {renderEngagementStatusPill(wf.status)}
        </div>

        {/* 
          Remaining Columns:
          - When Collapsed (!isExpanded): Render regular columns (Issues, Queue, Owner, In-Progress, Completed, Hover Actions).
          - When Expanded (isExpanded): Hide action issues, queue, owner, and show action buttons (+ Issue, Audit Report, Executive Report, Info, Full Screen) ALWAYS visible.
        */}
        {!isExpanded ? (
          <>
            {/* When My Action Audits: Action Issues is placed right next to Status */}
            {auditTab === 'my-actions' && renderIssuesBreakdownCell()}

            {/* Current Queue (Componentized QueueRolePillGroup with short abbreviations) */}
            <div style={{ paddingRight: '8px' }}>
              <QueueRolePillGroup roles={wf.queueList} />
            </div>

            {/* Current Owner (Componentized UserTablePill with 1st user + +N hover) */}
            <div style={{ paddingRight: '8px' }}>
              <UserTablePill
                owners={wf.owners}
                primaryUser={primaryUser}
                remainingAssignees={remainingAssignees}
                queue={wf.queue}
              />
            </div>

            {/* When All Associated Audits: Only In-Progress Issues Breakdown in primary row (Single Row, Center Aligned) */}
            {auditTab === 'all-associated' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {isNotStarted ? (
                  <span style={{ fontSize: 'var(--type-caption-size, 11px)', color: '#94A3B8' }}>-</span>
                ) : (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
                    <span style={{ fontSize: 'var(--type-table-row-size, 12px)', fontWeight: 400, color: '#212121' }}>
                      {bd.inProgress}
                    </span>
                    {(bd.inProgressIT > 0 || bd.inProgressFin > 0) && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        {bd.inProgressIT > 0 && (
                          <span className="type-badge" style={{ padding: '1px 4px', borderRadius: '3px', fontSize: 'var(--type-badge-size, 9.5px)', fontWeight: 700, backgroundColor: '#f1f4ff', color: '#000099', border: '1px solid #c5dbfc' }}>
                            {bd.inProgressIT} IT
                          </span>
                        )}
                        {bd.inProgressFin > 0 && (
                          <span className="type-badge" style={{ padding: '1px 4px', borderRadius: '3px', fontSize: 'var(--type-badge-size, 9.5px)', fontWeight: 700, backgroundColor: '#fffbeb', color: '#92400e', border: '1px solid #fef3c7' }}>
                            {bd.inProgressFin} Fin
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {/* Actions: Visible on Hover in Collapsed Mode */}
            {renderActionButtons(false)}
          </>
        ) : (
          /* Expanded Mode: Spans from grid line 4 to the end (-1) with Actions ALWAYS visible */
          <div
            style={{
              gridColumn: '4 / -1',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '8px'
            }}
          >
            {renderActionButtons(true)}
          </div>
        )}
      </div>

      {/* 
        Expanded Content Area (Animated with Accordion Slide):
        Rendered underneath the closed primary row, Category Tabs & Issues Sub-Table smoothly expand/collapse.
      */}
      <Collapse in={isExpanded} timeout={300} unmountOnExit={false}>
        <div
          style={{
            paddingLeft: '58px',
            paddingRight: '0',
            marginBottom: '16px'
          }}
        >
          {/* Category Tabs on Left & Metrics Container on Right in One Row (Only on All Associated Audits) */}
          {auditTab === 'all-associated' && (
            <div style={{ marginBottom: '12px' }}>
              <SharedTabs
                items={categoryTabs}
                value={currentTabKey}
                onChange={onChangeInnerTab}
                variant="workbench"
                size="small"
                tabGap="28px"
                ariaLabel="Finding category filter tabs"
                rightAction={<QueueMetricsBar breakdown={bd} />}
              />
            </div>
          )}

          {/* Issues Sub-Table rendered with SharedTable (Harmonized with Dashboards - Embedded Table) */}
          <div className="overflow-x-auto" style={{ padding: '2px 2px 6px 2px' }}>
            <SharedTable
              columns={issueColumns}
              rows={displayedIssues}
              rowKey={(row: any) => row.id}
              showPagination={false}
              shadowBorder={true}
              headerBgColor="#f8fafc"
              rowBgColor="#fafbfc"
              hoverBgColor="#f5f7fa"
              emptyMessage="No issues match this category filter."
            />
          </div>
        </div>
      </Collapse>

      {/* Issue Workflow Pipeline Modal */}
      {workflowModalIssue && (
        <WorkflowModal
          isOpen={!!workflowModalIssue}
          onClose={() => setWorkflowModalIssue(null)}
          job={job}
          issue={workflowModalIssue}
          issues={job.issuesList || job.issues || []}
          title={`Workflow Pipeline — ${stripHtmlToText(workflowModalIssue.title || workflowModalIssue.header) || job.fileName}`}
          type="audit"
        />
      )}

      {/* Issue Track Changes Log Modal */}
      {trackChangesIssue && (
        <IssueLogsDialog
          open={!!trackChangesIssue}
          onClose={() => setTrackChangesIssue(null)}
          issueId={trackChangesIssue.id || ''}
          issueTitle={stripHtmlToText(trackChangesIssue.title || trackChangesIssue.header) || 'Finding'}
          issue={trackChangesIssue}
          issues={job.issuesList || job.issues || []}
          assignedUsers={job.assignedUsers || []}
          engagementId={job.id || job.engagementId}
          engagementTitle={job.engagementName || job.fileName}
        />
      )}
    </div>
  );
};

export default AuditQueueCardRow;
