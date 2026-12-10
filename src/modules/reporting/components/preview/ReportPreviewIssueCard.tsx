import React from 'react';
import type { Issue } from '../../../../types/dataverse.types';
import { parseDescriptionWithViolations } from '../../utils/violationParser';
import { isHtmlString, sanitizeRichHtml, stripHtmlToText } from '../../../../utils/richTextUtils';

interface ReportPreviewIssueCardProps {
  item: Issue;
  idx?: number;
}

const renderPreviewBody = (raw?: string | null, fallbackText = '—') => {
  const val = raw && raw.trim() ? raw : fallbackText;
  if (!val) return null;
  if (isHtmlString(val)) {
    return (
      <div
        className="iar-rich-text-content"
        style={{
          color: '#000000',
          lineHeight: '1.4',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          minWidth: 0,
        }}
        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(val) }}
      />
    );
  }
  return (
    <div
      style={{
        color: '#000000',
        lineHeight: '1.4',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        minWidth: 0,
      }}
    >
      {val}
    </div>
  );
};

const formatPreviewDate = (raw?: string | null): string => {
  if (!raw || !String(raw).trim()) return '—';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
};

export const ReportPreviewIssueCard: React.FC<ReportPreviewIssueCardProps> = ({
  item,
  idx = 0,
}) => {
  const reportRefNum = item.reportRef || item.reportReference || idx + 1;
  const critLabel = (item.criticality || '').trim();
  const critBg =
    critLabel === 'Critical'
      ? '#D8001D'
      : critLabel === 'Minor'
        ? '#008000'
        : critLabel === 'Moderate'
          ? '#EA580C'
          : critLabel === 'Major'
            ? '#F1B500'
            : '#64748B';
  const critTextColor = '#ffffff';

  const narrative =
    item.issueNarrative !== undefined || item.description !== undefined
      ? item.issueNarrative || item.description || item.issue || ''
      : item.originalIssue || item.issue || '';
  const parsedViolations = parseDescriptionWithViolations(narrative, item.nonComplianceReferences);

  const resolvedFunction = item.accountableFunction || '—';

  const resolvedIssueCauseType = item.rootCauseType || item.issueCauseType || '—';
  const resolvedRecommendation = item.recommendation || item.recommendationDetails || '';
  const resolvedBizResponse =
    item.businessManagementResponse || item.managementResponse || item.managementActionPlan || '';
  const resolvedAccountableContact =
    item.primaryBusinessOwnerName || item.businessContactName || item.accountableContact || '—';
  const resolvedRemediationDate = formatPreviewDate(
    item.agreedRemediationDate || item.remediationTargetDate || item.initialAgreedRemediationDate
  );

  return (
    <div key={item.id} style={{ display: 'flex', flexDirection: 'column', marginBottom: '22px', minWidth: 0 }}>
      <table
        className="iar-report-preview-table"
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 'var(--type-table-row-size, 11px)',
          lineHeight: 1.45,
          border: '1px solid #000000',
          color: '#000000',
          fontFamily: 'Arial, Helvetica, sans-serif',
          tableLayout: 'fixed',
        }}
      >
        <tbody>
          {/* ROW 1 (3 Columns) */}
          <tr>
            {/* Col 1: Report Ref & Boxed Criticality Badge */}
            <td
              style={{
                width: '33.33%',
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '6px' }}>
                Report Ref: {reportRefNum}
              </div>
              <div
                style={{
                  display: 'inline-block',
                  backgroundColor: critBg,
                  color: critTextColor,
                  fontWeight: 700,
                  fontSize: '11px',
                  padding: '4px 20px',
                  border: '1px solid #000000',
                  textAlign: 'center',
                }}
              >
                {critLabel || 'Not Rated'}
              </div>
            </td>

            {/* Col 2: Accountable Function(s) */}
            <td
              style={{
                width: '33.33%',
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Accountable Function(s):
              </div>
              <div style={{ color: '#000000' }}>
                {resolvedFunction}
              </div>
            </td>

            {/* Col 3: Process Area */}
            <td
              style={{
                width: '33.34%',
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Process Area:
              </div>
              <div style={{ color: '#000000' }}>
                {item.processArea || item.accountableProcessArea || '—'}
              </div>
            </td>
          </tr>

          {/* ROW 2 (3 Columns) */}
          <tr>
            {/* Col 1: Repeat Finding */}
            <td
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Repeat Finding:
              </div>
              <div style={{ color: '#000000' }}>
                {item.repeatFinding || '—'}
              </div>
            </td>

            {/* Col 2: Issue Cause Type */}
            <td
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Issue Cause Type:
              </div>
              <div style={{ color: '#000000' }}>
                {resolvedIssueCauseType}
              </div>
            </td>

            {/* Col 3: SOX Reportable */}
            <td
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                SOX Reportable:
              </div>
              <div style={{ color: '#000000' }}>
                {item.soxReportable || '—'}
              </div>
            </td>
          </tr>

          {/* ROW 3 (3 Columns: Issue, Root Cause, Impact) */}
          <tr>
            {/* Col 1: Issue */}
            <td
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Issue:
              </div>
              <div style={{ fontWeight: 700, color: '#000000', marginBottom: '5px', lineHeight: '1.3' }}>
                {stripHtmlToText(item.title) || 'Untitled Issue'}
              </div>
              {parsedViolations && parsedViolations.hasViolations ? (
                <div style={{ color: '#000000', lineHeight: '1.4' }}>
                  {parsedViolations.mainText && (
                    <div style={{ marginBottom: '8px' }}>
                      {renderPreviewBody(parsedViolations.mainText, '')}
                    </div>
                  )}
                  <div style={{ fontWeight: 700, fontSize: '10.5px', marginBottom: '2px' }}>
                    Violation Reference
                  </div>
                  {parsedViolations.subTitle && (
                    <div style={{ fontSize: '10px', color: '#333333', marginBottom: '4px' }}>
                      {parsedViolations.subTitle}
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '10px', minWidth: 0 }}>
                    {parsedViolations.items.map((vItem, vIdx) => (
                      <div key={vIdx} style={{ minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                        <span>{vItem.number}. </span>
                        <span style={{ color: '#1D4ED8', textDecoration: 'underline', fontWeight: 600 }}>
                          {vItem.linkText}
                        </span>
                        {vItem.title && <span> - {vItem.title}</span>}
                        {vItem.detail && <span> — {vItem.detail}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                renderPreviewBody(narrative)
              )}
            </td>

            {/* Col 2: Root Cause */}
            <td
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Root Cause:
              </div>
              {renderPreviewBody(item.rootCause, '—')}
            </td>

            {/* Col 3: Impact */}
            <td
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Impact:
              </div>
              {renderPreviewBody(item.impact, '—')}
            </td>
          </tr>

          {/* ROW 4 (2 Columns: Recommendation & Management Response) */}
          <tr>
            {/* Col 1: Recommendation (50%) */}
            <td
              colSpan={1}
              style={{
                width: '50%',
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Recommendation:
              </div>
              {renderPreviewBody(resolvedRecommendation, '—')}
            </td>

            {/* Col 2: Management Response (50%) */}
            <td
              colSpan={2}
              style={{
                width: '50%',
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '3px' }}>
                Management Response:
              </div>
              {renderPreviewBody(resolvedBizResponse, '—')}
            </td>
          </tr>

          {/* ROW 5 (2 Columns: Accountable Contact & Agreed Remediation Date) */}
          <tr>
            {/* Col 1: Accountable Contact (50%) */}
            <td
              colSpan={1}
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '2px' }}>
                Accountable Contact:
              </div>
              <div style={{ color: '#000000' }}>
                {resolvedAccountableContact}
              </div>
            </td>

            {/* Col 2: Agreed Remediation Date (50%) */}
            <td
              colSpan={2}
              style={{
                padding: '6px 8px',
                border: '1px solid #000000',
                verticalAlign: 'top',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '11px', color: '#000000', marginBottom: '2px' }}>
                Agreed Remediation Date:
              </div>
              <div style={{ color: '#000000' }}>
                {resolvedRemediationDate}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

