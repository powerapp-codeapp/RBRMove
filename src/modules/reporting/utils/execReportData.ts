// ==============================================================================
// Executive Summary Report Data Model & Generator
// Johnson & Johnson Internal Audit Reporting (IAR)
// ==============================================================================

import { stripHtmlToText } from '../../../utils/richTextUtils';
import type {
  ExecutiveAiPayloadShape,
  ExecutiveIssueBundleItem,
  ExecutiveProcessBreakdownItem,
  ExecutiveSummaryRecord,
} from '../../../types/dataverse.types';

export interface ProcessMatrixRow {
  processTitle: string;
  critical: number;
  major: number;
  minor: number;
  total: number;
}

export interface ScopeSummary {
  assessmentPeriod?: string;
  entitySector: string;
  entityLocation: string;
  metric: string;
  objectivePrefix?: string;
  objectiveBullets?: string[];
  objectiveHtml?: string;
  objectiveText?: string;
  processMatrix: ProcessMatrixRow[];
  background: string;
}

export interface AuditInsights {
  overallText: string;
  narrativeHtml: string;
  paragraphs: string[];
}

export interface ExecutiveSummaryData {
  id: string;
  fileName: string;
  reportTitle: string;
  auditableEntity: string;
  isZeroIssue?: boolean;
  scopeSummary: ScopeSummary;
  auditInsights: AuditInsights;
  criticalMajorSection: {
    criticalIssue?: { title: string; description: string };
    majorIssue?: { title: string; description: string };
    zeroIssueNote?: string;
    criticalIssuesIT?: ExecutiveIssueBundleItem[];
    majorIssuesIT?: ExecutiveIssueBundleItem[];
    criticalIssuesFinOps?: ExecutiveIssueBundleItem[];
    majorIssuesFinOps?: ExecutiveIssueBundleItem[];
  };
}

