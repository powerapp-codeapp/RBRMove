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
  VerticalAlign,
  WidthType,
} from 'docx';
import { stripHtmlToText } from '../../../utils/richTextUtils';
import type { ExecutiveSummaryData } from './execReportData';

export interface DownloadExecutiveReportOptions {
  execData: ExecutiveSummaryData;
  engagementTitle: string;
  auditableEntityName?: string;
}

export interface DownloadExecutiveReportResult {
  downloaded: boolean;
  fileName?: string;
  reason?: string;
}

const ZERO_CRITICAL_MAJOR_TEXT =
  'The audit review did not identify any critical or major issues.';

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
    .replace(/<\s*li[^>]*>/gi, '\n• ')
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
    .join('\n');
};

const sanitizeFileName = (raw: string): string => {
  return (
    (raw || 'Executive_Summary')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'Executive_Summary'
  );
};

const formatMatrixCell = (val: number, isAllCol: boolean, isTotalRow: boolean): string => {
  if (val > 0) return String(val);
  if (isTotalRow && isAllCol) return '0';
  return '-';
};

function getMergedCriticalAndMajor(execData: ExecutiveSummaryData) {
  const critList = [
    ...(execData.criticalMajorSection?.criticalIssuesIT || []),
    ...(execData.criticalMajorSection?.criticalIssuesFinOps || []),
  ];
  const majList = [
    ...(execData.criticalMajorSection?.majorIssuesIT || []),
    ...(execData.criticalMajorSection?.majorIssuesFinOps || []),
  ];

  const resolvedCritical =
    critList.length === 0 && execData.criticalMajorSection?.criticalIssue
      ? [
          {
            header: execData.criticalMajorSection.criticalIssue.title,
            description: execData.criticalMajorSection.criticalIssue.description,
          },
        ]
      : critList;

  const resolvedMajor =
    majList.length === 0 && execData.criticalMajorSection?.majorIssue
      ? [
          {
            header: execData.criticalMajorSection.majorIssue.title,
            description: execData.criticalMajorSection.majorIssue.description,
          },
        ]
      : majList;

  return { resolvedCritical, resolvedMajor };
}

/**
 * Generates an official A4 Portrait PDF matching the vertical ExecutiveSummary preview layout
 * (merged Critical/Major issues without IT/FinOps classification headers, '-' matrix zeros, J&J footer).
 */
