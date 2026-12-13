import { jsPDF } from 'jspdf';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { Issue } from '../../../types/dataverse.types';
import { isIssueExcluded, sortAndSequenceIssues } from './issueOrdering';
import { parseDescriptionWithViolations } from './violationParser';
import { stripHtmlToText } from '../../../utils/richTextUtils';

export interface DownloadAuditReportPdfOptions {
  issues: Issue[];
  selectedIssue: Issue | null;
  engagementTitle: string;
  auditableEntityName: string;
}

export interface DownloadAuditReportPdfResult {
  downloaded: boolean;
  fileName?: string;
  count: number;
  reason?: string;
}

const sanitizePdfText = (input?: string | null): string => {
  if (!input) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '- ')
    .replace(/\u2192|\u2794/g, '->')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\t\n\r\u0020-\u007E\u00A0-\u00FF]/g, ' ');
};

const htmlToReadableParagraphs = (raw?: string | null, fallback = '-'): string[] => {
  if (!raw || !raw.trim()) return [fallback];
  const withBreaks = String(raw)
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|h[1-6]|tr)\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '\n- ')
    .replace(/<\/\s*li\s*>/gi, '');
  const plain = stripHtmlToText(withBreaks)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!plain) return [fallback];
  return plain
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
};

const htmlToPdfReadableText = (raw?: string | null, fallback = '-'): string => {
  return htmlToReadableParagraphs(raw, fallback)
    .map((line) => sanitizePdfText(line))
    .join('\n') || fallback;
};

const formatDateText = (raw?: string | null, emptyValue = '-'): string => {
  if (!raw || !String(raw).trim()) return emptyValue;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return sanitizePdfText(s) || emptyValue;
};

const getCriticalityStyle = (
  crit?: string
): { rgb: [number, number, number]; hex: string } => {
  const c = (crit || '').trim();
  if (c === 'Critical') return { rgb: [216, 0, 29], hex: 'D8001D' };
  if (c === 'Major') return { rgb: [241, 181, 0], hex: 'F1B500' };
  if (c === 'Moderate') return { rgb: [234, 88, 12], hex: 'EA580C' };
  if (c === 'Minor') return { rgb: [0, 128, 0], hex: '008000' };
  return { rgb: [100, 116, 139], hex: '64748B' };
};

const sanitizeFileName = (raw: string): string => {
  return (raw || 'Audit_Report')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'Audit_Report';
};

function resolveTargetAuditIssues(
  issues: Issue[],
  selectedIssue: Issue | null
): {
  targetIssues: Issue[];
  errorResult?: DownloadAuditReportPdfResult;
} {
  const sequenced = sortAndSequenceIssues(issues);
  const activeIssues = sequenced.filter((item) => !isIssueExcluded(item));

  if (selectedIssue && isIssueExcluded(selectedIssue)) {
    return {
      targetIssues: [],
      errorResult: {
        downloaded: false,
        count: 0,
        reason:
          'Excluded findings are omitted from the Audit Report. Deselect this finding to download all active issues, or restore it via "Include in Report".',
      },
    };
  }

  let targetIssues: Issue[] = [];
  if (selectedIssue) {
    const matched = activeIssues.find((i) => i.id === selectedIssue.id) || selectedIssue;
    targetIssues = [matched];
  } else {
    targetIssues = activeIssues;
  }

  if (targetIssues.length === 0) {
    return {
      targetIssues: [],
      errorResult: {
        downloaded: false,
        count: 0,
        reason: 'No active findings available to download in this Audit Report.',
      },
    };
  }

  return { targetIssues };
}

