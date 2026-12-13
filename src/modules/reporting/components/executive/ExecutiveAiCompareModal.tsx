import React, { useMemo, useState } from 'react';
import { GitCompareArrows, X, Check, RotateCcw, Loader2 } from 'lucide-react';
import { SharedButton } from '../../../../components/shared';
import { sanitizeRichHtml, stripHtmlToText } from '../../../../utils/richTextUtils';
import {
  EXEC_COMPARE_SECTION_SPECS,
  type ExecutiveCompareSectionKey,
} from '../../utils/executiveWorkflowEngine';
import type {
  ExecutiveIssueBundleItem,
  ExecutiveIssueEligibilityItem,
  ExecutiveProcessBreakdownItem,
  ExecutiveSummaryRecord,
} from '../../../../types/dataverse.types';

export interface ExecutiveAiCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  engagementName: string;
  previousRecord: ExecutiveSummaryRecord | null;
  currentRecord: ExecutiveSummaryRecord;
  eligibleIssuesUsed: ExecutiveIssueEligibilityItem[];
  removedIssueCount?: number;
  canSelectVersion: boolean;
  isApplying?: boolean;
  onApplySelections: (
    selections: Partial<Record<ExecutiveCompareSectionKey, 'previous' | 'current'>>
  ) => void | Promise<void>;
}

function serializeSectionForDiff(
  record: ExecutiveSummaryRecord | null,
  key: ExecutiveCompareSectionKey
): string {
  if (!record) return '';
  const val = record[key];
  if (typeof val === 'string') return stripHtmlToText(val).trim();
  return JSON.stringify(val || []);
}

