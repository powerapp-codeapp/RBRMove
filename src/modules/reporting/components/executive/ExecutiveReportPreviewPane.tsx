import React from 'react';
import { FileText, ZoomIn, ZoomOut, Printer, PanelRightClose } from 'lucide-react';
import { sanitizeRichHtml, stripHtmlToText } from '../../../../utils/richTextUtils';
import type { ExecutiveSummaryData } from '../../utils/execReportData';

export interface ExecutiveReportPreviewPaneProps {
  execData: ExecutiveSummaryData;
  fileName?: string;
  previewZoom: number;
  onZoomChange: (nextZoom: number) => void;
  onCollapse: () => void;
}

const formatMatrixCell = (val: number, isAllCol: boolean, isTotalRow: boolean): string => {
  if (val > 0) return String(val);
  if (isTotalRow && isAllCol) return '0';
  return '-';
};

/**
 * Live Right-Pane Executive Summary Report Preview (`Q24`).
 * Mirrors exact vertical report structure (used identically by PDF & Word exports):
 * 1. Engagement Title + Assessment Period
 * 2. Scope Summary (Entity Sector, Entity Location, Metric, Objective)
 * 3. Process Breakdown Table (Process Title | Critical | Major | Minor | All, `-` for 0)
 * 4. Background
 * 5. Critical/Major Issues (merged unified Critical [IT then FinOps] & Major [IT then FinOps],
 *    no IT/FinOps classification headers, or Zero-Issue statement when none exist)
 * 6. Audit Insights + J&J Footer
 */