export function downloadAuditReportPdf({
  issues,
  selectedIssue,
  engagementTitle,
  auditableEntityName,
}: DownloadAuditReportPdfOptions): DownloadAuditReportPdfResult {
  const { targetIssues, errorResult } = resolveTargetAuditIssues(issues, selectedIssue);
  if (errorResult) return errorResult;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // ~595.28pt
  const pageHeight = doc.internal.pageSize.getHeight(); // ~841.89pt
  const marginX = 32;
  const contentWidth = pageWidth - marginX * 2;
  const headerBottomY = 84;
  const footerTopY = pageHeight - 36;
  const maxBodyY = footerTopY - 12;
  const cellPadX = 6;
  const cellPadY = 6;
  const lineH = 11.5;

  const drawPageChrome = (entityLabel: string) => {
    // Brand Header Row
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(15);
    doc.setTextColor(224, 82, 82);
    doc.text('Johnson&Johnson', marginX, 34);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(115, 115, 115);
    doc.text('REPORT DETAILS', pageWidth / 2, 34, { align: 'center' });

    doc.setFontSize(9);
    doc.text('Global Audit and Assurance', pageWidth - marginX, 34, { align: 'right' });

    doc.setDrawColor(216, 216, 216);
    doc.setLineWidth(0.7);
    doc.line(marginX, 44, pageWidth - marginX, 44);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(0, 0, 0);
    doc.text('Auditable Entity:', marginX, 62);
    doc.setFont('helvetica', 'normal');
    doc.text(sanitizePdfText(entityLabel || 'GA&A Internal Audit'), marginX + 86, 62);
  };

  interface CellSpec {
    width: number;
    label: string;
    boldLine?: string;
    bodyText?: string;
    badge?: { text: string; rgb: [number, number, number] };
  }

  const drawTableRow = (
    startY: number,
    cells: CellSpec[],
    entityLabel: string
  ): number => {
    // Pre-compute wrapped lines for every cell
    const prepared = cells.map((cell) => {
      const innerW = Math.max(20, cell.width - cellPadX * 2);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const boldLines = cell.boldLine ? (doc.splitTextToSize(sanitizePdfText(cell.boldLine), innerW) as string[]) : [];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const bodyLines = cell.bodyText ? (doc.splitTextToSize(sanitizePdfText(cell.bodyText), innerW) as string[]) : [];

      return { cell, boldLines, bodyLines };
    });

    // Chunk tall rows across pages if necessary
    const computeRowHeight = (chunks: Array<{ boldLines: string[]; bodyLines: string[]; badge?: CellSpec['badge'] }>) => {
      let maxH = 0;
      for (const ch of chunks) {
        let h = cellPadY * 2 + 12; // label height
        if (ch.badge) h += 20;
        if (ch.boldLines.length > 0) h += ch.boldLines.length * lineH + 3;
        if (ch.bodyLines.length > 0) h += ch.bodyLines.length * lineH;
        if (h > maxH) maxH = h;
      }
      return Math.max(30, maxH);
    };

    const fullH = computeRowHeight(
      prepared.map((p) => ({
        boldLines: p.boldLines,
        bodyLines: p.bodyLines,
        badge: p.cell.badge,
      }))
    );

    let cursorY = startY;
    const availableFirst = maxBodyY - cursorY;

    // If the row fits cleanly on current page, or needs a fresh page first
    if (fullH <= availableFirst || (availableFirst < 80 && fullH <= maxBodyY - headerBottomY)) {
      if (fullH > availableFirst) {
        doc.addPage();
        drawPageChrome(entityLabel);
        cursorY = headerBottomY;
      }

      let x = marginX;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.7);

      for (const item of prepared) {
        doc.rect(x, cursorY, item.cell.width, fullH);

        let ty = cursorY + cellPadY + 8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 0, 0);
        doc.text(item.cell.label, x + cellPadX, ty);
        ty += 12;

        if (item.cell.badge) {
          const [r, g, b] = item.cell.badge.rgb;
          const badgeW = Math.min(item.cell.width - cellPadX * 2, Math.max(66, item.cell.badge.text.length * 5.8 + 20));
          doc.setFillColor(r, g, b);
          doc.setDrawColor(0, 0, 0);
          doc.rect(x + cellPadX, ty - 8, badgeW, 16, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(255, 255, 255);
          doc.text(item.cell.badge.text, x + cellPadX + badgeW / 2, ty + 3, { align: 'center' });
          ty += 18;
        }

        if (item.boldLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(0, 0, 0);
          for (const bl of item.boldLines) {
            doc.text(bl, x + cellPadX, ty);
            ty += lineH;
          }
          ty += 3;
        }

        if (item.bodyLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(0, 0, 0);
          for (const line of item.bodyLines) {
            doc.text(line, x + cellPadX, ty);
            ty += lineH;
          }
        }

        x += item.cell.width;
      }

      return cursorY + fullH;
    }

    // Multi-page split for very long narrative rows (Row 3 / Row 4)
    const remainingBold = prepared.map((p) => [...p.boldLines]);
    const remainingBody = prepared.map((p) => [...p.bodyLines]);
    let isFirstSlice = true;

    while (
      remainingBold.some((arr) => arr.length > 0) ||
      remainingBody.some((arr) => arr.length > 0)
    ) {
      if (!isFirstSlice) {
        doc.addPage();
        drawPageChrome(entityLabel);
        cursorY = headerBottomY;
      }
      const avail = maxBodyY - cursorY;
      const overhead = isFirstSlice ? cellPadY * 2 + 16 : cellPadY * 2 + 12;
      const maxLinesSlice = Math.max(2, Math.floor((avail - overhead) / lineH));

      const sliceBold = remainingBold.map((arr) => arr.splice(0, Math.min(arr.length, maxLinesSlice)));
      const sliceBody = remainingBody.map((arr, idx) => {
        const leftBudget = Math.max(0, maxLinesSlice - sliceBold[idx].length);
        return arr.splice(0, leftBudget);
      });

      const sliceH = computeRowHeight(
        prepared.map((p, idx) => ({
          boldLines: sliceBold[idx],
          bodyLines: sliceBody[idx],
          badge: isFirstSlice ? p.cell.badge : undefined,
        }))
      );

      let x = marginX;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.7);

      prepared.forEach((item, idx) => {
        doc.rect(x, cursorY, item.cell.width, sliceH);
        let ty = cursorY + cellPadY + 8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(0, 0, 0);
        doc.text(isFirstSlice ? item.cell.label : `${item.cell.label} (cont.)`, x + cellPadX, ty);
        ty += 12;

        if (sliceBold[idx].length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          for (const bl of sliceBold[idx]) {
            doc.text(bl, x + cellPadX, ty);
            ty += lineH;
          }
          ty += 3;
        }

        if (sliceBody[idx].length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          for (const line of sliceBody[idx]) {
            doc.text(line, x + cellPadX, ty);
            ty += lineH;
          }
        }
        x += item.cell.width;
      });

      cursorY += sliceH;
      isFirstSlice = false;
    }

    return cursorY;
  };

  targetIssues.forEach((item, idx) => {
    const entityForPage = (item as any).auditableEntity || auditableEntityName || 'GA&A Internal Audit';
    if (idx > 0) {
      doc.addPage();
    }
    drawPageChrome(entityForPage);

    const reportRefNum = item.reportRef || item.reportReference || idx + 1;
    const critLabel = sanitizePdfText((item.criticality || '').trim()) || 'Not Rated';
    const critRgb = getCriticalityStyle(item.criticality).rgb;

    const resolvedFunction = sanitizePdfText(item.accountableFunction || '') || '-';
    const resolvedProcessArea = sanitizePdfText(item.processArea || item.accountableProcessArea || '') || '-';
    const resolvedRepeatFinding = sanitizePdfText(item.repeatFinding || '') || '-';
    const resolvedCauseType = sanitizePdfText(item.rootCauseType || item.issueCauseType || '') || '-';
    const resolvedSox = sanitizePdfText(item.soxReportable || '') || '-';

    const rawNarrative =
      item.issueNarrative !== undefined || item.description !== undefined
        ? item.issueNarrative || item.description || item.issue || ''
        : item.originalIssue || item.issue || '';
    const parsedViolations = parseDescriptionWithViolations(rawNarrative, item.nonComplianceReferences);
    let issueBodyText = '';
    if (parsedViolations && parsedViolations.hasViolations) {
      const mainPlain = htmlToPdfReadableText(parsedViolations.mainText, '');
      const vLines = parsedViolations.items.map(
        (v) =>
          `${v.number}. ${sanitizePdfText(v.linkText)}${v.title ? ` - ${sanitizePdfText(v.title)}` : ''}${
            v.detail ? ` - ${sanitizePdfText(v.detail)}` : ''
          }`
      );
      issueBodyText = [
        mainPlain,
        'Reference:',
        parsedViolations.subTitle ? sanitizePdfText(parsedViolations.subTitle) : '',
        ...vLines,
      ]
        .filter(Boolean)
        .join('\n');
    } else {
      issueBodyText = htmlToPdfReadableText(rawNarrative, '-');
    }

    const col3A = contentWidth / 3;
    const col3B = contentWidth / 3;
    const col3C = contentWidth - col3A - col3B;
    const col2A = contentWidth / 2;
    const col2B = contentWidth - col2A;

    let y = headerBottomY;

    // Row 1
    y = drawTableRow(
      y,
      [
        {
          width: col3A,
          label: `Report Ref: ${reportRefNum}`,
          badge: { text: critLabel, rgb: critRgb },
        },
        {
          width: col3B,
          label: 'Accountable Function(s):',
          bodyText: resolvedFunction,
        },
        {
          width: col3C,
          label: 'Process Area:',
          bodyText: resolvedProcessArea,
        },
      ],
      entityForPage
    );

    // Row 2
    y = drawTableRow(
      y,
      [
        {
          width: col3A,
          label: 'Repeat Finding:',
          bodyText: resolvedRepeatFinding,
        },
        {
          width: col3B,
          label: 'Issue Cause Type:',
          bodyText: resolvedCauseType,
        },
        {
          width: col3C,
          label: 'SOX Reportable:',
          bodyText: resolvedSox,
        },
      ],
      entityForPage
    );

    // Row 3
    y = drawTableRow(
      y,
      [
        {
          width: col3A,
          label: 'Issue:',
          boldLine: stripHtmlToText(item.title) || 'Untitled Issue',
          bodyText: issueBodyText,
        },
        {
          width: col3B,
          label: 'Root Cause:',
          bodyText: htmlToPdfReadableText(item.rootCause, '-'),
        },
        {
          width: col3C,
          label: 'Impact:',
          bodyText: htmlToPdfReadableText(item.impact, '-'),
        },
      ],
      entityForPage
    );

    // Row 4
    y = drawTableRow(
      y,
      [
        {
          width: col2A,
          label: 'Recommendation:',
          bodyText: htmlToPdfReadableText(item.recommendation || item.recommendationDetails, '-'),
        },
        {
          width: col2B,
          label: 'Management Response:',
          bodyText: htmlToPdfReadableText(
            item.businessManagementResponse || item.managementResponse || item.managementActionPlan,
            '-'
          ),
        },
      ],
      entityForPage
    );

    // Row 5
    drawTableRow(
      y,
      [
        {
          width: col2A,
          label: 'Accountable Contact:',
          bodyText:
            sanitizePdfText(
              item.primaryBusinessOwnerName || item.businessContactName || item.accountableContact
            ) || '-',
        },
        {
          width: col2B,
          label: 'Agreed Remediation Date:',
          bodyText: formatDateText(
            item.agreedRemediationDate || item.remediationTargetDate || item.initialAgreedRemediationDate
          ),
        },
      ],
      entityForPage
    );
  });

  // Stamp consistent page numbers & confidential footer on every generated page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 85, 85);
    const footerLeft =
      selectedIssue || totalPages > 1
        ? `Page ${p} of ${totalPages}`
        : `All Issues (${targetIssues.length})`;
    doc.text(footerLeft, marginX, footerTopY + 14);
    doc.text(
      'Confidential - Use Pursuant to Company Instructions',
      pageWidth / 2,
      footerTopY + 14,
      { align: 'center' }
    );
  }

  const baseEngName = sanitizeFileName(engagementTitle);
  const singleRef = targetIssues[0]?.reportRef || targetIssues[0]?.reportReference || 1;
  const fileName = selectedIssue
    ? `${baseEngName}_Ref_${singleRef}_Audit_Report.pdf`
    : `${baseEngName}_Audit_Report.pdf`;

  doc.save(fileName);

  return {
    downloaded: true,
    fileName,
    count: targetIssues.length,
  };
}