function renderProcessList(rows: ExecutiveProcessBreakdownItem[]) {
  if (!rows || rows.length === 0) {
    return <span style={{ color: '#94A3B8', fontStyle: 'italic' }}>(Empty)</span>;
  }
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
      <thead>
        <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
          <th style={{ textAlign: 'left', padding: '4px 6px' }}>Process Area</th>
          <th style={{ textAlign: 'center', padding: '4px 4px', color: '#E11D48' }}>C</th>
          <th style={{ textAlign: 'center', padding: '4px 4px', color: '#B45309' }}>M</th>
          <th style={{ textAlign: 'center', padding: '4px 4px', color: '#15803D' }}>m</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, idx) => (
          <tr key={`${r.name}-${idx}`} style={{ borderBottom: '1px solid #F1F5F9' }}>
            <td style={{ padding: '4px 6px' }}>{r.name || '—'}</td>
            <td style={{ textAlign: 'center', padding: '4px' }}>{r.critical}</td>
            <td style={{ textAlign: 'center', padding: '4px' }}>{r.major}</td>
            <td style={{ textAlign: 'center', padding: '4px' }}>{r.minor}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function renderBundleList(items: ExecutiveIssueBundleItem[]) {
  if (!items || items.length === 0) {
    return <span style={{ color: '#94A3B8', fontStyle: 'italic' }}>(No issues in this section)</span>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {items.map((item, idx) => (
        <div
          key={`${item.id || idx}`}
          style={{
            padding: '7px 9px',
            borderRadius: '6px',
            border: '1px solid #E2E8F0',
            backgroundColor: '#FFFFFF',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '12px', color: '#0F172A', marginBottom: '3px' }}>
            {stripHtmlToText(item.header) || `Issue ${idx + 1}`}
          </div>
          <div
            style={{ fontSize: '11.5px', color: '#334155', lineHeight: 1.4 }}
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(item.description || '') }}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Lightweight Post-Regeneration Compare Modal (Q8 + Prompt 43 + Prompt 72):
 * - Automatically rendered values in Studio are shown under "Regenerated (Current)".
 * - Displays Added / Modified / Removed issue badges from Option-A delta.
 * - Side-by-side Previous vs. Current view across all 8 AI sections.
 * - Active editors can select Keep Previous / Use Current per section; Read-Only users can view diffs cleanly.
 */
export const ExecutiveAiCompareModal: React.FC<ExecutiveAiCompareModalProps> = ({
  isOpen,
  onClose,
  engagementName,
  previousRecord,
  currentRecord,
  eligibleIssuesUsed,
  removedIssueCount = 0,
  canSelectVersion,
  isApplying = false,
  onApplySelections,
}) => {
  const [selections, setSelections] = useState<
    Partial<Record<ExecutiveCompareSectionKey, 'previous' | 'current'>>
  >({});
  const [showOnlyChanged, setShowOnlyChanged] = useState(true);

  const deltaBadges = useMemo(
    () => eligibleIssuesUsed.filter((item) => item.changeType === 'added' || item.changeType === 'modified'),
    [eligibleIssuesUsed]
  );

  const sectionDiffs = useMemo(() => {
    return EXEC_COMPARE_SECTION_SPECS.map((spec) => {
      const prevNorm = serializeSectionForDiff(previousRecord, spec.key);
      const currNorm = serializeSectionForDiff(currentRecord, spec.key);
      return {
        ...spec,
        hasChanged: prevNorm !== currNorm,
      };
    });
  }, [previousRecord, currentRecord]);

  const visibleSections = useMemo(() => {
    const filtered = showOnlyChanged ? sectionDiffs.filter((s) => s.hasChanged) : sectionDiffs;
    return filtered.length > 0 ? filtered : sectionDiffs;
  }, [sectionDiffs, showOnlyChanged]);

  if (!isOpen) return null;

  const setChoice = (key: ExecutiveCompareSectionKey, choice: 'previous' | 'current') => {
    setSelections((prev) => ({ ...prev, [key]: choice }));
  };

  const renderSectionValue = (record: ExecutiveSummaryRecord | null, key: ExecutiveCompareSectionKey) => {
    if (!record) {
      return <span style={{ color: '#94A3B8', fontStyle: 'italic' }}>(No prior snapshot)</span>;
    }
    if (key === 'processBreakdown') {
      return renderProcessList(record.processBreakdown);
    }
    if (
      key === 'criticalIssuesIT' ||
      key === 'majorIssuesIT' ||
      key === 'criticalIssuesFinOps' ||
      key === 'majorIssuesFinOps'
    ) {
      return renderBundleList(record[key]);
    }
    const htmlVal = String(record[key] || '');
    if (!stripHtmlToText(htmlVal)) {
      return <span style={{ color: '#94A3B8', fontStyle: 'italic' }}>(Empty)</span>;
    }
    return (
      <div
        style={{ fontSize: '12px', color: '#1E293B', lineHeight: 1.45 }}
        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(htmlVal) }}
      />
    );
  };

  const keepPreviousCount = Object.values(selections).filter((v) => v === 'previous').length;

  return (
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
      onClick={() => {
        if (!isApplying) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exec-compare-title"
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '1040px',
          maxHeight: '90vh',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 20px',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#FFFFFF',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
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
              }}
            >
              <GitCompareArrows size={18} color="#000099" />
            </div>
            <div>
              <h3
                id="exec-compare-title"
                style={{ margin: 0, fontSize: '15.5px', fontWeight: 700, color: '#0F172A' }}
              >
                Compare Regenerated vs. Previous Version
              </h3>
              <div style={{ fontSize: '12px', color: '#64748B' }}>
                {engagementName} &bull; Regenerated content is active in Studio until you save or submit
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                color: '#334155',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={showOnlyChanged}
                onChange={(e) => setShowOnlyChanged(e.target.checked)}
                style={{ accentColor: '#000099' }}
              />
              <span>Changed sections only</span>
            </label>
            <button
              type="button"
              disabled={isApplying}
              onClick={onClose}
              aria-label="Close compare dialog"
              style={{
                background: 'none',
                border: 'none',
                cursor: isApplying ? 'not-allowed' : 'pointer',
                padding: '6px',
                color: '#94A3B8',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Triggering Issue Delta Banner */}
        {(deltaBadges.length > 0 || removedIssueCount > 0) && (
          <div
            style={{
              padding: '10px 20px',
              backgroundColor: '#F8FAFC',
              borderBottom: '1px solid #E2E8F0',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#334155' }}>
              Audit Report Changes Included:
            </span>
            {deltaBadges.map((item) => (
              <span
                key={`delta-${item.issueId}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '3px 9px',
                  borderRadius: '9999px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  backgroundColor: item.changeType === 'added' ? '#ECFDF5' : '#EFF6FF',
                  border: `1px solid ${item.changeType === 'added' ? '#A7F3D0' : '#BFDBFE'}`,
                  color: item.changeType === 'added' ? '#065F46' : '#1E40AF',
                }}
              >
                <span style={{ fontWeight: 800 }}>
                  {item.changeType === 'added' ? 'ADDED' : 'MODIFIED'}
                </span>
                <span>
                  {item.title} ({item.track})
                </span>
              </span>
            ))}
            {removedIssueCount > 0 && (
              <span
                style={{
                  padding: '3px 9px',
                  borderRadius: '9999px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#991B1B',
                }}
              >
                −{removedIssueCount} Excluded / Removed
              </span>
            )}
          </div>
        )}

        {/* Side-by-Side Comparison List */}
        <div
          style={{
            padding: '16px 20px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            flex: 1,
          }}
        >
          {visibleSections.map((sec) => {
            const activeChoice = selections[sec.key] || 'current';
            return (
              <div
                key={sec.key}
                style={{
                  border: `1px solid ${sec.hasChanged ? '#CBD5E1' : '#E2E8F0'}`,
                  borderRadius: '8px',
                  overflow: 'hidden',
                  backgroundColor: '#FFFFFF',
                }}
              >
                {/* Section Toolbar */}
                <div
                  style={{
                    padding: '9px 14px',
                    backgroundColor: '#F8FAFC',
                    borderBottom: '1px solid #E2E8F0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                      {sec.label}
                    </span>
                    <span
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        padding: '1px 7px',
                        borderRadius: '9999px',
                        backgroundColor: sec.hasChanged ? '#DBEAFE' : '#F1F5F9',
                        color: sec.hasChanged ? '#1E40AF' : '#64748B',
                      }}
                    >
                      {sec.hasChanged ? 'Updated by AI' : 'Unchanged'}
                    </span>
                  </div>

                  {canSelectVersion && sec.hasChanged && (
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      <button
                        type="button"
                        disabled={isApplying}
                        onClick={() => setChoice(sec.key, 'previous')}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '5px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          backgroundColor: activeChoice === 'previous' ? '#FEF3C7' : '#FFFFFF',
                          border: `1px solid ${activeChoice === 'previous' ? '#D97706' : '#CBD5E1'}`,
                          color: activeChoice === 'previous' ? '#92400E' : '#475569',
                        }}
                      >
                        <RotateCcw size={12} />
                        Keep Previous
                      </button>
                      <button
                        type="button"
                        disabled={isApplying}
                        onClick={() => setChoice(sec.key, 'current')}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '5px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          backgroundColor: activeChoice === 'current' ? '#EFF6FF' : '#FFFFFF',
                          border: `1px solid ${activeChoice === 'current' ? '#000099' : '#CBD5E1'}`,
                          color: activeChoice === 'current' ? '#000099' : '#475569',
                        }}
                      >
                        <Check size={12} />
                        Use Current
                      </button>
                    </div>
                  )}
                </div>

                {/* 2-Column Content */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 0,
                  }}
                >
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRight: '1px solid #E2E8F0',
                      backgroundColor:
                        activeChoice === 'previous' && canSelectVersion ? '#FFFBEB' : '#FAFAFA',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: '#64748B',
                        marginBottom: '6px',
                      }}
                    >
                      Previous Version
                    </div>
                    {renderSectionValue(previousRecord, sec.key)}
                  </div>

                  <div
                    style={{
                      padding: '12px 14px',
                      backgroundColor:
                        activeChoice === 'current' ? '#FFFFFF' : '#F8FAFC',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: '#000099',
                        marginBottom: '6px',
                      }}
                    >
                      Regenerated Version (Current)
                    </div>
                    {renderSectionValue(currentRecord, sec.key)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '13px 20px',
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '12px', color: '#64748B' }}>
            {canSelectVersion
              ? keepPreviousCount > 0
                ? `${keepPreviousCount} section(s) set to Keep Previous`
                : 'Using all regenerated sections by default'
              : 'Read-only comparison preview'}
          </span>

          <div style={{ display: 'flex', gap: '10px' }}>
            <SharedButton variant="outline" size="small" disabled={isApplying} onClick={onClose}>
              {canSelectVersion ? 'Cancel' : 'Close'}
            </SharedButton>
            {canSelectVersion && (
              <SharedButton
                variant="primary"
                size="small"
                disabled={isApplying}
                startIcon={
                  isApplying ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />
                }
                onClick={() => onApplySelections(selections)}
              >
                {isApplying ? 'Applying...' : 'Apply Selection'}
              </SharedButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExecutiveAiCompareModal;