export const ExecutiveReportPreviewPane: React.FC<ExecutiveReportPreviewPaneProps> = ({
  execData,
  fileName,
  previewZoom,
  onZoomChange,
  onCollapse,
}) => {
  const combinedCritical = [
    ...(execData.criticalMajorSection?.criticalIssuesIT || []),
    ...(execData.criticalMajorSection?.criticalIssuesFinOps || []),
  ];
  const combinedMajor = [
    ...(execData.criticalMajorSection?.majorIssuesIT || []),
    ...(execData.criticalMajorSection?.majorIssuesFinOps || []),
  ];

  // Legacy single-item fallback if bundles are absent
  const legacyCritical =
    combinedCritical.length === 0 && execData.criticalMajorSection?.criticalIssue
      ? [
          {
            header: execData.criticalMajorSection.criticalIssue.title,
            description: execData.criticalMajorSection.criticalIssue.description,
          },
        ]
      : combinedCritical;

  const legacyMajor =
    combinedMajor.length === 0 && execData.criticalMajorSection?.majorIssue
      ? [
          {
            header: execData.criticalMajorSection.majorIssue.title,
            description: execData.criticalMajorSection.majorIssue.description,
          },
        ]
      : combinedMajor;

  const hasAnyCriticalOrMajor = legacyCritical.length > 0 || legacyMajor.length > 0;
  const objectiveHtml =
    execData.scopeSummary.objectiveHtml ||
    execData.scopeSummary.objectiveText ||
    '';

  const bannerStyle: React.CSSProperties = {
    backgroundColor: '#8F8F8F',
    border: '1px solid #000000',
    borderBottom: 'none',
    color: '#FFFFFF',
    fontWeight: 700,
    fontSize: 'var(--type-section-title-size, 13px)',
    textAlign: 'center',
    padding: '5px 10px',
    letterSpacing: '0.2px',
  };

  return (
    <div
      style={{
        width: '100%',
        maxWidth: `${(860 * previewZoom) / 100}px`,
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        marginBottom: '20px',
        borderRadius: '4px',
        overflow: 'hidden',
        border: '1px solid #D8D8D8',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
        backgroundColor: '#FFFFFF',
      }}
    >
      {/* Red PDF Preview Toolbar */}
      <div
        style={{
          backgroundColor: '#D8001D',
          color: '#FFFFFF',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <FileText style={{ width: '16px', height: '16px', color: '#FFFFFF', flexShrink: 0 }} />
          <span
            style={{
              fontSize: 'var(--type-section-title-size, 13px)',
              fontWeight: 800,
              letterSpacing: '0.3px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {fileName || execData.fileName}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'rgba(0, 0, 0, 0.2)',
              borderRadius: '16px',
              padding: '2px 8px',
            }}
          >
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(70, previewZoom - 10))}
              aria-label="Zoom Out"
              title="Zoom Out"
              style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', padding: '2px', display: 'flex' }}
            >
              <ZoomOut style={{ width: '13px', height: '13px' }} />
            </button>
            <span style={{ fontSize: '11px', fontWeight: 800, minWidth: '34px', textAlign: 'center', color: '#FFFFFF' }}>
              {previewZoom}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(130, previewZoom + 10))}
              aria-label="Zoom In"
              title="Zoom In"
              style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', padding: '2px', display: 'flex' }}
            >
              <ZoomIn style={{ width: '13px', height: '13px' }} />
            </button>
            <div style={{ width: '1px', height: '12px', backgroundColor: 'rgba(255, 255, 255, 0.4)', margin: '0 2px' }} />
            <button
              type="button"
              onClick={() => window.print()}
              aria-label="Print Report"
              title="Print Report"
              style={{ background: 'none', border: 'none', color: '#FFFFFF', cursor: 'pointer', padding: '2px', display: 'flex' }}
            >
              <Printer style={{ width: '13px', height: '13px' }} />
            </button>
          </div>

          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse Report Preview"
            title="Collapse Report Preview"
            style={{
              background: 'none',
              border: 'none',
              padding: '4px',
              color: '#FFFFFF',
              cursor: 'pointer',
              display: 'inline-flex',
              borderRadius: '4px',
            }}
          >
            <PanelRightClose style={{ width: '16px', height: '16px' }} />
          </button>
        </div>
      </div>

      {/* White Vertical Report Canvas */}
      <div
        style={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          padding: `${(32 * previewZoom) / 100}px ${(34 * previewZoom) / 100}px ${(24 * previewZoom) / 100}px`,
          boxSizing: 'border-box',
          fontFamily: 'Arial, Helvetica, sans-serif',
          color: '#000000',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Report Title Header */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#000000', lineHeight: 1.25 }}>
            {execData.reportTitle || execData.auditableEntity}
          </div>
          {execData.scopeSummary.assessmentPeriod && (
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#475569' }}>
              Assessment Period: {execData.scopeSummary.assessmentPeriod}
            </div>
          )}
        </div>

        {/* 1. Scope Summary */}
        <div>
          <div style={bannerStyle}>Scope Summary</div>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '11px',
              border: '1px solid #000000',
              tableLayout: 'fixed',
            }}
          >
            <tbody>
              <tr>
                <td style={{ width: '155px', padding: '5px 8px', fontWeight: 700, border: '1px solid #000000', verticalAlign: 'top' }}>
                  Entity Sector:
                </td>
                <td style={{ padding: '5px 8px', border: '1px solid #000000', wordBreak: 'break-word' }}>
                  {execData.scopeSummary.entitySector || '—'}
                </td>
              </tr>
              <tr>
                <td style={{ padding: '5px 8px', fontWeight: 700, border: '1px solid #000000', verticalAlign: 'top' }}>
                  Entity Location:
                </td>
                <td style={{ padding: '5px 8px', border: '1px solid #000000', wordBreak: 'break-word' }}>
                  {execData.scopeSummary.entityLocation || '—'}
                </td>
              </tr>
              <tr>
                <td style={{ padding: '5px 8px', fontWeight: 700, border: '1px solid #000000', verticalAlign: 'top' }}>
                  Metric:
                </td>
                <td style={{ padding: '5px 8px', border: '1px solid #000000', wordBreak: 'break-word' }}>
                  {execData.scopeSummary.metric || '—'}
                </td>
              </tr>
              <tr>
                <td style={{ padding: '5px 8px', fontWeight: 700, border: '1px solid #000000', verticalAlign: 'top' }}>
                  Objective:
                </td>
                <td style={{ padding: '5px 8px', border: '1px solid #000000', lineHeight: 1.45, wordBreak: 'break-word' }}>
                  {objectiveHtml ? (
                    <div
                      className="iar-rich-preview"
                      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(objectiveHtml) }}
                    />
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 2. Process Breakdown Matrix */}
        <div>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '11px',
              border: '1px solid #000000',
              tableLayout: 'fixed',
            }}
          >
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '6px 8px', border: '1px solid #000000', backgroundColor: '#FFFFFF', fontWeight: 700 }}>
                  Process Title
                </th>
                <th style={{ width: '78px', textAlign: 'center', padding: '6px 4px', border: '1px solid #000000', backgroundColor: '#E11D48', color: '#FFFFFF', fontWeight: 700 }}>
                  Critical
                </th>
                <th style={{ width: '78px', textAlign: 'center', padding: '6px 4px', border: '1px solid #000000', backgroundColor: '#EAB308', color: '#FFFFFF', fontWeight: 700 }}>
                  Major
                </th>
                <th style={{ width: '78px', textAlign: 'center', padding: '6px 4px', border: '1px solid #000000', backgroundColor: '#2E7D32', color: '#FFFFFF', fontWeight: 700 }}>
                  Minor
                </th>
                <th style={{ width: '64px', textAlign: 'center', padding: '6px 4px', border: '1px solid #000000', backgroundColor: '#FFFFFF', color: '#000000', fontWeight: 700 }}>
                  All
                </th>
              </tr>
            </thead>
            <tbody>
              {(execData.scopeSummary.processMatrix || []).map((row, idx, arr) => {
                const isTotal =
                  row.processTitle === 'Total Issues' ||
                  row.processTitle === 'Grand Total' ||
                  idx === arr.length - 1;
                return (
                  <tr
                    key={`${row.processTitle}-${idx}`}
                    style={{ backgroundColor: isTotal ? '#F8FAFC' : '#FFFFFF', fontWeight: isTotal ? 700 : 400 }}
                  >
                    <td style={{ padding: '5px 8px', border: '1px solid #000000', wordBreak: 'break-word' }}>
                      {row.processTitle || '—'}
                    </td>
                    <td style={{ padding: '5px 6px', border: '1px solid #000000', textAlign: 'center' }}>
                      {formatMatrixCell(row.critical, false, isTotal)}
                    </td>
                    <td style={{ padding: '5px 6px', border: '1px solid #000000', textAlign: 'center' }}>
                      {formatMatrixCell(row.major, false, isTotal)}
                    </td>
                    <td style={{ padding: '5px 6px', border: '1px solid #000000', textAlign: 'center' }}>
                      {formatMatrixCell(row.minor, false, isTotal)}
                    </td>
                    <td style={{ padding: '5px 6px', border: '1px solid #000000', textAlign: 'center' }}>
                      {formatMatrixCell(row.total, true, isTotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 3. Background */}
        <div>
          <div style={bannerStyle}>Background</div>
          <div
            style={{
              border: '1px solid #000000',
              padding: '10px 12px',
              fontSize: '11px',
              lineHeight: 1.48,
              wordBreak: 'break-word',
            }}
          >
            {execData.scopeSummary.background ? (
              <div
                className="iar-rich-preview"
                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(execData.scopeSummary.background) }}
              />
            ) : (
              '—'
            )}
          </div>
        </div>

        {/* 4. Critical/Major Issues (Unified without IT/FinOps classification headers) */}
        <div>
          <div style={bannerStyle}>Critical/Major Issues</div>
          <div
            style={{
              border: '1px solid #000000',
              padding: '12px 14px',
              fontSize: '11px',
              lineHeight: 1.48,
              wordBreak: 'break-word',
            }}
          >
            {!hasAnyCriticalOrMajor ? (
              <div>
                {execData.criticalMajorSection?.zeroIssueNote ||
                  'The audit review did not identify any critical or major issues.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {legacyCritical.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontWeight: 800, fontSize: '12px', color: '#000000' }}>
                      Critical Issues
                    </div>
                    {legacyCritical.map((item, idx) => (
                      <div key={`preview-crit-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <div style={{ fontWeight: 700, color: '#000000' }}>
                          {stripHtmlToText(item.header) || `Critical Issue ${idx + 1}`}
                        </div>
                        <div
                          className="iar-rich-preview"
                          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(item.description) }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {legacyMajor.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ fontWeight: 800, fontSize: '12px', color: '#000000' }}>
                      Major Issues
                    </div>
                    {legacyMajor.map((item, idx) => (
                      <div key={`preview-maj-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <div style={{ fontWeight: 700, color: '#000000' }}>
                          {stripHtmlToText(item.header) || `Major Issue ${idx + 1}`}
                        </div>
                        <div
                          className="iar-rich-preview"
                          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(item.description) }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 5. Audit Insights */}
        <div>
          <div style={bannerStyle}>Audit Insights</div>
          <div
            style={{
              border: '1px solid #000000',
              padding: '10px 12px',
              fontSize: '11px',
              lineHeight: 1.48,
              wordBreak: 'break-word',
            }}
          >
            {execData.auditInsights?.narrativeHtml ? (
              <div
                className="iar-rich-preview"
                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(execData.auditInsights.narrativeHtml) }}
              />
            ) : execData.auditInsights?.overallText ? (
              <div>{execData.auditInsights.overallText}</div>
            ) : (
              '—'
            )}
          </div>
        </div>

        {/* Footer: J&J Signature & Page Number */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: '8px',
            paddingTop: '12px',
            borderTop: '1px solid #E2E8F0',
          }}
        >
          <span
            style={{
              color: '#D8001D',
              fontFamily: 'Georgia, serif',
              fontWeight: 700,
              fontStyle: 'italic',
              fontSize: '15px',
            }}
          >
            J&amp;J
          </span>
          <span style={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>1</span>
        </div>
      </div>
    </div>
  );
};

export default ExecutiveReportPreviewPane;
