import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  X,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
} from 'lucide-react';
import { SharedButton } from '../../../../components/shared';
import type {
  ExecutiveIssueEligibilityItem,
  ExecutivePreFlightAnalysis,
} from '../../../../types/dataverse.types';

export interface ExecutivePreFlightPromptDialogProps {
  isOpen: boolean;
  onClose: () => void;
  engagementName: string;
  analysis: ExecutivePreFlightAnalysis | null;
  callerIsStaff: boolean;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onConfirm: (selectedEligibleIssues: ExecutiveIssueEligibilityItem[]) => void | Promise<void>;
}

/**
 * Compact, intelligent Pre-Flight Prompt before entering Executive Summary:
 * - Zero assignments across both tracks -> Blocking error card (Q35)
 * - Zero active issues -> Confirmation prompt to create Executive Summary (report_fields: [])
 * - Partial eligibility (missing Criticality/TBD or Process Area) or Tracked Issue Changes ->
 *   Concise prompt with optional expandable "Details & Configure" checklist (per-issue Include/Exclude)
 *   and Staff-routing reminder for non-Staff initiators (Q11-Q13, Q18, Q34).
 */
export const ExecutivePreFlightPromptDialog: React.FC<ExecutivePreFlightPromptDialogProps> = ({
  isOpen,
  onClose,
  engagementName,
  analysis,
  callerIsStaff,
  isSubmitting = false,
  errorMessage,
  onConfirm,
}) => {
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(false);
  const [excludedIssueIds, setExcludedIssueIds] = useState<Set<string>>(() => new Set());

  const selectedEligible = useMemo(() => {
    if (!analysis) return [];
    return analysis.eligibleIssues.filter((item) => !excludedIssueIds.has(item.issueId));
  }, [analysis, excludedIssueIds]);

  if (!isOpen || !analysis) return null;

  const isBlockedNoAssignments = !analysis.hasAnyAssignments;
  const isRegen = !analysis.isFirstGeneration;
  const eligibleCount = analysis.eligibleIssues.length;
  const ineligibleCount = analysis.ineligibleIssues.length;

  const toggleIssueSelection = (issueId: string) => {
    setExcludedIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) {
        next.delete(issueId);
      } else {
        next.add(issueId);
      }
      return next;
    });
  };

  const singleTrackNote =
    analysis.hasAnyAssignments && !(analysis.hasItAssignments && analysis.hasFinOpsAssignments)
      ? analysis.hasItAssignments
        ? 'FinOps has no assigned reviewers — FinOps track will automatically be marked Completed.'
        : 'IT has no assigned reviewers — IT track will automatically be marked Completed.'
      : null;

  const headerTitle = isBlockedNoAssignments
    ? 'Cannot Create Executive Summary'
    : analysis.isZeroIssueAudit
    ? isRegen
      ? 'Regenerate Executive Summary (Zero Active Issues)'
      : 'Create Executive Summary'
    : isRegen
    ? 'Audit Report Updated — Regenerate Executive Summary'
    : 'Generate Executive Summary with AI';

  const confirmButtonLabel = isSubmitting
    ? isRegen
      ? 'Regenerating...'
      : 'Generating...'
    : isRegen
    ? 'Regenerate & Open Studio'
    : analysis.isZeroIssueAudit
    ? 'Confirm & Generate'
    : 'Generate & Open Studio';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.45)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
      }}
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exec-preflight-title"
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          width: '100%',
          maxWidth: isDetailsExpanded ? '720px' : '540px',
          maxHeight: '90vh',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.16), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'max-width 0.18s ease',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '15px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #E2E8F0',
            backgroundColor: '#FFFFFF',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                backgroundColor: isBlockedNoAssignments
                  ? '#FEF2F2'
                  : isRegen
                  ? '#FFFBEB'
                  : '#EFF6FF',
                border: `1px solid ${
                  isBlockedNoAssignments ? '#FECACA' : isRegen ? '#FDE68A' : '#BFDBFE'
                }`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isBlockedNoAssignments ? (
                <AlertCircle size={20} color="#DC2626" />
              ) : isRegen ? (
                <AlertTriangle size={20} color="#D97706" />
              ) : (
                <Sparkles size={20} color="#000099" />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="exec-preflight-title"
                style={{
                  margin: 0,
                  fontSize: '15.5px',
                  fontWeight: 700,
                  color: '#0F172A',
                  lineHeight: 1.25,
                }}
              >
                {headerTitle}
              </h3>
              <div
                style={{
                  fontSize: '12px',
                  color: '#64748B',
                  marginTop: '2px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                title={engagementName}
              >
                {engagementName}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close dialog"
            style={{
              background: 'none',
              border: 'none',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              padding: '6px',
              borderRadius: '6px',
              color: '#94A3B8',
              display: 'inline-flex',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            padding: '18px 20px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          {isBlockedNoAssignments ? (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '8px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                fontSize: '13px',
                lineHeight: 1.5,
              }}
            >
              Executive summary cannot be created since there are no assignments configured for
              this engagement in IT or FinOps roles.
            </div>
          ) : analysis.isZeroIssueAudit ? (
            <p style={{ margin: 0, fontSize: '13.5px', color: '#334155', lineHeight: 1.55 }}>
              {isRegen
                ? 'All active issues have been excluded since the previous generation. Regenerate the Executive Summary with zero active findings?'
                : 'No issues are added yet. Do you want to create Executive Summary?'}
            </p>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
                {isRegen
                  ? 'Tracked Audit Report issue changes were detected. Regenerating will automatically apply AI updates while preserving your manual Scope Summary header fields.'
                  : 'Ready to synthesize Executive Summary sections from completed Audit Report findings.'}
              </p>

              {/* Compact Metrics Strip */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 10px',
                    borderRadius: '9999px',
                    fontSize: '12px',
                    fontWeight: 700,
                    backgroundColor: '#F0FDF4',
                    border: '1px solid #BBF7D0',
                    color: '#166534',
                  }}
                >
                  <CheckCircle2 size={13} />
                  {selectedEligible.length} / {eligibleCount} Eligible Selected
                </span>

                {ineligibleCount > 0 && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '4px 10px',
                      borderRadius: '9999px',
                      fontSize: '12px',
                      fontWeight: 700,
                      backgroundColor: '#FFFBEB',
                      border: '1px solid #FDE68A',
                      color: '#B45309',
                    }}
                  >
                    <AlertTriangle size={13} />
                    {ineligibleCount} Ineligible (Missing Rating / Process Area)
                  </span>
                )}

                {isRegen && (
                  <>
                    {analysis.addedCount > 0 && (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 700,
                          backgroundColor: '#ECFDF5',
                          border: '1px solid #A7F3D0',
                          color: '#065F46',
                        }}
                      >
                        +{analysis.addedCount} Added
                      </span>
                    )}
                    {analysis.modifiedCount > 0 && (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 700,
                          backgroundColor: '#EFF6FF',
                          border: '1px solid #BFDBFE',
                          color: '#1E40AF',
                        }}
                      >
                        ~{analysis.modifiedCount} Modified
                      </span>
                    )}
                    {analysis.removedCount > 0 && (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 700,
                          backgroundColor: '#FEF2F2',
                          border: '1px solid #FECACA',
                          color: '#991B1B',
                        }}
                      >
                        -{analysis.removedCount} Excluded / Removed
                      </span>
                    )}
                  </>
                )}
              </div>

              {eligibleCount === 0 && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    backgroundColor: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    color: '#92400E',
                    fontSize: '12px',
                    lineHeight: 1.45,
                  }}
                >
                  All active issues are currently missing a finalized Criticality (not TBD) or
                  Process Area. You can still proceed to generate a baseline Executive Summary with
                  empty issue inputs, or update those issues in Audit Report first.
                </div>
              )}

              {/* Compact Toggle for Details & Configure */}
              <div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setIsDetailsExpanded((prev) => !prev)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'none',
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                    padding: '5px 10px',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#000099',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isDetailsExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>
                    {isDetailsExpanded ? 'Hide Details & Configure' : 'Details & Configure'}
                  </span>
                </button>
              </div>

              {isDetailsExpanded && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    padding: '12px',
                    borderRadius: '8px',
                    backgroundColor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                  }}
                >
                  {analysis.eligibleIssues.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#334155' }}>
                        Eligible Issues Included in AI Request ({selectedEligible.length} of{' '}
                        {eligibleCount})
                      </div>
                      {analysis.eligibleIssues.map((item) => {
                        const checked = !excludedIssueIds.has(item.issueId);
                        return (
                          <label
                            key={item.issueId}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: '8px',
                              padding: '7px 10px',
                              borderRadius: '6px',
                              backgroundColor: checked ? '#FFFFFF' : '#F1F5F9',
                              border: `1px solid ${checked ? '#CBD5E1' : '#E2E8F0'}`,
                              cursor: isSubmitting ? 'not-allowed' : 'pointer',
                              opacity: checked ? 1 : 0.72,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isSubmitting}
                              onChange={() => toggleIssueSelection(item.issueId)}
                              style={{ marginTop: '3px', accentColor: '#000099' }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: '12.5px',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  alignItems: 'center',
                                  gap: '6px',
                                }}
                              >
                                <span>{item.title}</span>
                                <span
                                  style={{
                                    fontSize: '10.5px',
                                    fontWeight: 700,
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    backgroundColor: item.track === 'IT' ? '#EFF6FF' : '#ECFDF5',
                                    color: item.track === 'IT' ? '#1D4ED8' : '#047857',
                                  }}
                                >
                                  {item.track}
                                </span>
                                {isRegen && item.changeType && item.changeType !== 'unchanged' && (
                                  <span
                                    style={{
                                      fontSize: '10.5px',
                                      fontWeight: 700,
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      backgroundColor:
                                        item.changeType === 'added' ? '#DCFCE7' : '#DBEAFE',
                                      color:
                                        item.changeType === 'added' ? '#166534' : '#1E40AF',
                                    }}
                                  >
                                    {item.changeType === 'added' ? 'Added' : 'Modified'}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                                Criticality: <strong>{item.criticality}</strong> &bull; Process Area:{' '}
                                <strong>{item.processArea}</strong>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {analysis.ineligibleIssues.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#92400E' }}>
                        Ineligible Issues (Skipped from AI Request — Missing Mandatory Fields)
                      </div>
                      {analysis.ineligibleIssues.map((item) => (
                        <div
                          key={`inelig-${item.issueId}`}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '6px',
                            backgroundColor: '#FFFBEB',
                            border: '1px solid #FDE68A',
                            fontSize: '12px',
                          }}
                        >
                          <div style={{ fontWeight: 600, color: '#78350F' }}>
                            {item.title} ({item.track})
                          </div>
                          <div style={{ fontSize: '11px', color: '#B45309', marginTop: '2px' }}>
                            Missing: {item.missingFields.join(', ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Contextual Workflow Governance Reminders */}
          {!isBlockedNoAssignments && !callerIsStaff && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: '6px',
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                fontSize: '12px',
                color: '#1E3A8A',
                lineHeight: 1.45,
              }}
            >
              <Info size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                <strong>Workflow Note:</strong> All newly{' '}
                {isRegen ? 'regenerated' : 'generated'} Executive Summaries start in the{' '}
                <strong>Pending Staff</strong> queue (or lowest assigned tier). Use{' '}
                <strong>Pull Summary</strong> inside the Studio to edit from an upper role.
              </span>
            </div>
          )}

          {singleTrackNote && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: '6px',
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                fontSize: '12px',
                color: '#475569',
              }}
            >
              {singleTrackNote}
            </div>
          )}

          {errorMessage && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: '6px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                fontSize: '12px',
                color: '#991B1B',
              }}
            >
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '13px 20px',
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
          }}
        >
          <SharedButton
            variant="outline"
            size="small"
            disabled={isSubmitting}
            onClick={onClose}
          >
            {isBlockedNoAssignments ? 'Close' : 'Cancel'}
          </SharedButton>

          {!isBlockedNoAssignments && (
            <SharedButton
              variant="primary"
              size="small"
              disabled={isSubmitting}
              startIcon={
                isSubmitting ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Sparkles size={14} />
                )
              }
              onClick={() => onConfirm(selectedEligible)}
            >
              {confirmButtonLabel}
            </SharedButton>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExecutivePreFlightPromptDialog;
