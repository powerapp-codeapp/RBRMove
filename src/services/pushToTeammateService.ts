// ==============================================================================
// Push to TeamMate Consolidated Engagement Payload Builder & Flow Client
// Johnson & Johnson Internal Audit Reporting (IAR)
// ==============================================================================

import { PushToTeammateService } from '../generated/services/PushToTeammateService';
import { Iar_engagementsesService } from '../generated/services/Iar_engagementsesService';
import { SystemusersService } from '../generated/services/SystemusersService';
import { isIssueExcluded, sortAndSequenceIssues } from '../modules/reporting/utils/issueOrdering';
import type { Issue } from '../types/dataverse.types';
import { stripHtmlToText } from '../utils/richTextUtils';
import {
  extractCleanGuid,
  fetchAllDataversePages,
  fetchIssuesForEngagement,
  fetchProceduresForEngagement,
  isGuid,
  withTimeout,
} from './dataverseReportingService';

const TEAMMATE_API_BASE_URL = 'https://jnjqa2-dev.teammatehosting.com/TeamMate/api/v1';

export interface TeamMateCategoryMapEntry {
  field: string;
  value: string | string[];
  categoryType: string;
  isMulti: boolean;
}

export interface TeamMateCommentPatchEntry {
  path: string;
  op: 'Replace';
  value: string | boolean;
}

export interface TeamMateIssueItemPayload {
  OriginalPayload: {
    workflowState: {
      id: number;
      title: string;
      objectType: 'Issue';
      type: 'WorkflowState';
    };
    title: string;
    context: {
      id: number | string;
      title: string;
      type: 'Project';
      href: string;
    };
    parent: {
      id: number | string;
      title: string;
      type: 'Procedure';
      href: string;
    };
    recommendationTitle: string;
    text1: string;
    text2: string;
    text3: string;
    text4: string;
    text5: null;
    text6: null;
    text7: null;
    text8: null;
    text9: null;
    text10: null;
    code: string;
    numericValue1: null;
    numericValue2: null;
    numericValue3: null;
    numericValue4: null;
    numericValue5: null;
    numericValue6: null;
    numericValue7: null;
    yesNo1: null;
    yesNo2: null;
    yesNo3: null;
    yesNo4: null;
    yesNo5: null;
    yesNo6: null;
    yesNo7: null;
    dueDate: null;
    reviewDueDate: null;
    actualCreatedDate: string;
    actualClosedDate: string;
    released: boolean;
  };
  CategoryMap: TeamMateCategoryMapEntry[];
  Comments: TeamMateCommentPatchEntry[];
  Email: string[];
}

export interface PushToTeammateRequestPayload {
  engagementId: string;
  issues: TeamMateIssueItemPayload[];
}

function toNumericOrStringId(raw?: string | number | null): number | string {
  if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return trimmed;
}