export const zeroIssueTransActData: ExecutiveSummaryData = {
  id: "EXEC-2026-TRANSACT",
  fileName: "TransAct Health Check Review_ExecSummary",
  reportTitle: "Executive Summary Report",
  auditableEntity: "Corporate / TransAct Program",
  isZeroIssue: true,
  scopeSummary: {
    assessmentPeriod: "",
    entitySector: "Corporate",
    entityLocation: "New Brunswick | United States",
    metric: "CAR Amount: USD 395MM",
    objectivePrefix: "",
    objectiveBullets: [],
    objectiveHtml: "",
    objectiveText: "To assess the go-live readiness of the TransAct program by evaluating the design, implementation strategy, and operating effectiveness with respect to internal controls, procedures, and governance.",
    processMatrix: [
      { processTitle: "Business Process Framework", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Compliance", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Project Governance", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Access Management", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Cutover & Hypercare", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Data Conversion & Migration", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Interfaces", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "IT Framework", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Testing & Releases", critical: 0, major: 0, minor: 0, total: 0 },
      { processTitle: "Total Issues", critical: 0, major: 0, minor: 0, total: 0 },
    ],
    background: `<p>TransAct is a multi-year initiative that extends Central Finance (CFIN) to enable full transactional capabilities within a single "Finance S/4" SAP S/4HANA ERP instance. It provides a single Finance ERP instance for general ledger and sub-ledger data, centralized fixed assets, a central intercompany hub, and integration with the Transcend environments. TransAct centralizes and harmonizes financial data and reduces the technology landscape from approximately 40 ERPs to a single transactional source of record for financial actuals across the future-state J&J technology ecosystem.</p><p>By evolving SAP S/4HANA from a replication layer into the transactional system of record, TransAct establishes S/4 Finance as the primary source for financial actuals. This change supports enterprise-wide harmonization and scalability and aligns with the Innovative Medicine (IM), MedTech (MT), and Vision ERP programs.</p><p>This health check focused on the planned Q3 2026 deployment of TransAct MedTech Cilag and GTE within the TransAct Finance S/4 environment, representing both the rollout of the standardized TransAct global template to Cilag and continued enhancement across the enterprise.</p><p>The Cilag release deploys the TransAct global template for the MedTech legal entity (LE 8527 – MRC 2666). It enables end-state Account-to-Report (A2R) processes, indirect Procedure-to-Pay (P2P), tax, treasury and statutory reporting for Switzerland. The deployment integrates with existing MedTech Transcend environments, with limited changes related to central payments for intercompany AR/AP and the transition to S/4 Finance as the ledger of record.</p><p>In parallel, the GTE release delivers incremental enhancements to the global template across A2R, Invoice-to-Cash (I2C), and both direct and indirect P2P, supported by the same integrated applications.</p>`,
  },
  auditInsights: {
    overallText: "Overall, for the processes reviewed, 0 critical, 0 major, and 0 minor findings were identified.",
    narrativeHtml: `<p>Due to the timing of the review relative to go-live, certain deliverables and documentation were still being finalized following User Acceptance Testing (UAT) and implementation readiness activities. As a result, these open items will be addressed through run-state SOX testing performed by the SOX GS and GA&A IT testing teams.</p>`,
    paragraphs: [
      "Due to the timing of the review relative to go-live, certain deliverables and documentation were still being finalized following User Acceptance Testing (UAT) and implementation readiness activities. As a result, these open items will be addressed through run-state SOX testing performed by the SOX GS and GA&A IT testing teams.",
    ],
  },
  criticalMajorSection: {
    zeroIssueNote: "The audit review did not identify any critical or major issues.",
  },
};

export const mockExecutiveSummaryData: ExecutiveSummaryData = {
  id: "EXEC-2026-881",
  fileName: "MedTech Suzhou - Orthopedics Plant_ExecSummary",
  reportTitle: "Executive Summary Report",
  auditableEntity: "MRC-002960-J&J Medical Austral",
  scopeSummary: {
    assessmentPeriod: "Q1 2026 – Q2 2026 (Jan 1, 2026 – Jun 30, 2026)",
    entitySector: "MedTech / Supply Chain & Operations",
    entityLocation: "Suzhou Plant & Regional Operations Hub (Suzhou, China)",
    metric: "GxP Compliance, SOX 404 Controls & IT Access Security",
    objectivePrefix: "Examples:",
    objectiveBullets: [
      "Cover controls and processes associated with production lines, manufacturing activities, warehouse management, and operational technology managed by the plant IT team.",
      "Assess the company's oversight over critical third-party vendors."
    ],
    objectiveHtml: "<ul><li>Cover controls and processes associated with production lines, manufacturing activities, warehouse management, and operational technology managed by the plant IT team.</li><li>Assess the company's oversight over critical third-party vendors.</li></ul>",
    processMatrix: [
      { processTitle: "Leasing", critical: 1, major: 0, minor: 3, total: 4 },
      { processTitle: "Global_Access_Management", critical: 0, major: 1, minor: 1, total: 2 },
      { processTitle: "Global_Change_Management", critical: 0, major: 0, minor: 1, total: 1 },
      { processTitle: "System Configuration", critical: 0, major: 0, minor: 1, total: 1 },
      { processTitle: "Grand Total", critical: 1, major: 1, minor: 6, total: 8 }
    ],
    background: "MedTech Suzhou is a primary manufacturing facility producing orthopedics implants, surgical devices, and precision instruments. Global Audit and Assurance conducted this periodic review to evaluate operational resilience, lease management compliance in Costar records, and system access governance following the regional infrastructure modernization."
  },
  auditInsights: {
    overallText: "for the processes reviewed, 1 critical, 1 major and 6 minor findings were identified, 0 of which were repeated",
    narrativeHtml: "<p>The audit findings highlight significant deficiencies in the accuracy and management of lease-related data and user access reviews within the organization's systems. Inaccurate documentation of lease modification and renewal dates has led to financial misstatements, including an understatement of lease liabilities by USD 1.28M, which could impact financial reporting integrity and compliance. Additionally, the inability to process payments beyond lease terms and discrepancies in payment schedules reflect operational inefficiencies that may hinder effective lease management and financial planning.</p><p>Furthermore, the incomplete user access review process, which excludes dormant users with active access, poses a risk to system security and access control. This gap in oversight increases the likelihood of unauthorized access and compromises the organization's ability to maintain robust access governance, potentially exposing sensitive data and systems to vulnerabilities.</p><p>These issues collectively underscore broader risks to operational efficiency, financial accuracy, and security governance, which may adversely affect the organization's ability to achieve strategic objectives and maintain stakeholder trust.</p>",
    paragraphs: [
      "The audit findings highlight significant deficiencies in the accuracy and management of lease-related data and user access reviews within the organization's systems. Inaccurate documentation of lease modification and renewal dates has led to financial misstatements, including an understatement of lease liabilities by USD 1.28M, which could impact financial reporting integrity and compliance. Additionally, the inability to process payments beyond lease terms and discrepancies in payment schedules reflect operational inefficiencies that may hinder effective lease management and financial planning.",
      "Furthermore, the incomplete user access review process, which excludes dormant users with active access, poses a risk to system security and access control. This gap in oversight increases the likelihood of unauthorized access and compromises the organization's ability to maintain robust access governance, potentially exposing sensitive data and systems to vulnerabilities.",
      "These issues collectively underscore broader risks to operational efficiency, financial accuracy, and security governance, which may adversely affect the organization's ability to achieve strategic objectives and maintain stakeholder trust."
    ]
  },
  criticalMajorSection: {
    criticalIssue: {
      title: "Lease data discrepancies and system limitations in Costar records",
      description: "The audit identified discrepancies in lease modification and renewal dates, payment schedules, and liability calculations within the Costar system. These inaccuracies result in understated liabilities, misaligned payment records, and non-compliance with documented processes, highlighting deficiencies in information management and operational accuracy."
    },
    majorIssue: {
      title: "Semi-Annual User Access review exclusion of dormant users with access",
      description: "The Semi-Annual User Access review conducted in November 2025 was incomplete, as it did not account for dormant users with active access. This omission resulted in a failure to ensure a comprehensive user access review and recertification."
    }
  }
};

export function generateExecutiveSummaryData(job: any): ExecutiveSummaryData {
  if (!job) return mockExecutiveSummaryData;

  const rawFileName = job.fileName || job.fullName || job.engagement || job.title || "MedTech Suzhou - Orthopedics Plant";
  const cleanTitle = rawFileName.replace(/_/g, ' ');
  const auditableEntity = job.issuesList?.[0]?.auditableEntity ||
    (job.id ? `MRC-${job.id}-${cleanTitle.split(' ')[0]}` : "MRC-002960-J&J Medical Austral");

  // Determine Sector, Location, Facility details based on audit name / engagement
  let sector = "MedTech / Supply Chain & Operations";
  let location = "Regional Manufacturing & Operations Hub";
  let facilityName = cleanTitle;
  let facilityPurpose = "medical device manufacturing, product assembly, and distribution";
  let metric = "GxP Compliance, SOX 404 Controls & IT Access Security";

  const lowerName = cleanTitle.toLowerCase();
  if (lowerName.includes("robotics") || lowerName.includes("surgical")) {
    sector = "MedTech / Robotics & Digital Solutions";
    location = "Juarez Manufacturing Campus (Chihuahua, Mexico)";
    facilityName = "Ethicon Juarez Robotics & Surgical Facility";
    facilityPurpose = "precision robotic surgical instruments and SOX-governed digital operating software";
    metric = "SOX 404 ITGC Controls, Software Traceability & GxP Quality Assurance";
  } else if (lowerName.includes("stent") || lowerName.includes("neurovascular")) {
    sector = "MedTech / Neurovascular Interventional Systems";
    location = "Miami Lakes Plant & Regional Operations Hub (Florida, USA)";
    facilityName = "Neurovascular Interventional Manufacturing Plant";
    facilityPurpose = "endovascular implants, stent delivery systems, and catheter micro-assemblies";
    metric = "Cleanroom Environmental GxP, ISO 13485 Controls & BMS Automation";
  } else if (lowerName.includes("catheter") || lowerName.includes("biosense")) {
    sector = "MedTech / Cardiovascular & Specialty Solutions";
    location = "Irwindale Plant & Regional Operations Hub (California, USA)";
    facilityName = "Biosense Webster Electrophysiology Plant";
    facilityPurpose = "cardiac diagnostic and therapeutic ablation catheter technologies";
    metric = "GxP Sensor Calibration, Automated Robotics & SOX ITGC Access Governance";
  } else if (lowerName.includes("cold") || lowerName.includes("janssen") || lowerName.includes("storage")) {
    sector = "Innovative Medicine / Global Supply Chain & Logistics";
    location = "Leiden Global Distribution Center (Leiden, Netherlands)";
    facilityName = "Janssen Cold Chain Distribution Center";
    facilityPurpose = "temperature-sensitive biopharmaceutical storage, ultra-low temperature cold chains, and vaccine logistics";
    metric = "Cold Chain GxP Telemetry, Good Distribution Practices (GDP) & Vendor SLAs";
  } else if (lowerName.includes("orthopedics") || lowerName.includes("suzhou")) {
    sector = "MedTech / Orthopedics & Precision Manufacturing";
    location = "Suzhou Plant & Regional Operations Hub (Suzhou, China)";
    facilityName = "MedTech Suzhou Orthopedics Plant";
    facilityPurpose = "orthopedics implants, surgical devices, and precision instruments";
    metric = "GxP Compliance, SOX 404 Controls & IT Access Security";
  } else if (lowerName.includes("vision") || lowerName.includes("lens") || lowerName.includes("acuvue")) {
    sector = "MedTech / Vision Care & Ophthalmic Devices";
    location = "Limerick Manufacturing Campus (Limerick, Ireland)";
    facilityName = "Johnson & Johnson Vision Care Limerick Plant";
    facilityPurpose = "automated daily disposable contact lens casting, high-speed optical inspection, and sterile blister packaging";
    metric = "Automated Optical Inspection GxP, ISO 13485 Standards & Cleanroom Environmental Controls";
  }

  // Extract issues from job
  const activeIssues = Array.isArray(job.issuesList)
    ? job.issuesList.filter((iss: any) => iss.status !== 'Excluded' && iss.status !== 822500009)
    : [];

  const isNotStarted =
    job.status === 'Not Started' ||
    job.workflowStatus === 'Not Started' ||
    job.subStatus === 'Not Started';

  // When audit has no active issues and is in Not Started state (or zero issues)
  if (activeIssues.length === 0 && (!lowerName.includes("suzhou") || isNotStarted || job.isZeroIssue)) {
    return {
      ...zeroIssueTransActData,
      id: `EXEC-${job.id || "2026-TRANSACT"}`,
      fileName: job.fileName || job.fullName || job.engagement || job.title
        ? `${cleanTitle}_ExecSummary`
        : zeroIssueTransActData.fileName,
      scopeSummary: {
        ...zeroIssueTransActData.scopeSummary,
        processMatrix: zeroIssueTransActData.scopeSummary.processMatrix.map((r) => ({ ...r })),
      },
      auditInsights: {
        ...zeroIssueTransActData.auditInsights,
        paragraphs: [...zeroIssueTransActData.auditInsights.paragraphs],
      },
      criticalMajorSection: {
        zeroIssueNote: "The audit review did not identify any critical or major issues.",
      },
    };
  }

  // If this is the default MedTech Suzhou audit, return the exact mock sample
  if (lowerName.includes("suzhou") && (!job.issuesList || job.issuesList.length === 0 || job.issuesList.length === 8)) {
    return {
      ...mockExecutiveSummaryData,
      id: `EXEC-${job.id || "2026-881"}`,
      fileName: `${cleanTitle}_ExecSummary`,
    };
  }

  // Extract issues from job
  const issues: any[] = activeIssues;

  // Build Process Breakdown Matrix from actual issues
  let processMatrix: ProcessMatrixRow[] = [];
  if (issues.length > 0) {
    const areaMap = new Map<string, { critical: number; major: number; minor: number }>();

    issues.forEach(iss => {
      const area = (iss.processArea || iss.function || iss.accountableFunction || "General Operations").replace(/_/g, ' ');
      if (!areaMap.has(area)) {
        areaMap.set(area, { critical: 0, major: 0, minor: 0 });
      }
      const counts = areaMap.get(area)!;
      const crit = (iss.criticality || iss.severity || "").toLowerCase();
      if (crit === "critical") {
        counts.critical += 1;
      } else if (crit === "major" || crit === "high") {
        counts.major += 1;
      } else {
        counts.minor += 1;
      }
    });

    let sumCrit = 0, sumMaj = 0, sumMin = 0, sumAll = 0;
    areaMap.forEach((counts, area) => {
      const rowTotal = counts.critical + counts.major + counts.minor;
      sumCrit += counts.critical;
      sumMaj += counts.major;
      sumMin += counts.minor;
      sumAll += rowTotal;
      processMatrix.push({
        processTitle: area,
        critical: counts.critical,
        major: counts.major,
        minor: counts.minor,
        total: rowTotal
      });
    });

    // Grand total row
    processMatrix.push({
      processTitle: "Grand Total",
      critical: sumCrit,
      major: sumMaj,
      minor: sumMin,
      total: sumAll
    });
  } else {
    // Default matrix for Not Started or empty issues list
    processMatrix = [
      { processTitle: "Leasing", critical: 1, major: 0, minor: 3, total: 4 },
      { processTitle: "Global_Access_Management", critical: 0, major: 1, minor: 1, total: 2 },
      { processTitle: "Global_Change_Management", critical: 0, major: 0, minor: 1, total: 1 },
      { processTitle: "System Configuration", critical: 0, major: 0, minor: 1, total: 1 },
      { processTitle: "Grand Total", critical: 1, major: 1, minor: 6, total: 8 }
    ];
  }

  // Compute Grand Totals
  const grandTotalRow = processMatrix[processMatrix.length - 1];
  const critCount = grandTotalRow.critical;
  const majCount = grandTotalRow.major;
  const minCount = grandTotalRow.minor;

  // Identify Critical and Major Issues
  const criticalIssues = issues.filter(i => (i.criticality || i.severity || "").toLowerCase() === "critical");
  const majorIssues = issues.filter(i => {
    const c = (i.criticality || i.severity || "").toLowerCase();
    return c === "major" || c === "high";
  });

  const topCrit = criticalIssues[0];
  const topMaj = majorIssues[0] || issues.find(i => i.id !== topCrit?.id);

  const criticalIssueData = topCrit ? {
    title: stripHtmlToText(topCrit.title || topCrit.header),
    description: stripHtmlToText(topCrit.issue || topCrit.description || topCrit.impact)?.replace(/•/g, '').trim() || "Critical deficiency identified in operating controls requiring immediate remediation."
  } : {
    title: "Lease data discrepancies and system limitations in Costar records",
    description: "The audit identified discrepancies in lease modification and renewal dates, payment schedules, and liability calculations within the Costar system. These inaccuracies result in understated liabilities, misaligned payment records, and non-compliance with documented processes, highlighting deficiencies in information management and operational accuracy."
  };

  const majorIssueData = topMaj ? {
    title: stripHtmlToText(topMaj.title || topMaj.header),
    description: stripHtmlToText(topMaj.issue || topMaj.description || topMaj.impact)?.replace(/•/g, '').trim() || "Deficiency observed in procedural execution requiring management corrective action."
  } : {
    title: "Semi-Annual User Access review exclusion of dormant users with access",
    description: "The Semi-Annual User Access review conducted in November 2025 was incomplete, as it did not account for dormant users with active access. This omission resulted in a failure to ensure a comprehensive user access review and recertification."
  };

  // Build Audit Insights Narrative
  const overallText = `for the processes reviewed, ${critCount} critical, ${majCount} major and ${minCount} minor findings were identified, 0 of which were repeated`;

  let p1 = "";
  let p2 = "";
  let p3 = "";

  const uniqueAreas = processMatrix.slice(0, -1).map(p => p.processTitle);
  const areasSummary = uniqueAreas.slice(0, 3).join(", ");

  if (issues.length > 0) {
    p1 = `The audit findings highlight observations identified across ${areasSummary || 'operational and technical controls'}. ${topCrit ? `Notably, regarding ${stripHtmlToText(topCrit.title).toLowerCase() || 'critical findings'}, review identified that ${stripHtmlToText(topCrit.issue || topCrit.rootCause) || 'controls require procedural reinforcement'}.` : `Most findings were categorized as minor operational refinements with actionable management remediations.`}`;
    p2 = `Furthermore, root cause analysis across findings in ${uniqueAreas[0] || 'the reviewed scope'} indicated dependencies on ${topMaj?.rootCause ? stripHtmlToText(topMaj.rootCause).toLowerCase() : 'automated configuration updates, sensor calibration monitoring, and strict procedural enforcement'}. ${topMaj ? `Addressing ${stripHtmlToText(topMaj.title).toLowerCase() || 'major issues'} will mitigate key operational and reporting vulnerabilities.` : ''}`;
    p3 = `These issues collectively underscore opportunities to strengthen preventative maintenance governance, automated segregation of duties, and environmental data integrity. Management has agreed with all observations and initiated remediation workstreams to uphold stakeholder confidence and compliance standards.`;
  } else {
    p1 = mockExecutiveSummaryData.auditInsights.paragraphs[0];
    p2 = mockExecutiveSummaryData.auditInsights.paragraphs[1];
    p3 = mockExecutiveSummaryData.auditInsights.paragraphs[2];
  }

  const narrativeHtml = `<p>${p1}</p><p>${p2}</p><p>${p3}</p>`;

  // Build Scope Summary
  const objectiveBullets = [
    `Cover controls and processes associated with ${facilityPurpose} managed by the plant operations and engineering teams.`,
    `Assess compliance with ${metric} and Johnson & Johnson global assurance standards.`,
    `Evaluate oversight over critical third-party vendors and automated telemetry systems.`
  ];
  const objectiveHtml = `<ul>${objectiveBullets.map(b => `<li>${b}</li>`).join('')}</ul>`;

  const background = `${facilityName} is a primary facility located at ${location}. Global Audit and Assurance conducted this periodic review to evaluate operational resilience, process governance, and control effectiveness following recent infrastructure modernization and quality system reviews.`;

  return {
    id: `EXEC-${job.id || "2026-881"}`,
    fileName: `${cleanTitle}_ExecSummary`,
    reportTitle: "Executive Summary Report",
    auditableEntity,
    scopeSummary: {
      assessmentPeriod: "Q1 2026 – Q2 2026 (Jan 1, 2026 – Jun 30, 2026)",
      entitySector: sector,
      entityLocation: location,
      metric,
      objectivePrefix: "Examples:",
      objectiveBullets,
      objectiveHtml,
      processMatrix,
      background: issues.length > 0 ? background : mockExecutiveSummaryData.scopeSummary.background,
    },
    auditInsights: {
      overallText,
      narrativeHtml,
      paragraphs: [p1, p2, p3],
    },
    criticalMajorSection: {
      criticalIssue: criticalIssueData,
      majorIssue: majorIssueData,
    }
  };
}

// ==============================================================================
// Serialization & AI Response Mapping Helpers for iar_executivereportses
// ==============================================================================

export function parseExecutiveIssueBundleJson(raw?: string | null): ExecutiveIssueBundleItem[] {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item: any, idx: number) => ({
        id: String(item?.id || `exec-issue-${idx + 1}`),
        header: String(item?.header ?? item?.title ?? item?.issue_header ?? ''),
        description: String(item?.description ?? item?.issue ?? item?.text ?? ''),
      }))
      .filter((item) => item.header.trim() || stripHtmlToText(item.description).trim());
  } catch {
    return [];
  }
}

