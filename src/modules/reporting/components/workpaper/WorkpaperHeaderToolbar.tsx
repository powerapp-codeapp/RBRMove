import React from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import {
  Lock,
  Eye,
  Ban,
  PanelLeftClose,
  RotateCcw,
  Send,
  Save,
  CheckCircle2,
  AlertOctagon,
  History,
  GitBranch,
} from 'lucide-react';
import type { Issue } from '../../../../types/dataverse.types';
import { SharedListBoxFilter, SharedTooltip, type ListBoxFilterOption } from '../../../../components/shared';
import { SharedSelectButton } from '../../../../components/shared/buttons/SharedSelectButton';
import { WorkflowSubmitButton } from '../WorkflowSubmitButton';
import { stripHtmlToText } from '../../../../utils/richTextUtils';
import {
  getIssueMandatoryAiFields,
  getIssueRemediationDatesValidation,
  isTbdRating,
  isValidSubmissionRating,
  TBD_RATING_SUBMISSION_ERROR,
} from '../../utils/workflowValidation';

export type SectionTab = 'all' | 'basic' | 'ai' | 'taxonomies' | 'biz';

export const SECTION_TAB_OPTIONS: ListBoxFilterOption<SectionTab>[] = [
  { value: 'all', label: 'All' },
  { value: 'basic', label: 'Primary Inputs' },
  { value: 'ai', label: 'AI Synthesis' },
  { value: 'taxonomies', label: 'Taxonomies & Classifications' },
  { value: 'biz', label: 'Business Response' },
];

interface WorkpaperHeaderToolbarProps {
  issue: Issue;
  isExcluded: boolean;
  isLocked: boolean;
  isLockedByCurrentUser: boolean;
  canEdit: boolean;
  isCrossFunction?: boolean;
  editRestrictionReason?: string | null;
  isFurtherStage: boolean;
  isStageEditable?: boolean;
  canSaveDraft?: boolean;
  saveTooltip?: string;
  saveButtonPhase?: 'idle' | 'saving' | 'saved';
  userTier: number;
  userRole?: string;
  canCallBack: boolean;
  canSendTo: boolean;
  canMarkNotMyFunction?: boolean;
  canExclude: boolean;
  canShowIssueButtons: boolean;
  showBizTab?: boolean;
  activeSectionTab: SectionTab;
  onTabChange: (tab: SectionTab) => void;
  onToggleCollapse?: (collapsed: boolean) => void;
  onToggleLock?: (issueId: string) => void;
  onIncludeIssue?: (issueId: string) => void;
  onAdvanceWorkflow?: (targetStatus: any, remarks?: string) => Promise<boolean | void> | boolean | void;
  onSaveDraft?: () => void;
  onOpenRemarksModal: (config: {
    isOpen: boolean;
    title: string;
    actionLabel: string;
    targetStatus: any;
  }) => void;
  onOpenCallback?: (issueId: string) => void;
  onOpenSendTo?: (issueId: string) => void;
  onMarkNotAnIssue?: (issueId: string) => void;
  onExcludeIssue?: (issueId: string) => void;
  onOpenLogs: () => void;
  onOpenWorkflow?: () => void;
}