export function downloadExecutiveReportPdf({
  execData,
  engagementTitle,
  auditableEntityName,
}: DownloadExecutiveReportOptions): DownloadExecutiveReportResult {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 34;
  const contentWidth = pageWidth - marginX * 2;
  const headerBottomY = 76;
  const footerTopY = pageHeight - 34;
  const maxBodyY = footerTopY - 14;
  const lineH = 12;

  const entityDisplay = sanitizePdfText(
    auditableEntityName || execData.auditableEntity || engagementTitle || 'GA&A Internal Audit'
  );

  const drawPageChrome = () => {
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(14);
    doc.setTextColor(224, 82, 82);
    doc.text('Johnson&Johnson', marginX, 32);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 100, 100);
    doc.text('EXECUTIVE SUMMARY', pageWidth / 2, 32, { align: 'center' });

    doc.setFontSize(8.5);
    doc.text('Global Audit and Assurance', pageWidth - marginX, 32, { align: 'right' });

    doc.setDrawColor(216, 216, 216);
    doc.setLineWidth(0.7);
    doc.line(marginX, 42, pageWidth - marginX, 42);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text('Auditable Entity:', marginX, 58);
    doc.setFont('helvetica', 'normal');
    doc.text(entityDisplay, marginX + 82, 58);
  };

  let cursorY = headerBottomY;
  const ensureSpace = (neededH: number) => {
    if (cursorY + neededH > maxBodyY) {
      doc.addPage();
      drawPageChrome();
      cursorY = headerBottomY;
    }
  };

  const drawSectionBanner = (
    title: string,
    rgb: [number, number, number] = [143, 143, 143]
  ) => {
    ensureSpace(34);
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.7);
    doc.rect(marginX, cursorY, contentWidth, 20, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(sanitizePdfText(title), pageWidth / 2, cursorY + 13.5, { align: 'center' });
    cursorY += 20;
  };

  const drawBorderedTextBlock = (text: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(sanitizePdfText(text || '-'), contentWidth - 16) as string[];
    let idx = 0;
    while (idx < lines.length) {
      const availLines = Math.max(1, Math.floor((maxBodyY - cursorY - 14) / lineH));
      if (availLines < 2 && lines.length - idx >= 2) {
        doc.addPage();
        drawPageChrome();
        cursorY = headerBottomY;
      }
      const chunkCapacity = Math.max(1, Math.floor((maxBodyY - cursorY - 14) / lineH));
      const chunk = lines.slice(idx, idx + chunkCapacity);
      const boxH = Math.max(28, chunk.length * lineH + 14);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.7);
      doc.rect(marginX, cursorY, contentWidth, boxH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(0, 0, 0);
      let ty = cursorY + 13;
      for (const ln of chunk) {
        doc.text(ln, marginX + 8, ty);
        ty += lineH;
      }
      cursorY += boxH;
      idx += chunk.length;
      if (idx < lines.length) {
        doc.addPage();
        drawPageChrome();
        cursorY = headerBottomY;
      }
    }
    cursorY += 12;
  };

  drawPageChrome();

  // Document Headline & Assessment Period
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(0, 0, 0);
  const titleLines = doc.splitTextToSize(
    sanitizePdfText(execData.reportTitle || execData.auditableEntity || engagementTitle),
    contentWidth
  ) as string[];
  for (const tl of titleLines) {
    ensureSpace(18);
    doc.text(tl, marginX, cursorY);
    cursorY += 16;
  }
  if (execData.scopeSummary.assessmentPeriod) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Assessment Period: ${sanitizePdfText(execData.scopeSummary.assessmentPeriod)}`,
      marginX,
      cursorY
    );
    cursorY += 14;
  }
  cursorY += 4;

  // 1. Scope Summary Table
  drawSectionBanner('Scope Summary');
  const scopeRows: Array<[string, string]> = [
    ['Entity Sector:', sanitizePdfText(execData.scopeSummary.entitySector) || '-'],
    ['Entity Location:', sanitizePdfText(execData.scopeSummary.entityLocation) || '-'],
    ['Metric:', sanitizePdfText(execData.scopeSummary.metric) || '-'],
    [
      'Objective:',
      htmlToPdfReadableText(
        execData.scopeSummary.objectiveHtml || execData.scopeSummary.objectiveText,
        '-'
      ),
    ],
  ];
  const labelColW = 115;
  const valColW = contentWidth - labelColW;

  for (const [lbl, val] of scopeRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const valLines = doc.splitTextToSize(val, valColW - 14) as string[];
    const rowH = Math.max(22, valLines.length * 11.5 + 10);
    ensureSpace(rowH);

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.7);
    doc.rect(marginX, cursorY, labelColW, rowH);
    doc.rect(marginX + labelColW, cursorY, valColW, rowH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text(lbl, marginX + 7, cursorY + 13.5);

    doc.setFont('helvetica', 'normal');
    let vy = cursorY + 13.5;
    for (const vl of valLines) {
      doc.text(vl, marginX + labelColW + 7, vy);
      vy += 11.5;
    }
    cursorY += rowH;
  }
  cursorY += 12;

  // 2. Process Breakdown Table
  const matrixRows = execData.scopeSummary.processMatrix || [];
  const colWidths = [contentWidth - 210, 56, 52, 52, 50];
  ensureSpace(46);
  const headers: Array<{
    text: string;
    fill?: [number, number, number];
    txtRgb?: [number, number, number];
    align: 'left' | 'center';
  }> = [
    { text: 'Process Title', align: 'left' },
    { text: 'Critical', fill: [225, 29, 72], txtRgb: [255, 255, 255], align: 'center' },
    { text: 'Major', fill: [234, 179, 8], txtRgb: [255, 255, 255], align: 'center' },
    { text: 'Minor', fill: [46, 125, 50], txtRgb: [255, 255, 255], align: 'center' },
    { text: 'All', align: 'center' },
  ];

  let hx = marginX;
  headers.forEach((h, i) => {
    const w = colWidths[i];
    if (h.fill) {
      doc.setFillColor(h.fill[0], h.fill[1], h.fill[2]);
      doc.setDrawColor(0, 0, 0);
      doc.rect(hx, cursorY, w, 20, 'FD');
    } else {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(0, 0, 0);
      doc.rect(hx, cursorY, w, 20, 'FD');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const tc = h.txtRgb || [0, 0, 0];
    doc.setTextColor(tc[0], tc[1], tc[2]);
    if (h.align === 'center') {
      doc.text(h.text, hx + w / 2, cursorY + 13.5, { align: 'center' });
    } else {
      doc.text(h.text, hx + 7, cursorY + 13.5);
    }
    hx += w;
  });
  cursorY += 20;

  matrixRows.forEach((row, idx, arr) => {
    const isTotal =
      row.processTitle === 'Total Issues' ||
      row.processTitle === 'Grand Total' ||
      idx === arr.length - 1;
    const pLines = doc.splitTextToSize(
      sanitizePdfText(row.processTitle || '-'),
      colWidths[0] - 12
    ) as string[];
    const rh = Math.max(20, pLines.length * 11 + 8);
    ensureSpace(rh);

    let rx = marginX;
    const cells = [
      row.processTitle || '-',
      formatMatrixCell(row.critical, false, isTotal),
      formatMatrixCell(row.major, false, isTotal),
      formatMatrixCell(row.minor, false, isTotal),
      formatMatrixCell(row.total, true, isTotal),
    ];

    cells.forEach((val, ci) => {
      const w = colWidths[ci];
      if (isTotal) {
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(0, 0, 0);
        doc.rect(rx, cursorY, w, rh, 'FD');
      } else {
        doc.setDrawColor(0, 0, 0);
        doc.rect(rx, cursorY, w, rh);
      }
      doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      if (ci === 0) {
        let py = cursorY + 13;
        for (const pl of pLines) {
          doc.text(pl, rx + 6, py);
          py += 11;
        }
      } else {
        doc.text(String(val), rx + w / 2, cursorY + 13, { align: 'center' });
      }
      rx += w;
    });
    cursorY += rh;
  });
  cursorY += 12;

  // 3. Background
  drawSectionBanner('Background');
  drawBorderedTextBlock(htmlToPdfReadableText(execData.scopeSummary.background, '-'));

  // 4. Merged Critical & Major Issues (IT + FinOps combined, NO IT/FinOps classification headers)
  const { resolvedCritical, resolvedMajor } = getMergedCriticalAndMajor(execData);
  const drawBundleBlock = (
    heading: string,
    bannerRgb: [number, number, number],
    items: Array<{ header: string; description: string }>
  ) => {
    if (items.length === 0) return;
    drawSectionBanner(heading, bannerRgb);
    for (const item of items) {
      const headerTxt = sanitizePdfText(stripHtmlToText(item.header) || 'Finding');
      const descTxt = htmlToPdfReadableText(item.description, '-');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      const hLines = doc.splitTextToSize(headerTxt, contentWidth - 16) as string[];
      doc.setFont('helvetica', 'normal');
      const dLines = doc.splitTextToSize(descTxt, contentWidth - 16) as string[];
      const boxH = Math.max(32, hLines.length * 12 + dLines.length * lineH + 16);
      ensureSpace(Math.min(boxH, maxBodyY - headerBottomY));

      if (boxH <= maxBodyY - cursorY) {
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.7);
        doc.rect(marginX, cursorY, contentWidth, boxH);
        let ty = cursorY + 14;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(0, 0, 0);
        for (const hl of hLines) {
          doc.text(hl, marginX + 8, ty);
          ty += 12;
        }
        ty += 2;
        doc.setFont('helvetica', 'normal');
        for (const dl of dLines) {
          doc.text(dl, marginX + 8, ty);
          ty += lineH;
        }
        cursorY += boxH;
      } else {
        drawBorderedTextBlock(`${headerTxt}\n${descTxt}`);
      }
    }
    cursorY += 12;
  };

  if (resolvedCritical.length === 0 && resolvedMajor.length === 0) {
    drawSectionBanner('Issues Summary');
    drawBorderedTextBlock(ZERO_CRITICAL_MAJOR_TEXT);
  } else {
    drawBundleBlock('Critical Issues', [216, 0, 29], resolvedCritical);
    drawBundleBlock('Major Issues', [180, 83, 9], resolvedMajor);
  }

  // 5. Audit Insights
  drawSectionBanner('Audit Insights');
  drawBorderedTextBlock(
    htmlToPdfReadableText(execData.auditInsights?.narrativeHtml, '-')
  );

  // Page numbers & J&J confidential footer across every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 85, 85);
    doc.text(`Page ${p} of ${totalPages}`, marginX, footerTopY + 14);
    doc.text(
      'Confidential - Use Pursuant to Company Instructions',
      pageWidth / 2,
      footerTopY + 14,
      { align: 'center' }
    );
    doc.setFont('times', 'bolditalic');
    doc.setFontSize(9);
    doc.setTextColor(216, 0, 29);
    doc.text('Johnson&Johnson', pageWidth - marginX, footerTopY + 14, { align: 'right' });
  }

  const fileName = `${sanitizeFileName(engagementTitle)}_Executive_Summary.pdf`;
  doc.save(fileName);

  return { downloaded: true, fileName };
}

/**
 * Generates an editable Word (.docx) Executive Summary matching the exact vertical layout
 * and sections (unlocked strictly once IT & FinOps tracks reach Completed).
 */
export async function downloadExecutiveReportDocx({
  execData,
  engagementTitle,
  auditableEntityName,
}: DownloadExecutiveReportOptions): Promise<DownloadExecutiveReportResult> {
  const entityDisplay =
    auditableEntityName || execData.auditableEntity || engagementTitle || 'GA&A Internal Audit';
  const cellBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  };
  const cellMargins = { top: 80, bottom: 80, left: 120, right: 120 };

  const makeBannerRow = (title: string, fillHex = '8F8F8F', colSpan = 1) =>
    new TableRow({
      children: [
        new TableCell({
          columnSpan: colSpan,
          borders: cellBorders,
          margins: { top: 70, bottom: 70, left: 100, right: 100 },
          shading: { type: ShadingType.CLEAR, fill: fillHex },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: title,
                  bold: true,
                  color: 'FFFFFF',
                  size: 21,
                  font: 'Arial',
                }),
              ],
            }),
          ],
        }),
      ],
    });

  const makeRichParagraphs = (rawHtml?: string | null, fallback = '—'): Paragraph[] => {
    const lines = htmlToReadableParagraphs(rawHtml, fallback);
    return lines.map(
      (line) =>
        new Paragraph({
          spacing: { after: 80 },
          children: [
            new TextRun({
              text: line,
              size: 19,
              font: 'Arial',
              color: '1E293B',
            }),
          ],
        })
    );
  };

  // 1. Scope Summary Table
  const scopeTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      makeBannerRow('Scope Summary', '8F8F8F', 2),
      ...[
        { lbl: 'Entity Sector:', val: execData.scopeSummary.entitySector || '—', rich: false },
        { lbl: 'Entity Location:', val: execData.scopeSummary.entityLocation || '—', rich: false },
        { lbl: 'Metric:', val: execData.scopeSummary.metric || '—', rich: false },
        {
          lbl: 'Objective:',
          val: execData.scopeSummary.objectiveHtml || execData.scopeSummary.objectiveText || '—',
          rich: true,
        },
      ].map(
        (item) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 26, type: WidthType.PERCENTAGE },
                borders: cellBorders,
                margins: cellMargins,
                verticalAlign: VerticalAlign.TOP,
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({ text: item.lbl, bold: true, size: 19, font: 'Arial' }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 74, type: WidthType.PERCENTAGE },
                borders: cellBorders,
                margins: cellMargins,
                children: item.rich
                  ? makeRichParagraphs(item.val, '—')
                  : [
                      new Paragraph({
                        children: [
                          new TextRun({ text: item.val, size: 19, font: 'Arial' }),
                        ],
                      }),
                    ],
              }),
            ],
          })
      ),
    ],
  });

  // 2. Process Matrix Table
  const matrixRows = execData.scopeSummary.processMatrix || [];
  const processTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          new TableCell({
            width: { size: 48, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            margins: cellMargins,
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Process Title', bold: true, size: 19, font: 'Arial' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 13, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            margins: cellMargins,
            shading: { type: ShadingType.CLEAR, fill: 'E11D48' },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Critical', bold: true, size: 19, font: 'Arial', color: 'FFFFFF' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 13, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            margins: cellMargins,
            shading: { type: ShadingType.CLEAR, fill: 'EAB308' },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Major', bold: true, size: 19, font: 'Arial', color: 'FFFFFF' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 13, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            margins: cellMargins,
            shading: { type: ShadingType.CLEAR, fill: '2E7D32' },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Minor', bold: true, size: 19, font: 'Arial', color: 'FFFFFF' }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 13, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            margins: cellMargins,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: 'All', bold: true, size: 19, font: 'Arial' })],
              }),
            ],
          }),
        ],
      }),
      ...matrixRows.map((row, idx, arr) => {
        const isTotal =
          row.processTitle === 'Total Issues' ||
          row.processTitle === 'Grand Total' ||
          idx === arr.length - 1;
        const shading = isTotal ? { type: ShadingType.CLEAR, fill: 'F8FAFC' } : undefined;
        const makeValCell = (txt: string, center = true) =>
          new TableCell({
            borders: cellBorders,
            margins: cellMargins,
            shading,
            children: [
              new Paragraph({
                alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
                children: [new TextRun({ text: txt, bold: isTotal, size: 19, font: 'Arial' })],
              }),
            ],
          });

        return new TableRow({
          children: [
            makeValCell(row.processTitle || '—', false),
            makeValCell(formatMatrixCell(row.critical, false, isTotal)),
            makeValCell(formatMatrixCell(row.major, false, isTotal)),
            makeValCell(formatMatrixCell(row.minor, false, isTotal)),
            makeValCell(formatMatrixCell(row.total, true, isTotal)),
          ],
        });
      }),
    ],
  });

  // 3. Background Table
  const backgroundTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      makeBannerRow('Background'),
      new TableRow({
        children: [
          new TableCell({
            borders: cellBorders,
            margins: cellMargins,
            children: makeRichParagraphs(execData.scopeSummary.background, '—'),
          }),
        ],
      }),
    ],
  });

  // 4. Merged Critical & Major Issues (NO IT / FinOps headings)
  const { resolvedCritical, resolvedMajor } = getMergedCriticalAndMajor(execData);
  const issueTables: Table[] = [];

  const buildIssueTable = (
    heading: string,
    bannerHex: string,
    items: Array<{ header: string; description: string }>
  ) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        makeBannerRow(heading, bannerHex),
        ...items.map(
          (item) =>
            new TableRow({
              children: [
                new TableCell({
                  borders: cellBorders,
                  margins: cellMargins,
                  children: [
                    new Paragraph({
                      spacing: { after: 60 },
                      children: [
                        new TextRun({
                          text: stripHtmlToText(item.header) || 'Finding',
                          bold: true,
                          size: 20,
                          font: 'Arial',
                          color: '000000',
                        }),
                      ],
                    }),
                    ...makeRichParagraphs(item.description, '—'),
                  ],
                }),
              ],
            })
        ),
      ],
    });

  if (resolvedCritical.length === 0 && resolvedMajor.length === 0) {
    issueTables.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          makeBannerRow('Issues Summary'),
          new TableRow({
            children: [
              new TableCell({
                borders: cellBorders,
                margins: cellMargins,
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: ZERO_CRITICAL_MAJOR_TEXT,
                        italics: true,
                        size: 19,
                        font: 'Arial',
                        color: '334155',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  } else {
    if (resolvedCritical.length > 0) {
      issueTables.push(buildIssueTable('Critical Issues', 'D8001D', resolvedCritical));
    }
    if (resolvedMajor.length > 0) {
      issueTables.push(buildIssueTable('Major Issues', 'B45309', resolvedMajor));
    }
  }

  // 5. Audit Insights Table
  const insightsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      makeBannerRow('Audit Insights'),
      new TableRow({
        children: [
          new TableCell({
            borders: cellBorders,
            margins: cellMargins,
            children: makeRichParagraphs(
              execData.auditInsights?.narrativeHtml,
              '—'
            ),
          }),
        ],
      }),
    ],
  });

  const docChildren: (Paragraph | Table)[] = [
    new Paragraph({
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: execData.reportTitle || execData.auditableEntity || engagementTitle,
          bold: true,
          size: 28,
          font: 'Arial',
          color: '000000',
        }),
      ],
    }),
    ...(execData.scopeSummary.assessmentPeriod
      ? [
          new Paragraph({
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: `Assessment Period: ${execData.scopeSummary.assessmentPeriod}`,
                bold: true,
                size: 19,
                font: 'Arial',
                color: '475569',
              }),
            ],
          }),
        ]
      : [new Paragraph({ spacing: { after: 120 }, children: [] })]),
    scopeTable,
    new Paragraph({ spacing: { after: 160 }, children: [] }),
    processTable,
    new Paragraph({ spacing: { after: 160 }, children: [] }),
    backgroundTable,
  ];

  for (const tbl of issueTables) {
    docChildren.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
    docChildren.push(tbl);
  }

  docChildren.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
  docChildren.push(insightsTable);

  const doc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: 'Johnson&Johnson',
                    bold: true,
                    italics: true,
                    color: 'EB1700',
                    size: 22,
                    font: 'Times New Roman',
                  }),
                  new TextRun({
                    text: `   |   EXECUTIVE SUMMARY   |   ${entityDisplay}`,
                    size: 17,
                    color: '64748B',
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
                    text: 'Confidential - Use Pursuant to Company Instructions   |   Page ',
                    size: 16,
                    color: '64748B',
                    font: 'Arial',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, font: 'Arial', color: '64748B' }),
                  new TextRun({ text: ' of ', size: 16, font: 'Arial', color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, font: 'Arial', color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children: docChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `${sanitizeFileName(engagementTitle)}_Executive_Summary.docx`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { downloaded: true, fileName };
}