export function serializeExecutiveIssueBundleJson(items: ExecutiveIssueBundleItem[]): string {
  const cleaned = (items || []).map((item) => ({
    header: String(item?.header || ''),
    description: String(item?.description || ''),
  }));
  return JSON.stringify(cleaned);
}

export function parseExecutiveProcessJson(raw?: string | null): ExecutiveProcessBreakdownItem[] {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row: any) => {
        const title = String(row?.name ?? row?.processTitle ?? '').toLowerCase().trim();
        return title !== 'total issues' && title !== 'grand total';
      })
      .map((row: any, idx: number) => {
        const findings = row?.findings || {};
        const critical = Number(row?.critical ?? findings?.critical ?? 0) || 0;
        const major = Number(row?.major ?? findings?.major ?? 0) || 0;
        const minor = Number(row?.minor ?? findings?.minor ?? 0) || 0;
        return {
          id: String(row?.id || `proc-row-${idx + 1}`),
          name: String(row?.name ?? row?.processTitle ?? ''),
          critical: Math.max(0, critical),
          major: Math.max(0, major),
          minor: Math.max(0, minor),
        };
      });
  } catch {
    return [];
  }
}

export function serializeExecutiveProcessJson(rows: ExecutiveProcessBreakdownItem[]): string {
  const payload = (rows || []).map((row) => ({
    name: String(row?.name || '').trim(),
    findings: {
      critical: Math.max(0, Number(row?.critical || 0)),
      major: Math.max(0, Number(row?.major || 0)),
      minor: Math.max(0, Number(row?.minor || 0)),
    },
  }));
  return JSON.stringify(payload);
}