export const WorkpaperHeaderToolbar: React.FC<WorkpaperHeaderToolbarProps> = ({
  issue,
  isExcluded,
  isLocked,
  isLockedByCurrentUser,
  canEdit,
  isCrossFunction = false,
  editRestrictionReason,
  isFurtherStage,
  isStageEditable,
  canSaveDraft = false,
  saveTooltip,
  saveButtonPhase = 'idle',
  userTier,
  userRole,
  canCallBack,
  canSendTo,
  canMarkNotMyFunction = false,
  canExclude,
  canShowIssueButtons,
  showBizTab = true,
  activeSectionTab,
  onTabChange,
  onToggleCollapse,
  onToggleLock,
  onIncludeIssue,
  onAdvanceWorkflow,
  onSaveDraft,
  onOpenRemarksModal,
  onOpenCallback,
  onOpenSendTo,
  onMarkNotAnIssue,
  onExcludeIssue,
  onOpenLogs,
  onOpenWorkflow,
}) => {
  return (
    <div
      style={{
        backgroundColor: '#FAFAFA',
        borderBottom: 'none',
        boxShadow: '0 3px 8px rgba(0, 0, 0, 0.08)',
        position: 'relative',
        zIndex: 2,
        padding: 'clamp(10px, 1.2vh, 18px) var(--space-page-padding-x, 20px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'clamp(8px, 1vh, 12px)',
        flexShrink: 0,
      }}
    >
      {/* Top Row: Status / Lock / Read-Only / Excluded Alert Container */}
      {!isExcluded && isLocked && (
        <div
          style={{
            padding: '5px 12px',
            borderRadius: '6px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderLeft: `3px solid ${isLockedByCurrentUser ? '#000099' : '#D97706'}`,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: 'var(--type-table-header-size, 12px)',
            color: '#334155',
            lineHeight: '1.4',
          }}
        >
          <Lock
            style={{
              width: '13px',
              height: '13px',
              color: isLockedByCurrentUser ? '#000099' : '#D97706',
              flexShrink: 0,
            }}
          />
          {isLockedByCurrentUser ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <strong style={{ color: '#1E293B' }}>Editing Session Active</strong>
              {onToggleLock && (
                <>
                  <span style={{ color: '#94A3B8' }}>&mdash;</span>
                  <button
                    type="button"
                    onClick={() => onToggleLock(issue.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#000099',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: 0,
                    }}
                  >
                    Unlock Now
                  </button>
                </>
              )}
            </div>
          ) : (
            <span>
              Issue locked by{' '}
              <strong style={{ color: '#1E293B' }}>
                {issue.lockedBy?.name ||
                  (typeof (issue as any).lockedBy === 'string' ? (issue as any).lockedBy : '') ||
                  'another auditor'}
              </strong>
            </span>
          )}
        </div>
      )}

      {!isExcluded && !isLocked && !canEdit && editRestrictionReason && (
        <div
          style={{
            padding: '5px 12px',
            borderRadius: '6px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderLeft: '3px solid #64748B',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: 'var(--type-table-header-size, 12px)',
            color: '#334155',
            lineHeight: '1.4',
          }}
        >
          <Eye style={{ width: '13px', height: '13px', color: '#64748B', flexShrink: 0 }} />
          <span>
            <strong style={{ color: '#1E293B' }}>Read Only:</strong> Non-Function Issue
          </span>
        </div>
      )}

      {!isExcluded && !isLocked && canEdit && !(isStageEditable ?? !isFurtherStage) && (
        <div
          style={{
            padding: '5px 12px',
            borderRadius: '6px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderLeft: '3px solid #64748B',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: 'var(--type-table-header-size, 12px)',
            color: '#334155',
            lineHeight: '1.4',
          }}
        >
          <Eye style={{ width: '13px', height: '13px', color: '#64748B', flexShrink: 0 }} />
          <span>
            <strong style={{ color: '#1E293B' }}>Read Only:</strong>{' '}
            {isFurtherStage
              ? `In ${issue.status} — Call back to edit`
              : `In ${issue.status || 'current stage'} — Not editable in your active review stage`}
          </span>
        </div>
      )}

      {isExcluded && (
        <div
          style={{
            padding: '5px 12px',
            borderRadius: '6px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderLeft: '3px solid #EB1700',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: 'var(--type-table-header-size, 12px)',
            color: '#334155',
            lineHeight: '1.4',
          }}
        >
          <Ban style={{ width: '13px', height: '13px', color: '#EB1700', flexShrink: 0 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <strong style={{ color: '#1E293B' }}>Issue Excluded</strong>
            {(issue.excludedBy || issue.lastEditedBy) && (
              <>
                <span style={{ color: '#94A3B8' }}>&mdash;</span>
                <span style={{ color: '#475569' }}>
                  Excluded by <strong style={{ color: '#1E293B' }}>{issue.excludedBy || issue.lastEditedBy}</strong>
                </span>
              </>
            )}
            {canEdit && (
              <>
                <span style={{ color: '#94A3B8' }}>&mdash;</span>
                <button
                  type="button"
                  onClick={() => onIncludeIssue?.(issue.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#000099',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: 0,
                  }}
                >
                  Include Issue
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Heading Row: Collapse Button & Issue Title */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={() => onToggleCollapse(true)}
            title="Collapse Form Editor Pane"
            aria-label="Collapse Form Editor Pane"
            style={{
              background: 'none',
              border: 'none',
              padding: '4px',
              color: '#64748B',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              borderRadius: '4px',
              width: '28px',
              height: '28px',
              transition: 'color 0.15s ease, background-color 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#000099';
              e.currentTarget.style.backgroundColor = '#F1F5F9';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#64748B';
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <PanelLeftClose style={{ width: '16px', height: '16px' }} />
          </button>
        )}

        <span
          className="type-studio-title"
          style={{
            fontSize: 'var(--type-studio-title-size, 15px)',
            fontWeight: 'var(--type-studio-title-weight, 500)' as any,
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
            color: 'var(--type-studio-title-color, #334155)',
            lineHeight: 'var(--type-studio-title-leading, 1.3)' as any,
          }}
        >
          {stripHtmlToText(issue.title) || 'Untitled Finding'}
        </span>
      </div>

      {/* Action Buttons Toolbar & Section Tab Filter */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          paddingBottom: '2px',
          minHeight: '28px',
        }}
      >
        {/* Left Side: Section Filter Tabs */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap' }}>
          <SharedListBoxFilter<SectionTab>
            options={showBizTab ? SECTION_TAB_OPTIONS : SECTION_TAB_OPTIONS.filter((opt) => opt.value !== 'biz')}
            value={activeSectionTab}
            onChange={onTabChange}
            size="small"
            ariaLabel="Filter sections by tab"
          />
        </div>

        {/* Right Side: Action Buttons */}
        {canShowIssueButtons && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            {/* Dedicated SAVE button (enabled/disabled strictly per workflow stage & Option A dirty state) */}
            {!isExcluded && onSaveDraft && (() => {
              const isSaving = saveButtonPhase === 'saving';
              const isSaved = saveButtonPhase === 'saved';
              const isSaveInteractive = canSaveDraft && !isSaving && !isSaved;
              const btnColor = isSaved ? '#059669' : isSaveInteractive || isSaving ? '#000099' : '#94A3B8';
              const btnBg = isSaved ? '#ECFDF5' : isSaveInteractive || isSaving ? '#ffffff' : '#F8FAFC';
              const btnBorder = isSaved ? '#059669' : isSaveInteractive || isSaving ? '#000099' : '#CBD5E1';
              return (
                <SharedTooltip
                  title={
                    isSaving
                      ? 'Saving changes to Dataverse...'
                      : isSaved
                        ? 'Changes saved to Dataverse'
                        : saveTooltip ||
                          (canSaveDraft
                            ? 'Save current modifications in your review queue'
                            : 'Save is disabled for the current workflow stage')
                  }
                >
                  <span style={{ display: 'inline-flex' }}>
                    <button
                      type="button"
                      disabled={!isSaveInteractive}
                      onClick={isSaveInteractive ? onSaveDraft : undefined}
                      aria-disabled={!isSaveInteractive}
                      aria-busy={isSaving || undefined}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        minHeight: '28px',
                        padding: '0 12px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: btnColor,
                        backgroundColor: btnBg,
                        border: `1px solid ${btnBorder}`,
                        borderRadius: '4px',
                        cursor: isSaveInteractive ? 'pointer' : 'not-allowed',
                        boxShadow: isSaveInteractive || isSaved ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                        transition: 'background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        if (isSaveInteractive) e.currentTarget.style.backgroundColor = '#f0f4ff';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = btnBg;
                      }}
                    >
                      {isSaving ? (
                        <CircularProgress size={12} style={{ color: '#000099' }} />
                      ) : isSaved ? (
                        <CheckCircle2 size={13} strokeWidth={2} />
                      ) : (
                        <Save size={13} strokeWidth={2} />
                      )}
                      <span>{isSaving ? 'Saving...' : isSaved ? 'Saved' : 'Save'}</span>
                    </button>
                  </span>
                </SharedTooltip>
              );
            })()}

            {/* Workflow SUBMIT button with Gate Validations & Cross-Function checks */}
            {canEdit && (isStageEditable ?? !isFurtherStage) && (!isLocked || isLockedByCurrentUser) && onAdvanceWorkflow && (() => {
              const statusNorm = (issue.status || '').trim().toLowerCase();
              const isPendingStaff = !statusNorm || statusNorm.includes('staff') || statusNorm.includes('draft') || statusNorm.includes('auditor');
              const isPendingTC = (statusNorm.includes('tc') || statusNorm.includes('coordinator')) && !statusNorm.includes('manager');
              const isPendingManager = (statusNorm.includes('manager') || statusNorm.includes('mgr')) && !statusNorm.includes('completed') && !statusNorm.includes('waiting');
              const isPendingBusiness = statusNorm.includes('business');
              const aiValidation = getIssueMandatoryAiFields(issue);
              const missingAiLabels = aiValidation.missingFields.map((f) => f.label).join(', ');
              const dateValidation = getIssueRemediationDatesValidation(issue);
              const dateErrSuffix = !dateValidation.isValid && dateValidation.errorMessage ? ` ${dateValidation.errorMessage}` : '';

              // Cross-function restriction: Peers can edit and save, but cannot submit
              if (isCrossFunction) {
                let submitLabel = 'Submit Finding';
                if (userTier === 1) submitLabel = 'Submit to TC';
                else if (userTier === 2) submitLabel = 'Submit to Manager';
                else if (userTier === 3) submitLabel = 'Submit Issue';

                return (
                  <WorkflowSubmitButton
                    label={submitLabel}
                    disabled={true}
                    title={`Submission is restricted to ${issue.function || 'assigned'} reviewers. As a peer reviewer, you can edit and click Save.`}
                    onClickDirect={() => {}}
                    onOpenRemarks={() => {}}
                  />
                );
              }

              // Manager Tier Evaluation (Gate 2 & Gate 3)
              if (userTier === 3 || (userTier === 99 && isPendingManager)) {
                const hasBusinessResponse = Boolean(
                  issue.businessManagementResponse ||
                  issue.managementResponse ||
                  (issue as any).businessResponse
                );
                const hasPrimaryBusinessOwner = Boolean(
                  issue.primaryBusinessOwnerId ||
                  issue.primaryBusinessOwnerName ||
                  issue.accountableContact ||
                  issue.businessContactName
                );
                const hasAgreedRemediationDate = Boolean(
                  issue.agreedRemediationDate ||
                  issue.initialAgreedRemediationDate ||
                  issue.remediationTargetDate
                );
                const isCriticalityTbd = isTbdRating(issue.criticality);
                const hasCriticality = isValidSubmissionRating(issue.criticality);

                // If Business Response NOT yet provided -> Manager's action is "Submit to Business" (Gate 2)
                if (!hasBusinessResponse) {
                  const hasBizContactFields =
                    hasPrimaryBusinessOwner && hasAgreedRemediationDate;
                  const canSubmitToBusiness = aiValidation.isValid && hasBizContactFields && dateValidation.isValid;
                  const missingBizParts: string[] = [];
                  if (!aiValidation.isValid) {
                    missingBizParts.push(`Mandatory AI fields (${missingAiLabels})`);
                  }
                  if (!hasBizContactFields) {
                    missingBizParts.push('Accountable Contact and Agreed Remediation Date');
                  }
                  const bizTooltipParts: string[] = [];
                  if (missingBizParts.length > 0) {
                    bizTooltipParts.push(`${missingBizParts.join(' and ')} must be populated before submitting to Business.`);
                  }
                  if (!dateValidation.isValid && dateValidation.errorMessage) {
                    bizTooltipParts.push(dateValidation.errorMessage);
                  }
                  return (
                    <WorkflowSubmitButton
                      label="Submit to Business"
                      disabled={!canSubmitToBusiness}
                      title={
                        !canSubmitToBusiness
                          ? bizTooltipParts.join(' ')
                          : 'Submit finding to Business Contact for management response'
                      }
                      onClickDirect={() => onAdvanceWorkflow('Pending Business Manager')}
                      onOpenRemarks={() =>
                        onOpenRemarksModal({
                          isOpen: true,
                          title: 'Submit Finding to Business Management',
                          actionLabel: 'Submit to Business',
                          targetStatus: 'Pending Business Manager',
                        })
                      }
                    />
                  );
                }

                // If Business Response IS provided (direct or on-behalf) -> Manager's action is "Submit Issue" (Gate 3)
                const hasOtherGate3Fields =
                  aiValidation.isValid &&
                  hasPrimaryBusinessOwner &&
                  hasAgreedRemediationDate &&
                  hasBusinessResponse;
                const canSubmitToDirector = hasOtherGate3Fields && hasCriticality && dateValidation.isValid;
                return (
                  <WorkflowSubmitButton
                    label="Submit Issue"
                    disabled={!canSubmitToDirector}
                    title={
                      !canSubmitToDirector
                        ? !dateValidation.isValid && hasOtherGate3Fields && hasCriticality
                          ? dateValidation.errorMessage || 'Remediation dates cannot be in the past.'
                          : isCriticalityTbd && hasOtherGate3Fields
                            ? `${TBD_RATING_SUBMISSION_ERROR}${dateErrSuffix}`
                            : !aiValidation.isValid
                              ? `Mandatory AI fields (${missingAiLabels}), Rating, Accountable Contact, Agreed Remediation Date, and Business Management Response are required before submitting to Director.${dateErrSuffix}`
                              : isCriticalityTbd
                                ? `${TBD_RATING_SUBMISSION_ERROR} Also ensure Accountable Contact, Agreed Remediation Date, and Business Management Response are filled.${dateErrSuffix}`
                                : `Rating, Accountable Contact, Agreed Remediation Date, and Business Management Response are mandatory before submitting to Director.${dateErrSuffix}`
                        : 'Submit cleared finding for Manager Review Completion & Director clearance'
                    }
                    onClickDirect={() => onAdvanceWorkflow('Ready for Director Submission' as any)}
                    onOpenRemarks={() =>
                      onOpenRemarksModal({
                        isOpen: true,
                        title: 'Submit Issue for Manager Review Completion',
                        actionLabel: 'Submit Issue',
                        targetStatus: 'Ready for Director Submission' as any,
                      })
                    }
                  />
                );
              }

              // TC Tier Evaluation
              if (userTier === 2 || (userTier === 99 && isPendingTC)) {
                const canSubmitTc = aiValidation.isValid && dateValidation.isValid;
                return (
                  <WorkflowSubmitButton
                    label="Submit to Manager"
                    disabled={!canSubmitTc}
                    title={
                      !canSubmitTc
                        ? !aiValidation.isValid
                          ? `All 5 AI fields are mandatory before submitting (${missingAiLabels}).${dateErrSuffix}`
                          : dateValidation.errorMessage || 'Remediation dates cannot be in the past.'
                        : 'Submit finding to Audit Manager'
                    }
                    onClickDirect={() => onAdvanceWorkflow('Pending Manager')}
                    onOpenRemarks={() =>
                      onOpenRemarksModal({
                        isOpen: true,
                        title: 'Submit Finding to Audit Manager',
                        actionLabel: 'Submit to Manager',
                        targetStatus: 'Pending Manager',
                      })
                    }
                  />
                );
              }

              // Staff Tier Evaluation
              if (userTier === 1 || (userTier === 99 && isPendingStaff)) {
                const canSubmitStaff = aiValidation.isValid && dateValidation.isValid;
                return (
                  <WorkflowSubmitButton
                    label="Submit to TC"
                    disabled={!canSubmitStaff}
                    title={
                      !canSubmitStaff
                        ? !aiValidation.isValid
                          ? `All 5 AI fields are mandatory before submitting (${missingAiLabels}).${dateErrSuffix}`
                          : dateValidation.errorMessage || 'Remediation dates cannot be in the past.'
                        : 'Submit finding to Team Coordinator'
                    }
                    onClickDirect={() => onAdvanceWorkflow('Pending TC')}
                    onOpenRemarks={() =>
                      onOpenRemarksModal({
                        isOpen: true,
                        title: 'Submit Finding to Team Coordinator',
                        actionLabel: 'Submit to TC',
                        targetStatus: 'Pending TC',
                      })
                    }
                  />
                );
              }

              // Business Response Stage
              if (isPendingBusiness) {
                return (
                  <WorkflowSubmitButton
                    label="Submit Response"
                    onClickDirect={() => onAdvanceWorkflow('Pending Manager')}
                    onOpenRemarks={() =>
                      onOpenRemarksModal({
                        isOpen: true,
                        title: 'Submit Management Response to Audit Team',
                        actionLabel: 'Submit Response',
                        targetStatus: 'Pending Manager',
                      })
                    }
                  />
                );
              }

              return null;
            })()}

            {/* Issue Actions Dropdown */}
            <SharedSelectButton
              label="Issue Actions"
              size="small"
              menuWidth={240}
              title="Issue actions (Call Back, Send To, Functional Scope, Exclusion, Track Changes, Workflow)"
              items={[
                ...(onOpenCallback
                  ? [
                    {
                      key: 'call-back',
                      label: 'Call Back',
                      icon: (
                        <RotateCcw
                          style={{
                            width: '13px',
                            height: '13px',
                            color: canCallBack ? '#7C3AED' : '#94A3B8',
                          }}
                        />
                      ),
                      onClick: () => {
                        if (canCallBack) onOpenCallback(issue.id);
                      },
                      disabled: !canCallBack,
                      title: !canCallBack
                        ? !canEdit
                          ? 'Call Back is not available for Non-Function issues.'
                          : `Call Back is not valid: this finding is currently in ${issue.status || 'current stage'}, which has not progressed past your review tier (${userRole || 'Reviewer'}).`
                        : 'Call back this finding from higher review stage to your review bucket',
                    },
                  ]
                  : []),
                ...(onOpenSendTo
                  ? [
                    {
                      key: 'send-to-peer',
                      label: 'Send To',
                      icon: (
                        <Send
                          style={{
                            width: '13px',
                            height: '13px',
                            color: canSendTo ? '#000099' : '#94A3B8',
                          }}
                        />
                      ),
                      onClick: () => {
                        if (canSendTo) onOpenSendTo(issue.id);
                      },
                      disabled: !canSendTo,
                      title: !canSendTo
                        ? 'Send To is disabled because this finding is not currently in your review queue.'
                        : 'Hand over this finding to another assigned team member on this engagement',
                    },
                  ]
                  : []),
                {
                  key: 'not-my-function',
                  label: 'Mark Not my Function Issue',
                  icon: (
                    <CheckCircle2
                      style={{
                        width: '13px',
                        height: '13px',
                        color: !canMarkNotMyFunction ? '#94A3B8' : '#047857',
                      }}
                    />
                  ),
                  disabled: !canMarkNotMyFunction,
                  title: !canMarkNotMyFunction
                    ? 'Mark Not my Function Issue is only active for the current owner of this finding.'
                    : `Re-assign finding function from ${issue.function || (issue.tech === 'FinOps' ? 'FinOps' : 'IT')} to ${(issue.function || (issue.tech === 'FinOps' ? 'FinOps' : 'IT')) === 'IT' ? 'FinOps' : 'IT'} and route to Pending Staff`,
                  onClick: () => {
                    if (canMarkNotMyFunction) onMarkNotAnIssue?.(issue.id);
                  },
                },
                {
                  key: 'exclude-include',
                  label: isExcluded ? 'Include Issue in Report' : 'Mark Exclude Issue',
                  icon: isExcluded ? (
                    <RotateCcw
                      style={{
                        width: '13px',
                        height: '13px',
                        color: canEdit ? '#059669' : '#94A3B8',
                      }}
                    />
                  ) : (
                    <AlertOctagon
                      style={{
                        width: '13px',
                        height: '13px',
                        color: canExclude ? '#991B1B' : '#94A3B8',
                      }}
                    />
                  ),
                  disabled: isExcluded ? !canEdit : !canExclude,
                  title: !(isExcluded ? canEdit : canExclude)
                    ? 'Exclude / Include is not available while this finding is read-only.'
                    : isExcluded
                      ? 'Include this finding back into the Audit Report'
                      : 'Mark this finding as Excluded from the Audit Report',
                  onClick: () => {
                    if (isExcluded) {
                      if (canEdit) onIncludeIssue?.(issue.id);
                    } else {
                      if (canExclude) onExcludeIssue?.(issue.id);
                    }
                  },
                },
                {
                  key: 'track-changes',
                  label: 'Track Changes',
                  icon: <History style={{ width: '13px', height: '13px', color: '#eb1700' }} />,
                  onClick: () => onOpenLogs(),
                  title: 'View audit trail history and field-level track changes for this finding',
                },
                {
                  key: 'workflow',
                  label: 'Workflow',
                  icon: <GitBranch style={{ width: '13px', height: '13px', color: '#000099' }} />,
                  onClick: () => onOpenWorkflow?.(),
                  title: 'View workflow pipeline and review stage progression for this finding',
                },
              ]}
            />
          </div>
        )}
      </div>
    </div>
  );
};

