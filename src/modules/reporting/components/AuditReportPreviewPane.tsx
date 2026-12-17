import React from 'react';
import { Ban, FileText } from 'lucide-react';
import type { Issue } from '../../../types/dataverse.types';
import { isIssueExcluded, sortAndSequenceIssues } from '../utils/issueOrdering';
import { ReportPreviewRail } from './preview/ReportPreviewRail';
import { ReportPreviewDocumentHeader } from './preview/ReportPreviewDocumentHeader';
import { ReportPreviewBrandBanner } from './preview/ReportPreviewBrandBanner';
import { ReportPreviewIssueCard } from './preview/ReportPreviewIssueCard';
import { ReportPreviewExcludedNotice } from './preview/ReportPreviewExcludedNotice';
import { ReportPreviewFooter } from './preview/ReportPreviewFooter';

interface AuditReportPreviewPaneProps {
  issues: Issue[];
  selectedIssue: Issue | null;
  isCollapsed: boolean;
  onToggleCollapse: (collapsed: boolean) => void;
  onIncludeIssue: (issueId: string) => void;
  canIncludeSelectedIssue?: boolean;
  includeBlockedReason?: string;
  engagementFileName?: string;
  auditableEntityName?: string;
}

export const AuditReportPreviewPane: React.FC<AuditReportPreviewPaneProps> = ({
  issues,
  selectedIssue,
  isCollapsed,
  onToggleCollapse,
  onIncludeIssue,
  canIncludeSelectedIssue = true,
  includeBlockedReason,
  engagementFileName = 'Audit Report',
  auditableEntityName = 'GA&A Internal Audit',
}) => {
  // If collapsed, render 36px vertical rail
  if (isCollapsed) {
    return <ReportPreviewRail onExpand={() => onToggleCollapse(false)} />;
  }

  const sequencedIssues = sortAndSequenceIssues(issues);
  const activeIssues = sequencedIssues.filter((item) => !isIssueExcluded(item));
  const isSelectedExcluded = Boolean(selectedIssue && isIssueExcluded(selectedIssue));
  const selectedActiveIdx = selectedIssue && !isSelectedExcluded
    ? activeIssues.findIndex((i) => i.id === selectedIssue.id)
    : -1;
  const resolvedSelectedItem =
    selectedActiveIdx >= 0 ? activeIssues[selectedActiveIdx] : selectedIssue;

  const issueCountLabel = `${activeIssues.length} ${activeIssues.length === 1 ? 'Issue' : 'Issues'} in Report`;
  const pageText = selectedIssue
    ? isSelectedExcluded
      ? `Excluded from Report (${activeIssues.length} Active in Report)`
      : `Page ${Math.max(1, selectedActiveIdx + 1)} of ${Math.max(1, activeIssues.length)}`
    : `All Issues (${activeIssues.length})`;

  return (
    <div
      className="slim-light-scrollbar"
      style={{
        flex: 1,
        backgroundColor: '#E8EDF2',
        padding: '20px 20px 32px 20px',
        overflowY: 'auto',
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        boxSizing: 'border-box',
        position: 'relative',
        minWidth: '280px',
        scrollbarWidth: 'thin',
        scrollbarColor: '#CBD5E1 transparent',
      }}
    >
      {/* Centered White Document Sheet */}
      <div
        style={{
          width: '100%',
          maxWidth: '840px',
          backgroundColor: '#ffffff',
          borderRadius: '4px',
          border: '1px solid #D8D8D8',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          flexShrink: 0,
          marginBottom: '40px',
        }}
      >
        {/* Red PDF Document Header Bar */}
        <ReportPreviewDocumentHeader
          fileName={engagementFileName}
          issueCountLabel={issueCountLabel}
          onCollapse={() => onToggleCollapse(true)}
        />

        {/* Document Content Canvas */}
        <div
          style={{
            padding: '28px 32px',
            color: '#000000',
            minHeight: '840px',
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            overflowWrap: 'anywhere',
          }}
        >
          {/* Brand & Auditable Entity Header */}
          <ReportPreviewBrandBanner
            auditableEntityName={selectedIssue?.auditableEntity || auditableEntityName}
          />

          {/* Render Selected Issue or All Active (Non-Excluded) Issues in Sequence */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {issues.length === 0 ? (
              <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
                <FileText
                  style={{
                    width: '36px',
                    height: '36px',
                    color: '#94A3B8',
                    margin: '0 auto 10px',
                  }}
                />
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#1E293B', marginBottom: '4px' }}>
                  Report Contains 0 Issues
                </div>
                <div style={{ fontSize: '12px' }}>
                  No findings or issues have been recorded for this audit.
                </div>
              </div>
            ) : selectedIssue ? (
              isSelectedExcluded ? (
                <div>
                  <ReportPreviewExcludedNotice
                    onIncludeIssue={() => onIncludeIssue(selectedIssue.id)}
                    canInclude={canIncludeSelectedIssue}
                    disabledReason={includeBlockedReason}
                    excludedBy={selectedIssue.excludedBy || selectedIssue.lastEditedBy}
                  />
                  <div
                    style={{
                      padding: '48px 20px',
                      textAlign: 'center',
                      color: '#64748B',
                      border: '1px dashed #CBD5E1',
                      borderRadius: '6px',
                      backgroundColor: '#F8FAFC',
                    }}
                  >
                    <Ban
                      style={{
                        width: '32px',
                        height: '32px',
                        color: '#94A3B8',
                        margin: '0 auto 10px',
                      }}
                    />
                    <div style={{ fontSize: '14px', fontWeight: 700, color: '#1E293B', marginBottom: '4px' }}>
                      Excluded Issue Omitted from Audit Report
                    </div>
                    <div style={{ fontSize: '12px' }}>
                      This finding is excluded and is not part of the report ({activeIssues.length} active {activeIssues.length === 1 ? 'issue' : 'issues'} included).
                    </div>
                  </div>
                </div>
              ) : (
                <ReportPreviewIssueCard
                  item={resolvedSelectedItem || selectedIssue}
                  idx={Math.max(0, selectedActiveIdx)}
                />
              )
            ) : activeIssues.length === 0 ? (
              <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
                <Ban
                  style={{
                    width: '36px',
                    height: '36px',
                    color: '#94A3B8',
                    margin: '0 auto 10px',
                  }}
                />
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#1E293B', marginBottom: '4px' }}>
                  Report Contains 0 Active Issues
                </div>
                <div style={{ fontSize: '12px' }}>
                  All {issues.length} recorded {issues.length === 1 ? 'finding is' : 'findings are'} currently marked as excluded and omitted from the report.
                </div>
              </div>
            ) : (
              activeIssues.map((item, idx) => (
                <ReportPreviewIssueCard key={item.id} item={item} idx={idx} />
              ))
            )}
          </div>

          {/* Footer Section */}
          <ReportPreviewFooter pageText={pageText} />
        </div>
      </div>
    </div>
  );
};