export function parseExecutiveAiResponseJson(raw?: any): ExecutiveAiPayloadShape | null {
  if (!raw) return null;
  let parsed: any = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  const root = parsed?.response || parsed?.data || parsed;
  if (!root || typeof root !== 'object') return null;

  const scope = root.scope_summary || {};
  const cm = root.critical_major_issues || {};
  const it = cm.it || {};
  const fin = cm.finance || cm.finops || {};

  const normalizeIssues = (arr: any): Array<{ header: string; description: string }> =>
    Array.isArray(arr)
      ? arr.map((item: any) => ({
          header: String(item?.header ?? item?.issue_header ?? item?.title ?? ''),
          description: String(item?.description ?? item?.issue ?? ''),
        }))
      : [];

  const normalizeProcess = (arr: any) =>
    Array.isArray(arr)
      ? arr.map((p: any) => ({
          name: String(p?.name ?? p?.process_area ?? ''),
          findings: {
            critical: Math.max(0, Number(p?.findings?.critical ?? p?.critical ?? 0) || 0),
            major: Math.max(0, Number(p?.findings?.major ?? p?.major ?? 0) || 0),
            minor: Math.max(0, Number(p?.findings?.minor ?? p?.minor ?? 0) || 0),
          },
        }))
      : [];

  return {
    scope_summary: {
      objective: String(scope.objective || ''),
      background: String(scope.background || ''),
      audit_insights: String(scope.audit_insights || ''),
      process: normalizeProcess(scope.process),
    },
    critical_major_issues: {
      it: {
        critical_issues: normalizeIssues(it.critical_issues),
        major_issues: normalizeIssues(it.major_issues),
      },
      finance: {
        critical_issues: normalizeIssues(fin.critical_issues),
        major_issues: normalizeIssues(fin.major_issues),
      },
    },
  };
}