/**
 * Generates an editable Word (.docx) Audit Report matching the exact 5-row tabular
 * Report Details layout (available when the Audit Report is Completed).
 */
export async function downloadAuditReportDocx({
  issues,
  selectedIssue,
  engagementTitle,
  auditableEntityName,
}: DownloadAuditReportPdfOptions): Promise<DownloadAuditReportPdfResult> {
  const { targetIssues, errorResult } = resolveTargetAuditIssues(issues, selectedIssue);
  if (errorResult) return errorResult;

  const pageMargin = 640; // ~0.44 in margins on A4 Portrait (11906 twips wide)
  const contentWidthDxa = 11906 - pageMargin * 2; // 10626 twips
  const colUnitDxa = Math.floor(contentWidthDxa / 6); // 1771 twips (exact 6-unit base grid)
  const col2SpanDxa = colUnitDxa * 2;
  const col3SpanDxa = colUnitDxa * 3;
  const gridWidths = [colUnitDxa, colUnitDxa, colUnitDxa, colUnitDxa, colUnitDxa, contentWidthDxa - colUnitDxa * 5];

  const cellBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  };
  const cellMargins = { top: 80, bottom: 80, left: 110, right: 110 };

  const makeBodyParagraphs = (raw?: string | null, fallback = '—'): Paragraph[] => {
    const lines = htmlToReadableParagraphs(raw, fallback);
    return lines.map(
      (line) =>
        new Paragraph({
          spacing: { after: 55 },
          children: [
            new TextRun({
              text: line,
              size: 18,
              font: 'Arial',
              color: '000000',
            }),
          ],
        })
    );
  };

  const makeLabeledCell = (
    label: string,
    bodyChildren: Paragraph[],
    columnSpan: number,
    widthDxa: number
  ): TableCell =>
    new TableCell({
      columnSpan,
      width: { size: widthDxa, type: WidthType.DXA },
      borders: cellBorders,
      margins: cellMargins,
      verticalAlign: VerticalAlign.TOP,
      children: [
        new Paragraph({
          spacing: { after: 55 },
          children: [
            new TextRun({
              text: label,
              bold: true,
              size: 18,
              font: 'Arial',
              color: '000000',
            }),
          ],
        }),
        ...bodyChildren,
      ],
    });

  const sections = targetIssues.map((item, idx) => {
    const entityForPage =
      (item as any).auditableEntity || auditableEntityName || engagementTitle || 'GA&A Internal Audit';
    const reportRefNum = item.reportRef || item.reportReference || idx + 1;
    const critLabel = (item.criticality || '').trim() || 'Not Rated';
    const critHex = getCriticalityStyle(item.criticality).hex;

    const resolvedFunction = item.accountableFunction || '—';
    const resolvedProcessArea = item.processArea || item.accountableProcessArea || '—';
    const resolvedRepeatFinding = item.repeatFinding || '—';
    const resolvedCauseType = item.rootCauseType || item.issueCauseType || '—';
    const resolvedSox = item.soxReportable || '—';

    const rawNarrative =
      item.issueNarrative !== undefined || item.description !== undefined
        ? item.issueNarrative || item.description || item.issue || ''
        : item.originalIssue || item.issue || '';
    const parsedViolations = parseDescriptionWithViolations(rawNarrative, item.nonComplianceReferences);

    const issueBodyParagraphs: Paragraph[] = [
      new Paragraph({
        spacing: { after: 65 },
        children: [
          new TextRun({
            text: stripHtmlToText(item.title) || 'Untitled Issue',
            bold: true,
            size: 18,
            font: 'Arial',
            color: '000000',
          }),
        ],
      }),
    ];

    if (parsedViolations && parsedViolations.hasViolations) {
      if (parsedViolations.mainText && parsedViolations.mainText.trim()) {
        issueBodyParagraphs.push(...makeBodyParagraphs(parsedViolations.mainText, ''));
      }
      issueBodyParagraphs.push(
        new Paragraph({
          spacing: { before: 40, after: 35 },
          children: [
            new TextRun({
              text: 'Reference',
              bold: true,
              size: 17,
              font: 'Arial',
              color: '000000',
            }),
          ],
        })
      );
      if (parsedViolations.subTitle) {
        issueBodyParagraphs.push(
          new Paragraph({
            spacing: { after: 35 },
            children: [
              new TextRun({
                text: parsedViolations.subTitle,
                size: 16,
                font: 'Arial',
                color: '333333',
              }),
            ],
          })
        );
      }
      for (const v of parsedViolations.items) {
        const runs: TextRun[] = [
          new TextRun({ text: `${v.number}. `, size: 16, font: 'Arial', color: '000000' }),
          new TextRun({
            text: v.linkText,
            bold: true,
            size: 16,
            font: 'Arial',
            color: '1D4ED8',
            underline: { type: UnderlineType.SINGLE },
          }),
        ];
        if (v.title) {
          runs.push(new TextRun({ text: ` - ${v.title}`, size: 16, font: 'Arial', color: '000000' }));
        }
        if (v.detail) {
          runs.push(new TextRun({ text: ` — ${v.detail}`, size: 16, font: 'Arial', color: '000000' }));
        }
        issueBodyParagraphs.push(new Paragraph({ spacing: { after: 35 }, children: runs }));
      }
    } else {
      issueBodyParagraphs.push(...makeBodyParagraphs(rawNarrative, '—'));
    }

    const badgeTable = new Table({
      width: { size: 1850, type: WidthType.DXA },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: cellBorders,
              shading: { type: ShadingType.CLEAR, fill: critHex },
              margins: { top: 45, bottom: 45, left: 100, right: 100 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: critLabel,
                      bold: true,
                      size: 18,
                      font: 'Arial',
                      color: 'FFFFFF',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    });

    const issueTable = new Table({
      width: { size: contentWidthDxa, type: WidthType.DXA },
      columnWidths: gridWidths,
      rows: [
        // Row 1 (3 equal cells)
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              width: { size: col2SpanDxa, type: WidthType.DXA },
              borders: cellBorders,
              margins: cellMargins,
              verticalAlign: VerticalAlign.TOP,
              children: [
                new Paragraph({
                  spacing: { after: 70 },
                  children: [
                    new TextRun({
                      text: `Report Ref: ${reportRefNum}`,
                      bold: true,
                      size: 18,
                      font: 'Arial',
                      color: '000000',
                    }),
                  ],
                }),
                badgeTable,
              ],
            }),
            makeLabeledCell('Accountable Function(s):', makeBodyParagraphs(resolvedFunction, '—'), 2, col2SpanDxa),
            makeLabeledCell('Process Area:', makeBodyParagraphs(resolvedProcessArea, '—'), 2, col2SpanDxa),
          ],
        }),
        // Row 2 (3 equal cells)
        new TableRow({
          children: [
            makeLabeledCell('Repeat Finding:', makeBodyParagraphs(resolvedRepeatFinding, '—'), 2, col2SpanDxa),
            makeLabeledCell('Issue Cause Type:', makeBodyParagraphs(resolvedCauseType, '—'), 2, col2SpanDxa),
            makeLabeledCell('SOX Reportable:', makeBodyParagraphs(resolvedSox, '—'), 2, col2SpanDxa),
          ],
        }),
        // Row 3 (3 equal cells: Issue, Root Cause, Impact)
        new TableRow({
          children: [
            makeLabeledCell('Issue:', issueBodyParagraphs, 2, col2SpanDxa),
            makeLabeledCell('Root Cause:', makeBodyParagraphs(item.rootCause, '—'), 2, col2SpanDxa),
            makeLabeledCell('Impact:', makeBodyParagraphs(item.impact, '—'), 2, col2SpanDxa),
          ],
        }),
        // Row 4 (2 equal cells: Recommendation, Management Response)
        new TableRow({
          children: [
            makeLabeledCell(
              'Recommendation:',
              makeBodyParagraphs(item.recommendation || item.recommendationDetails, '—'),
              3,
              col3SpanDxa
            ),
            makeLabeledCell(
              'Management Response:',
              makeBodyParagraphs(
                item.businessManagementResponse || item.managementResponse || item.managementActionPlan,
                '—'
              ),
              3,
              col3SpanDxa
            ),
          ],
        }),
        // Row 5 (2 equal cells: Accountable Contact, Agreed Remediation Date)
        new TableRow({
          children: [
            makeLabeledCell(
              'Accountable Contact:',
              makeBodyParagraphs(
                item.primaryBusinessOwnerName || item.businessContactName || item.accountableContact,
                '—'
              ),
              3,
              col3SpanDxa
            ),
            makeLabeledCell(
              'Agreed Remediation Date:',
              makeBodyParagraphs(
                formatDateText(
                  item.agreedRemediationDate ||
                    item.remediationTargetDate ||
                    item.initialAgreedRemediationDate,
                  '—'
                ),
                '—'
              ),
              3,
              col3SpanDxa
            ),
          ],
        }),
      ],
    });

    return {
      properties: {
        page: {
          size: { width: 11906, height: 16838 }, // A4 Portrait
          margin: { top: 960, bottom: 720, left: pageMargin, right: pageMargin },
        },
      },
      headers: {
        default: new Header({
          children: [
            new Paragraph({
              spacing: { after: 80 },
              children: [
                new TextRun({
                  text: 'Johnson&Johnson',
                  bold: true,
                  italics: true,
                  color: 'E05252',
                  size: 24,
                  font: 'Times New Roman',
                }),
                new TextRun({
                  text: '    |    REPORT DETAILS    |    Global Audit and Assurance',
                  bold: true,
                  size: 17,
                  color: '737373',
                  font: 'Arial',
                }),
              ],
            }),
          ],
        }),
      },
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: 'Confidential - Use Pursuant to Company Instructions    |    Page ',
                  size: 16,
                  color: '555555',
                  font: 'Arial',
                }),
                new TextRun({ children: [PageNumber.CURRENT], size: 16, font: 'Arial', color: '555555' }),
                new TextRun({ text: ' of ', size: 16, font: 'Arial', color: '555555' }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, font: 'Arial', color: '555555' }),
              ],
            }),
          ],
        }),
      },
      children: [
        new Paragraph({
          spacing: { after: 140 },
          children: [
            new TextRun({ text: 'Auditable Entity: ', bold: true, size: 19, font: 'Arial', color: '000000' }),
            new TextRun({ text: entityForPage, size: 19, font: 'Arial', color: '000000' }),
          ],
        }),
        issueTable,
      ],
    };
  });

  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);

  const baseEngName = sanitizeFileName(engagementTitle);
  const singleRef = targetIssues[0]?.reportRef || targetIssues[0]?.reportReference || 1;
  const fileName = selectedIssue
    ? `${baseEngName}_Ref_${singleRef}_Audit_Report.docx`
    : `${baseEngName}_Audit_Report.docx`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    downloaded: true,
    fileName,
    count: targetIssues.length,
  };
}