function toDateOnly(raw?: string | Date | null): string {
  if (!raw) return '';
  const str = typeof raw === 'string' ? raw.trim() : raw.toISOString();
  if (!str) return '';
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

/**
 * Wraps TeamMate HTML fields in the exact `<html><header/><body>...</body></html>` envelope.
 */
export function wrapHtmlForTeamMate(raw?: string | null): string {
  const val = String(raw ?? '').trim();
  if (!val) return '<html><header/><body></body></html>';
  if (/^<html[\s>]/i.test(val)) return val;
  return `<html><header/><body>${val}</body></html>`;
}

function isMeaningfulCategoryValue(val?: string | null): boolean {
  const trimmed = String(val ?? '').trim();
  if (!trimmed) return false;
  const low = trimmed.toLowerCase();
  return low !== 'tbd' && low !== 'select' && low !== 'none';
}

function buildTeamMateCategoryMap(issue: Issue): TeamMateCategoryMapEntry[] {
  const categories: TeamMateCategoryMapEntry[] = [];

  const pushSingle = (field: string, categoryType: string, rawVal?: string | null) => {
    if (!isMeaningfulCategoryValue(rawVal)) return;
    categories.push({
      field,
      value: String(rawVal).trim(),
      categoryType,
      isMulti: false,
    });
  };

  const pushMulti = (field: string, categoryType: string, rawVal?: string | string[] | null) => {
    const items = (Array.isArray(rawVal) ? rawVal : [rawVal])
      .map((v) => String(v ?? '').trim())
      .filter((v) => isMeaningfulCategoryValue(v));
    if (items.length === 0) return;
    categories.push({
      field,
      value: items,
      categoryType,
      isMulti: true,
    });
  };

  pushSingle('category4', 'IssueCategory4', issue.criticality);
  pushSingle('category5', 'IssueCategory5', issue.soxReportable);
  pushSingle('category7', 'IssueCategory7', issue.keyTheme);
  pushSingle('category8', 'IssueCategory8', issue.processArea || (issue as any).accountableProcessArea);

  const isFinOps = String(issue.function || issue.tech || '').toLowerCase().includes('fin');
  pushSingle('category9', 'IssueCategory9', isFinOps ? 'No' : 'Yes');

  pushSingle('category10', 'IssueCategory10', issue.repeatFinding);
  pushSingle('category13', 'IssueCategory13', issue.itAssetAccountableSector);

  pushMulti('multiCategory1', 'IssueMultiSelectCategory1', issue.rootCauseType || (issue as any).issueCauseType);
  pushMulti('multiCategory2', 'IssueMultiSelectCategory2', issue.accountableFunction);
  pushMulti('multiCategory3', 'IssueMultiSelectCategory3', issue.impactedRegion);
  pushMulti('multiCategory4', 'IssueMultiSelectCategory4', issue.impactedSector);
  pushMulti('multiCategory5', 'IssueMultiSelectCategory5', issue.impactedMrc);
  pushMulti('multiCategory6', 'IssueMultiSelectCategory6', issue.quarterImpacted);

  return categories;
}

function buildTeamMateComments(issue: Issue): TeamMateCommentPatchEntry[] {
  const comments: TeamMateCommentPatchEntry[] = [
    {
      path: '/text1',
      op: 'Replace',
      value: wrapHtmlForTeamMate(issue.recommendation || issue.recommendationDetails || ''),
    },
    {
      path: '/text2',
      op: 'Replace',
      value: wrapHtmlForTeamMate(issue.businessManagementResponse || issue.managementResponse || ''),
    },
    {
      path: '/text4',
      op: 'Replace',
      value: wrapHtmlForTeamMate(issue.exceptionRemedComments || ''),
    },
  ];

  const agreedDate = toDateOnly(
    issue.agreedRemediationDate || issue.remediationTargetDate || issue.initialAgreedRemediationDate
  );
  const revisedDate = toDateOnly(issue.revisedRemediationDate || issue.exceptionRemedDate);

  comments.push({
    path: '/yesNo3',
    op: 'Replace',
    value: Boolean(revisedDate),
  });

  if (agreedDate) {
    comments.push({
      path: '/dueDate',
      op: 'Replace',
      value: `${agreedDate}T00:00:00`,
    });
  }

  if (revisedDate) {
    comments.push({
      path: '/revisedDueDate',
      op: 'Replace',
      value: `${revisedDate}T00:00:00`,
    });
  }

  return comments;
}

export async function buildPushToTeammatePayload(params: {
  engagementId: string;
  engagementName?: string;
  engagementCode?: string;
  issues?: Issue[];
}): Promise<PushToTeammateRequestPayload> {
  const cleanEngGuid = extractCleanGuid(params.engagementId);

  let resolvedEngCode = String(params.engagementCode || '').trim();
  let resolvedEngName = String(params.engagementName || '').trim();

  if (isGuid(cleanEngGuid) && (!resolvedEngCode || isGuid(resolvedEngCode) || !resolvedEngName)) {
    try {
      const engRes: any = await withTimeout(
        Iar_engagementsesService.get(cleanEngGuid),
        10000,
        'Iar_engagementsesService.get(pushToTeammate)'
      );
      const engRow = engRes?.data || engRes;
      if (engRow) {
        if (!resolvedEngCode || isGuid(resolvedEngCode)) {
          resolvedEngCode = String(engRow.iar_engagementcode || engRow.iar_name || resolvedEngCode || cleanEngGuid).trim();
        }
        if (!resolvedEngName) {
          resolvedEngName = String(engRow.iar_engagementname || engRow.iar_name || '').trim();
        }
      }
    } catch {
      // Fallback to caller-supplied metadata
    }
  }

  if (!resolvedEngCode) {
    resolvedEngCode = cleanEngGuid || String(params.engagementId || '').trim();
  }

  // Always prefer fresh Dataverse issues filtered to active (non-excluded) and sequenced 1..N
  let rawIssues = Array.isArray(params.issues) ? params.issues : [];
  if (isGuid(cleanEngGuid)) {
    try {
      const fetched = await fetchIssuesForEngagement(cleanEngGuid);
      if (Array.isArray(fetched) && fetched.length > 0) {
        rawIssues = fetched;
      }
    } catch {
      // Keep caller issues list if live fetch fails
    }
  }

  const activeIssues = sortAndSequenceIssues(rawIssues).filter((iss) => !isIssueExcluded(iss));

  // Resolve procedures (for iar_procedurecode) and systemusers emails once per push
  const [proceduresList, usersResult] = await Promise.all([
    isGuid(cleanEngGuid)
      ? fetchProceduresForEngagement(cleanEngGuid, resolvedEngCode, resolvedEngName).catch(() => [])
      : Promise.resolve([]),
    fetchAllDataversePages<any>((opts) => SystemusersService.getAll(opts), {
      select: ['systemuserid', 'fullname', 'internalemailaddress', 'domainname'],
      maxPageSize: 5000,
      opName: 'SystemusersService.getAll(pushToTeammate)',
    }).catch(() => ({ success: false, data: [] as any[] })),
  ]);

  const userEmailByGuid = new Map<string, string>();
  for (const su of usersResult.data || []) {
    const uid = extractCleanGuid(su.systemuserid || su.id).toLowerCase();
    const email = String(su.internalemailaddress || su.domainname || '').trim();
    if (uid && email) {
      userEmailByGuid.set(uid, email);
    }
  }

  const resolveEmail = (explicitEmail?: string | null, userId?: string | null): string => {
    const direct = String(explicitEmail || '').trim();
    if (direct && direct.includes('@')) return direct;
    const rawId = String(userId || '').trim();
    if (rawId && rawId.includes('@')) return rawId;
    const uid = extractCleanGuid(rawId).toLowerCase();
    return (uid && userEmailByGuid.get(uid)) || '';
  };

  const todayDateStr = new Date().toISOString().slice(0, 10);
  const contextIdVal = toNumericOrStringId(resolvedEngCode);
  const contextHref = `${TEAMMATE_API_BASE_URL}/Projects/${encodeURIComponent(String(resolvedEngCode))}`;

  const mappedIssues: TeamMateIssueItemPayload[] = activeIssues.map((iss, idx) => {
    const issProcGuid = extractCleanGuid(iss.testProcedureId).toLowerCase();
    const issProcCodeNorm = String(iss.testProcedureCode || '').trim().toLowerCase();
    const issProcTitleNorm = String(iss.testProcedureTitle || '').trim().toLowerCase();

    const matchedProc = (proceduresList || []).find((p: any) => {
      const pGuid = extractCleanGuid(p.id).toLowerCase();
      const pCode = String(p.iar_procedurecode || p.code || '').trim().toLowerCase();
      const pName = String(p.iar_procedurename || p.name || '').trim().toLowerCase();
      return (
        (issProcGuid && pGuid === issProcGuid) ||
        (issProcCodeNorm && pCode === issProcCodeNorm) ||
        (issProcTitleNorm && pName === issProcTitleNorm)
      );
    });

    const procIdRaw = String(
      matchedProc?.iar_name || matchedProc?.iar_procedurecode || matchedProc?.code || iss.testProcedureCode || ''
    ).trim();
    const procTitle = String(
      matchedProc?.iar_procedurename || matchedProc?.name || iss.testProcedureTitle || ''
    ).trim();
    const procIdVal = toNumericOrStringId(procIdRaw);
    const parentHref = procIdRaw
      ? `${TEAMMATE_API_BASE_URL}/Procedures/${encodeURIComponent(procIdRaw)}`
      : `${TEAMMATE_API_BASE_URL}/Procedures/`;

    const emailSet = new Set<string>();
    const addEmail = (candidate?: string) => {
      const clean = String(candidate || '').trim();
      if (clean && clean.includes('@') && !Array.from(emailSet).some((e) => e.toLowerCase() === clean.toLowerCase())) {
        emailSet.add(clean);
      }
    };

    // Compliance Observer email + Supporting Contacts / Accountable Contact assignee emails
    addEmail(resolveEmail(iss.complianceObserverEmail, iss.complianceObserverId));
    addEmail(resolveEmail((iss as any).primaryBusinessOwnerEmail, iss.primaryBusinessOwnerId));
    if (Array.isArray(iss.secondaryBusinessOwnerIds)) {
      for (const secId of iss.secondaryBusinessOwnerIds) {
        addEmail(resolveEmail(undefined, secId));
      }
    }

    const descriptionRaw = iss.description || iss.issueNarrative || '';
    const refCode = String(iss.reportRef || iss.reportReference || idx + 1);

    return {
      OriginalPayload: {
        workflowState: {
          id: 2,
          title: 'Not Started',
          objectType: 'Issue',
          type: 'WorkflowState',
        },
        title: stripHtmlToText(iss.title || iss.header || '').trim(),
        context: {
          id: contextIdVal,
          title: resolvedEngName,
          type: 'Project',
          href: contextHref,
        },
        parent: {
          id: procIdVal,
          title: procTitle,
          type: 'Procedure',
          href: parentHref,
        },
        recommendationTitle: stripHtmlToText(iss.recommendationTitle || '').trim(),
        text1: wrapHtmlForTeamMate(descriptionRaw),
        text2: wrapHtmlForTeamMate(iss.summaryFinding || ''),
        text3: wrapHtmlForTeamMate(iss.impact || ''),
        text4: wrapHtmlForTeamMate(iss.rootCause || ''),
        text5: null,
        text6: null,
        text7: null,
        text8: null,
        text9: null,
        text10: null,
        code: refCode,
        numericValue1: null,
        numericValue2: null,
        numericValue3: null,
        numericValue4: null,
        numericValue5: null,
        numericValue6: null,
        numericValue7: null,
        yesNo1: null,
        yesNo2: null,
        yesNo3: null,
        yesNo4: null,
        yesNo5: null,
        yesNo6: null,
        yesNo7: null,
        dueDate: null,
        reviewDueDate: null,
        actualCreatedDate: toDateOnly(iss.createdAt) || todayDateStr,
        actualClosedDate: todayDateStr,
        released: false,
      },
      CategoryMap: buildTeamMateCategoryMap(iss),
      Comments: buildTeamMateComments(iss),
      Email: Array.from(emailSet),
    };
  });

  return {
    engagementId: String(resolvedEngCode),
    issues: mappedIssues,
  };
}

function assertPushFlowSucceeded(res: any): string {
  if (!res) {
    throw new Error('PushToTeammate flow did not return a response.');
  }
  if (res.success === false) {
    const errMsg =
      res?.error?.message ||
      res?.error?.description ||
      (typeof res?.error === 'string' ? res.error : '') ||
      'PushToTeammate flow execution failed.';
    throw new Error(errMsg);
  }

  const rawResp = res?.data?.response ?? res?.response ?? '';
  const respText = typeof rawResp === 'string' ? rawResp.trim() : JSON.stringify(rawResp || '');
  if (!respText) return '';

  try {
    const parsed = JSON.parse(respText);
    if (parsed && typeof parsed === 'object') {
      const statusStr = String(parsed.status || parsed.Status || '').trim().toLowerCase();
      if (
        parsed.success === false ||
        parsed.Success === false ||
        statusStr === 'failed' ||
        statusStr === 'error'
      ) {
        const msg =
          parsed.message ||
          parsed.Message ||
          parsed.error?.message ||
          parsed.error ||
          'TeamMate synchronization returned an error.';
        throw new Error(String(msg));
      }
    }
  } catch (e: any) {
    if (e instanceof SyntaxError) {
      if (/\b(failed|error)\b/i.test(respText) && !/\bsuccess\b/i.test(respText)) {
        throw new Error(respText);
      }
      return respText;
    }
    throw e;
  }

  return respText;
}

export async function invokePushToTeammateFlow(params: {
  engagementId: string;
  engagementName?: string;
  engagementCode?: string;
  issues?: Issue[];
}): Promise<{ payload: PushToTeammateRequestPayload; responseText: string }> {
  const payload = await buildPushToTeammatePayload(params);
  if (payload.issues.length === 0) {
    return { payload, responseText: 'ZERO_ISSUES_SKIPPED' };
  }

  const serializedRequest = JSON.stringify(payload);
  const flowRes = await withTimeout<any>(
    PushToTeammateService.Run({ text: serializedRequest }),
    120000,
    'PushToTeammateService.Run'
  );
  const responseText = assertPushFlowSucceeded(flowRes);

  return { payload, responseText };
}