/**
 * Converts an ExecutiveSummaryRecord into the AI flow's structured summary JSON shape
 * (used for `latest_generated_summary` and `user_modified_summary` in AIExecutiveReGeneration).
 */
export function buildSummaryPayloadFromRecord(
  record: Partial<ExecutiveSummaryRecord>
): ExecutiveAiPayloadShape {
  return {
    scope_summary: {
      objective: String(record.objective || ''),
      background: String(record.background || ''),
      audit_insights: String(record.auditInsights || ''),
      process: (record.processBreakdown || []).map((row) => ({
        name: String(row.name || ''),
        findings: {
          critical: Math.max(0, Number(row.critical || 0)),
          major: Math.max(0, Number(row.major || 0)),
          minor: Math.max(0, Number(row.minor || 0)),
        },
      })),
    },
    critical_major_issues: {
      it: {
        critical_issues: (record.criticalIssuesIT || []).map((i) => ({
          header: String(i.header || ''),
          description: String(i.description || ''),
        })),
        major_issues: (record.majorIssuesIT || []).map((i) => ({
          header: String(i.header || ''),
          description: String(i.description || ''),
        })),
      },
      finance: {
        critical_issues: (record.criticalIssuesFinOps || []).map((i) => ({
          header: String(i.header || ''),
          description: String(i.description || ''),
        })),
        major_issues: (record.majorIssuesFinOps || []).map((i) => ({
          header: String(i.header || ''),
          description: String(i.description || ''),
        })),
      },
    },
  };
}

/**
 * Applies an AI response payload onto an existing ExecutiveSummaryRecord while strictly
 * preserving already-entered manual fields `a`-`d` (Q1).
 */
export function applyAiPayloadToExecutiveRecord(
  aiPayload: ExecutiveAiPayloadShape,
  existing?: Partial<ExecutiveSummaryRecord>
): Partial<ExecutiveSummaryRecord> {
  const scope = aiPayload?.scope_summary;
  const cm = aiPayload?.critical_major_issues;
  const withIds = (
    list: Array<{ header?: string; description?: string }> | undefined,
    prefix: string
  ): ExecutiveIssueBundleItem[] =>
    (Array.isArray(list) ? list : []).map((item, idx) => ({
      id: `${prefix}-${idx + 1}`,
      header: item?.header || '',
      description: item?.description || '',
    }));

  const safeProcess = Array.isArray(scope?.process) ? scope.process : [];

  return {
    // Preserve manual a-d if already filled (Q1)
    assessmentPeriod: existing?.assessmentPeriod || '',
    entitySector: existing?.entitySector || '',
    entityLocation: existing?.entityLocation || '',
    metric: existing?.metric || '',
    // AI-populated targets (8 sections)
    objective: scope?.objective || '',
    background: scope?.background || '',
    auditInsights: scope?.audit_insights || '',
    processBreakdown: safeProcess.map((p, idx) => ({
      id: `proc-${idx + 1}`,
      name: p?.name || '',
      critical: Number(p?.findings?.critical) || 0,
      major: Number(p?.findings?.major) || 0,
      minor: Number(p?.findings?.minor) || 0,
    })),
    criticalIssuesIT: withIds(cm?.it?.critical_issues, 'it-crit'),
    majorIssuesIT: withIds(cm?.it?.major_issues, 'it-maj'),
    criticalIssuesFinOps: withIds(cm?.finance?.critical_issues, 'fin-crit'),
    majorIssuesFinOps: withIds(cm?.finance?.major_issues, 'fin-maj'),
    latestAiResponse: aiPayload,
  };
}

export function createEmptyExecutiveRecord(
  engagementId = '',
  engagementName = ''
): ExecutiveSummaryRecord {
  return {
    id: '',
    executiveReportId: '',
    engagementId,
    engagementName,
    assessmentPeriod: '',
    entitySector: '',
    entityLocation: '',
    metric: '',
    objective: '',
    processBreakdown: [],
    background: '',
    criticalIssuesIT: [],
    majorIssuesIT: [],
    criticalIssuesFinOps: [],
    majorIssuesFinOps: [],
    auditInsights: '',
    execStatusCode: 1,
    execStatusLabel: 'Not Started',
    isLocked: false,
    issuesUpdateFlag: false,
    regenerationIssuesBaseline: [],
    latestAiResponse: null,
    teammateStatusCode: 3,
    teammateStatusLabel: 'Pending',
    isPushedToTeamMate: false,
  };
}

export function convertRecordToExecutiveSummaryData(
  record: ExecutiveSummaryRecord,
  jobName?: string
): ExecutiveSummaryData {
  const cleanJobName = jobName && jobName !== 'Executive Summary' ? jobName.trim() : '';
  const cleanTitle = (cleanJobName || record.engagementName || 'Executive Summary').trim();
  const rows: ProcessMatrixRow[] = (record.processBreakdown || []).map((row) => ({
    processTitle: row.name,
    critical: row.critical,
    major: row.major,
    minor: row.minor,
    total: row.critical + row.major + row.minor,
  }));
  const totCrit = rows.reduce((s, r) => s + r.critical, 0);
  const totMaj = rows.reduce((s, r) => s + r.major, 0);
  const totMin = rows.reduce((s, r) => s + r.minor, 0);
  const allProcessRows: ProcessMatrixRow[] = [
    ...rows,
    {
      processTitle: 'Total Issues',
      critical: totCrit,
      major: totMaj,
      minor: totMin,
      total: totCrit + totMaj + totMin,
    },
  ];
  const combinedCritical = [...record.criticalIssuesIT, ...record.criticalIssuesFinOps];
  const combinedMajor = [...record.majorIssuesIT, ...record.majorIssuesFinOps];
  const isZero = combinedCritical.length === 0 && combinedMajor.length === 0;

  return {
    id: record.id,
    fileName: `${cleanTitle.replace(/[^a-zA-Z0-9_-]+/g, '_')}_ExecSummary`,
    reportTitle: cleanTitle,
    auditableEntity: cleanTitle,
    isZeroIssue: isZero,
    scopeSummary: {
      assessmentPeriod: record.assessmentPeriod,
      entitySector: record.entitySector,
      entityLocation: record.entityLocation,
      metric: record.metric,
      objectiveHtml: record.objective,
      objectiveText: stripHtmlToText(record.objective),
      processMatrix: allProcessRows,
      background: record.background,
    },
    auditInsights: {
      overallText: stripHtmlToText(record.auditInsights),
      narrativeHtml: record.auditInsights,
      paragraphs: [stripHtmlToText(record.auditInsights)],
    },
    criticalMajorSection: {
      criticalIssuesIT: record.criticalIssuesIT,
      majorIssuesIT: record.majorIssuesIT,
      criticalIssuesFinOps: record.criticalIssuesFinOps,
      majorIssuesFinOps: record.majorIssuesFinOps,
      criticalIssue: combinedCritical[0]
        ? { title: combinedCritical[0].header, description: combinedCritical[0].description }
        : undefined,
      majorIssue: combinedMajor[0]
        ? { title: combinedMajor[0].header, description: combinedMajor[0].description }
        : undefined,
      zeroIssueNote: isZero ? 'The audit review did not identify any critical or major issues.' : undefined,
    },
  };
}
