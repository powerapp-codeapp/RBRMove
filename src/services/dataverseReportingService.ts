// ==============================================================================
// Dataverse Reporting Service
// Johnson & Johnson Internal Audit Reporting (IAR)
// Connects live Dataverse tables to the Audit Queue & Reporting Modules
// ==============================================================================

import { Iar_assessmentsService } from '../generated/services/Iar_assessmentsService';
import { Iar_engagementsesService } from '../generated/services/Iar_engagementsesService';
import { Iar_securityassignmentsesService } from '../generated/services/Iar_securityassignmentsesService';
import { Iar_tmrolesesService } from '../generated/services/Iar_tmrolesesService';
import { SystemusersService } from '../generated/services/SystemusersService';
import { Iar_issuesesService } from '../generated/services/Iar_issuesesService';
import { Iar_issueownersesService } from '../generated/services/Iar_issueownersesService';
import { Iar_issuebusinessownersesService } from '../generated/services/Iar_issuebusinessownersesService';
import { Iar_aiissuegeneratedlogsesService } from '../generated/services/Iar_aiissuegeneratedlogsesService';
import { Iar_proceduresesService } from '../generated/services/Iar_proceduresesService';
import { Iar_taxonomiesesService } from '../generated/services/Iar_taxonomiesesService';
import { Iar_issuelogsesService } from '../generated/services/Iar_issuelogsesService';
import { Iar_issuecommentsesService } from '../generated/services/Iar_issuecommentsesService';
import { Iar_executivereportsesService } from '../generated/services/Iar_executivereportsesService';
import { AITextFormattingService } from '../generated/services/AITextFormattingService';
import { AIIssueEvaluationService } from '../generated/services/AIIssueEvaluationService';
import { GettingPolicyDocumentService } from '../generated/services/GettingPolicyDocumentService';
import { convertDocxBlobToHtml, convertDocBlobToHtml, sniffExtensionFromBytes } from '../utils/docxPreviewUtils';
import type { QualityGuidelinesPayload } from '../modules/reporting/data/mockGuidelinesData';
import { Iar_aiformattedlogsesService } from '../generated/services/Iar_aiformattedlogsesService';
import { Iar_aiformattingcontextsesService } from '../generated/services/Iar_aiformattingcontextsesService';
import { NotificationService } from './notificationService';
import { mockDataverseProvider } from './mock/mockDataverseProvider';
import { getStandaloneOfflineJobs } from './mock/offlineFallbackData';
import { loadTaxonomiesFromDataverse, resolveTaxonomyGuid } from './taxonomyService';

import {
  getEngagementWorkflowState,
  getRoleAbbreviation,
  getRoleDetails
} from '../modules/reporting/utils/reportingWorkflowEngine';
import { isIssueExcluded, sortAndSequenceIssues } from '../modules/reporting/utils/issueOrdering';
import { stripHtmlToText } from '../utils/richTextUtils';
import { Iar_tmrolesesiar_rolename } from '../generated/models/Iar_tmrolesesModel';
import type { Issue, IssueComment, IssueLock, AuditTrailLog, IssueStatus } from '../types/dataverse.types';

export interface DataverseReportingPayload {
  jobs: any[];
  assessments: any[];
  isLiveConnected: boolean;
  diagnostics?: Record<string, { status: string; count?: number; error?: string }>;
  error?: any;
}

let _cachedReportingPayload: DataverseReportingPayload | null = null;
let _reportingFetchGeneration = 0;
let _inFlightReportingFetch: { generation: number; promise: Promise<DataverseReportingPayload> } | null = null;
const _reportingListeners = new Set<(payload: DataverseReportingPayload) => void>();

export function invalidateReportingFetchCache(): void {
  _reportingFetchGeneration += 1;
  _inFlightReportingFetch = null;
}

function notifyReportingPayload(payload: DataverseReportingPayload): DataverseReportingPayload {
  _cachedReportingPayload = payload;
  _reportingListeners.forEach((fn) => {
    try { fn(payload); } catch (e) { console.error(e); }
  });
  return payload;
}

export function subscribeToReportingData(listener: (payload: DataverseReportingPayload) => void) {
  _reportingListeners.add(listener);
  if (_cachedReportingPayload) {
    listener(_cachedReportingPayload);
  }
  return () => { _reportingListeners.delete(listener); };
}

export function getCachedReportingPayload(): DataverseReportingPayload | null {
  return _cachedReportingPayload;
}

function formatDateTimeSafe(val: any): string {
  if (!val) return '';
  if (typeof val === 'string') return val.replace('T', ' ').slice(0, 19);
  if (val instanceof Date) return val.toISOString().replace('T', ' ').slice(0, 19);
  return String(val);
}

function computeAgingFromTimestamp(rawDate?: any): string {
  if (!rawDate) return '';
  const ts = new Date(rawDate).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMs = Math.max(0, Date.now() - ts);
  const totalHours = diffMs / (1000 * 60 * 60);
  const days = Math.floor(totalHours / 24);
  const hours = (totalHours % 24).toFixed(2);
  return `${days} ${days === 1 ? 'day' : 'days'} ${hours} Hours`;
}

export function extractDataverseArray(res: any): any[] {
  if (!res) return [];
  let target = res;
  if (typeof res === 'object' && 'status' in res) {
    if (res.status !== 'fulfilled') return [];
    target = res.value;
  }
  if (!target) return [];
  if (Array.isArray(target)) return target;
  if (Array.isArray(target.data)) return target.data;
  if (Array.isArray(target.value)) return target.value;
  if (target.data && Array.isArray(target.data.value)) return target.data.value;
  if (target.data && Array.isArray(target.data.data)) return target.data.data;
  return [];
}

export const isGuid = (val?: string | null): boolean => {
  if (!val || typeof val !== 'string') return false;
  const clean = val.replace(/[{}]/g, '').trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
};

export const extractCleanGuid = (val?: any): string => {
  if (!val) return '';
  if (typeof val === 'string') {
    const clean = val.replace(/[{}]/g, '').trim().toLowerCase();
    const match = clean.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    return match ? match[0].toLowerCase() : (isGuid(clean) ? clean : '');
  }
  if (typeof val === 'object') {
    return extractCleanGuid(
      val.id ||
      val.iar_issuesid ||
      val.iar_engagementsid ||
      val.systemuserid ||
      val.iar_issuecommentsid ||
      val._iar_issueid_value ||
      val._iar_engagementid_value
    );
  }
  return '';
};

/**
 * Timeout wrapper for Power Apps SDK calls.
 * If the host iframe bridge does not respond (e.g. running outside Power Apps host),
 * rejects cleanly after timeout instead of hanging indefinitely.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number = 30000, opName: string = 'Service'): Promise<T> {
  const isStandalone = typeof window !== 'undefined' && window.parent === window;
  const effectiveMs = isStandalone ? Math.min(ms, 2500) : ms;
  let timer: any;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${opName} did not respond within ${effectiveMs}ms (host bridge unavailable).`));
    }, effectiveMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

export interface DataversePageQueryOptions {
  maxPageSize?: number;
  filter?: string;
  orderBy?: string[];
  select?: string[];
  skipToken?: string;
}

/**
 * Retrieves every page from a Dataverse `getAll` service call by following `skipToken`
 * with `maxPageSize: 5000` (overcoming the Power Apps SDK default 500-row page cap).
 */
export async function fetchAllDataversePages<T = any>(
  fetchPage: (opts: DataversePageQueryOptions) => Promise<any>,
  options: { maxPageSize?: number; filter?: string; orderBy?: string[]; select?: string[]; opName?: string } = {}
): Promise<{ success: boolean; data: T[]; error?: any }> {
  const maxPageSize = options.maxPageSize ?? 5000;
  const opName = options.opName || 'Dataverse.getAll';
  const allRows: T[] = [];
  let skipToken: string | undefined = undefined;
  let lastResult: any = null;
  const maxPages = 50;

  for (let page = 0; page < maxPages; page++) {
    const queryOpts: DataversePageQueryOptions = { maxPageSize };
    if (options.filter) queryOpts.filter = options.filter;
    if (options.orderBy) queryOpts.orderBy = options.orderBy;
    if (options.select) queryOpts.select = options.select;
    if (skipToken) queryOpts.skipToken = skipToken;

    const res: any = await withTimeout(
      fetchPage(queryOpts),
      30000,
      `${opName}[page=${page + 1}]`
    );
    lastResult = res;

    if (res && res.success === false) {
      return { success: false, data: allRows, error: res.error };
    }

    const pageRows = extractDataverseArray(res) as T[];
    if (pageRows.length > 0) {
      allRows.push(...pageRows);
    }

    const nextToken =
      typeof res?.skipToken === 'string' && res.skipToken.trim()
        ? res.skipToken.trim()
        : '';

    if (!nextToken || nextToken === skipToken || pageRows.length === 0) {
      break;
    }
    skipToken = nextToken;
  }

  return {
    success: lastResult?.success !== false,
    data: allRows,
    error: lastResult?.error,
  };
}

export interface EngagementProcedureOption {
  id: string;
  code: string;
  name: string;
  iar_name: string;
  iar_procedurecode: string;
  iar_procedurename: string;
  state: string;
  function?: string;
}

const normalizeProcedureLookupId = (val: any): string => {
  if (!val) return '';
  if (typeof val === 'object') {
    val =
      val.id ||
      val.iar_engagementsid ||
      val.iar_engagementid ||
      val.iar_proceduresid ||
      val._iar_engagementid_value ||
      val.name ||
      val.iar_name ||
      '';
  }
  const cleanGuid = extractCleanGuid(val);
  if (cleanGuid) return cleanGuid;
  let s = String(val || '').trim().toLowerCase();
  const odataMatch = s.match(/\((['"]?)([^)'"]+)\1\)/);
  if (odataMatch) s = odataMatch[2];
  return s.replace(/[{}]/g, '').trim().toLowerCase();
};

export function mapAndFilterEngagementProcedures(
  rawProcedures: any[],
  engId?: string,
  engCode?: string,
  engName?: string
): EngagementProcedureOption[] {
  const normEngGuid = normalizeProcedureLookupId(engId);
  const normEngCode = String(engCode || '').trim().toLowerCase();
  const normEngName = String(engName || '').trim().toLowerCase();

  const seenKeys = new Set<string>();
  const mapped: EngagementProcedureOption[] = [];

  (rawProcedures || []).forEach((tp: any) => {
    const isInactive =
      tp.statecode !== undefined &&
      tp.statecode !== null &&
      Number(tp.statecode) !== 0 &&
      String(tp.statecode).toLowerCase() !== 'active';
    if (isInactive) return;

    if (normEngGuid || normEngCode || normEngName) {
      const tpEngFk = normalizeProcedureLookupId(
        tp._iar_engagementid_value ||
        tp._iar_EngagementID_value ||
        tp.iar_engagementid ||
        tp['iar_EngagementID@odata.bind'] ||
        tp['iar_engagementid@odata.bind']
      );
      const tpEngName = String(
        tp.iar_engagementidname ||
        tp.iar_EngagementIDName ||
        tp['_iar_engagementid_value@OData.Community.Display.V1.FormattedValue'] ||
        ''
      )
        .trim()
        .toLowerCase();

      const bindStr = String(tp['iar_EngagementID@odata.bind'] || tp['iar_engagementid@odata.bind'] || '')
        .trim()
        .toLowerCase();

      const matchedByGuid = Boolean(normEngGuid && tpEngFk && normEngGuid === tpEngFk);
      const matchedByBind = Boolean(normEngGuid && bindStr && bindStr.includes(normEngGuid));
      const matchedByName = Boolean(
        tpEngName &&
        ((normEngCode && tpEngName === normEngCode) ||
          (normEngName && tpEngName === normEngName))
      );

      if (!matchedByGuid && !matchedByBind && !matchedByName) return;
    }

    const procGuid =
      extractCleanGuid(tp.iar_proceduresid || tp.id) ||
      String(tp.iar_proceduresid || tp.id || '').trim();
    const code = String(tp.iar_procedurecode || tp.iar_name || '').trim();
    const name = String(tp.iar_procedurename || tp.iar_name || tp.iar_procedurecode || 'Audit Procedure').trim();

    const dedupeKey = (procGuid || `${code}_${name}`).toLowerCase();
    if (dedupeKey && seenKeys.has(dedupeKey)) return;
    if (dedupeKey) seenKeys.add(dedupeKey);

    mapped.push({
      id: procGuid,
      code,
      name,
      iar_name: String(tp.iar_name || '').trim(),
      iar_procedurecode: String(tp.iar_procedurecode || '').trim(),
      iar_procedurename: String(tp.iar_procedurename || '').trim(),
      state: tp.iar_procedurestate || 'Active',
    });
  });

  return mapped.sort((a, b) => {
    const labelA = a.code || a.name;
    const labelB = b.code || b.name;
    return labelA.localeCompare(labelB, undefined, { numeric: true, sensitivity: 'base' });
  });
}

/**
 * Fetches all active test procedures (`iar_procedureses`) scoped to an engagement directly from Dataverse,
 * using server-side OData `$filter` + full `skipToken` pagination (`maxPageSize: 5000`).
 * Returns `null` if Dataverse host is unavailable/offline so callers can fall back gracefully.
 */
const _cachedEngagementProceduresMap = new Map<string, EngagementProcedureOption[]>();

function cacheProceduresForEngagement(
  procs: EngagementProcedureOption[],
  engagementId?: string
): void {
  const cleanGuid = extractCleanGuid(engagementId).toLowerCase();
  const rawKey = String(engagementId || '').trim().toLowerCase();
  if (cleanGuid) _cachedEngagementProceduresMap.set(cleanGuid, procs);
  if (rawKey && rawKey !== cleanGuid) _cachedEngagementProceduresMap.set(rawKey, procs);
}

function matchProcedureInList(
  procs: EngagementProcedureOption[] | undefined,
  issueLike: { testProcedureId?: string; testProcedureCode?: string; testProcedureTitle?: string }
): EngagementProcedureOption | undefined {
  if (!Array.isArray(procs) || procs.length === 0) return undefined;
  const targetGuid = extractCleanGuid(issueLike.testProcedureId).toLowerCase();
  if (targetGuid && isGuid(targetGuid)) {
    const byId = procs.find((tp) => extractCleanGuid(tp.id).toLowerCase() === targetGuid);
    if (byId) return byId;
  }

  const rawCode = String(issueLike.testProcedureCode || '').trim().toLowerCase();
  const rawTitle = String(issueLike.testProcedureTitle || '').trim().toLowerCase();
  if (!rawCode && !rawTitle) return undefined;

  return procs.find((tp) => {
    const code = String(tp.code || tp.iar_procedurecode || '').trim().toLowerCase();
    const name = String(tp.name || tp.iar_procedurename || '').trim().toLowerCase();
    const combined = code && name ? `${code}: ${name}` : '';
    const tpId = extractCleanGuid(tp.id).toLowerCase();
    return (
      (rawCode &&
        (code === rawCode ||
          name === rawCode ||
          combined === rawCode ||
          tpId === rawCode)) ||
      (rawTitle &&
        (name === rawTitle || code === rawTitle || combined === rawTitle))
    );
  });
}

async function resolveProcedureGuidForIssue(
  issueLike: { testProcedureId?: string; testProcedureCode?: string; testProcedureTitle?: string; engagementId?: string },
  engagementId?: string
): Promise<string> {
  const directGuid = extractCleanGuid(issueLike.testProcedureId);
  if (isGuid(directGuid)) {
    return directGuid;
  }

  const cleanEng = extractCleanGuid(engagementId || issueLike.engagementId || '');
  const normEng = cleanEng.toLowerCase();

  const cachedProcs =
    (normEng ? _cachedEngagementProceduresMap.get(normEng) : undefined) ||
    (_cachedReportingPayload?.jobs?.find(
      (j: any) => extractCleanGuid(j.id).toLowerCase() === normEng
    )?.testProcedures as EngagementProcedureOption[] | undefined);

  const matchedCached = matchProcedureInList(cachedProcs, issueLike);
  if (matchedCached?.id && isGuid(extractCleanGuid(matchedCached.id))) {
    return extractCleanGuid(matchedCached.id);
  }

  // Also search all cached engagement procedure lists in case engagementId wasn't passed
  for (const list of _cachedEngagementProceduresMap.values()) {
    const found = matchProcedureInList(list, issueLike);
    if (found?.id && isGuid(extractCleanGuid(found.id))) {
      return extractCleanGuid(found.id);
    }
  }

  // Lazy-fetch procedures from Dataverse if cache was invalidated or empty
  if ((issueLike.testProcedureCode || issueLike.testProcedureTitle) && isGuid(cleanEng)) {
    const fetched = await fetchProceduresForEngagement(cleanEng);
    const matchedFetched = matchProcedureInList(fetched || undefined, issueLike);
    if (matchedFetched?.id && isGuid(extractCleanGuid(matchedFetched.id))) {
      return extractCleanGuid(matchedFetched.id);
    }
  }

  return '';
}

export async function fetchProceduresForEngagement(
  engagementId: string,
  engagementCode?: string,
  engagementName?: string
): Promise<EngagementProcedureOption[] | null> {
  const cleanEngGuid = extractCleanGuid(engagementId);
  if (!cleanEngGuid && !engagementCode && !engagementName) return [];

  try {
    if (cleanEngGuid) {
      const serverFiltered = await fetchAllDataversePages<any>(
        (opts) => Iar_proceduresesService.getAll(opts),
        {
          filter: `_iar_engagementid_value eq ${cleanEngGuid} and statecode eq 0`,
          maxPageSize: 5000,
          opName: 'Iar_proceduresesService.getAll(byEngagement)',
        }
      );

      if (serverFiltered.success) {
        const mapped = mapAndFilterEngagementProcedures(
          serverFiltered.data,
          cleanEngGuid,
          engagementCode,
          engagementName
        );
        cacheProceduresForEngagement(mapped, cleanEngGuid);
        return mapped;
      }
    }

    const activeFallback = await fetchAllDataversePages<any>(
      (opts) => Iar_proceduresesService.getAll(opts),
      {
        filter: 'statecode eq 0',
        maxPageSize: 5000,
        opName: 'Iar_proceduresesService.getAll(activeFallback)',
      }
    );

    if (activeFallback.success) {
      const mapped = mapAndFilterEngagementProcedures(
        activeFallback.data,
        engagementId,
        engagementCode,
        engagementName
      );
      cacheProceduresForEngagement(mapped, engagementId);
      return mapped;
    }

    const unfilteredFallback = await fetchAllDataversePages<any>(
      (opts) => Iar_proceduresesService.getAll(opts),
      {
        maxPageSize: 5000,
        opName: 'Iar_proceduresesService.getAll(unfilteredFallback)',
      }
    );

    if (unfilteredFallback.success) {
      const mapped = mapAndFilterEngagementProcedures(
        unfilteredFallback.data,
        engagementId,
        engagementCode,
        engagementName
      );
      cacheProceduresForEngagement(mapped, engagementId);
      return mapped;
    }

    return null;
  } catch (err) {
    console.warn('[DataverseReportingService] Failed fetching procedures for engagement:', err);
    return null;
  }
}

const ISSUE_STATUS_MAP: Record<number, string> = {
  822500000: 'Pending Staff',
  822500001: 'Pending TC',
  822500002: 'Pending Manager',
  822500003: 'Manager Completed',
  822500004: 'Ready for Director Submission',
  822500005: 'Pending Director',
  822500006: 'Pending Business Manager',
  822500007: 'Pending VP',
  822500008: 'Completed',
  822500009: 'Excluded',
  822500010: 'In progress Staff',
  822500011: 'In progress TC',
  822500012: 'In Progress Manager',
  822500013: 'Re-evaluation Staff',
  822500014: 'Re-evaluation TC',
  822500015: 'Re-evaluation Manager',
  822500016: 'Re-evaluation Director',
  822500017: 'Re-evaluation VP',
  822500018: 'In progress Director',
  822500019: 'In progress VP',
  822500020: 'Director Completed'
};

const REPORT_STATUS_MAP: Record<number, { status: string; workflowStatus: string }> = {
  822500000: { status: 'Not Started', workflowStatus: 'Not Started' },
  822500001: { status: 'In Progress', workflowStatus: 'Audit Report Inprogress' },
  822500004: { status: 'In Progress', workflowStatus: 'Audit Report Completed' },
  822500002: { status: 'In Progress', workflowStatus: 'Executive Report Inprogress' },
  822500003: { status: 'Completed', workflowStatus: 'Completed' }
};

/**
 * Fetches all operational and master audit records directly from Microsoft Dataverse.
 * When running inside Power Apps host or Local Play, retrieves live Dataverse records.
 * If running standalone unauthenticated, cleanly falls back to seeded definitions.
 */
export function fetchDataverseReportingData(): Promise<DataverseReportingPayload> {
  const currentGen = _reportingFetchGeneration;
  if (_inFlightReportingFetch && _inFlightReportingFetch.generation === currentGen) {
    return _inFlightReportingFetch.promise;
  }

  const runPromise = (async (): Promise<DataverseReportingPayload> => {
    let diagnostics: Record<string, { status: string; count?: number; error?: string }> = {
      engagements: { status: 'connecting' },
      assessments: { status: 'connecting' },
      assignments: { status: 'connecting' },
      tmRoles: { status: 'connecting' },
      users: { status: 'connecting' },
      issues: { status: 'connecting' },
      procedures: { status: 'connecting' },
      taxonomies: { status: 'connecting' }
    };

  try {
    const [
      assessmentsRes,
      engagementsRes,
      assignmentsRes,
      tmRolesRes,
      usersRes,
      issuesRes,
      taxonomiesRes,
      issueOwnersRes,
      issueBizOwnersRes,
      execReportsRes
    ] = await Promise.allSettled([
      fetchAllDataversePages((opts) => Iar_assessmentsService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_assessmentsService.getAll' }),
      fetchAllDataversePages((opts) => Iar_engagementsesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_engagementsesService.getAll' }),
      fetchAllDataversePages((opts) => Iar_securityassignmentsesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_securityassignmentsesService.getAll' }),
      fetchAllDataversePages((opts) => Iar_tmrolesesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_tmrolesesService.getAll' }),
      fetchAllDataversePages((opts) => SystemusersService.getAll(opts), {
        maxPageSize: 5000,
        select: ['systemuserid', 'fullname', 'firstname', 'lastname', 'internalemailaddress', 'domainname'],
        opName: 'SystemusersService.getAll'
      }),
      fetchAllDataversePages((opts) => Iar_issuesesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_issuesesService.getAll' }),
      fetchAllDataversePages((opts) => Iar_taxonomiesesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_taxonomiesesService.getAll' }),
      fetchAllDataversePages((opts) => Iar_issueownersesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_issueownersesService.getAll' }),
      fetchAllDataversePages((opts) => Iar_issuebusinessownersesService.getAll(opts), { maxPageSize: 5000, opName: 'Iar_issuebusinessownersesService.getAll' }),
      fetchAllDataversePages((opts) => Iar_executivereportsesService.getAll(opts), {
        filter: 'statecode eq 0',
        maxPageSize: 5000,
        opName: 'Iar_executivereportsesService.getAll(queue)'
      })
    ]);

    // Build structured diagnostics safely
    const parseReason = (r: PromiseSettledResult<any>) => {
      try {
        if (r.status === 'fulfilled') {
          const val = r.value;
          if (val?.success === false) {
            const errText = val?.error?.message || (typeof val?.error === 'string' ? val.error : 'Dataverse operation returned false');
            return { status: 'failed', error: errText };
          }
          const arr = extractDataverseArray(r);
          return { status: 'fulfilled', count: arr.length };
        }
        return { status: 'rejected', error: r.reason?.message || String(r.reason) };
      } catch (e: any) {
        return { status: 'error', error: e?.message || 'Error parsing result' };
      }
    };

    diagnostics = {
      engagements: parseReason(engagementsRes),
      assessments: parseReason(assessmentsRes),
      assignments: parseReason(assignmentsRes),
      tmRoles: parseReason(tmRolesRes),
      users: parseReason(usersRes),
      issues: parseReason(issuesRes),
      procedures: { status: 'on-demand', count: 0 },
      taxonomies: parseReason(taxonomiesRes)
    };

    // Diagnostic logging for developers and debugging
    console.groupCollapsed('[DataverseReportingService] Sync Diagnostics');
    console.table(diagnostics);
    console.groupEnd();

    // Check if Dataverse responded successfully
    const liveEngagements = extractDataverseArray(engagementsRes);
    const liveAssessments = extractDataverseArray(assessmentsRes);
    const liveAssignments = extractDataverseArray(assignmentsRes);
    const liveTmRoles = extractDataverseArray(tmRolesRes);
    const liveUsers = extractDataverseArray(usersRes);
    const liveIssues = extractDataverseArray(issuesRes);
    const liveTaxonomies = extractDataverseArray(taxonomiesRes);
    const liveIssueOwners = extractDataverseArray(issueOwnersRes);
    const liveIssueBizOwners = extractDataverseArray(issueBizOwnersRes);
    const liveExecReports = extractDataverseArray(execReportsRes);

    // We are connected to live Dataverse if the host resolved any entity successfully
    const isLiveConnected = [
      engagementsRes,
      assessmentsRes,
      assignmentsRes,
      tmRolesRes,
      usersRes,
      issuesRes
    ].some((r) => r.status === 'fulfilled' && r.value?.success !== false);

    if (isLiveConnected) {
      loadTaxonomiesFromDataverse().catch(() => {});
    }

    if (!isLiveConnected) {
      console.info(
        '[DataverseReportingService] Dataverse services rejected or unauthenticated (running in standalone offline mode). Providing standalone offline fallback jobs.'
      );
      return notifyReportingPayload({
        jobs: getStandaloneOfflineJobs(),
        assessments: [
          { id: 'ASM-2026', year: 2026, name: '2026 Internal Audit Plan', status: 'Open' },
          { id: 'ASM-2025', year: 2025, name: '2025 Internal Audit Plan', status: 'Finalized' }
        ],
        isLiveConnected: false,
        diagnostics,
        error: engagementsRes.status === 'rejected' ? (engagementsRes as any).reason : engagementsRes.value?.error
      });
    }

    if (liveEngagements.length === 0) {
      console.info(
        '[DataverseReportingService] Successfully connected to Microsoft Dataverse! Table iar_engagementses currently contains 0 records.'
      );
      return notifyReportingPayload({
        jobs: [],
        assessments: liveAssessments,
        isLiveConnected: true,
        diagnostics
      });
    }


    // Helper to get property value ignoring casing and punctuation (memoized per object)
    const propKeyCache = new WeakMap<object, Map<string, string>>();
    const getProp = (obj: any, ...propNames: string[]): any => {
      if (!obj || typeof obj !== 'object') return undefined;
      for (const p of propNames) {
        if (obj[p] !== undefined && obj[p] !== null) return obj[p];
      }
      let lowerMap = propKeyCache.get(obj);
      if (!lowerMap) {
        lowerMap = new Map<string, string>();
        for (const k of Object.keys(obj)) {
          lowerMap.set(k.toLowerCase().replace(/[^a-z0-9]/g, ''), k);
        }
        propKeyCache.set(obj, lowerMap);
      }
      for (const p of propNames) {
        const cleanP = p.toLowerCase().replace(/[^a-z0-9]/g, '');
        const actualKey = lowerMap.get(cleanP);
        if (actualKey && obj[actualKey] !== undefined && obj[actualKey] !== null) {
          return obj[actualKey];
        }
      }
      return undefined;
    };

    // Helper to normalize GUIDs and unwrap OData references (e.g. /iar_assessments(113) or {guid})
    const normalizeId = (val: any): string => {
      if (!val) return '';
      let s = '';
      if (typeof val === 'object') {
        s = val.id || val.iar_engagementsid || val.iar_engagementid || val.iar_assessmentid || val.iar_assessmentsid || val.name || val.iar_name || '';
      } else {
        s = String(val);
      }
      if (!s) return '';
      const parenMatch = s.match(/\((['"]?)([^)'"]+)\1\)/);
      if (parenMatch) {
        s = parenMatch[2];
      }
      return s.toLowerCase().replace(/[{}]/g, '').trim();
    };

    // Helper to extract assessment year from assessment record
    const getAssessmentYear = (asm: any): string => {
      if (!asm) return '';

      // 1. Direct value match for 4-digit years 2020-2035 on ANY property
      for (const [, v] of Object.entries(asm)) {
        if (v === 2024 || v === '2024') return '2024';
        if (v === 2025 || v === '2025') return '2025';
        if (v === 2026 || v === '2026') return '2026';
        if (v === 2027 || v === '2027') return '2027';
        if (v === 2023 || v === '2023') return '2023';
      }

      // 2. Check any key containing 'year' (case-insensitive)
      for (const [k, v] of Object.entries(asm)) {
        if (k.toLowerCase().includes('year') && v !== undefined && v !== null) {
          const s = String(v).trim();
          const m = s.match(/20\d{2}/);
          if (m) return m[0];
          if (s.length === 4 && !isNaN(Number(s))) return s;
        }
      }

      // 3. Check title or name for 4-digit year (e.g. "2024 Internal Audit Assessment")
      const title = getProp(asm, 'iar_assessmenttitle', 'assessmenttitle', 'title');
      if (title) {
        const m = String(title).match(/\b(202[0-9]|203[0-5])\b/);
        if (m) return m[0];
      }

      // 4. Check start date
      const startDate = getProp(asm, 'iar_startdate', 'startdate');
      if (startDate) {
        const d = new Date(startDate);
        if (!isNaN(d.getTime())) {
          const y = d.getFullYear().toString();
          if (y.startsWith('20')) return y;
        }
      }

      // 5. Check end date
      const endDate = getProp(asm, 'iar_enddate', 'enddate');
      if (endDate) {
        const d = new Date(endDate);
        if (!isNaN(d.getTime())) {
          const y = d.getFullYear().toString();
          if (y.startsWith('20')) return y;
        }
      }

      // 6. Check iar_name for a 4-digit year
      const nameStr = String(getProp(asm, 'iar_name', 'name') || '').trim();
      const nameYearMatch = nameStr.match(/\b(202[0-9]|203[0-5])\b/);
      if (nameYearMatch) return nameYearMatch[0];

      return '';
    };

    // Helper lookup dictionaries for assessments
    const assessmentMap = new Map<string, any>();
    const assessmentByYear = new Map<string, any>();
    const asmDetailsForDiag: string[] = [];

    liveAssessments.forEach((asm: any) => {
      const year = getAssessmentYear(asm);
      asm._resolvedYear = year;

      // Index every possible ID and name attribute on the assessment record
      for (const [, v] of Object.entries(asm)) {
        if (v !== undefined && v !== null && typeof v !== 'object') {
          const s = String(v).trim();
          if (s) {
            assessmentMap.set(s, asm);
            assessmentMap.set(s.toLowerCase(), asm);
            const norm = normalizeId(s);
            if (norm) assessmentMap.set(norm, asm);
          }
        }
      }

      const rawId = getProp(asm, 'iar_assessmentid', 'iar_assessmentsid', 'assessmentid', 'id');
      const rawName = getProp(asm, 'iar_name', 'name');
      const rawTitle = getProp(asm, 'iar_assessmenttitle', 'assessmenttitle', 'title');

      if (rawId) {
        assessmentMap.set(normalizeId(rawId), asm);
        assessmentMap.set(String(rawId).trim(), asm);
        assessmentMap.set(String(rawId).trim().toLowerCase(), asm);
      }
      if (rawName) {
        assessmentMap.set(String(rawName).trim(), asm);
        assessmentMap.set(String(rawName).trim().toLowerCase(), asm);
      }
      if (rawTitle) {
        assessmentMap.set(String(rawTitle).trim(), asm);
        assessmentMap.set(String(rawTitle).trim().toLowerCase(), asm);
      }
      if (year) {
        assessmentByYear.set(year, asm);
      }

      asmDetailsForDiag.push(`ID:${rawId || 'N/A'} Name:${rawName || 'N/A'} Title:${rawTitle || 'N/A'} -> Year:${year || 'N/A'}`);
    });

    const userByEmail = new Map<string, any>();
    const userById = new Map<string, any>();
    liveUsers.forEach((u: any) => {
      if (u.internalemailaddress) userByEmail.set(u.internalemailaddress.toLowerCase().trim(), u);
      if (u.domainname) userByEmail.set(u.domainname.toLowerCase().trim(), u);
      if (u.fullname) userByEmail.set(u.fullname.toLowerCase().trim(), u);
      if (u.systemuserid) {
        userById.set(u.systemuserid, u);
        userById.set(normalizeId(u.systemuserid), u);
      }
    });

    const tmRoleByTmId = new Map<string, any>();
    liveTmRoles.forEach((r: any) => {
      if (r.iar_tmid !== undefined && r.iar_tmid !== null) {
        tmRoleByTmId.set(String(r.iar_tmid), r);
        tmRoleByTmId.set(r.iar_tmid, r);
      }
      if (r.iar_logickey) {
        tmRoleByTmId.set(String(r.iar_logickey).toUpperCase(), r);
      }
      if (r.iar_name) {
        tmRoleByTmId.set(String(r.iar_name).toLowerCase(), r);
      }
    });

    // Index Executive Summary reports by engagement GUID (1:1 active executive report per engagement)
    const execReportByEngGuid = new Map<string, any>();
    liveExecReports.forEach((er: any) => {
      if (er.statecode !== undefined && Number(er.statecode) !== 0) return;
      const eGuid = normalizeId(er._iar_engagementid_value || er.iar_engagementid);
      if (!eGuid) return;
      const prev = execReportByEngGuid.get(eGuid);
      if (!prev || new Date(er.createdon || 0).getTime() >= new Date(prev.createdon || 0).getTime()) {
        execReportByEngGuid.set(eGuid, er);
      }
    });

    // Build Taxonomy lookup maps from iar_taxonomieses (iar_taxonomiesid / iar_taxonomyid -> iar_taxonomyvalue)
    const taxonomyById = new Map<string, any>();
    liveTaxonomies.forEach((tax: any) => {
      const taxGuid = normalizeId(tax.iar_taxonomiesid || tax.id);
      if (taxGuid) taxonomyById.set(taxGuid, tax);
      if (tax.iar_taxonomyid) {
        taxonomyById.set(String(tax.iar_taxonomyid).toLowerCase().trim(), tax);
      }
      if (tax.iar_taxonomyvalue) {
        taxonomyById.set(String(tax.iar_taxonomyvalue).toLowerCase().trim(), tax);
      }
    });

    const resolveTaxonomyValue = (rawLookupVal: any, formattedOrNameVal?: any): string => {
      if (rawLookupVal) {
        if (typeof rawLookupVal === 'object') {
          const objVal = rawLookupVal.iar_taxonomyvalue || rawLookupVal.iar_taxonomyid || rawLookupVal.name;
          if (objVal) return String(objVal).trim();
        }
        const normKey = normalizeId(rawLookupVal);
        if (normKey && taxonomyById.has(normKey)) {
          const matched = taxonomyById.get(normKey);
          return String(matched.iar_taxonomyvalue || matched.iar_taxonomyid || '').trim();
        }
      }
      if (formattedOrNameVal) {
        const cleanName = String(formattedOrNameVal).trim();
        const lowerName = cleanName.toLowerCase();
        if (taxonomyById.has(lowerName)) {
          const matched = taxonomyById.get(lowerName);
          return String(matched.iar_taxonomyvalue || cleanName).trim();
        }
        if (cleanName && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanName)) {
          return cleanName;
        }
      }
      if (typeof rawLookupVal === 'string') {
        const cleanRaw = rawLookupVal.trim();
        if (cleanRaw && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanRaw)) {
          return cleanRaw;
        }
      }
      return '';
    };

    // Helper to comprehensively match security assignment records to an engagement
    const matchAssignmentToEngagement = (asg: any, eng: any): boolean => {
      if (!asg || !eng) return false;

      // 1. Gather all possible IDs/identifiers of the engagement
      const engGuid = normalizeId(getProp(eng, 'iar_engagementsid', 'id'));
      const engTmId = String(getProp(eng, 'iar_name', 'name') || '').trim().toLowerCase();
      const engCode = String(getProp(eng, 'iar_engagementcode', 'engagementcode') || '').trim().toLowerCase();
      const engTitle = String(getProp(eng, 'iar_engagementname', 'engagementname') || '').trim().toLowerCase();

      // 2. Gather all possible foreign keys/identifiers on the assignment record
      // (a) Lookup GUIDs
      const asgFkGuid = normalizeId(
        getProp(
          asg,
          '_iar_engagementid_value',
          '_iar_EngagementID_value',
          'iar_engagementid',
          'iar_EngagementID',
          'engagementid'
        )
      );

      if (engGuid && asgFkGuid && engGuid === asgFkGuid) return true;
      const isValidAsgFkGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(asgFkGuid);
      if (isValidAsgFkGuid && engGuid && asgFkGuid !== engGuid) return false;

      // (b) Check if asg.iar_engagementid is an object
      const asgLookupObj = getProp(asg, 'iar_engagementid', 'iar_EngagementID', 'engagementid');
      if (asgLookupObj && typeof asgLookupObj === 'object') {
        const objGuid = normalizeId(asgLookupObj.id || asgLookupObj.iar_engagementsid || asgLookupObj._iar_engagementid_value);
        if (engGuid && objGuid && engGuid === objGuid) return true;

        const objName = String(asgLookupObj.name || asgLookupObj.iar_name || asgLookupObj.iar_engagementname || '').trim().toLowerCase();
        if (objName) {
          if (engTmId && objName === engTmId) return true;
          if (engCode && objName === engCode) return true;
          if (engTitle && (objName === engTitle || engTitle.includes(objName))) return true;
        }
      }

      // (c) Companion Name / Formatted Value attributes
      const asgLookupName = String(
        getProp(
          asg,
          'iar_engagementidname',
          'iar_EngagementIDName',
          '_iar_engagementid_value@OData.Community.Display.V1.FormattedValue',
          '_iar_EngagementID_value@OData.Community.Display.V1.FormattedValue'
        ) || ''
      ).trim().toLowerCase();

      if (asgLookupName) {
        if (engTmId && asgLookupName === engTmId) return true;
        if (engCode && asgLookupName === engCode) return true;
        if (engTitle && (asgLookupName === engTitle || engTitle.includes(asgLookupName) || asgLookupName.includes(engTitle))) return true;
        if (engGuid && normalizeId(asgLookupName) === engGuid) return true;
      }

      // (d) Direct string check on asgFkGuid against TeamMate ID or Code
      if (asgFkGuid) {
        if (engTmId && asgFkGuid === engTmId) return true;
        if (engCode && asgFkGuid === engCode) return true;
      }

      // (e) Check OData bind string
      const odataBind = String(
        getProp(asg, 'iar_EngagementID@odata.bind', 'iar_engagementid@odata.bind') || ''
      ).trim().toLowerCase();
      if (odataBind) {
        if (engGuid && odataBind.includes(engGuid)) return true;
        if (engTmId && odataBind.includes(engTmId)) return true;
        if (engCode && odataBind.includes(engCode)) return true;
      }

      // (f) Deep scan: any property key containing 'engagement' or 'eng'
      for (const [k, v] of Object.entries(asg)) {
        if (v !== undefined && v !== null && (k.toLowerCase().includes('engagement') || k.toLowerCase().includes('eng'))) {
          if (typeof v === 'string' || typeof v === 'number') {
            const strVal = String(v).trim().toLowerCase();
            const normVal = normalizeId(strVal);
            if (engGuid && normVal === engGuid) return true;
            if (engTmId && strVal === engTmId) return true;
            if (engCode && strVal === engCode) return true;
            if (engTitle && (strVal === engTitle || engTitle.includes(strVal) || strVal.includes(engTitle))) return true;
          }
        }
      }

      return false;
    };

    // Pre-index engagements, assignments, issues, and issue owners in O(N) once
    // instead of rescanning full arrays on every engagement iteration.
    // Track ambiguous keys (e.g. duplicate engagement names across different codes) so they
    // never silently collapse assignments or issues onto only the first engagement.
    const engGuidByKey = new Map<string, string>();
    const ambiguousEngKeys = new Set<string>();
    const engByGuid = new Map<string, any>();
    const registerEngKey = (key: string, guid: string) => {
      if (!key || ambiguousEngKeys.has(key)) return;
      const existing = engGuidByKey.get(key);
      if (existing && existing !== guid) {
        engGuidByKey.delete(key);
        ambiguousEngKeys.add(key);
      } else if (!existing) {
        engGuidByKey.set(key, guid);
      }
    };

    for (const eng of liveEngagements) {
      const eGuid = normalizeId(getProp(eng, 'iar_engagementsid', 'id') || eng.iar_engagementsid);
      if (!eGuid) continue;
      engByGuid.set(eGuid, eng);
      engGuidByKey.set(eGuid, eGuid);
      const eTmId = String(getProp(eng, 'iar_name', 'name') || '').trim().toLowerCase();
      const eCode = String(getProp(eng, 'iar_engagementcode', 'engagementcode') || '').trim().toLowerCase();
      const eTitle = String(getProp(eng, 'iar_engagementname', 'engagementname') || '').trim().toLowerCase();
      registerEngKey(eTmId, eGuid);
      registerEngKey(eCode, eGuid);
      registerEngKey(eTitle, eGuid);
    }

    const assignmentsByEngGuid = new Map<string, any[]>();
    const unindexedAssignments: any[] = [];
    for (const asg of liveAssignments) {
      const asgFkGuid = normalizeId(
        getProp(
          asg,
          '_iar_engagementid_value',
          '_iar_EngagementID_value',
          'iar_engagementid',
          'iar_EngagementID',
          'engagementid'
        )
      );
      let matchedEngGuid = (asgFkGuid && engByGuid.has(asgFkGuid) ? asgFkGuid : '') || (asgFkGuid ? engGuidByKey.get(asgFkGuid) || '' : '');

      if (!matchedEngGuid) {
        const asgCodeVal = String(
          getProp(asg, 'iar_engagementcode', 'engagementcode', 'iar_tmengagementcode') || ''
        ).trim().toLowerCase();
        if (asgCodeVal) {
          matchedEngGuid = engGuidByKey.get(asgCodeVal) || '';
        }
      }

      if (!matchedEngGuid) {
        const asgLookupName = String(
          getProp(
            asg,
            'iar_engagementidname',
            'iar_EngagementIDName',
            '_iar_engagementid_value@OData.Community.Display.V1.FormattedValue',
            '_iar_EngagementID_value@OData.Community.Display.V1.FormattedValue'
          ) || ''
        ).trim().toLowerCase();
        if (asgLookupName) {
          matchedEngGuid = engGuidByKey.get(normalizeId(asgLookupName)) || engGuidByKey.get(asgLookupName) || '';
        }
      }

      if (!matchedEngGuid) {
        const odataBind = String(getProp(asg, 'iar_EngagementID@odata.bind', 'iar_engagementid@odata.bind') || '').trim();
        if (odataBind) {
          const bindNorm = normalizeId(odataBind);
          matchedEngGuid = engGuidByKey.get(bindNorm) || '';
        }
      }

      if (matchedEngGuid) {
        const bucket = assignmentsByEngGuid.get(matchedEngGuid);
        if (bucket) bucket.push(asg);
        else assignmentsByEngGuid.set(matchedEngGuid, [asg]);
      } else {
        unindexedAssignments.push(asg);
      }
    }

    if (unindexedAssignments.length > 0) {
      for (const eng of liveEngagements) {
        const eGuid = normalizeId(getProp(eng, 'iar_engagementsid', 'id') || eng.iar_engagementsid);
        if (!eGuid) continue;
        for (const asg of unindexedAssignments) {
          if (matchAssignmentToEngagement(asg, eng)) {
            const bucket = assignmentsByEngGuid.get(eGuid);
            if (bucket) bucket.push(asg);
            else assignmentsByEngGuid.set(eGuid, [asg]);
          }
        }
      }
    }

    const issuesByEngGuid = new Map<string, any[]>();
    for (const iss of liveIssues) {
      const issEngFk = normalizeId(
        iss._iar_engagementid_value ||
        iss.iar_engagementid ||
        iss['iar_EngagementID@odata.bind'] ||
        iss['iar_engagementid@odata.bind']
      );
      const isValidIssFkGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(issEngFk);
      let targetEngGuid = issEngFk && engByGuid.has(issEngFk) ? issEngFk : '';
      if (!targetEngGuid && !isValidIssFkGuid) {
        const issEngCode = String(
          getProp(iss, 'iar_engagementcode', 'engagementcode') || ''
        ).trim().toLowerCase();
        if (issEngCode) {
          targetEngGuid = engGuidByKey.get(issEngCode) || '';
        }
      }
      if (!targetEngGuid && !isValidIssFkGuid) {
        const issEngName = String(iss.iar_engagementidname || iss.iar_engagementid || '').trim().toLowerCase();
        if (issEngName) {
          targetEngGuid = engGuidByKey.get(issEngName) || '';
        }
      }
      if (targetEngGuid) {
        const bucket = issuesByEngGuid.get(targetEngGuid);
        if (bucket) bucket.push(iss);
        else issuesByEngGuid.set(targetEngGuid, [iss]);
      }
    }

    const ownersByIssueGuid = new Map<string, any[]>();
    for (const io of liveIssueOwners) {
      const ioIssueId = normalizeId(io._iar_issueid_value || io.iar_issueid);
      if (!ioIssueId) continue;
      const bucket = ownersByIssueGuid.get(ioIssueId);
      if (bucket) bucket.push(io);
      else ownersByIssueGuid.set(ioIssueId, [io]);
    }

    const secOwnersByIssueGuid = new Map<string, string[]>();
    const complianceObserverByIssueGuid = new Map<string, string>();
    for (const ibo of liveIssueBizOwners) {
      const iboIssueId = normalizeId(ibo._iar_issueid_value || ibo.iar_issueid);
      const secOwnerGuid = normalizeId(ibo._iar_secondaryowner_value || ibo.iar_secondaryowner);
      if (!iboIssueId || !secOwnerGuid) continue;

      const isObserver =
        ibo.iar_iscomplianceobserver === true ||
        String(ibo.iar_iscomplianceobservername || '').trim().toLowerCase() === 'yes';

      if (isObserver) {
        if (!complianceObserverByIssueGuid.has(iboIssueId)) {
          complianceObserverByIssueGuid.set(iboIssueId, secOwnerGuid);
        }
      } else {
        const bucket = secOwnersByIssueGuid.get(iboIssueId);
        if (bucket) {
          if (!bucket.includes(secOwnerGuid)) bucket.push(secOwnerGuid);
        } else {
          secOwnersByIssueGuid.set(iboIssueId, [secOwnerGuid]);
        }
      }
    }

    // Map each Dataverse engagement row into the unified Code App job model
    const transformedJobs: any[] = [];
    const distribution: Record<string, number> = {};
    const rawFKCounts: Record<string, number> = {};
    const sampleEngFKDiagList: string[] = [];
    const sampleMatchedStaffings: string[] = [];
    let unstaffedEngagementsCount = 0;
    
    for (const eng of liveEngagements) {
      try {
        const engId = getProp(eng, 'iar_engagementsid', 'id') || eng.iar_engagementsid;
        const engCode = getProp(eng, 'iar_engagementcode', 'engagementcode', 'iar_name', 'name') || engId;
        const engName = getProp(eng, 'iar_engagementname', 'engagementname', 'name') || 'Engagement ' + engCode;
        const normEngId = normalizeId(engId);

        // 1. Take the explicit Assessment Lookup column from iar_engagements
        // In Dataverse, the lookup attribute is iar_assessmentid, stored as _iar_assessmentid_value (GUID)
        // Companion display text is iar_assessmentidname (or FormattedValue)
        const fkGuid = String(
          eng._iar_assessmentid_value ||
          (eng as any)._iar_AssessmentID_value ||
          (eng as any)._iar_assessmentsid_value ||
          (typeof eng.iar_assessmentid === 'string' ? eng.iar_assessmentid : ((eng.iar_assessmentid as any)?.id || (eng.iar_assessmentid as any)?.iar_assessmentid || (eng.iar_assessmentid as any)?.iar_assessmentsid)) ||
          (typeof (eng as any).iar_AssessmentID === 'string' ? (eng as any).iar_AssessmentID : ((eng as any).iar_AssessmentID?.id || (eng as any).iar_AssessmentID?.iar_assessmentid)) ||
          ''
        ).trim();

        const fkName = String(
          (eng as any).iar_assessmentidname ||
          (eng as any).iar_AssessmentIDName ||
          (eng as any)['_iar_assessmentid_value@OData.Community.Display.V1.FormattedValue'] ||
          (typeof eng.iar_assessmentid === 'object' ? ((eng.iar_assessmentid as any)?.name || (eng.iar_assessmentid as any)?.iar_name) : '') ||
          (typeof (eng as any).iar_AssessmentID === 'object' ? ((eng as any).iar_AssessmentID?.name || (eng as any).iar_AssessmentID?.iar_name) : '') ||
          ''
        ).trim();

        const odataBind = String((eng as any)['iar_AssessmentID@odata.bind'] || (eng as any)['iar_assessmentid@odata.bind'] || '').trim();
        let odataBindGuid = '';
        if (odataBind) {
          const m = odataBind.match(/\((['"]?)([^)'"]+)\1\)/);
          if (m) odataBindGuid = m[2].trim();
        }

        // Match engagement to parent assessment strictly using the lookup column
        let matchedAsm: any = null;

        // Priority 1: Match by lookup GUID against assessment primary key
        if (fkGuid && fkGuid !== '[object Object]') {
          matchedAsm =
            assessmentMap.get(normalizeId(fkGuid)) ||
            assessmentMap.get(fkGuid) ||
            assessmentMap.get(fkGuid.toLowerCase());
        }

        // Priority 2: Match by OData binding GUID
        if (!matchedAsm && odataBindGuid) {
          matchedAsm =
            assessmentMap.get(normalizeId(odataBindGuid)) ||
            assessmentMap.get(odataBindGuid) ||
            assessmentMap.get(odataBindGuid.toLowerCase());
        }

        // Priority 3: Match by lookup companion name (e.g. TeamMate ID "113", "138", "143" or Assessment Title)
        if (!matchedAsm && fkName && fkName !== '[object Object]') {
          matchedAsm =
            assessmentMap.get(fkName) ||
            assessmentMap.get(fkName.toLowerCase()) ||
            assessmentMap.get(normalizeId(fkName));
        }

        // Priority 4: Scan any other properties mentioning assessment on this engagement
        if (!matchedAsm) {
          for (const [k, v] of Object.entries(eng)) {
            if ((k.toLowerCase().includes('assess') || k.toLowerCase().includes('asm')) && v) {
              const valStr = typeof v === 'object' ? JSON.stringify(v) : String(v);
              const found = assessmentMap.get(normalizeId(valStr)) || assessmentMap.get(valStr) || assessmentMap.get(valStr.toLowerCase());
              if (found) {
                matchedAsm = found;
                break;
              }
            }
          }
        }

        // Priority 5: If still unmatched, fall back to matching liveAssessments by 4-digit year in engagement code
        if (!matchedAsm) {
          const yearInCode = String(engCode || '').match(/^20[2-3][0-9]/)?.[0];
          if (yearInCode && assessmentByYear.has(yearInCode)) {
            matchedAsm = assessmentByYear.get(yearInCode);
          }
        }

        const rawFK = fkGuid || fkName || odataBindGuid || 'UNLINKED';
        rawFKCounts[rawFK] = (rawFKCounts[rawFK] || 0) + 1;

        if (sampleEngFKDiagList.length < 5) {
          sampleEngFKDiagList.push(
            `"${engCode}": fkGuid=${fkGuid.slice(0, 8)}... fkName="${fkName}" -> Matched Year: ${matchedAsm?._resolvedYear || 'UNMATCHED'}`
          );
        }

        const asmYear = matchedAsm?._resolvedYear || '';
        const asmId = getProp(matchedAsm, 'iar_assessmentid', 'iar_assessmentsid', 'assessmentid', 'id') || fkGuid || '';
        const asmName = getProp(matchedAsm, 'iar_assessmenttitle', 'assessmenttitle', 'title') || fkName || '';
        const asmStatus = getProp(matchedAsm, 'iar_assessmentstate', 'iar_assessmentstatename', 'assessmentstate', 'status') || '';

        if (asmYear) {
          distribution[asmYear] = (distribution[asmYear] || 0) + 1;
        }

        // 2. Resolve Security Assignments for this engagement (O(1) bucket lookup)
        const engAssignments = assignmentsByEngGuid.get(normEngId) || [];

        const roster: any[] = [];
        const assignedUsersList: any[] = [];

        engAssignments.forEach((asg: any) => {
          const rawEmail = getProp(asg, 'iar_useremailid', 'iar_UserEmailID', 'useremailid', 'email') || '';
          const email = String(rawEmail).toLowerCase().trim();

          const tmRoleId = String(getProp(asg, 'iar_tmroleid', 'iar_TMRoleID', 'tmroleid', 'roleid') || '').trim();
          const tmRoleName = String(getProp(asg, 'iar_tmrolename', 'iar_TMRoleName', 'tmrolename', 'rolename') || '').trim();
          const tmUserId = String(getProp(asg, 'iar_tmuserid', 'iar_TMUserID', 'tmuserid', 'userid') || '').trim();
          const asgId = String(getProp(asg, 'iar_securityassignmentsid', 'iar_SecurityAssignmentsId', 'id') || '').trim();

          // Match systemuser
          let matchedUser = email ? userByEmail.get(email) : null;
          if (!matchedUser && email) {
            const prefix = email.split('@')[0];
            matchedUser = userByEmail.get(prefix);
            if (!matchedUser) {
              matchedUser = liveUsers.find((u: any) => {
                const uEmail = String(u.internalemailaddress || u.domainname || '').toLowerCase();
                const uName = String(u.fullname || '').toLowerCase();
                return (prefix && (uEmail.includes(prefix) || uName.includes(prefix))) ||
                       (email && uEmail === email);
              });
            }
          }
          if (!matchedUser && tmUserId) {
            matchedUser = liveUsers.find((u: any) => {
              const uTmId = String(getProp(u, 'iar_tmuserid', 'employeeid', 'systemuserid') || '').toLowerCase();
              return uTmId === tmUserId.toLowerCase();
            });
          }

          // Resolve TeamMate role details
          const tmRole =
            tmRoleByTmId.get(tmRoleId) ||
            tmRoleByTmId.get(String(tmRoleId)) ||
            (tmRoleName ? tmRoleByTmId.get(tmRoleName.toLowerCase()) : null);

          // tmRole.iar_rolename in Dataverse is Choice integer (828900000..828900009)
          const dataverseChoiceLabel =
            tmRole?.iar_rolenamename ||
            (tmRole?.iar_rolename !== undefined && tmRole?.iar_rolename !== null
              ? (Iar_tmrolesesiar_rolename as any)[tmRole.iar_rolename]
              : '') ||
            '';
          const roleLabel = dataverseChoiceLabel || tmRoleName || Iar_tmrolesesiar_rolename[828900000];
          const roleTitle = String(roleLabel);
          const roleAbbr = dataverseChoiceLabel
            ? String(dataverseChoiceLabel).trim()
            : getRoleAbbreviation(tmRoleName || tmRole?.iar_logickey || tmRoleId || roleTitle);

          const rawFullName = matchedUser?.fullname || matchedUser?.name;
          let userName = '';
          if (rawFullName) {
            userName = String(rawFullName).trim();
          } else if (email) {
            userName = email.split('@')[0].replace(/[._-]/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase());
          } else {
            userName = 'Unassigned';
          }

          const userInitials =
            (matchedUser?.firstname?.[0] || '') + (matchedUser?.lastname?.[0] || '') ||
            userName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() ||
            'U';

          const userObj = {
            id: matchedUser?.systemuserid || asgId || `ASG-${assignedUsersList.length + 1}`,
            systemUserId: matchedUser?.systemuserid || null,
            asgId: asgId,
            name: userName,
            displayName: userName,
            email: email,
            initials: userInitials,
            roleId: String(tmRole?.iar_logickey || tmRoleId || tmRoleName || 'it-auditor').toLowerCase(),
            roleName: roleTitle,
            roleAbbr: roleAbbr,
            isAlternateRole: false
          };

          assignedUsersList.push(userObj);
          roster.push({
            role: roleTitle,
            name: userName,
            avatar: userInitials,
            status: roleTitle.includes('Auditor') || roleTitle.includes('Staff') ? 'Assigned' : 'Reviewer',
            users: [userObj]
          });
        });

        // Exclude unstaffed engagements from the reporting queue (governance requirement)
        if (assignedUsersList.length === 0) {
          unstaffedEngagementsCount++;
          continue;
        }

        if (sampleMatchedStaffings.length < 5) {
          sampleMatchedStaffings.push(
            `"${engCode}": ${assignedUsersList.map(u => `${u.name} (${u.roleAbbr})`).join(', ')}`
          );
        }

        // 3. Test Procedures are lazy-loaded per engagement in AuditReportStudioView / CreateIssueDialog
        const engProcedures: EngagementProcedureOption[] = [];

        // 4. Resolve Findings / Issues for this engagement (O(1) bucket lookup)
        const engIssues = sortAndSequenceIssues(
          (issuesByEngGuid.get(normEngId) || []).map((iss: any) => {
            const rawStatus = iss.iar_issuestatus;
            const statusText = ISSUE_STATUS_MAP[rawStatus] || 'Pending Staff';
            const isExcluded = rawStatus === 822500009 || statusText === 'Excluded' || (iss.iar_workflowremarks || '').includes('[EXCLUDED');
            const isIT = iss.iar_function === 822500000;

            // Owner resolution from Dataverse systemusers lookup
            const pboId = iss._iar_primarybusinessowner_value ? normalizeId(iss._iar_primarybusinessowner_value) : '';
            const pboUser = pboId ? userById.get(pboId) : null;
            const ownerId = iss._iar_currentowner_value ? normalizeId(iss._iar_currentowner_value) : '';
            const ownerUser = ownerId ? userById.get(ownerId) : null;

            // Creator & Modifier resolution
            const creatorId = iss._createdby_value ? normalizeId(iss._createdby_value) : '';
            const creatorUser = creatorId ? userById.get(creatorId) : null;
            const modifierId = iss._modifiedby_value ? normalizeId(iss._modifiedby_value) : '';
            const modifierUser = modifierId ? userById.get(modifierId) : null;

            let resolvedIssueOwner = ownerUser?.fullname || '';
            if (!resolvedIssueOwner) {
              if (statusText.toLowerCase().includes('business')) {
                resolvedIssueOwner = pboUser?.fullname || 'Unassigned';
              } else if (assignedUsersList.length > 0) {
                // Find user in assignedUsersList matching current review level and function domain
                const sLower = statusText.toLowerCase();
                const targetDomain = isIT ? 'IT' : 'FinOps';
                const matchesRoleLevel = (u: any) => {
                  const { baseRole } = getRoleDetails(u.roleId || u.roleName);
                  if (sLower.includes('ready for director') || sLower.includes('manager') || sLower.includes('mgr')) {
                    return baseRole === 'manager';
                  }
                  if (sLower.includes('staff') || sLower.includes('draft')) return baseRole === 'auditor';
                  if (sLower.includes('tc') || sLower.includes('coordinator')) return baseRole === 'team-coordinator';
                  if (sLower.includes('director')) return baseRole === 'director';
                  if (sLower.includes('vp')) return baseRole === 'vp';
                  return false;
                };
                const matchedAssignee =
                  assignedUsersList.find((u: any) => {
                    const { domain } = getRoleDetails(u.roleId || u.roleName);
                    return matchesRoleLevel(u) && domain === targetDomain;
                  }) || assignedUsersList.find(matchesRoleLevel);
                resolvedIssueOwner = matchedAssignee?.displayName || matchedAssignee?.name || 'Unassigned';
              } else {
                resolvedIssueOwner = 'Unassigned';
              }
            }

            // Lookups & extended values resolved directly from Dataverse tables (iar_taxonomieses & iar_procedureses)
            const critName = resolveTaxonomyValue(
              iss._iar_criticality_value || iss.iar_criticality,
              iss.iar_criticalityname || iss['_iar_criticality_value@OData.Community.Display.V1.FormattedValue']
            );
            const pboName = pboUser?.fullname || iss.iar_primarybusinessownername || '';
            const procId = iss._iar_testprocedure_value || iss.iar_testprocedure || '';
            const formattedProcName =
              iss.iar_testprocedurename ||
              iss['_iar_testprocedure_value@OData.Community.Display.V1.FormattedValue'] ||
              '';
            const cachedMatchedProc = matchProcedureInList(
              _cachedEngagementProceduresMap.get(normEngId),
              { testProcedureId: procId, testProcedureCode: formattedProcName }
            );
            const procCode = cachedMatchedProc?.code || cachedMatchedProc?.iar_procedurecode || formattedProcName;
            const procTitle = cachedMatchedProc?.name || cachedMatchedProc?.iar_procedurename || formattedProcName;

            // Concurrency Lock & Lease Resolution
            const lockedById = iss._iar_lockedby_value ? normalizeId(iss._iar_lockedby_value) : '';
            const lockedByUser = lockedById ? userById.get(lockedById) : null;
            const lockedAtTime = iss.iar_lockeddatetime || null;
            const isLockFlag = !!iss.iar_lockstatus;

            // Stale Lock Lease Expiry Safety Net (> 1 hour old without active session)
            const isStale = isLockFlag && !!lockedAtTime && (Date.now() - new Date(lockedAtTime).getTime() > 3600000);
            if (isStale && iss.iar_issuesid) {
              const cleanIssId = extractCleanGuid(iss.iar_issuesid);
              if (cleanIssId) {
                Iar_issuesesService.update(cleanIssId, {
                  iar_lockstatus: false,
                  iar_lockeddatetime: null as any,
                }).catch((err: any) => console.warn('[DataverseReportingService] Failed to auto-evict stale lock:', err));
              }
            }

            const effectiveIsLocked = isLockFlag && !isStale;
            const effectiveLockedBy = effectiveIsLocked ? {
              userId: lockedById,
              name: lockedByUser?.fullname || iss.iar_lockedbyname || 'Another auditor',
              email: lockedByUser?.internalemailaddress || '',
              role: 'Auditor',
              avatar: (lockedByUser?.fullname || 'AU').slice(0, 2).toUpperCase(),
              avatarBg: '#000099',
              timestamp: lockedAtTime ? new Date(lockedAtTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'recently',
              activity: 'Reviewing finding workpaper'
            } : null;

            const normIssGuid = normalizeId(iss.iar_issuesid);
            const matchingSecOwners = normIssGuid ? (secOwnersByIssueGuid.get(normIssGuid) || []) : [];
            const matchingSecOwnerNames = matchingSecOwners
              .map((uid) => userById.get(normalizeId(uid))?.fullname || uid)
              .filter(Boolean)
              .join(', ');
            const observerId = normIssGuid ? (complianceObserverByIssueGuid.get(normIssGuid) || '') : '';
            const observerUser = observerId ? userById.get(normalizeId(observerId)) : null;
            const matchingOwners = (normIssGuid ? (ownersByIssueGuid.get(normIssGuid) || []) : [])
              .map((io: any) => {
                const ownerUserId = io._iar_ownername_value || io.iar_ownername;
                const u = ownerUserId ? userById.get(normalizeId(ownerUserId)) : null;
                return {
                  id: io.iar_issueownersid || io.id,
                  ioid: io.iar_ioid,
                  issueId: iss.iar_issuesid,
                  ownerId: ownerUserId,
                  ownerName: u?.fullname || io.iar_ownername || 'Owner',
                  ownerEmail: io.iar_owneremail || u?.internalemailaddress || ''
                };
              });

            return {
              id: iss.iar_issuesid,
              jobId: engCode,
              engagementId: engId,
              engagementName: engName,
              auditableEntity: getProp(eng, 'iar_auditableentity', 'iar_auditableentityname', 'iar_plant', 'plant') || engName,
              title: iss.iar_issuetitle || iss.iar_name || 'Untitled Issue',
              header: iss.iar_issuetitle || iss.iar_name || 'Untitled Issue',
              status: isExcluded ? 'Excluded' : statusText,
              currentLevel: isExcluded ? 'Excluded' : statusText,
              isExcluded: isExcluded,
              excludedBy: isExcluded
                ? (modifierUser?.fullname ||
                    iss.modifiedbyname ||
                    iss['_modifiedby_value@OData.Community.Display.V1.FormattedValue'] ||
                    creatorUser?.fullname ||
                    '')
                : null,
              excludedAt: isExcluded ? (iss.modifiedon ? new Date(iss.modifiedon).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Excluded') : null,
              excludedTimestamp: isExcluded ? (iss.modifiedon || new Date().toISOString()) : null,
              previousStatus: iss.iar_workflowremarks && iss.iar_workflowremarks.includes('[EXCLUDED_FROM:')
                ? iss.iar_workflowremarks.match(/\[EXCLUDED_FROM:([^\]]+)\]/)?.[1] || 'Pending TC'
                : 'Pending TC',
              criticality: critName,
              tech: isIT ? 'IT' : 'FinOps',
              function: isIT ? 'IT' : 'FinOps',
              reportRef:
                !isExcluded && Number(iss.iar_reportreference || iss.iar_reportref || 0) > 0
                  ? Number(iss.iar_reportreference || iss.iar_reportref)
                  : undefined,
              reportReference:
                !isExcluded && Number(iss.iar_reportreference || iss.iar_reportref || 0) > 0
                  ? Number(iss.iar_reportreference || iss.iar_reportref)
                  : undefined,
              testProcedureId: procId,
              testProcedureCode: procCode,
              testProcedureTitle: procTitle,
              originalIssue: iss.iar_originalissue || '',
              description: iss.iar_description || iss.iar_rectifiedissue || '',
              issueNarrative: iss.iar_description || iss.iar_rectifiedissue || '',
              rootCause: iss.iar_rootcause || '',
              rootCauseType: resolveTaxonomyValue(iss._iar_issuecausetype_value || iss.iar_issuecausetype, iss.iar_issuecausetypename),
              impact: iss.iar_impact || '',
              recommendation: iss.iar_recommendation || '',
              nonComplianceReferences: iss.iar_noncompliancereferences || '',
              details: iss.iar_details || '',
              recommendationTitle: iss.iar_recommendationtitle || '',
              recommendationDetails: iss.iar_recommendationdetails || '',
              workflow: iss.iar_workflow || '',
              properties: iss.iar_properties || '',
              assignments: iss.iar_assignments || '',
              revisedRemediationDate: toDateInputValue(
                getProp(iss, 'iar_exceptionremeddate', 'iar_revisedremeddate', 'iar_revisedremediationdate', 'revisedremeddate')
              ),
              summaryFinding: iss.iar_summaryfinding || '',
              mitigatingControl: iss.iar_mitigatingcontrol || '',
              mitigatingControls: iss.iar_mitigatingcontrol || '',
              auditorResponse: iss.iar_auditorresponse || '',
              exceptionRemedComments: iss.iar_exceptionremedcomments || '',
              exceptionRemedDate: toDateInputValue(
                getProp(iss, 'iar_exceptionremeddate', 'iar_revisedremeddate', 'iar_revisedremediationdate', 'revisedremeddate')
              ),
              hasExceptionRemedDate: Boolean(getProp(iss, 'iar_exceptionremeddate', 'iar_revisedremeddate')),
              agreedRemediationDate: toDateInputValue(getProp(iss, 'iar_agreedremediationdate', 'agreedremediationdate')),
              remediationTargetDate: toDateInputValue(getProp(iss, 'iar_agreedremediationdate', 'agreedremediationdate')),
              initialAgreedRemediationDate: toDateInputValue(getProp(iss, 'iar_agreedremediationdate', 'agreedremediationdate')),
              businessManagementReason: getProp(iss, 'iar_businessmanagementreason', 'businessmanagementreason') || '',
              businessManagementResponse: getProp(iss, 'iar_businessmanagementresponse', 'businessmanagementresponse') || '',
              managementResponse: getProp(iss, 'iar_businessmanagementresponse', 'businessmanagementresponse') || '',
              businessManagementAttachment: getProp(iss, 'iar_businessmanagementattachment_name', 'iar_businessmanagementattachment') || '',
              businessResponseStatus: (iss as any).iar_businessresponsestatusname || ((iss as any).iar_businessresponsestatus === 1 ? 'Not Started' : (iss as any).iar_businessresponsestatus === 2 ? 'Pending with Business' : (iss as any).iar_businessresponsestatus === 3 ? 'Completed' : 'Not Started'),
              businessResponseBy: (iss as any).iar_businessresponsebyname || ((iss as any).iar_businessresponseby === 1 ? 'Business Owner' : (iss as any).iar_businessresponseby === 2 ? 'Audit Team' : undefined),
              businessResponseProvidedBy: (iss as any).iar_businessresponseprovidedby || '',
              businessResponseProvidedAt: (iss as any).iar_businessresponseprovidedat || '',
              salesUsd: iss.iar_salesusd,
              ibtUsd: iss.iar_ibtusd,
              netIncomeUsd: iss.iar_netincomeusd,
              totalAssetsUsd: iss.iar_totalassetsusd,
              soxReportable:
                iss.iar_soxreportable === true
                  ? 'Yes'
                  : iss.iar_soxreportable === false
                    ? 'No'
                    : resolveTaxonomyValue(iss._iar_soxreportable_value || iss.iar_soxreportable, iss.iar_soxreportablename),
              primaryBusinessOwnerId: pboId,
              primaryBusinessOwnerName: pboName,
              primaryBusinessOwnerEmail: pboUser?.internalemailaddress || '',
              businessContactName: pboName,
              accountableContact: pboName || '',
              accountableFunction: resolveTaxonomyValue(iss._iar_accountablefunction_value || iss.iar_accountablefunction, iss.iar_accountablefunctionname),
              accountableProcessArea: resolveTaxonomyValue(iss._iar_processarea_value || iss.iar_processarea, iss.iar_processareaname),
              processArea: resolveTaxonomyValue(iss._iar_processarea_value || iss.iar_processarea, iss.iar_processareaname),
              issueType: resolveTaxonomyValue(iss._iar_issuetype_value || iss.iar_issuetype, iss.iar_issuetypename),
              issueSource: resolveTaxonomyValue(iss._iar_issuesource_value || iss.iar_issuesource, iss.iar_issuesourcename),
              keyTheme: resolveTaxonomyValue(iss._iar_keytheme_value || iss.iar_keytheme, iss.iar_keythemename),
              repeatFinding: resolveTaxonomyValue(iss._iar_repeatfinding_value || iss.iar_repeatfinding, iss.iar_repeatfindingname),
              impactedRegion: resolveTaxonomyValue(iss._iar_impactedregion_value || iss.iar_impactedregion, iss.iar_impactedregionname),
              impactedSector: resolveTaxonomyValue(iss._iar_impactedsector_value || iss.iar_impactedsector, iss.iar_impactedsectorname),
              impactedMrc: resolveTaxonomyValue(iss._iar_impactedmrc_value || iss.iar_impactedmrc, iss.iar_impactedmrcname),
              itAssetAccountableSector: resolveTaxonomyValue(iss._iar_itassetaccountablesector_value || iss.iar_itassetaccountablesector, iss.iar_itassetaccountablesectorname),
              quarterImpacted: resolveTaxonomyValue(iss._iar_quarterimpacted_value || iss.iar_quarterimpacted, iss.iar_quarterimpactedname),
              workflowRemarks: iss.iar_workflowremarks || '',
              isLocked: effectiveIsLocked,
              lockStatus: effectiveIsLocked,
              lockedBy: effectiveLockedBy,
              lockedAt: effectiveIsLocked ? lockedAtTime : null,
              primaryContact: pboName,
              owner: resolvedIssueOwner,
              currentOwner: resolvedIssueOwner,
              currentOwnerId: ownerId,
              currentOwnerEmail: ownerUser?.internalemailaddress || '',
              createdBy: creatorUser?.fullname || '',
              lastEditedBy: modifierUser?.fullname || creatorUser?.fullname || '',
              createdAt: iss.createdon || '',
              updatedAt: iss.modifiedon || '',
              findingOwners: matchingOwners,
              secondaryBusinessOwnerIds: matchingSecOwners,
              secondaryBusinessOwnerNames: matchingSecOwnerNames,
              complianceObserverId: observerId || '',
              complianceObserverName: observerUser?.fullname || '',
              complianceObserverEmail: observerUser?.internalemailaddress || '',
              activeAiVersionNumber: 1
            };
          })
        );

        // 4. Engagement Procedures (resolved in step 3 via mapAndFilterEngagementProcedures)

        // 5. Engagement Status Mapping & BusinessResponseRequested Flag
        const mappedReportStatus = REPORT_STATUS_MAP[eng.iar_reportstatus] || {
          status: 'Not Started',
          workflowStatus: 'Not Started'
        };

        const rawBizRespReq = getProp(
          eng,
          'iar_businessresponserequested',
          'businessresponserequested',
          'iar_businessresponserequestedname'
        );
        const isBusinessResponseRequested =
          rawBizRespReq === true ||
          rawBizRespReq === 1 ||
          String(rawBizRespReq || '').toLowerCase() === 'yes' ||
          String(rawBizRespReq || '').toLowerCase() === 'true';

        engIssues.forEach((i: any) => {
          i.businessResponseRequested = isBusinessResponseRequested;
        });

        const rawExec = execReportByEngGuid.get(normEngId);
        const itExecOwnerGuid = rawExec ? normalizeId(rawExec._iar_itcurrentowner_value || rawExec.iar_itcurrentowner) : '';
        const finExecOwnerGuid = rawExec ? normalizeId(rawExec._iar_finopscurrentowner_value || rawExec.iar_finopscurrentowner) : '';
        const executiveReportSummary = rawExec
          ? {
              id: normalizeId(rawExec.iar_executivereportsid || rawExec.id),
              execStatusCode: Number(rawExec.iar_execstatus || 1),
              itWorkflowStatusCode: rawExec.iar_itworkflowstatus ? Number(rawExec.iar_itworkflowstatus) : undefined,
              finOpsWorkflowStatusCode: rawExec.iar_finopsworkflowstatus ? Number(rawExec.iar_finopsworkflowstatus) : undefined,
              itCurrentOwnerId: itExecOwnerGuid || undefined,
              itCurrentOwnerName:
                (itExecOwnerGuid && userById.get(itExecOwnerGuid)?.fullname) ||
                rawExec['_iar_itcurrentowner_value@OData.Community.Display.V1.FormattedValue'] ||
                undefined,
              finOpsCurrentOwnerId: finExecOwnerGuid || undefined,
              finOpsCurrentOwnerName:
                (finExecOwnerGuid && userById.get(finExecOwnerGuid)?.fullname) ||
                rawExec['_iar_finopscurrentowner_value@OData.Community.Display.V1.FormattedValue'] ||
                undefined,
              isPushedToTeamMate: Number(rawExec.iar_teammatestatus) === 2,
            }
          : undefined;

        const resolvedLeadOwner = assignedUsersList[0]?.name || 'Unassigned';

        const baseJob = {
          id: engId,
          jobId: engCode,
          reportId: engId,
          fileName: engName,
          engagement: engName,
          engagementName: engName,
          plant: getProp(eng, 'iar_plant', 'plant', 'iar_auditableentity', 'iar_auditableentityname') || '',
          year: asmYear ? parseInt(asmYear, 10) : undefined,
          assessmentYear: asmYear,
          assessmentId: asmId,
          assessmentName: asmName,
          assessmentStatus: asmStatus,
          leadOwner: resolvedLeadOwner,
          status: mappedReportStatus.status,
          subStatus: mappedReportStatus.workflowStatus,
          workflowStatus: mappedReportStatus.workflowStatus,
          executiveReportSummary,
          businessResponseRequested: isBusinessResponseRequested,
          executionStatus: mappedReportStatus.status === 'Completed' ? 'Completed' : (mappedReportStatus.status === 'Not Started' ? 'Pending' : 'Running'),
          issuesList: engIssues,
          testProcedures: engProcedures,
          roster: roster,
          assignedUsers: assignedUsersList,
          lastUpdated: formatDateTimeSafe(eng.modifiedon || eng.createdon)
        };

        // 6. Calculate Workflow State (Owners, Queues, Breakdown)
        const wf = getEngagementWorkflowState(baseJob);

        transformedJobs.push({
          ...baseJob,
          currentQueue: wf.queue,
          currentQueueList: wf.queueList,
          currentOwner: wf.ownerText,
          currentOwners: wf.owners,
          ownersByRole: wf.ownersByRole,
          queueVariant: wf.queueVariant,
          aging: computeAgingFromTimestamp(eng.createdon || eng.modifiedon)
        });
      } catch (engErr) {
        console.warn(`[DataverseReportingService] Skipped engagement ${eng.iar_engagementsid} due to parse error:`, engErr);
      }
    }

    // Format assessment options for filter select
    const formattedAssessments = liveAssessments.map((asm: any) => {
      const year = asm._resolvedYear || getAssessmentYear(asm);
      const rawId = getProp(asm, 'iar_assessmentid', 'iar_assessmentsid', 'assessmentid', 'id') || '';
      const rawTitle = getProp(asm, 'iar_assessmenttitle', 'assessmenttitle', 'title') || '';
      const rawState = getProp(asm, 'iar_assessmentstate', 'iar_assessmentstatename', 'assessmentstate', 'status') || '';
      return {
        id: rawId,
        name: rawTitle,
        year: year,
        status: rawState
      };
    });

    if (diagnostics) {
      diagnostics['Assessments Summary'] = {
        status: 'fulfilled',
        error: asmDetailsForDiag.join(' | ') || 'None'
      };
      diagnostics['Engagement Distribution'] = {
        status: 'fulfilled',
        error: Object.entries(distribution).map(([yr, cnt]) => `${yr}: ${cnt}`).join(', ') || 'None'
      };
      diagnostics['Engagement Lookup Samples'] = {
        status: 'fulfilled',
        error: sampleEngFKDiagList.join(' || ') || 'None'
      };
      diagnostics['Engagement FK Counts'] = {
        status: 'fulfilled',
        error: Object.entries(rawFKCounts).map(([fk, cnt]) => `${fk.slice(0, 24)} (${cnt})`).join(' | ') || 'None'
      };
      diagnostics['Staffing Summary'] = {
        status: 'fulfilled',
        error: `Total Engagements: ${liveEngagements.length} | Staffed (Visible): ${transformedJobs.length} | Unstaffed (Excluded): ${unstaffedEngagementsCount}`
      };
      diagnostics['Sample Staffed Audits'] = {
        status: 'fulfilled',
        error: sampleMatchedStaffings.join(' || ') || 'None matched'
      };
      diagnostics['Security Assignments Sample'] = {
        status: 'fulfilled',
        count: liveAssignments.length,
        error: liveAssignments.length > 0
          ? JSON.stringify(liveAssignments.slice(0, 5).map(a => ({
              asgId: getProp(a, 'iar_securityassignmentsid', 'id'),
              name: getProp(a, 'iar_name', 'name'),
              engIdFk: getProp(a, '_iar_engagementid_value', 'iar_engagementid'),
              engNameFk: getProp(a, 'iar_engagementidname', '_iar_engagementid_value@OData.Community.Display.V1.FormattedValue'),
              email: getProp(a, 'iar_useremailid', 'iar_UserEmailID', 'email'),
              role: getProp(a, 'iar_tmrolename', 'iar_tmroleid')
            })))
          : 'liveAssignments array is empty (count: 0)'
      };
      diagnostics['Raw Assessments JSON'] = {
        status: 'fulfilled',
        error: JSON.stringify(liveAssessments.map((a: any) => ({
          id: a.iar_assessmentid,
          name: a.iar_name,
          title: a.iar_assessmenttitle,
          year: a.iar_year || a.year,
          start: a.iar_startdate
        })))
      };
    }

    return notifyReportingPayload({
      jobs: transformedJobs,
      assessments: formattedAssessments,
      isLiveConnected: true,
      diagnostics
    });
  } catch (err: any) {
    console.error('[DataverseReportingService] Failed to load from Dataverse:', err);
    if (diagnostics) {
      diagnostics['Mapping Error'] = {
        status: 'failed',
        error: err?.message || String(err)
      };
    }
    return notifyReportingPayload({
      jobs: [],
      assessments: [],
      isLiveConnected: false,
      diagnostics,
      error: err
    });
  }
  })();

  _inFlightReportingFetch = { generation: currentGen, promise: runPromise };
  runPromise.finally(() => {
    if (_inFlightReportingFetch && _inFlightReportingFetch.promise === runPromise) {
      _inFlightReportingFetch = null;
    }
  });
  return runPromise;
}

export interface CreateDataverseIssueInput {
  engagementId: string;
  testProcedureCode?: string;
  testProcedureTitle?: string;
  testProcedureId?: string;
  function?: 'IT' | 'FinOps';
  title: string;
  description?: string;
  originalIssue?: string;
  rootCause?: string;
  rootCauseType?: string;
  impact?: string;
  recommendation?: string;
  nonComplianceReferences?: string;
  criticality?: string;
  processArea?: string;
  accountableProcessArea?: string;
  issueType?: string;
  issueCauseType?: string;
  issueSource?: string;
  keyTheme?: string;
  repeatFinding?: 'No' | 'Yes';
  soxReportable?: 'No' | 'Yes';
  primaryBusinessOwnerId?: string;
  primaryBusinessOwnerName?: string;
  accountableFunction?: string;
  impactedRegion?: string;
  impactedSector?: string;
  impactedMrc?: string;
  itAssetAccountableSector?: string;
  quarterImpacted?: string;
  salesUsd?: number | string;
  ibtUsd?: number | string;
  netIncomeUsd?: number | string;
  totalAssetsUsd?: number | string;
  summaryFinding?: string;
  mitigatingControl?: string;
  auditorResponse?: string;
  exceptionRemedComments?: string;
  exceptionRemedDate?: string;
  hasExceptionRemedDate?: boolean;
  details?: string;
  recommendationTitle?: string;
  recommendationDetails?: string;
  workflow?: string;
  properties?: string;
  assignments?: string;
  revisedRemediationDate?: string;
  agreedRemediationDate?: string;
  initialAgreedRemediationDate?: string;
  businessManagementReason?: string;
  businessManagementResponse?: string;
  businessManagementAttachment?: string;
  businessManagementAttachmentFile?: File | null;
  managementResponse?: string;
  findingOwnerIds?: string[];
  supportingContactIds?: string[];
  secondaryBusinessOwnerIds?: string[];
  complianceObserverId?: string;
  complianceObserverName?: string;
  aiSessionLogIds?: string[];
  status?: string;
  activeAiVersionNumber?: number;
  workflowRemarks?: string;
  reportRef?: number;
}

export interface SystemUserOption {
  value: string;
  label: string;
  email: string;
  networkId?: string;
}

export interface SystemUserPageResult {
  options: SystemUserOption[];
  nextSkipToken: string | null;
  hasMore: boolean;
}

const SYSTEM_USER_SELECT_FIELDS = ['systemuserid', 'fullname', 'internalemailaddress', 'domainname'];
let _cachedInitialSystemUsersPage: SystemUserPageResult | null = null;
let _initialSystemUsersPromise: Promise<SystemUserPageResult> | null = null;

function mapSystemUserRows(rows: any[]): SystemUserOption[] {
  const seen = new Set<string>();
  const options: SystemUserOption[] = [];
  for (const u of rows || []) {
    const id = extractCleanGuid(u?.systemuserid || u?.id);
    const label = String(u?.fullname || u?.name || u?.internalemailaddress || u?.domainname || '').trim();
    const email = String(u?.internalemailaddress || u?.domainname || '').trim();
    const networkId = String(u?.domainname || '').trim();
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    options.push({ value: id, label, email, networkId });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

function extractNextSkipToken(res: any): string | null {
  const token =
    typeof res?.skipToken === 'string' && res.skipToken.trim()
      ? res.skipToken.trim()
      : null;
  return token;
}

/**
 * Fetches a single page of Dataverse `systemusers` using `maxPageSize` + `skipToken` cursor
 * so contact dropdowns load fast initially and append more rows as the user scrolls down.
 */
export async function fetchSystemUsersPage(options: {
  query?: string;
  pageSize?: number;
  skipToken?: string | null;
} = {}): Promise<SystemUserPageResult> {
  const pageSize = options.pageSize ?? 50;
  const cleanQuery = (options.query || '').trim();
  const skipToken = options.skipToken?.trim() || undefined;

  if (!cleanQuery && !skipToken && _cachedInitialSystemUsersPage && _cachedInitialSystemUsersPage.options.length > 0) {
    return _cachedInitialSystemUsersPage;
  }
  if (!cleanQuery && !skipToken && _initialSystemUsersPromise) {
    return _initialSystemUsersPromise;
  }

  const runPageQuery = async (): Promise<SystemUserPageResult> => {
    try {
      let filterClause = 'isdisabled eq false';
      let fallbackFilter: string | undefined = undefined;
      if (cleanQuery) {
        const escaped = cleanQuery.replace(/'/g, "''");
        const searchClause = `(contains(fullname,'${escaped}') or contains(internalemailaddress,'${escaped}') or contains(domainname,'${escaped}'))`;
        filterClause = `isdisabled eq false and ${searchClause}`;
        fallbackFilter = searchClause;
      }

      const queryOpts: DataversePageQueryOptions = {
        filter: filterClause,
        orderBy: ['fullname asc'],
        maxPageSize: pageSize,
        select: SYSTEM_USER_SELECT_FIELDS,
      };
      if (skipToken) queryOpts.skipToken = skipToken;

      let res: any = await withTimeout(
        SystemusersService.getAll(queryOpts),
        10000,
        cleanQuery ? 'SystemusersService.getAll(searchPage)' : 'SystemusersService.getAll(page)'
      );
      let rows = extractDataverseArray(res);

      if (res?.success === false || (!skipToken && rows.length === 0 && !cleanQuery)) {
        const fallbackOpts: DataversePageQueryOptions = {
          orderBy: ['fullname asc'],
          maxPageSize: pageSize,
          select: SYSTEM_USER_SELECT_FIELDS,
        };
        if (fallbackFilter) fallbackOpts.filter = fallbackFilter;
        if (skipToken) fallbackOpts.skipToken = skipToken;

        res = await withTimeout(
          SystemusersService.getAll(fallbackOpts),
          10000,
          'SystemusersService.getAll(pageFallback)'
        );
        rows = extractDataverseArray(res);
      }

      if (res?.success !== false) {
        const mapped = mapSystemUserRows(rows);
        const nextToken = extractNextSkipToken(res);
        const result: SystemUserPageResult = {
          options: mapped,
          nextSkipToken: nextToken && nextToken !== skipToken ? nextToken : null,
          hasMore: Boolean(nextToken && nextToken !== skipToken && mapped.length > 0),
        };
        if (!cleanQuery && !skipToken && mapped.length > 0) {
          _cachedInitialSystemUsersPage = result;
        }
        return result;
      }
    } catch (err) {
      console.warn('[DataverseReportingService] Failed fetching systemusers page:', err);
    }

    // Offline / cached fallback for search
    if (cleanQuery && _cachedInitialSystemUsersPage?.options) {
      const qLower = cleanQuery.toLowerCase();
      return {
        options: _cachedInitialSystemUsersPage.options.filter(
          (u) =>
            u.label.toLowerCase().includes(qLower) ||
            (u.email || '').toLowerCase().includes(qLower) ||
            (u.networkId || '').toLowerCase().includes(qLower)
        ),
        nextSkipToken: null,
        hasMore: false,
      };
    }

    return { options: [], nextSkipToken: null, hasMore: false };
  };

  if (!cleanQuery && !skipToken) {
    _initialSystemUsersPromise = runPageQuery().finally(() => {
      _initialSystemUsersPromise = null;
    });
    return _initialSystemUsersPromise;
  }

  return runPageQuery();
}

/**
 * Loads a fast initial batch of active systemusers (single request capped at `limit`,
 * session-cached) so Contact dropdowns render immediately without full-tenant pagination.
 */
export async function fetchInitialSystemUsers(limit = 50): Promise<SystemUserOption[]> {
  const page = await fetchSystemUsersPage({ pageSize: limit });
  return page.options;
}

/**
 * Searches Dataverse `systemusers` dynamically by full name, email (`internalemailaddress`),
 * or network ID (`domainname`) with a bounded result set (`maxPageSize: limit`).
 */
export async function searchActiveSystemUsers(query: string, limit = 50): Promise<SystemUserOption[]> {
  const page = await fetchSystemUsersPage({ query, pageSize: limit });
  return page.options;
}

/**
 * Backward-compatible initial systemuser loader (returns fast cached initial batch rather than full-tenant scan).
 */
export async function fetchAllActiveSystemUsers(): Promise<SystemUserOption[]> {
  return fetchInitialSystemUsers(50);
}

const ISSUE_STATUS_TO_DATAVERSE_CODE: Record<string, number> = {
  'Pending Staff': 822500000,
  'Pending TC': 822500001,
  'Pending Manager': 822500002,
  'Review Completed Manager': 822500003,
  'Manager Completed (Waiting for Other Issues)': 822500003,
  'Manager Completed': 822500003,
  'Ready for Director Submission': 822500004,
  'Pending Director': 822500005,
  'Pending Business Manager': 822500006,
  'Pending Business': 822500006,
  'Pending with Business': 822500006,
  'Pending VP': 822500007,
  'Completed': 822500008,
  'Signed Off': 822500008,
  'Excluded': 822500009,
  'In progress Staff': 822500010,
  'In Progress Staff': 822500010,
  'In progress TC': 822500011,
  'In Progress TC': 822500011,
  'In Progress Manager': 822500012,
  'In progress Manager': 822500012,
  'In progress Director': 822500018,
  'In Progress Director': 822500018,
  'In progress VP': 822500019,
  'In Progress VP': 822500019,
  'Director Completed': 822500020,
  'Re-evaluation Staff': 822500013,
  'Re-evaluation TC': 822500014,
  'Re-evaluation Manager': 822500015,
  'Re-evaluation Director': 822500016,
  'Re-evaluation VP': 822500017
};

/**
 * Helper to resolve a user's systemuserid GUID from session user object or Dataverse systemusers
 */
export async function resolveUserGuid(user?: { userId?: string; name?: string; email?: string }): Promise<string> {
  const emailToMatch = (user?.email || '').toLowerCase().trim();
  const nameToMatch = (user?.name || '').toLowerCase().trim();
  const userIdCandidate = user?.userId ? extractCleanGuid(user.userId) : '';

  try {
    const usersRes = await SystemusersService.getAll();
    const usersList = extractDataverseArray(usersRes as any);

    // 1. If a candidate GUID is provided, verify it exists directly in systemusers
    if (userIdCandidate && isGuid(userIdCandidate)) {
      const byId = usersList.find((u: any) => extractCleanGuid(u.systemuserid || u.id).toLowerCase() === userIdCandidate.toLowerCase());
      if (byId) return userIdCandidate;
    }

    // 2. Match by email or fullname
    if (emailToMatch || nameToMatch) {
      const matched = usersList.find((u: any) => {
        const em = String(u.internalemailaddress || '').toLowerCase().trim();
        const fn = String(u.fullname || '').toLowerCase().trim();
        return (
          (emailToMatch && em === emailToMatch) ||
          (nameToMatch && (fn === nameToMatch || fn.includes(nameToMatch.split(' ')[0])))
        );
      });
      if (matched) {
        return extractCleanGuid(matched.systemuserid || matched.id);
      }
    }

    // 3. Fallback to candidate GUID if provided
    if (userIdCandidate && isGuid(userIdCandidate)) {
      return userIdCandidate;
    }
  } catch (e) {
    console.warn('[DataverseReportingService] Failed resolving systemuser GUID:', e);
    if (userIdCandidate && isGuid(userIdCandidate)) {
      return userIdCandidate;
    }
  }
  return '';
}

/**
 * Resolves the target workflow owner (name and systemuser GUID) for any status transition.
 * Ensures that issue ownership updates accurately across all review stages:
 * - Pending Staff / Draft -> Staff Auditor / Creator
 * - Pending TC -> Team Coordinator (e.g. Gowri P)
 * - Pending Manager / Manager Completed -> Audit Manager (e.g. Amanda Palmer)
 * - Ready for Director / Pending Director -> Audit Director (e.g. Marcus Vance)
 * - Pending Business -> Primary Business Owner
 * - Pending VP -> Vice President (e.g. Elena Rostova)
 * - Completed -> QA Archive
 */
/**
 * Resolves the actor's assigned role on a specific engagement by matching email, systemUserId/userId,
 * or display name against engagement-scoped assignedUsers, preventing global/other-engagement role leakage.
 */
function resolveActorRoleFromEngagement(
  user?: { userId?: string; name?: string; email?: string; role?: string },
  assignedUsers?: any[],
  fallbackRole = ''
): string {
  if (Array.isArray(assignedUsers) && assignedUsers.length > 0 && user) {
    const uEmail = (user.email || '').trim().toLowerCase();
    const uId = extractCleanGuid(user.userId || '').toLowerCase();
    const uName = (user.name || '').trim().toLowerCase();
    const matched = assignedUsers.find((a: any) => {
      const aEmail = String(a.email || '').trim().toLowerCase();
      const aId = extractCleanGuid(a.systemUserId || a.userId || a.id || '').toLowerCase();
      const aName = String(a.displayName || a.name || '').trim().toLowerCase();
      return (
        (uEmail && aEmail && uEmail === aEmail) ||
        (uId && aId && uId === aId) ||
        (uName && aName && uName === aName)
      );
    });
    if (matched) {
      return String(matched.roleName || matched.roleId || matched.roleAbbr || '').trim() || fallbackRole;
    }
  }
  return String(user?.role || '').trim() || fallbackRole;
}

export async function resolveTargetOwnerForStatusAsync(
  targetStatusText: string,
  assignedUsers?: any[],
  issue?: Partial<Issue>,
  _currentUser?: { name?: string; userId?: string; email?: string; role?: string }
): Promise<{ ownerName: string; ownerGuid: string; ownerEmail?: string }> {
  const s = (targetStatusText || '').toLowerCase().trim();

  // 1. Pending Business: Assign to Primary Business Owner
  if (s.includes('business')) {
    const bizName =
      issue?.primaryBusinessOwnerName ||
      issue?.accountableContact ||
      issue?.businessContactName ||
      'Unassigned';
    const rawBizGuid = issue?.primaryBusinessOwnerId ? extractCleanGuid(issue.primaryBusinessOwnerId) : '';
    let finalGuid = isGuid(rawBizGuid) ? rawBizGuid : '';
    if (!finalGuid && bizName && bizName !== 'Unassigned') {
      finalGuid = await resolveUserGuid({ name: bizName });
    }
    let bizEmail =
      (issue as any)?.primaryBusinessOwnerEmail ||
      (issue as any)?.businessContactEmail ||
      (issue as any)?.businessEmail ||
      '';
    if (!bizEmail && (finalGuid || (bizName && bizName !== 'Unassigned'))) {
      try {
        const usersRes = await SystemusersService.getAll();
        const usersList = extractDataverseArray(usersRes as any);
        const matchedBiz = usersList.find((u: any) => {
          const ug = extractCleanGuid(u.systemuserid || u.id).toLowerCase();
          const fn = String(u.fullname || '').trim().toLowerCase();
          return (
            (finalGuid && ug === finalGuid.toLowerCase()) ||
            (bizName && bizName !== 'Unassigned' && fn === bizName.trim().toLowerCase())
          );
        });
        if (matchedBiz) {
          bizEmail = matchedBiz.internalemailaddress || matchedBiz.domainname || '';
          if (!finalGuid) {
            finalGuid = extractCleanGuid(matchedBiz.systemuserid || matchedBiz.id);
          }
        }
      } catch {
        // ignore systemuser lookup notice
      }
    }
    return {
      ownerName: bizName,
      ownerGuid: finalGuid,
      ownerEmail: bizEmail,
    };
  }

  // 2. Completed / Signed Off: QA Archive (do NOT match 'Review Completed Manager' or 'Manager Completed')
  if (s === 'completed' || s === 'signed off') {
    return {
      ownerName: 'QA Archive',
      ownerGuid: '',
    };
  }

  // 3. Review Tiers (VP, Director, Manager, TC, Staff) — uniform engagement assignment matching (no creator fallback)
  let targetRoleKey = 'staff';

  if (s.includes('vp')) {
    targetRoleKey = 'vp';
  } else if (s.includes('ready for director')) {
    targetRoleKey = 'manager';
  } else if (s.includes('director')) {
    targetRoleKey = 'director';
  } else if (s.includes('manager') || s.includes('mgr')) {
    targetRoleKey = 'manager';
  } else if (s.includes('tc') || s.includes('coordinator')) {
    targetRoleKey = 'team-coordinator';
  } else {
    targetRoleKey = 'staff';
  }

  // Look for matching user in engagement assignments (preferring matching function domain IT vs FinOps)
  let matchedUser: any = null;
  const rawFn = String((issue as any)?.function || (issue as any)?.tech || '').toUpperCase();
  const targetDomain: 'IT' | 'FinOps' = rawFn.includes('FIN') ? 'FinOps' : 'IT';
  if (Array.isArray(assignedUsers) && assignedUsers.length > 0) {
    const matchesBaseRole = (u: any) => {
      const { baseRole } = getRoleDetails(u.roleId || u.roleName || u.roleAbbr);
      if (targetRoleKey === 'vp') return baseRole === 'vp';
      if (targetRoleKey === 'director') return baseRole === 'director';
      if (targetRoleKey === 'manager') return baseRole === 'manager';
      if (targetRoleKey === 'team-coordinator') return baseRole === 'team-coordinator';
      if (targetRoleKey === 'staff') return baseRole === 'auditor';
      return false;
    };
    matchedUser =
      assignedUsers.find((u: any) => {
        const { domain } = getRoleDetails(u.roleId || u.roleName || u.roleAbbr);
        return matchesBaseRole(u) && domain === targetDomain;
      }) ||
      assignedUsers.find((u: any) => {
        const { domain } = getRoleDetails(u.roleId || u.roleName || u.roleAbbr);
        return matchesBaseRole(u) && (domain === 'All' || domain === 'General');
      });
  }

  const resolvedName = matchedUser?.displayName || matchedUser?.name || 'Unassigned';
  const resolvedEmail = matchedUser?.email || '';
  let resolvedGuid = matchedUser?.systemUserId && isGuid(extractCleanGuid(matchedUser.systemUserId))
    ? extractCleanGuid(matchedUser.systemUserId)
    : '';

  // Resolve systemuserid from Dataverse systemusers only for the matched engagement assignee
  if (matchedUser && !resolvedGuid && (resolvedEmail || (resolvedName && resolvedName !== 'Unassigned'))) {
    resolvedGuid = await resolveUserGuid({ name: resolvedName, email: resolvedEmail });
  }

  return {
    ownerName: resolvedName,
    ownerGuid: resolvedGuid,
    ownerEmail: resolvedEmail,
  };
}

/**
 * Resolves human-readable engagement name & issue title from hints, in-memory cache,
 * or Dataverse lookups so notifications never surface raw GUIDs or placeholder labels.
 */
async function resolveNotificationDisplayNames(
  engId?: string,
  issueId?: string,
  engNameHint?: string,
  issueTitleHint?: string
): Promise<{ engagementName: string; issueTitle: string }> {
  const isGenericEng = !engNameHint || ['audit engagement', 'engagement'].includes(engNameHint.trim().toLowerCase());
  const isGuidLike = (v?: string) => Boolean(v && /^[0-9a-f-]{32,38}$/i.test(v.replace(/[{}]/g, '').trim()));
  let engagementName = !isGenericEng && !isGuidLike(engNameHint) ? engNameHint!.trim() : '';
  let issueTitle = issueTitleHint && !isGuidLike(issueTitleHint) ? stripHtmlToText(issueTitleHint).trim() : '';

  const cleanEng = extractCleanGuid(engId || '').toLowerCase();
  const cleanIss = extractCleanGuid(issueId || '').toLowerCase();

  if (_cachedReportingPayload?.jobs && (!engagementName || !issueTitle)) {
    const matchedJob = _cachedReportingPayload.jobs.find(
      (j: any) =>
        (cleanEng && extractCleanGuid(j.id).toLowerCase() === cleanEng) ||
        (engId && (j.id === engId || j.jobId === engId))
    );
    if (matchedJob) {
      if (!engagementName) {
        engagementName = matchedJob.engagementName || matchedJob.fileName || matchedJob.engagement || '';
      }
      if (!issueTitle && cleanIss && Array.isArray(matchedJob.issuesList)) {
        const matchedIss = matchedJob.issuesList.find(
          (i: any) => extractCleanGuid(i.id).toLowerCase() === cleanIss || i.id === issueId
        );
        if (matchedIss) {
          issueTitle = stripHtmlToText(matchedIss.title || matchedIss.header || '');
        }
      }
    }
  }

  if (!engagementName && isGuid(cleanEng)) {
    try {
      const engRes: any = await withTimeout(Iar_engagementsesService.get(cleanEng), 8000, 'Iar_engagementsesService.get(notif)');
      const engData = engRes?.data || engRes;
      engagementName = engData?.iar_engagementname || engData?.iar_name || '';
    } catch {
      // safe ignore
    }
  }

  if (!issueTitle && isGuid(cleanIss)) {
    try {
      const issRes: any = await withTimeout(Iar_issuesesService.get(cleanIss), 8000, 'Iar_issuesesService.get(notif)');
      const issData = issRes?.data || issRes;
      issueTitle = stripHtmlToText(issData?.iar_issuetitle || issData?.iar_name || '');
    } catch {
      // safe ignore
    }
  }

  return {
    engagementName: engagementName || 'Audit Engagement',
    issueTitle: issueTitle || 'Audit Finding',
  };
}

/**
 * Creates an audit finding record in Dataverse (iar_issueses), logs the creation in iar_issuelogses,
 * and updates engagement reportstatus to 'Audit Report Inprogress' (822500001) if currently Not Started.
 */
function assertDataverseSuccess<T = any>(res: any, opLabel: string): T {
  if (res && typeof res === 'object' && res.success === false) {
    const errMsg =
      res?.error?.message ||
      (typeof res?.error === 'string' ? res.error : `${opLabel} failed in Dataverse`);
    throw new Error(errMsg);
  }
  return res;
}

function toDateInputValue(raw?: any): string {
  if (raw === undefined || raw === null) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const year = Number(s.slice(0, 4));
    return year >= 1753 ? s.slice(0, 10) : '';
  }
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() < 1753) {
    return '';
  }
  return parsed.toISOString().slice(0, 10);
}

function sanitizeDataverseDateTime(raw?: any): string | null {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() < 1753) {
    return null;
  }
  return s;
}

function assignSanitizedDateTimePatch(payload: any, key: string, raw: any): void {
  if (raw === undefined) return;
  if (raw === null || String(raw).trim() === '') {
    payload[key] = null;
    return;
  }
  const valid = sanitizeDataverseDateTime(raw);
  if (valid !== null) {
    payload[key] = valid;
  }
}

export async function createDataverseIssue(
  input: CreateDataverseIssueInput,
  currentUser?: { name?: string; email?: string; userId?: string; role?: string },
  assignedUsers?: any[]
): Promise<any> {
  const cleanEngId = (input.engagementId || '').replace(/[{}]/g, '').trim();
  const rawStatus = input.status || 'Pending Staff';
  const statusCode = ISSUE_STATUS_TO_DATAVERSE_CODE[rawStatus] || 822500000;
  const issueNameCode = `ISS-${Date.now().toString().slice(-4)}`;

  // Resolve target owner for this newly created issue
  const targetOwner = await resolveTargetOwnerForStatusAsync(
    rawStatus,
    assignedUsers,
    input as any,
    currentUser
  );

  // Build Dataverse record payload (do not fabricate optional narrative/taxonomy strings when blank)
  const newIssueRecord: any = {
    iar_issueid: issueNameCode,
    iar_issuetitle: input.title.trim(),
    iar_description: (input.description || input.originalIssue || input.title).trim(),
    iar_originalissue: (input.originalIssue || input.description || input.title).trim(),
    iar_rootcause: (input.rootCause || '').trim(),
    iar_impact: (input.impact || '').trim(),
    iar_recommendation: (input.recommendation || '').trim(),
    iar_recommendationtitle: (input.recommendationTitle || '').trim(),
    iar_recommendationdetails: (input.recommendationDetails || input.recommendation || '').trim(),
    iar_noncompliancereferences: (input.nonComplianceReferences || '').trim(),
    iar_details: (input.details || '').trim(),
    iar_workflow: (input.workflow || '').trim(),
    iar_properties: (input.properties || '').trim(),
    iar_assignments: (input.assignments || '').trim(),
    iar_businessmanagementreason: (input.businessManagementReason || '').trim(),
    iar_businessmanagementresponse: (input.businessManagementResponse || input.managementResponse || '').trim(),
    iar_function: input.function === 'FinOps' ? 822500001 : 822500000,
    iar_issuestatus: statusCode,
    iar_reportreference: input.reportRef || 1,
    statecode: 0,
    statuscode: 1
  };

  const validAgreedDate = sanitizeDataverseDateTime(
    input.agreedRemediationDate || input.initialAgreedRemediationDate
  );
  if (validAgreedDate) {
    newIssueRecord.iar_agreedremediationdate = validAgreedDate;
  }

  // Business management response tracking
  const hasBizRespText = Boolean(
    (input.businessManagementResponse || input.managementResponse || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .trim()
  );
  if (hasBizRespText) {
    newIssueRecord.iar_businessresponsestatus = statusCode === 822500006 ? 2 : 3; // 2: Pending with Business if submitting to Business; else 3: Completed
    newIssueRecord.iar_businessresponseby = 2; // Audit Team
    newIssueRecord.iar_businessresponseprovidedby = currentUser?.name || 'Audit Team';
    newIssueRecord.iar_businessresponseprovidedat = new Date().toISOString();
  } else if (statusCode === 822500006) {
    newIssueRecord.iar_businessresponsestatus = 2; // Pending with Business
  }

  // Bind current owner if valid GUID resolved
  if (targetOwner.ownerGuid && isGuid(targetOwner.ownerGuid)) {
    newIssueRecord['iar_CurrentOwner@odata.bind'] = `/systemusers(${targetOwner.ownerGuid})`;
  }

  // Bind parent engagement if valid GUID
  if (cleanEngId.includes('-')) {
    newIssueRecord['iar_EngagementID@odata.bind'] = `/iar_engagementses(${cleanEngId})`;
  }

  // Bind procedure if valid GUID provided (or resolve from cached/live engagement procedures)
  const resolvedCreateProcGuid = await resolveProcedureGuidForIssue(input, cleanEngId);
  if (isGuid(resolvedCreateProcGuid)) {
    newIssueRecord['iar_TestProcedure@odata.bind'] = `/iar_procedureses(${resolvedCreateProcGuid})`;
  }

  // Bind primary business owner if provided
  if (input.primaryBusinessOwnerId && input.primaryBusinessOwnerId.includes('-')) {
    newIssueRecord['iar_PrimaryBusinessOwner@odata.bind'] = `/systemusers(${input.primaryBusinessOwnerId.replace(/[{}]/g, '')})`;
  }

  // Bind all taxonomy lookups dynamically from iar_taxonomieses
  const bindTaxonomy = (bindKey: string, val?: string, masterKey?: string) => {
    if (!val || !val.trim()) return;
    const cleanGuid = extractCleanGuid(val);
    if (isGuid(cleanGuid)) {
      newIssueRecord[bindKey] = `/iar_taxonomieses(${cleanGuid})`;
      return;
    }
    const resolved = resolveTaxonomyGuid(val, masterKey);
    if (resolved && isGuid(resolved)) {
      newIssueRecord[bindKey] = `/iar_taxonomieses(${resolved})`;
    }
  };

  bindTaxonomy('iar_Criticality@odata.bind', input.criticality, 'CRITICALITY');
  bindTaxonomy('iar_IssueCauseType@odata.bind', input.rootCauseType || (input as any).issueCauseType, 'ISSUE_CAUSE_TYPE');
  bindTaxonomy('iar_KeyTheme@odata.bind', input.keyTheme, 'KEY_THEME');
  bindTaxonomy('iar_ProcessArea@odata.bind', input.processArea || (input as any).accountableProcessArea, 'PROCESS_AREA');
  bindTaxonomy('iar_AccountableFunction@odata.bind', input.accountableFunction, 'ACCOUNTABLE_FUNCTION');
  bindTaxonomy('iar_ITAssetAccountableSector@odata.bind', input.itAssetAccountableSector, 'IT_ASSET_ACCOUNTABLE_SECTOR');
  bindTaxonomy('iar_ImpactedRegion@odata.bind', input.impactedRegion, 'IMPACTED_REGION');
  bindTaxonomy('iar_ImpactedSector@odata.bind', input.impactedSector, 'IMPACTED_SECTOR');
  bindTaxonomy('iar_ImpactedMRC@odata.bind', input.impactedMrc, 'IMPACTED_MRC');
  bindTaxonomy('iar_RepeatFinding@odata.bind', input.repeatFinding, 'REPEAT_FINDING');
  bindTaxonomy('iar_SOXReportable@odata.bind', input.soxReportable, 'SOX_REPORTABLE');

  // Narrative Details & Revised Remediation Date (stored in iar_exceptionremeddate)
  if (input.summaryFinding) newIssueRecord.iar_summaryfinding = input.summaryFinding.trim();
  if (input.exceptionRemedComments) newIssueRecord.iar_exceptionremedcomments = input.exceptionRemedComments.trim();
  const validExceptionDate = sanitizeDataverseDateTime(
    input.revisedRemediationDate || input.exceptionRemedDate
  );
  if (validExceptionDate) newIssueRecord.iar_exceptionremeddate = validExceptionDate;
  if (input.workflowRemarks) newIssueRecord.iar_workflowremarks = input.workflowRemarks;

  let createdIssueResult: any = null;
  if (isGuid(cleanEngId)) {
    const res: any = assertDataverseSuccess(
      await Iar_issuesesService.create(newIssueRecord),
      'Iar_issuesesService.create'
    );
    createdIssueResult = res?.data || res?.value || res;
    console.info('[DataverseReportingService] Successfully created issue in Dataverse:', createdIssueResult);
  } else {
    try {
      const res: any = assertDataverseSuccess(
        await Iar_issuesesService.create(newIssueRecord),
        'Iar_issuesesService.create'
      );
      createdIssueResult = res?.data || res?.value || res;
      console.info('[DataverseReportingService] Successfully created issue in Dataverse:', createdIssueResult);
    } catch (createErr) {
      console.warn('[DataverseReportingService] Direct Dataverse creation failed or running standalone:', createErr);
      createdIssueResult = {
        iar_issuesid: `iss-${Date.now()}`,
        iar_issueid: issueNameCode,
        ...newIssueRecord
      };
    }
  }

  const createdId = createdIssueResult?.iar_issuesid || createdIssueResult?.id;

  // Step 1b: If findingOwnerIds are provided, insert child records into iar_issueownerses
  const cleanCreatedGuid = extractCleanGuid(createdId || '');
  if (isGuid(cleanCreatedGuid) && Array.isArray(input.findingOwnerIds) && input.findingOwnerIds.length > 0) {
    for (let i = 0; i < input.findingOwnerIds.length; i++) {
      const ownerId = extractCleanGuid(input.findingOwnerIds[i]);
      if (isGuid(ownerId)) {
        try {
          await Iar_issueownersesService.create({
            iar_ioid: `IO-${Date.now().toString().slice(-6)}-${i + 1}`,
            'iar_IssueID@odata.bind': `/iar_issueses(${cleanCreatedGuid})`,
            'iar_OwnerName@odata.bind': `/systemusers(${ownerId})`,
            iar_owneremail: '',
            statecode: 0,
            statuscode: 1
          });
        } catch (ioErr) {
          console.warn('[DataverseReportingService] Failed creating owner in iar_issueownerses:', ioErr);
        }
      }
    }
  }

  // Step 1c: Persist secondary business owners (Supporting Contacts) in iar_issuebusinessownerses
  const secondaryIds = Array.isArray(input.secondaryBusinessOwnerIds) && input.secondaryBusinessOwnerIds.length > 0
    ? input.secondaryBusinessOwnerIds
    : (Array.isArray(input.supportingContactIds) ? input.supportingContactIds : []);
  if (isGuid(cleanCreatedGuid) && secondaryIds.length > 0) {
    for (let i = 0; i < secondaryIds.length; i++) {
      const secGuid = extractCleanGuid(secondaryIds[i]);
      if (isGuid(secGuid)) {
        try {
          await Iar_issuebusinessownersesService.create({
            iar_iboid: `IBO-${Date.now().toString().slice(-6)}-${i + 1}`,
            'iar_IssueID@odata.bind': `/iar_issueses(${cleanCreatedGuid})`,
            'iar_SecondaryOwner@odata.bind': `/systemusers(${secGuid})`,
            iar_iscomplianceobserver: false,
            iar_isdelegated: false,
            statecode: 0 as any,
            statuscode: 1 as any,
          });
        } catch (iboErr) {
          console.warn('[DataverseReportingService] Failed creating secondary business owner in iar_issuebusinessownerses:', iboErr);
        }
      }
    }
  }

  // Step 1c-2: Persist Compliance Observer (iar_iscomplianceobserver = true) in iar_issuebusinessownerses
  const observerGuid = extractCleanGuid(input.complianceObserverId);
  if (isGuid(cleanCreatedGuid) && isGuid(observerGuid)) {
    try {
      await Iar_issuebusinessownersesService.create({
        iar_iboid: `IBO-CO-${Date.now().toString().slice(-6)}`,
        'iar_IssueID@odata.bind': `/iar_issueses(${cleanCreatedGuid})`,
        'iar_SecondaryOwner@odata.bind': `/systemusers(${observerGuid})`,
        iar_iscomplianceobserver: true,
        iar_isdelegated: false,
        statecode: 0 as any,
        statuscode: 1 as any,
      });
    } catch (obsErr) {
      console.warn('[DataverseReportingService] Failed creating compliance observer in iar_issuebusinessownerses:', obsErr);
    }
  }

  // Step 1d: Link AI generation session logs to created issue & mark status = 4 (Issue Created)
  if (isGuid(cleanCreatedGuid) && Array.isArray(input.aiSessionLogIds) && input.aiSessionLogIds.length > 0) {
    for (const rawAiLogId of input.aiSessionLogIds) {
      const cleanAiLogGuid = extractCleanGuid(rawAiLogId);
      if (isGuid(cleanAiLogGuid)) {
        try {
          await Iar_aiissuegeneratedlogsesService.update(cleanAiLogGuid, {
            iar_aigenerationstatus: 4 as any, // Issue Created
            'iar_IssueID@odata.bind': `/iar_issueses(${cleanCreatedGuid})`,
          });
        } catch (aiLinkErr) {
          console.warn('[DataverseReportingService] Notice binding created issue to AI session log:', aiLinkErr);
        }
      }
    }
  }

  // Step 1e: Upload offline On-Behalf Business Response attachment to iar_businessmanagementattachment (File column)
  if (isGuid(cleanCreatedGuid) && input.businessManagementAttachmentFile instanceof File) {
    try {
      await Iar_issuesesService.upload(
        cleanCreatedGuid,
        'iar_businessmanagementattachment',
        input.businessManagementAttachmentFile,
        input.businessManagementAttachmentFile.name
      );
    } catch (uploadErr) {
      console.warn('[DataverseReportingService] Notice uploading attachment on issue create:', uploadErr);
    }
  }

  // Step 2: Insert immutable audit trail entry in iar_issuelogses
  if (createdId && cleanEngId.includes('-')) {
    flagExecutiveReportIssuesUpdated(cleanEngId).catch(() => {});
    try {
      await Iar_issuelogsesService.create({
        iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
        iar_modules: 822500000 as any, // Issues
        iar_logtype: 1 as any, // Created
        iar_logsubtype: 9 as any, // Created
        iar_fieldreference: 'Issue',
        iar_fromdata: 'Draft',
        iar_todata: rawStatus,
        iar_workflowremarks: input.workflowRemarks || `Created by ${currentUser?.name || 'Auditor'}`,
        iar_loggeddatetime: new Date().toISOString(),
        'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngId})`,
        'iar_IssueID@odata.bind': `/iar_issueses(${createdId})`,
        'iar_LoggedBy@odata.bind': currentUser?.userId && currentUser.userId.includes('-')
          ? `/systemusers(${currentUser.userId})`
          : undefined as any,
        statecode: 0 as any,
        statuscode: 1 as any
      });
    } catch (logErr) {
      console.warn('[DataverseReportingService] Logging creation in iar_issuelogses encountered notice:', logErr);
    }
  }

  // Step 3: Advance parent engagement status and handle late-added finding unbundling
  const readyForDirectorSiblingIds: string[] = [];
  const unbundledSiblingIds: string[] = [];
  if (cleanEngId.includes('-')) {
    try {
      const engRes: any = await Iar_engagementsesService.get(cleanEngId);
      const engData = engRes?.data || engRes;
      const currentReportStatus = engData?.iar_reportstatus;

      // If Not Started, Audit Report Completed, Executive Report Inprogress, or Engagement Completed, set/revert to Audit Report Inprogress (822500001)
      if (
        currentReportStatus === 822500000 ||
        currentReportStatus === 822500004 ||
        currentReportStatus === 822500002 ||
        currentReportStatus === 822500003
      ) {
        await Iar_engagementsesService.update(cleanEngId, {
          iar_reportstatus: 822500001 as any
        });
      }

      // Stream 1 Rule 4 (IC-04): Late-added finding unbundling after Audit Report completion
      // Whenever added while engagement report status is Completed/Exec-stage OR all prior active siblings are Completed (822500008),
      // revert all completed/bundled siblings back to Manager Completed (822500003) and reset iar_reportstatus to 822500001.
      const issuesRes: any = await Iar_issuesesService.getAll({
        filter: `_iar_engagementid_value eq ${cleanEngId} and statecode eq 0`
      });
      const siblingList = extractDataverseArray(issuesRes as any);
      const activePriorSiblings = siblingList.filter(
        (sib: any) =>
          (sib.iar_issuesid || sib.id) !== createdId &&
          sib.iar_issuestatus !== 822500009
      );
      const allPriorSiblingsCompleted =
        activePriorSiblings.length > 0 &&
        activePriorSiblings.every((sib: any) => sib.iar_issuestatus === 822500008);

      const BUNDLED_OR_COMPLETED_CODES = new Set([
        822500004, // Ready for Director Submission (legacy)
        822500005, // Pending Director
        822500018, // In progress Director
        822500016, // Re-evaluation Director
        822500020, // Director Completed
        822500007, // Pending VP
        822500019, // In progress VP
        822500017, // Re-evaluation VP
        822500008, // Completed
      ]);

      if (
        currentReportStatus === 822500004 ||
        currentReportStatus === 822500002 ||
        currentReportStatus === 822500003 ||
        allPriorSiblingsCompleted
      ) {
        await Iar_engagementsesService.update(cleanEngId, {
          iar_reportstatus: 822500001 as any
        }).catch(() => {});

        for (const sib of activePriorSiblings) {
          const sibId = sib.iar_issuesid || sib.id;
          if (sibId && BUNDLED_OR_COMPLETED_CODES.has(Number(sib.iar_issuestatus))) {
            const sibDomain: 'IT' | 'FinOps' = sib.iar_function === 822500001 ? 'FinOps' : 'IT';
            const sibTargetOwner = await resolveTargetOwnerForStatusAsync(
              'Manager Completed',
              assignedUsers,
              { function: sibDomain, tech: sibDomain },
              currentUser
            );
            const unbundlePayload: any = {
              iar_issuestatus: 822500003 as any, // Manager Completed
              iar_workflowremarks: 'Reverted to Manager Completed following addition of new finding',
              iar_lockstatus: false,
              iar_lockeddatetime: null,
            };
            if (isGuid(sibTargetOwner.ownerGuid)) {
              unbundlePayload['iar_CurrentOwner@odata.bind'] = `/systemusers(${sibTargetOwner.ownerGuid})`;
            }
            await Iar_issuesesService.update(sibId, unbundlePayload).catch((e) =>
              console.warn(`Notice unbundling sibling issue ${sibId}:`, e)
            );
            const cleanSibGuid = extractCleanGuid(sibId);
            if (cleanSibGuid && isGuid(cleanSibGuid)) {
              await Iar_issuelogsesService.create({
                iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
                iar_modules: 822500001 as any,
                iar_logtype: 2 as any,
                iar_logsubtype: 1 as any,
                iar_fieldreference: 'iar_issuestatus',
                iar_fromdata: ISSUE_STATUS_MAP[Number(sib.iar_issuestatus)] || 'Completed',
                iar_todata: 'Manager Completed',
                iar_workflowremarks: 'Report unbundled: reverted to Manager Completed following addition of new finding',
                iar_loggeddatetime: new Date().toISOString(),
                'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngId})`,
                'iar_IssueID@odata.bind': `/iar_issueses(${cleanSibGuid})`,
                'iar_LoggedBy@odata.bind':
                  currentUser?.userId && currentUser.userId.includes('-')
                    ? `/systemusers(${currentUser.userId})`
                    : (undefined as any),
                statecode: 0 as any,
                statuscode: 1 as any,
              }).catch(() => {});
            }
            unbundledSiblingIds.push(cleanSibGuid || sibId);
          }
        }
      }
    } catch (engUpdateErr) {
      console.warn('[DataverseReportingService] Notice updating engagement reportstatus:', engUpdateErr);
    }
  }

  // Step 4: Dispatch notification to the target queue owner if advancing past draft (Submit)
  const isDraftStatus =
    rawStatus.toLowerCase().includes('in progress') ||
    rawStatus.toLowerCase().includes('draft');
  if (targetOwner.ownerEmail && !isDraftStatus) {
    const { engagementName: resolvedEngName, issueTitle: resolvedIssTitle } =
      await resolveNotificationDisplayNames(
        cleanEngId,
        createdId,
        (input as any).engagementName,
        input.title
      );
    NotificationService.notifyQueueArrival({
      issueTitle: resolvedIssTitle,
      targetRole: targetOwner.ownerName || 'Reviewer',
      track: input.function === 'FinOps' ? 'FinOps' : 'IT',
      statusLabel: rawStatus,
      recipientEmail: targetOwner.ownerEmail,
      recipientGuid: targetOwner.ownerGuid,
      senderName: currentUser?.name || 'Auditor',
      senderGuid: currentUser?.userId,
      engagementId: cleanEngId,
      engagementName: resolvedEngName,
      issueId: createdId,
      remarks: input.workflowRemarks || `New ${input.function || 'IT'} finding authored by ${currentUser?.name || 'Auditor'}`
    }).catch(e => console.warn('Notice dispatching queue notification:', e));
  }

  const mappedUiIssue: Issue = {
    id: createdId || `iss-${Date.now()}`,
    jobId: cleanEngId,
    engagementId: cleanEngId,
    engagementName: (input as any).engagementName || undefined,
    auditableEntity:
      (input as any).auditableEntity ||
      (input as any).plant ||
      (input as any).engagementName ||
      undefined,
    title: input.title.trim(),
    header: input.title.trim(),
    criticality: (input.criticality || '') as any,
    status: rawStatus as any,
    currentLevel: rawStatus,
    tech: input.function === 'FinOps' ? 'FinOps' : 'IT',
    function: input.function === 'FinOps' ? 'FinOps' : 'IT',
    reportRef: input.reportRef || 1,
    reportReference: input.reportRef || 1,
    testProcedureCode: input.testProcedureCode || '',
    testProcedureTitle: input.testProcedureTitle || '',
    testProcedureId: input.testProcedureId,
    originalIssue: (input.originalIssue || input.description || input.title).trim(),
    description: (input.description || input.originalIssue || input.title).trim(),
    issueNarrative: (input.description || input.originalIssue || input.title).trim(),
    rootCause: (input.rootCause || '').trim(),
    rootCauseType: input.rootCauseType || input.issueCauseType,
    impact: (input.impact || '').trim(),
    recommendation: (input.recommendation || '').trim(),
    recommendationTitle: input.recommendationTitle || '',
    recommendationDetails: input.recommendationDetails || input.recommendation || '',
    nonComplianceReferences: (input.nonComplianceReferences || '').trim(),
    details: input.details || '',
    workflow: input.workflow || '',
    properties: input.properties || '',
    assignments: input.assignments || '',
    agreedRemediationDate: toDateInputValue(input.agreedRemediationDate || input.initialAgreedRemediationDate),
    remediationTargetDate: toDateInputValue(input.agreedRemediationDate || input.initialAgreedRemediationDate),
    initialAgreedRemediationDate: toDateInputValue(input.agreedRemediationDate || input.initialAgreedRemediationDate),
    revisedRemediationDate: toDateInputValue(input.revisedRemediationDate || input.exceptionRemedDate),
    businessManagementReason: input.businessManagementReason || '',
    businessManagementResponse: input.businessManagementResponse || input.managementResponse || '',
    businessManagementAttachment: input.businessManagementAttachment || input.businessManagementAttachmentFile?.name || '',
    managementResponse: input.businessManagementResponse || input.managementResponse || '',
    activeAiVersionNumber: input.activeAiVersionNumber || 1,
    primaryBusinessOwnerId: input.primaryBusinessOwnerId,
    primaryBusinessOwnerName: input.primaryBusinessOwnerName,
    secondaryBusinessOwnerIds: input.secondaryBusinessOwnerIds,
    secondaryBusinessOwnerNames: (input as any).secondaryBusinessOwnerNames,
    complianceObserverId: input.complianceObserverId,
    complianceObserverName: input.complianceObserverName,
    businessContactName: input.primaryBusinessOwnerName,
    accountableContact: input.primaryBusinessOwnerName || '',
    accountableFunction: input.accountableFunction,
    accountableProcessArea: input.accountableProcessArea,
    processArea: input.processArea,
    issueType: input.issueType,
    issueCauseType: input.issueCauseType || input.rootCauseType,
    issueSource: input.issueSource,
    keyTheme: input.keyTheme,
    repeatFinding: input.repeatFinding,
    soxReportable: input.soxReportable,
    impactedRegion: input.impactedRegion,
    impactedSector: input.impactedSector,
    impactedMrc: input.impactedMrc,
    itAssetAccountableSector: input.itAssetAccountableSector,
    quarterImpacted: input.quarterImpacted,
    salesUsd: input.salesUsd,
    ibtUsd: input.ibtUsd,
    netIncomeUsd: input.netIncomeUsd,
    totalAssetsUsd: input.totalAssetsUsd,
    summaryFinding: input.summaryFinding,
    mitigatingControl: input.mitigatingControl,
    auditorResponse: input.auditorResponse,
    exceptionRemedComments: input.exceptionRemedComments,
    exceptionRemedDate: toDateInputValue(input.revisedRemediationDate || input.exceptionRemedDate),
    hasExceptionRemedDate: Boolean(input.revisedRemediationDate || input.exceptionRemedDate || input.hasExceptionRemedDate),
    workflowRemarks: input.workflowRemarks,
    currentOwner: targetOwner.ownerName,
    createdBy: currentUser?.name || 'Auditor',
    lastEditedBy: currentUser?.name || 'Auditor',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  invalidateReportingFetchCache();
  if (_cachedReportingPayload?.jobs && cleanEngId) {
    const normTargetEng = (extractCleanGuid(cleanEngId) || cleanEngId).toLowerCase();
    const cachedJobIdx = _cachedReportingPayload.jobs.findIndex((j: any) => {
      const jNorm = (extractCleanGuid(j.id) || String(j.id || '')).toLowerCase();
      return jNorm === normTargetEng || String(j.jobId || '').toLowerCase() === cleanEngId.toLowerCase();
    });
    if (cachedJobIdx >= 0) {
      const cachedJob = _cachedReportingPayload.jobs[cachedJobIdx];
      const existingList = Array.isArray(cachedJob.issuesList) ? cachedJob.issuesList : [];
      const normNewIssueId = (extractCleanGuid(mappedUiIssue.id) || String(mappedUiIssue.id || '')).toLowerCase();
      const alreadyExists = existingList.some(
        (i: any) => (extractCleanGuid(i.id) || String(i.id || '')).toLowerCase() === normNewIssueId
      );
      if (!alreadyExists) {
        const nextJobs = [..._cachedReportingPayload.jobs];
        nextJobs[cachedJobIdx] = {
          ...cachedJob,
          issuesList: sortAndSequenceIssues([...existingList, mappedUiIssue]),
        };
        _cachedReportingPayload = {
          ..._cachedReportingPayload,
          jobs: nextJobs,
        };
      }
    }
  }

  return {
    ...createdIssueResult,
    currentOwner: targetOwner.ownerName,
    issue: mappedUiIssue,
    readyForDirectorSiblingIds,
    unbundledSiblingIds,
  };
}

/**
 * Resolves a taxonomy record's iar_taxonomiesid GUID from iar_taxonomieses by matching iar_taxonomyvalue, iar_taxonomyid, or GUID.
 */
export async function resolveTaxonomyGuidByValue(val?: string): Promise<string | null> {
  if (!val || !val.trim()) return null;
  const cleanVal = val.trim();
  const cleanGuid = extractCleanGuid(cleanVal);
  if (isGuid(cleanGuid)) return cleanGuid;

  try {
    const taxRes = await Iar_taxonomiesesService.getAll();
    const taxList = extractDataverseArray(taxRes as any);
    const lowerTarget = cleanVal.toLowerCase();
    const matched = taxList.find((t: any) => {
      const tVal = String(t.iar_taxonomyvalue || '').trim().toLowerCase();
      const tId = String(t.iar_taxonomyid || '').trim().toLowerCase();
      return tVal === lowerTarget || tId === lowerTarget;
    });
    if (matched) {
      const guid = extractCleanGuid(matched.iar_taxonomiesid || matched.id);
      if (isGuid(guid)) return guid;
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed resolving taxonomy GUID for value:', val, err);
  }
  return null;
}

/**
 * Updates iar_Criticality@odata.bind on iar_issueses when an issue's criticality is changed in the studio.
 */
export async function updateIssueCriticalityInDataverse(issueId: string, criticalityVal: string, engagementId?: string): Promise<void> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  if (!isGuid(cleanIssueGuid)) return;

  try {
    const taxGuid = await resolveTaxonomyGuidByValue(criticalityVal);
    if (taxGuid) {
      await Iar_issuesesService.update(cleanIssueGuid, {
        'iar_Criticality@odata.bind': `/iar_taxonomieses(${taxGuid})`
      } as any);
      const targetEng = isGuid(cleanEngGuid) ? cleanEngGuid : extractCleanGuid(engagementId);
      if (isGuid(targetEng)) {
        flagExecutiveReportIssuesUpdated(targetEng).catch(() => {});
      }
      console.info(`[DataverseReportingService] Updated iar_Criticality on issue ${cleanIssueGuid} to ${criticalityVal} (${taxGuid})`);
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Notice updating iar_Criticality on iar_issueses:', err);
  }
}

const TRACKED_ISSUE_LOG_FIELDS: Array<{
  fieldKey: string;
  extract: (iss: Partial<Issue> | any) => string;
  isHtml?: boolean;
}> = [
  { fieldKey: 'iar_issuetitle', extract: (i) => String(i?.title || ''), isHtml: true },
  { fieldKey: 'iar_description', extract: (i) => String(i?.issueNarrative || i?.description || ''), isHtml: true },
  { fieldKey: 'iar_originalissue', extract: (i) => String(i?.originalIssue || ''), isHtml: true },
  { fieldKey: 'iar_rootcause', extract: (i) => String(i?.rootCause || ''), isHtml: true },
  { fieldKey: 'iar_impact', extract: (i) => String(i?.impact || ''), isHtml: true },
  { fieldKey: 'iar_recommendation', extract: (i) => String(i?.recommendation || i?.recommendationDetails || ''), isHtml: true },
  { fieldKey: 'iar_noncompliancereferences', extract: (i) => String(i?.nonComplianceReferences || ''), isHtml: true },
  { fieldKey: 'iar_testprocedure', extract: (i) => String(i?.testProcedureCode || '') },
  { fieldKey: 'iar_function', extract: (i) => String(i?.function || i?.tech || '') },
  { fieldKey: 'iar_criticality', extract: (i) => String(i?.criticality || '') },
  { fieldKey: 'iar_issuecausetype', extract: (i) => String(i?.rootCauseType || i?.issueCauseType || '') },
  { fieldKey: 'iar_processarea', extract: (i) => String(i?.processArea || i?.accountableProcessArea || '') },
  { fieldKey: 'iar_accountablefunction', extract: (i) => String(i?.accountableFunction || '') },
  { fieldKey: 'iar_keytheme', extract: (i) => String(i?.keyTheme || '') },
  { fieldKey: 'iar_repeatfinding', extract: (i) => String(i?.repeatFinding || '') },
  { fieldKey: 'iar_soxreportable', extract: (i) => String(i?.soxReportable || '') },
  { fieldKey: 'iar_primarybusinessowner', extract: (i) => String(i?.primaryBusinessOwnerName || i?.accountableContact || i?.businessContactName || '') },
  {
    fieldKey: 'iar_secondarybusinessowners',
    extract: (i) => {
      const rawNames = String(i?.secondaryBusinessOwnerNames || '').trim();
      if (rawNames) {
        return rawNames
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b))
          .join(', ');
      }
      if (Array.isArray(i?.secondaryBusinessOwnerIds) && i.secondaryBusinessOwnerIds.length > 0) {
        return i.secondaryBusinessOwnerIds
          .map((id: string) => extractCleanGuid(id).toLowerCase())
          .filter(Boolean)
          .sort()
          .join(', ');
      }
      return '';
    },
  },
  { fieldKey: 'iar_complianceobserver', extract: (i) => String(i?.complianceObserverName || i?.complianceObserverId || '') },
  {
    fieldKey: 'iar_findingowners',
    extract: (i) => {
      if (Array.isArray(i?.findingOwners) && i.findingOwners.length > 0) {
        return i.findingOwners
          .map((o: any) => String(o?.ownerName || o?.ownerId || o?.id || '').trim())
          .filter(Boolean)
          .sort((a: string, b: string) => a.localeCompare(b))
          .join(', ');
      }
      return '';
    },
  },
  {
    fieldKey: 'iar_agreedremediationdate',
    extract: (i) => {
      const d = String(i?.agreedRemediationDate || i?.remediationTargetDate || i?.initialAgreedRemediationDate || '').trim();
      return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : d;
    },
  },
  {
    fieldKey: 'iar_exceptionremeddate',
    extract: (i) => {
      const d = String(i?.revisedRemediationDate ?? i?.exceptionRemedDate ?? '').trim();
      return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : d;
    },
  },
  { fieldKey: 'iar_details', extract: (i) => String(i?.details || ''), isHtml: true },
  { fieldKey: 'iar_summaryfinding', extract: (i) => String(i?.summaryFinding || ''), isHtml: true },
  { fieldKey: 'iar_exceptionremedcomments', extract: (i) => String(i?.exceptionRemedComments || ''), isHtml: true },
  { fieldKey: 'iar_properties', extract: (i) => String(i?.properties || ''), isHtml: true },
  { fieldKey: 'iar_recommendationtitle', extract: (i) => String(i?.recommendationTitle || ''), isHtml: true },
  { fieldKey: 'iar_recommendationdetails', extract: (i) => String(i?.recommendationDetails || ''), isHtml: true },
  { fieldKey: 'iar_workflow', extract: (i) => String(i?.workflow || ''), isHtml: true },
  { fieldKey: 'iar_assignments', extract: (i) => String(i?.assignments || ''), isHtml: true },
  { fieldKey: 'iar_itassetaccountablesector', extract: (i) => String(i?.itAssetAccountableSector || '') },
  { fieldKey: 'iar_impactedregion', extract: (i) => String(i?.impactedRegion || '') },
  { fieldKey: 'iar_impactedsector', extract: (i) => String(i?.impactedSector || '') },
  { fieldKey: 'iar_impactedmrc', extract: (i) => String(i?.impactedMrc || '') },
  { fieldKey: 'iar_businessmanagementreason', extract: (i) => String(i?.businessManagementReason || i?.onBehalfReason || ''), isHtml: true },
  { fieldKey: 'iar_businessmanagementresponse', extract: (i) => String(i?.businessManagementResponse || i?.managementResponse || ''), isHtml: true },
];

const normalizeTrackedValue = (raw: string, isHtml?: boolean): string => {
  const cleaned = isHtml ? stripHtmlToText(raw) : String(raw || '').trim();
  return cleaned.replace(/\s+/g, ' ').trim();
};

const truncateLogValue = (val: string, maxLen = 1500): string => {
  if (!val) return '(Empty)';
  return val.length > maxLen ? `${val.slice(0, maxLen - 3)}...` : val;
};

function computeIssueFieldDiffs(
  previousIssue: Partial<Issue> | undefined,
  nextIssue: Partial<Issue>
): Array<{ fieldKey: string; fromValue: string; toValue: string }> {
  if (!previousIssue) return [];
  const diffs: Array<{ fieldKey: string; fromValue: string; toValue: string }> = [];
  for (const spec of TRACKED_ISSUE_LOG_FIELDS) {
    const prevNorm = normalizeTrackedValue(spec.extract(previousIssue), spec.isHtml);
    const nextNorm = normalizeTrackedValue(spec.extract(nextIssue), spec.isHtml);
    if (prevNorm !== nextNorm) {
      diffs.push({
        fieldKey: spec.fieldKey,
        fromValue: truncateLogValue(prevNorm),
        toValue: truncateLogValue(nextNorm),
      });
    }
  }
  return diffs;
}

/**
 * Persists edited workpaper fields from the center pane onto iar_issueses in Dataverse,
 * and records granular from -> to field edit logs in iar_issuelogses.
 */
export async function updateDataverseIssueFields(
  issue: Issue,
  engagementId?: string,
  options?: {
    includeStatus?: boolean;
    previousIssue?: Partial<Issue>;
    isAiEdit?: boolean;
    throwOnError?: boolean;
    actorUser?: { userId?: string; name?: string; email?: string; role?: string };
  }
): Promise<void> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issue.id, engagementId || issue.engagementId);
  if (!isGuid(cleanIssueGuid)) return;

  try {
    const payload: any = {};
    if (options?.includeStatus && issue.status && ISSUE_STATUS_TO_DATAVERSE_CODE[issue.status] !== undefined) {
      payload.iar_issuestatus = ISSUE_STATUS_TO_DATAVERSE_CODE[issue.status];
    }
    if (options?.includeStatus && issue.workflowRemarks !== undefined) {
      payload.iar_workflowremarks = issue.workflowRemarks;
    }
    if (issue.title !== undefined) payload.iar_issuetitle = issue.title;
    const resolvedDescription =
      issue.issueNarrative !== undefined ? issue.issueNarrative : issue.description;
    if (resolvedDescription !== undefined) {
      payload.iar_description = resolvedDescription;
    }
    if (issue.originalIssue !== undefined) payload.iar_originalissue = issue.originalIssue;
    if (issue.rootCause !== undefined) payload.iar_rootcause = issue.rootCause;
    if (issue.impact !== undefined) payload.iar_impact = issue.impact;
    if (issue.recommendation !== undefined) payload.iar_recommendation = issue.recommendation;
    if (issue.recommendationTitle !== undefined) payload.iar_recommendationtitle = issue.recommendationTitle;
    if (issue.recommendationDetails !== undefined) payload.iar_recommendationdetails = issue.recommendationDetails;
    if (issue.nonComplianceReferences !== undefined) payload.iar_noncompliancereferences = issue.nonComplianceReferences;
    if (issue.function) {
      payload.iar_function = (issue.function === 'FinOps' ? 822500001 : 822500000) as any;
    }
    if (issue.details !== undefined) payload.iar_details = issue.details;
    if (issue.summaryFinding !== undefined) payload.iar_summaryfinding = issue.summaryFinding;
    if (issue.exceptionRemedComments !== undefined) payload.iar_exceptionremedcomments = issue.exceptionRemedComments;
    if (issue.revisedRemediationDate !== undefined || issue.exceptionRemedDate !== undefined) {
      const nextRevisedRaw =
        issue.revisedRemediationDate !== undefined
          ? issue.revisedRemediationDate
          : issue.exceptionRemedDate;
      assignSanitizedDateTimePatch(payload, 'iar_exceptionremeddate', nextRevisedRaw);
    }
    if (issue.properties !== undefined) payload.iar_properties = issue.properties;
    if (issue.workflow !== undefined) payload.iar_workflow = issue.workflow;
    if (issue.assignments !== undefined) payload.iar_assignments = issue.assignments;
    if (
      issue.agreedRemediationDate !== undefined ||
      issue.remediationTargetDate !== undefined ||
      (issue as any).initialAgreedRemediationDate !== undefined
    ) {
      const nextAgreedRaw =
        issue.agreedRemediationDate !== undefined
          ? (issue.agreedRemediationDate || (issue as any).initialAgreedRemediationDate || '')
          : ((issue as any).initialAgreedRemediationDate !== undefined
              ? (issue as any).initialAgreedRemediationDate
              : (issue.remediationTargetDate || ''));
      assignSanitizedDateTimePatch(payload, 'iar_agreedremediationdate', nextAgreedRaw);
    }
    if (issue.businessManagementReason !== undefined || (issue as any).onBehalfReason !== undefined) {
      payload.iar_businessmanagementreason = issue.businessManagementReason || (issue as any).onBehalfReason || '';
    }
    if (issue.businessManagementResponse !== undefined || issue.managementResponse !== undefined) {
      payload.iar_businessmanagementresponse = issue.businessManagementResponse || issue.managementResponse || '';
    }
    if (issue.businessResponseStatus !== undefined) {
      if (typeof issue.businessResponseStatus === 'number') {
        payload.iar_businessresponsestatus = issue.businessResponseStatus as any;
      } else {
        const statusMap: Record<string, number> = { 'Not Started': 1, 'Pending with Business': 2, 'Completed': 3 };
        payload.iar_businessresponsestatus = (statusMap[issue.businessResponseStatus] || 1) as any;
      }
    }
    if (issue.businessResponseBy !== undefined) {
      if (typeof issue.businessResponseBy === 'number') {
        payload.iar_businessresponseby = issue.businessResponseBy as any;
      } else {
        const byMap: Record<string, number> = { 'Business Owner': 1, 'Audit Team': 2 };
        payload.iar_businessresponseby = (byMap[issue.businessResponseBy] || 1) as any;
      }
    }
    if (issue.businessResponseProvidedBy !== undefined) {
      payload.iar_businessresponseprovidedby = issue.businessResponseProvidedBy;
    }
    const validBizProvidedAt = sanitizeDataverseDateTime(issue.businessResponseProvidedAt);
    if (validBizProvidedAt !== null) {
      payload.iar_businessresponseprovidedat = validBizProvidedAt;
    }
    if (!isIssueExcluded(issue) && (issue.reportRef !== undefined || (issue as any).reportReference !== undefined)) {
      const refNum = Number(issue.reportRef ?? (issue as any).reportReference);
      if (refNum > 0) {
        payload.iar_reportreference = refNum;
      }
    }

    const pboGuid = extractCleanGuid(issue.primaryBusinessOwnerId || issue.businessContactId);
    if (isGuid(pboGuid)) {
      payload['iar_PrimaryBusinessOwner@odata.bind'] = `/systemusers(${pboGuid})`;
    }

    // Resolve Test Procedure GUID from selected testProcedureId / testProcedureCode (cached + lazy fetch fallback)
    const resolvedProcGuid = await resolveProcedureGuidForIssue(
      issue,
      cleanEngGuid || engagementId || issue.engagementId
    );
    if (isGuid(resolvedProcGuid)) {
      payload['iar_TestProcedure@odata.bind'] = `/iar_procedureses(${resolvedProcGuid})`;
    }

    // Bind taxonomy fields dynamically to payload
    const bindTaxonomyToPayload = (bindKey: string, val?: string, masterKey?: string) => {
      if (!val || !val.trim()) return;
      const cleanGuid = extractCleanGuid(val);
      if (isGuid(cleanGuid)) {
        payload[bindKey] = `/iar_taxonomieses(${cleanGuid})`;
        return;
      }
      const resolved = resolveTaxonomyGuid(val, masterKey);
      if (resolved && isGuid(resolved)) {
        payload[bindKey] = `/iar_taxonomieses(${resolved})`;
      }
    };

    if (issue.criticality) bindTaxonomyToPayload('iar_Criticality@odata.bind', issue.criticality, 'CRITICALITY');
    if (issue.rootCauseType || (issue as any).issueCauseType) {
      bindTaxonomyToPayload('iar_IssueCauseType@odata.bind', issue.rootCauseType || (issue as any).issueCauseType, 'ISSUE_CAUSE_TYPE');
    }
    if (issue.keyTheme) bindTaxonomyToPayload('iar_KeyTheme@odata.bind', issue.keyTheme, 'KEY_THEME');
    if (issue.processArea || (issue as any).accountableProcessArea) {
      bindTaxonomyToPayload('iar_ProcessArea@odata.bind', issue.processArea || (issue as any).accountableProcessArea, 'PROCESS_AREA');
    }
    if (issue.accountableFunction) bindTaxonomyToPayload('iar_AccountableFunction@odata.bind', issue.accountableFunction, 'ACCOUNTABLE_FUNCTION');
    if (issue.itAssetAccountableSector) bindTaxonomyToPayload('iar_ITAssetAccountableSector@odata.bind', issue.itAssetAccountableSector, 'IT_ASSET_ACCOUNTABLE_SECTOR');
    if (issue.impactedRegion) bindTaxonomyToPayload('iar_ImpactedRegion@odata.bind', issue.impactedRegion, 'IMPACTED_REGION');
    if (issue.impactedSector) bindTaxonomyToPayload('iar_ImpactedSector@odata.bind', issue.impactedSector, 'IMPACTED_SECTOR');
    if (issue.impactedMrc) bindTaxonomyToPayload('iar_ImpactedMRC@odata.bind', issue.impactedMrc, 'IMPACTED_MRC');
    if (issue.repeatFinding) bindTaxonomyToPayload('iar_RepeatFinding@odata.bind', issue.repeatFinding, 'REPEAT_FINDING');
    if (issue.soxReportable) bindTaxonomyToPayload('iar_SOXReportable@odata.bind', issue.soxReportable, 'SOX_REPORTABLE');

    if (Object.keys(payload).length > 0) {
      assertDataverseSuccess(
        await Iar_issuesesService.update(cleanIssueGuid, payload),
        'Iar_issuesesService.update(updateDataverseIssueFields)'
      );
      invalidateReportingFetchCache();
    }

    // Sync Finding Owners (iar_issueownerses) when provided & changed (or on explicit Save)
    if (Array.isArray(issue.findingOwners)) {
      const prevOwnerIds = Array.isArray(options?.previousIssue?.findingOwners)
        ? options.previousIssue.findingOwners.map((o: any) => extractCleanGuid(o.ownerId || o.id).toLowerCase()).sort().join(',')
        : null;
      const nextOwnerIdsArr = issue.findingOwners.map((o: any) => extractCleanGuid(o.ownerId || o.id)).filter(Boolean);
      const nextOwnerIds = nextOwnerIdsArr.map((id) => id.toLowerCase()).sort().join(',');
      if (options?.includeStatus || (prevOwnerIds !== null && prevOwnerIds !== nextOwnerIds)) {
        await syncIssueOwners(cleanIssueGuid, nextOwnerIdsArr);
      }
    }

    // Sync Secondary Business Owners / Supporting Contacts (iar_iscomplianceobserver = false)
    // and Compliance Observer (iar_iscomplianceobserver = true) independently in iar_issuebusinessownerses
    const hasSecChanged = (() => {
      if (!Array.isArray(issue.secondaryBusinessOwnerIds)) return false;
      const prevSecIds = Array.isArray((options?.previousIssue as any)?.secondaryBusinessOwnerIds)
        ? (options?.previousIssue as any).secondaryBusinessOwnerIds.map((id: string) => extractCleanGuid(id).toLowerCase()).sort().join(',')
        : null;
      const nextSecIds = issue.secondaryBusinessOwnerIds.map((id) => extractCleanGuid(id).toLowerCase()).filter(Boolean).sort().join(',');
      return Boolean(options?.includeStatus || (prevSecIds !== null && prevSecIds !== nextSecIds));
    })();

    const hasObsChanged = (() => {
      if (issue.complianceObserverId === undefined) return false;
      const prevObs = options?.previousIssue
        ? extractCleanGuid((options.previousIssue as any).complianceObserverId).toLowerCase()
        : null;
      const nextObs = extractCleanGuid(issue.complianceObserverId).toLowerCase();
      return Boolean(options?.includeStatus || (prevObs !== null && prevObs !== nextObs));
    })();

    if (hasSecChanged || hasObsChanged) {
      await syncIssueBusinessOwners(
        cleanIssueGuid,
        hasSecChanged ? issue.secondaryBusinessOwnerIds : undefined,
        hasObsChanged ? issue.complianceObserverId : undefined
      );
    }

    // Record granular field-level from -> to diffs in iar_issuelogses across all edition scenarios (Save, Auto-Save, Switch, AI Merge)
    let fieldDiffs = computeIssueFieldDiffs(options?.previousIssue, issue);

    // Resolve any raw systemuser GUID tokens inside owner/contact diffs to readable user names
    const userListDiffKeys = new Set(['iar_secondarybusinessowners', 'iar_findingowners']);
    if (fieldDiffs.some((d) => userListDiffKeys.has(d.fieldKey))) {
      const hasAnyGuidToken = fieldDiffs.some(
        (d) =>
          userListDiffKeys.has(d.fieldKey) &&
          (`${d.fromValue},${d.toValue}`
            .split(',')
            .some((t) => isGuid(t.trim())))
      );
      if (hasAnyGuidToken) {
        try {
          const usersRes: any = await withTimeout(
            SystemusersService.getAll({ select: SYSTEM_USER_SELECT_FIELDS }),
            8000,
            'SystemusersService.getAll(trackChangesOwners)'
          );
          const allSysUsers = extractDataverseArray(usersRes);
          const nameByNormGuid = new Map<string, string>();
          for (const su of allSysUsers) {
            const g = extractCleanGuid(su.systemuserid || su.id).toLowerCase();
            if (g && su.fullname) nameByNormGuid.set(g, String(su.fullname).trim());
          }
          const resolveCsvList = (csv: string): string => {
            if (!csv || csv === '(Empty)') return csv;
            return csv
              .split(',')
              .map((part) => {
                const clean = part.trim();
                const g = extractCleanGuid(clean).toLowerCase();
                return (isGuid(g) && nameByNormGuid.get(g)) || clean;
              })
              .filter(Boolean)
              .sort((a, b) => a.localeCompare(b))
              .join(', ');
          };
          fieldDiffs = fieldDiffs
            .map((d) => {
              if (!userListDiffKeys.has(d.fieldKey)) return d;
              return {
                ...d,
                fromValue: truncateLogValue(resolveCsvList(d.fromValue)),
                toValue: truncateLogValue(resolveCsvList(d.toValue)),
              };
            })
            .filter((d) => d.fromValue !== d.toValue);
        } catch {
          // Keep original diff strings if systemusers lookup is unavailable
        }
      }
    }

    if (fieldDiffs.length > 0 || options?.includeStatus) {
      const actorGuid = await resolveUserGuid(options?.actorUser);
      const actorLabel = options?.actorUser?.name || 'Auditor';
      const nowIso = new Date().toISOString();
      const baseStamp = Date.now().toString().slice(-6);

      if (fieldDiffs.length > 0) {
        const trackedKeys = new Set([
          'iar_issuetitle',
          'iar_description',
          'iar_criticality',
          'iar_processarea',
          'iar_function',
        ]);
        if (isGuid(cleanEngGuid) && fieldDiffs.some((d) => trackedKeys.has(d.fieldKey.toLowerCase()))) {
          flagExecutiveReportIssuesUpdated(cleanEngGuid).catch(() => {});
        }
        await Promise.all(
          fieldDiffs.map((diff, idx) => {
            const logPayload: any = {
              iar_issuelogid: `LOG-${baseStamp}-${idx + 1}`,
              iar_modules: 822500001 as any, // Audit Report
              iar_logtype: 3 as any, // Field Edits
              iar_logsubtype: (options?.isAiEdit ? 7 : 8) as any, // 7: AI Field, 8: Normal Field
              iar_fieldreference: diff.fieldKey,
              iar_fromdata: diff.fromValue,
              iar_todata: diff.toValue,
              iar_workflowremarks: `Field edited by ${actorLabel}`,
              iar_loggeddatetime: nowIso,
              'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
              statecode: 0 as any,
              statuscode: 1 as any,
            };
            if (isGuid(cleanEngGuid)) {
              logPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${cleanEngGuid})`;
            }
            if (isGuid(actorGuid)) {
              logPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${actorGuid})`;
            }
            return Iar_issuelogsesService.create(logPayload).catch((logErr) =>
              console.warn(`[DataverseReportingService] Notice creating field diff log (${diff.fieldKey}):`, logErr)
            );
          })
        );
      } else if (options?.includeStatus) {
        const logPayload: any = {
          iar_issuelogid: `LOG-${baseStamp}`,
          iar_modules: 822500001 as any, // Audit Report
          iar_logtype: 3 as any, // Field Edits
          iar_logsubtype: 8 as any, // Normal Field
          iar_fieldreference: 'Draft Save',
          iar_fromdata: String(issue.status || ''),
          iar_todata: String(issue.status || ''),
          iar_workflowremarks: issue.workflowRemarks || `Draft saved by ${actorLabel}`,
          iar_loggeddatetime: nowIso,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          statecode: 0 as any,
          statuscode: 1 as any,
        };
        if (isGuid(cleanEngGuid)) {
          logPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${cleanEngGuid})`;
        }
        if (isGuid(actorGuid)) {
          logPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${actorGuid})`;
        }
        await Iar_issuelogsesService.create(logPayload).catch((logErr) =>
          console.warn('[DataverseReportingService] Notice creating Draft Save log in iar_issuelogses:', logErr)
        );
      }
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Notice updating issue fields on iar_issueses:', err);
    if (options?.throwOnError) {
      throw err;
    }
  }
}

/**
 * Independently synchronizes Supporting Contacts (`iar_iscomplianceobserver = false`)
 * and Compliance Observer (`iar_iscomplianceobserver = true`) in `iar_issuebusinessownerses`.
 */
export async function syncIssueBusinessOwners(
  issueId: string,
  secondaryOwnerIds?: string[],
  complianceObserverId?: string
): Promise<void> {
  const cleanIssueGuid = extractCleanGuid(issueId);
  if (!isGuid(cleanIssueGuid)) return;
  if (secondaryOwnerIds === undefined && complianceObserverId === undefined) return;

  try {
    const existingRes = await Iar_issuebusinessownersesService.getAll();
    const existingList = extractDataverseArray(existingRes as any);
    const currentBizOwners = existingList.filter((ibo: any) => {
      const iboIssue = ibo._iar_issueid_value || ibo.iar_issueid;
      return iboIssue && extractCleanGuid(iboIssue).toLowerCase() === cleanIssueGuid.toLowerCase();
    });

    const isObserverRow = (row: any): boolean =>
      row?.iar_iscomplianceobserver === true ||
      String(row?.iar_iscomplianceobservername || '').trim().toLowerCase() === 'yes';

    // 1. Synchronize non-observer Supporting Contacts (iar_iscomplianceobserver = false)
    if (secondaryOwnerIds !== undefined) {
      const nonObserverRows = currentBizOwners.filter((r: any) => !isObserverRow(r));
      const targetIds = secondaryOwnerIds
        .map((id) => extractCleanGuid(id).toLowerCase())
        .filter((id) => isGuid(id));

      for (const cur of nonObserverRows) {
        const curSecId = extractCleanGuid(cur._iar_secondaryowner_value || cur.iar_secondaryowner).toLowerCase();
        if (!targetIds.includes(curSecId)) {
          const idToDelete = cur.iar_issuebusinessownersid || cur.id;
          if (idToDelete) {
            await Iar_issuebusinessownersesService.delete(idToDelete).catch((e) =>
              console.warn('Delete secondary owner notice:', e)
            );
          }
        }
      }

      const existingSecIds = nonObserverRows.map((cur: any) =>
        extractCleanGuid(cur._iar_secondaryowner_value || cur.iar_secondaryowner).toLowerCase()
      );
      for (let i = 0; i < targetIds.length; i++) {
        const uid = targetIds[i];
        if (!existingSecIds.includes(uid)) {
          await Iar_issuebusinessownersesService.create({
            iar_iboid: `IBO-${Date.now().toString().slice(-6)}-${i + 1}`,
            'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
            'iar_SecondaryOwner@odata.bind': `/systemusers(${uid})`,
            iar_iscomplianceobserver: false,
            iar_isdelegated: false,
            statecode: 0 as any,
            statuscode: 1 as any,
          }).catch((e) => console.warn('Create secondary owner notice:', e));
        }
      }
    }

    // 2. Synchronize single-select Compliance Observer (iar_iscomplianceobserver = true)
    if (complianceObserverId !== undefined) {
      const observerRows = currentBizOwners.filter((r: any) => isObserverRow(r));
      const targetObsId = extractCleanGuid(complianceObserverId).toLowerCase();
      const targetObsList = isGuid(targetObsId) ? [targetObsId] : [];

      for (const cur of observerRows) {
        const curObsId = extractCleanGuid(cur._iar_secondaryowner_value || cur.iar_secondaryowner).toLowerCase();
        if (!targetObsList.includes(curObsId)) {
          const idToDelete = cur.iar_issuebusinessownersid || cur.id;
          if (idToDelete) {
            await Iar_issuebusinessownersesService.delete(idToDelete).catch((e) =>
              console.warn('Delete compliance observer notice:', e)
            );
          }
        }
      }

      const existingObsIds = observerRows.map((cur: any) =>
        extractCleanGuid(cur._iar_secondaryowner_value || cur.iar_secondaryowner).toLowerCase()
      );
      if (isGuid(targetObsId) && !existingObsIds.includes(targetObsId)) {
        await Iar_issuebusinessownersesService.create({
          iar_iboid: `IBO-CO-${Date.now().toString().slice(-6)}`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_SecondaryOwner@odata.bind': `/systemusers(${targetObsId})`,
          iar_iscomplianceobserver: true,
          iar_isdelegated: false,
          statecode: 0 as any,
          statuscode: 1 as any,
        }).catch((e) => console.warn('Create compliance observer notice:', e));
      }
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Notice synchronizing secondary business owners:', err);
  }
}

/**
 * Synchronizes finding owners for an issue in iar_issueownerses
 */
export async function syncIssueOwners(issueId: string, ownerUserIds: string[]): Promise<void> {
  const cleanIssueGuid = extractCleanGuid(issueId);
  if (!isGuid(cleanIssueGuid)) return;

  try {
    const existingRes = await Iar_issueownersesService.getAll();
    const existingList = extractDataverseArray(existingRes as any);
    const currentOwners = existingList.filter((io: any) => {
      const ioIssue = io._iar_issueid_value || io.iar_issueid;
      return ioIssue && extractCleanGuid(ioIssue).toLowerCase() === cleanIssueGuid.toLowerCase();
    });

    const targetUserIds = ownerUserIds.map(id => extractCleanGuid(id).toLowerCase()).filter(id => isGuid(id));

    // Delete removed owners
    for (const cur of currentOwners) {
      const curOwnerId = extractCleanGuid(cur._iar_ownername_value || cur.iar_ownername).toLowerCase();
      if (!targetUserIds.includes(curOwnerId)) {
        const idToDelete = cur.iar_issueownersid || cur.id;
        if (idToDelete) {
          await Iar_issueownersesService.delete(idToDelete).catch(e => console.warn('Delete owner notice:', e));
        }
      }
    }

    // Add new owners
    const existingOwnerUserIds = currentOwners.map((cur: any) => extractCleanGuid(cur._iar_ownername_value || cur.iar_ownername).toLowerCase());
    for (let i = 0; i < targetUserIds.length; i++) {
      const uid = targetUserIds[i];
      if (!existingOwnerUserIds.includes(uid)) {
        await Iar_issueownersesService.create({
          iar_ioid: `IO-${Date.now().toString().slice(-6)}-${i + 1}`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_OwnerName@odata.bind': `/systemusers(${uid})`,
          iar_owneremail: '',
          statecode: 0,
          statuscode: 1
        }).catch(e => console.warn('Create owner notice:', e));
      }
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Notice synchronizing issue owners:', err);
  }
}

/**
 * Synchronizes sequential report reference numbers (iar_reportreference) across iar_issueses in Dataverse.
 */
export async function syncIssueReportReferences(issues: Issue[], engagementId?: string): Promise<void> {
  if (!Array.isArray(issues) || issues.length === 0) return;
  // Never modify iar_reportreference on excluded issues so their Dataverse exclusion timestamp (modifiedon) stays intact
  const activeIssues = issues.filter((item) => !isIssueExcluded(item));
  await Promise.all(
    activeIssues.map(async (item, idx) => {
      const refNum = Number(item.reportRef || idx + 1);
      const { cleanIssueGuid } = await resolveIssueGuidAndEngagementGuid(item.id, engagementId || item.engagementId);
      if (isGuid(cleanIssueGuid)) {
        try {
          await Iar_issuesesService.update(cleanIssueGuid, {
            iar_reportreference: refNum,
          } as any);
        } catch (err) {
          console.warn(`[DataverseReportingService] Notice updating iar_reportreference=${refNum} for issue ${cleanIssueGuid}:`, err);
        }
      }
    })
  );
}

/**
 * Fetches live issues for a specific engagement directly from Dataverse
 */
export async function fetchIssuesForEngagement(engagementId: string): Promise<Issue[]> {
  try {
    const payload = await fetchDataverseReportingData();
    const cleanId = (engagementId || '').replace(/[{}]/g, '').toLowerCase().trim();
    const foundJob = payload.jobs.find(j => {
      const jId = (j.id || '').replace(/[{}]/g, '').toLowerCase().trim();
      const jCode = (j.jobId || '').toLowerCase().trim();
      return jId === cleanId || jCode === cleanId;
    });
    return foundJob?.issuesList || [];
  } catch (err) {
    console.warn('[DataverseReportingService] fetchIssuesForEngagement error:', err);
    return [];
  }
}

export const FIELD_KEY_TO_OPTION_SET: Record<string, number> = {
  testProcedureCode: 1, // Test Procedures
  originalIssue: 2, // Original Issue
  criticality: 3, // Criticality
  accountableFunction: 4, // Accountable Function
  function: 5, // Function
  title: 6, // Issue Title
  issueNarrative: 7, // Description
  rootCause: 8, // Root Cause
  impact: 9, // Impact
  recommendation: 10, // Recommendation
  processArea: 11, // Process Area
  summaryFinding: 12, // Summary Finding
  auditorResponse: 13, // Auditor Response
  mitigatingControl: 14, // Mitigating Control
  exceptionRemedComments: 15, // Exception Remed Comments
  issueType: 16, // Issue Type
  issueCauseType: 17, // Issue Cause Type
  soxReportable: 18, // SOX Reportable
  issueSource: 19, // Issue Source
  keyTheme: 20, // Key Theme
  repeatFinding: 21, // Repeat Finding
  itAssetAccountableSector: 22, // IT Asset Accountable Sector
  impactedRegion: 23, // Impacted Region
  impactedSector: 24, // Impacted Sector
  impactedMrc: 25, // Impacted MRC
  quarterImpacted: 26, // Quarter Impacted
  salesUsd: 27, // Sales(USD)
  ibtUsd: 28, // IBT(USD)
  netIncomeUsd: 29, // Net Income(USD)
  totalAssetsUsd: 30, // Total Assets(USD)
  exceptionRemedDate: 31, // Exception - Remed Date
  revisedRemediationDate: 31, // Exception - Remed Date (Revised Remediation Date)
  primaryBusinessOwnerId: 32, // Accountable Contact
  secondaryBusinessOwnerIds: 33, // Supporting Contacts
  complianceObserverId: 34, // Compliance Observer
  businessManagementReason: 13,
  businessManagementResponse: 13,
  agreedRemediationDate: 31,
  businessManagementAttachment: 15,
};

export const OPTION_SET_TO_FIELD_KEY: Record<number, string> = {
  1: 'testProcedureCode',
  2: 'originalIssue',
  3: 'criticality',
  4: 'accountableFunction',
  5: 'function',
  6: 'title',
  7: 'issueNarrative',
  8: 'rootCause',
  9: 'impact',
  10: 'recommendation',
  11: 'processArea',
  12: 'summaryFinding',
  13: 'auditorResponse',
  14: 'mitigatingControl',
  15: 'exceptionRemedComments',
  16: 'issueType',
  17: 'issueCauseType',
  18: 'soxReportable',
  19: 'issueSource',
  20: 'keyTheme',
  21: 'repeatFinding',
  22: 'itAssetAccountableSector',
  23: 'impactedRegion',
  24: 'impactedSector',
  25: 'impactedMrc',
  26: 'quarterImpacted',
  27: 'salesUsd',
  28: 'ibtUsd',
  29: 'netIncomeUsd',
  30: 'totalAssetsUsd',
  31: 'revisedRemediationDate',
  32: 'primaryBusinessOwnerId',
  33: 'secondaryBusinessOwnerIds',
  34: 'complianceObserverId',
};

const getCaseInsensitive = (obj: any, ...keys: string[]): any => {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  const cleanKeys = keys.map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const actualKey of Object.keys(obj)) {
    const cleanActual = actualKey.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (cleanKeys.includes(cleanActual)) {
      if (obj[actualKey] !== undefined && obj[actualKey] !== null) {
        return obj[actualKey];
      }
    }
  }
  return undefined;
};

const FIELD_LABEL_TO_KEY: Record<string, string> = {
  'test procedures': 'testProcedureCode',
  'test procedure': 'testProcedureCode',
  'testprocedure': 'testProcedureCode',
  'testprocedurecode': 'testProcedureCode',
  'original issue': 'originalIssue',
  'original issue / auditor observation': 'originalIssue',
  'originalissue': 'originalIssue',
  'criticality': 'criticality',
  'criticality severity': 'criticality',
  'accountable function': 'accountableFunction',
  'accountablefunction': 'accountableFunction',
  'function': 'function',
  'issue title': 'title',
  'title': 'title',
  'issuetitle': 'title',
  'description': 'issueNarrative',
  'condition narrative': 'issueNarrative',
  'condition narrative & observed exceptions': 'issueNarrative',
  'issuenarrative': 'issueNarrative',
  'root cause': 'rootCause',
  'root cause analysis': 'rootCause',
  'rootcause': 'rootCause',
  'impact': 'impact',
  'impact & business risk exposure': 'impact',
  'recommendation': 'recommendation',
  'recommendations': 'recommendation',
  'recommendations & remediation criteria': 'recommendation',
  'process area': 'processArea',
  'accountable process area': 'accountableProcessArea',
  'area': 'processArea',
  'summary finding': 'summaryFinding',
  'summaryfinding': 'summaryFinding',
  'auditor response': 'auditorResponse',
  'auditorresponse': 'auditorResponse',
  'mitigating control': 'mitigatingControl',
  'mitigatingcontrol': 'mitigatingControl',
  'exception remed comments': 'exceptionRemedComments',
  'exception remediation comments': 'exceptionRemedComments',
  'exceptionremedcomments': 'exceptionRemedComments',
  'issue type': 'issueType',
  'issuetype': 'issueType',
  'issue cause type': 'issueCauseType',
  'issuecausetype': 'issueCauseType',
  'sox reportable': 'soxReportable',
  'soxreportable': 'soxReportable',
  'issue source': 'issueSource',
  'issuesource': 'issueSource',
  'issue finding source': 'issueSource',
  'key theme': 'keyTheme',
  'keytheme': 'keyTheme',
  'repeat finding': 'repeatFinding',
  'repeatfinding': 'repeatFinding',
  'it asset accountable sector': 'itAssetAccountableSector',
  'itassetaccountablesector': 'itAssetAccountableSector',
  'impacted region': 'impactedRegion',
  'impactedregion': 'impactedRegion',
  'impacted sector': 'impactedSector',
  'impactedsector': 'impactedSector',
  'impacted mrc': 'impactedMrc',
  'impactedmrc': 'impactedMrc',
  'quarter impacted': 'quarterImpacted',
  'quarterimpacted': 'quarterImpacted',
  'sales(usd)': 'salesUsd',
  'sales usd': 'salesUsd',
  'salesusd': 'salesUsd',
  'ibt(usd)': 'ibtUsd',
  'ibt usd': 'ibtUsd',
  'ibtusd': 'ibtUsd',
  'net income(usd)': 'netIncomeUsd',
  'net income usd': 'netIncomeUsd',
  'netincomeusd': 'netIncomeUsd',
  'total assets(usd)': 'totalAssetsUsd',
  'total assets usd': 'totalAssetsUsd',
  'totalassetsusd': 'totalAssetsUsd',
  'exception - remed date': 'revisedRemediationDate',
  'exception remediation date': 'revisedRemediationDate',
  'exceptionremeddate': 'revisedRemediationDate',
  'revised remediation date': 'revisedRemediationDate',
  'revisedremediationdate': 'revisedRemediationDate',
  'primary business owner': 'primaryBusinessOwnerId',
  'primarybusinessowner': 'primaryBusinessOwnerId',
  'primarybusinessownerid': 'primaryBusinessOwnerId',
  'accountable contact': 'primaryBusinessOwnerId',
  'accountablecontact': 'primaryBusinessOwnerId',
  'supporting contacts': 'secondaryBusinessOwnerIds',
  'supporting contact(s)': 'secondaryBusinessOwnerIds',
  'supportingcontact': 'secondaryBusinessOwnerIds',
  'supportingcontacts': 'secondaryBusinessOwnerIds',
  'secondarybusinessownerids': 'secondaryBusinessOwnerIds',
  'compliance observer': 'complianceObserverId',
  'complianceobserver': 'complianceObserverId',
  'complianceobserverid': 'complianceObserverId',
};

const resolveFieldKey = (rawField: any, rawFieldName?: any): string => {
  if (typeof rawField === 'number' && OPTION_SET_TO_FIELD_KEY[rawField]) {
    return OPTION_SET_TO_FIELD_KEY[rawField];
  }
  if (typeof rawField === 'string') {
    const parsedNum = parseInt(rawField, 10);
    if (!isNaN(parsedNum) && OPTION_SET_TO_FIELD_KEY[parsedNum]) {
      return OPTION_SET_TO_FIELD_KEY[parsedNum];
    }
    const clean = rawField.toLowerCase().trim();
    if (FIELD_LABEL_TO_KEY[clean]) {
      return FIELD_LABEL_TO_KEY[clean];
    }
    if (FIELD_KEY_TO_OPTION_SET[rawField]) {
      return rawField;
    }
  }
  if (rawFieldName && typeof rawFieldName === 'string') {
    const clean = rawFieldName.toLowerCase().trim();
    if (FIELD_LABEL_TO_KEY[clean]) {
      return FIELD_LABEL_TO_KEY[clean];
    }
  }
  return 'title';
};

/**
 * Fetches all field-level comments for an issue and engagement from iar_issuecommentses table.
 */
export async function fetchCommentsForIssue(issueId: string, engagementId?: string): Promise<IssueComment[]> {
  const cleanIssueId = (issueId || '').replace(/[{}]/g, '').toLowerCase().trim();
  const cleanEngId = (engagementId || '').replace(/[{}]/g, '').toLowerCase().trim();

  try {
    const res = await withTimeout(
      Iar_issuecommentsesService.getAll(),
      15000,
      'Iar_issuecommentsesService.getAll'
    );
    const rawList = extractDataverseArray(res as any);

    if (rawList && rawList.length > 0) {
      // 1. Build quick user map
      const userMap: Record<string, string> = {};
      try {
        const usersRes = await SystemusersService.getAll();
        const usersList = extractDataverseArray(usersRes as any);
        usersList.forEach((u: any) => {
          const uid = extractCleanGuid(u.systemuserid || u.id);
          if (uid) userMap[uid] = u.fullname || u.internalemailaddress || 'Auditor';
        });
      } catch {
        // ignore user map resolution failure
      }

      // 2. Resolve target engagement GUID and related issues
      let targetEngGuid = isGuid(cleanEngId) ? cleanEngId : '';
      let targetIssueGuid = isGuid(cleanIssueId) ? cleanIssueId : '';
      const engagementIssueGuids = new Set<string>();

      try {
        // Look up issues to map between GUIDs, codes, and engagements
        const issuesRes = await Iar_issuesesService.getAll();
        const issuesList = extractDataverseArray(issuesRes as any);

        issuesList.forEach((iss: any) => {
          const ig = extractCleanGuid(iss.iar_issuesid || iss.id);
          const ic = String(iss.iar_issueid || '').toLowerCase().trim();
          const it = String(iss.iar_issuetitle || '').toLowerCase().trim();
          const engFk = extractCleanGuid(
            iss._iar_engagementid_value ||
            iss.iar_engagementid
          );

          if (cleanEngId && (engFk === cleanEngId || (targetEngGuid && engFk === targetEngGuid))) {
            if (ig) engagementIssueGuids.add(ig);
          }

          if (cleanIssueId && (ig === cleanIssueId || ic === cleanIssueId || it === cleanIssueId)) {
            targetIssueGuid = ig;
            if (engFk && !targetEngGuid) {
              targetEngGuid = engFk;
            }
          }
        });
      } catch {
        // ignore issues list error
      }

      if (!targetEngGuid && cleanEngId) {
        try {
          const engRes = await Iar_engagementsesService.getAll();
          const engList = extractDataverseArray(engRes as any);
          const foundEng = engList.find((e: any) => {
            const eg = extractCleanGuid(e.iar_engagementsid || e.id);
            const ec = String(e.iar_name || e.iar_engagementcode || '').toLowerCase().trim();
            const en = String(e.iar_engagementname || '').toLowerCase().trim();
            return eg === cleanEngId || ec === cleanEngId || en === cleanEngId;
          });
          if (foundEng) {
            targetEngGuid = extractCleanGuid(foundEng.iar_engagementsid || foundEng.id);
          }
        } catch {
          // ignore engagement list error
        }
      }

      // 3. Filter comments matching the active engagement and issue
      const matched = rawList.filter((item: any) => {
        const itemIssueGuid = extractCleanGuid(
          getCaseInsensitive(item, '_iar_issueid_value', '_iar_IssueID_value', 'iar_issueid', 'iar_IssueID')
        );
        const itemEngGuid = extractCleanGuid(
          getCaseInsensitive(item, '_iar_engagementid_value', '_iar_EngagementID_value', 'iar_engagementid', 'iar_EngagementID')
        );

        // Engagement match check
        const matchesEngagement = targetEngGuid
          ? (!itemEngGuid || itemEngGuid === targetEngGuid || (cleanEngId && itemEngGuid === cleanEngId) || (itemIssueGuid && engagementIssueGuids.has(itemIssueGuid)))
          : cleanEngId
            ? (!itemEngGuid || itemEngGuid === cleanEngId || (itemIssueGuid && engagementIssueGuids.has(itemIssueGuid)))
            : true;

        // Issue match check
        const matchesIssue = targetIssueGuid
          ? (itemIssueGuid === targetIssueGuid || itemIssueGuid === cleanIssueId)
          : cleanIssueId
            ? (itemIssueGuid === cleanIssueId)
            : true;

        return matchesEngagement && matchesIssue;
      });

      console.info(
        `[DataverseReportingService] fetchCommentsForIssue: Found ${matched.length} comments from ${rawList.length} total Dataverse records (Eng: "${targetEngGuid || cleanEngId}", Issue: "${targetIssueGuid || cleanIssueId}").`
      );

      const comments: IssueComment[] = matched.map((item: any) => {
        // 1. Resolve fieldKey (check embedded key in iar_issuecommentid first, then OptionSet / name)
        const commentCodeFull = String(
          getCaseInsensitive(item, 'iar_issuecommentid', 'iar_IssueCommentID', 'iar_issuecomment_code') || ''
        );
        let fieldKey = '';
        if (commentCodeFull.includes(':')) {
          fieldKey = commentCodeFull.split(':')[1]?.trim() || '';
        }
        if (!fieldKey) {
          const rawField = getCaseInsensitive(item, 'iar_field', 'iar_Field', '_iar_field_value');
          const rawFieldName = getCaseInsensitive(item, 'iar_fieldname', 'iar_FieldName');
          fieldKey = resolveFieldKey(rawField, rawFieldName);
        }

        const authorGuid = extractCleanGuid(
          getCaseInsensitive(item, '_iar_commentedby_value', '_iar_CommentedBy_value', 'iar_commentedby', 'iar_CommentedBy')
        );
        const taggedGuid = extractCleanGuid(
          getCaseInsensitive(item, '_iar_taggedto_value', '_iar_TaggedTo_value', 'iar_taggedto', 'iar_TaggedTo')
        );
        const resolverGuid = extractCleanGuid(
          getCaseInsensitive(item, '_iar_completedby_value', '_iar_CompletedBy_value', 'iar_completedby', 'iar_CompletedBy')
        );
        const statusCode = Number(getCaseInsensitive(item, 'iar_commentcompletionstatus', 'iar_CommentCompletionStatus'));
        const isResolved = statusCode === 2; // 2 = Done

        const commentText = String(getCaseInsensitive(item, 'iar_comment', 'iar_Comment') || '').trim();
        const commentId = String(
          getCaseInsensitive(item, 'iar_issuecommentsid', 'iar_issuecommentid', 'iar_IssueCommentID', 'id') || `COM-${Date.now()}`
        );
        const completedDate = getCaseInsensitive(item, 'iar_completeddatetime', 'iar_CompletedDateTime');
        const commentedDate = getCaseInsensitive(item, 'iar_commenteddatetime', 'iar_CommentedDateTime', 'createdon') || new Date().toISOString();
        const commIssueGuid = extractCleanGuid(
          getCaseInsensitive(item, '_iar_issueid_value', '_iar_IssueID_value', 'iar_issueid', 'iar_IssueID')
        );

        return {
          commentId,
          issueId: cleanIssueId || commIssueGuid,
          fieldKey,
          content: commentText,
          authorId: authorGuid || 'USR-001',
          authorName: userMap[authorGuid] || (item.iar_commentedby as any)?.fullname || 'Reviewer',
          taggedUserId: taggedGuid || null,
          taggedUserName: taggedGuid ? (userMap[taggedGuid] || (item.iar_taggedto as any)?.fullname || 'Assigned Auditor') : null,
          isResolved,
          resolvedById: resolverGuid || null,
          resolvedByName: resolverGuid ? (userMap[resolverGuid] || (item.iar_completedby as any)?.fullname || 'Reviewer') : null,
          resolvedAt: completedDate || null,
          createdAt: commentedDate,
        };
      });

      return comments;
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed to fetch comments from iar_issuecommentses, falling back to mock provider:', err);
  }

  return mockDataverseProvider.getCommentsByIssueId(issueId, engagementId);
}

/**
 * Creates a new field-level comment record in iar_issuecommentses table.
 */
export async function createDataverseComment(
  commentData: Partial<IssueComment> & {
    engagementId?: string;
    authorEmail?: string;
    taggedUserEmail?: string;
    engagementName?: string;
    issueTitle?: string;
  }
): Promise<IssueComment> {
  const cleanIssueId = (commentData.issueId || '').replace(/[{}]/g, '').toLowerCase().trim();
  const cleanEngId = (commentData.engagementId || '').replace(/[{}]/g, '').toLowerCase().trim();

  const fieldOption = (commentData.fieldKey && FIELD_KEY_TO_OPTION_SET[commentData.fieldKey]) || 6;
  const commentCode = `COM-${Date.now().toString().slice(-6)}:${commentData.fieldKey || 'title'}`;

  // 1. Resolve issue GUID and its parent engagement
  let resolvedIssueGuid = isGuid(cleanIssueId) ? cleanIssueId : '';
  let resolvedEngagementGuid = isGuid(cleanEngId) ? cleanEngId : '';

  try {
    const issuesRes = await Iar_issuesesService.getAll();
    const issuesList = extractDataverseArray(issuesRes as any);
    const foundIssue = issuesList.find((iss: any) => {
      const ig = extractCleanGuid(iss.iar_issuesid || iss.id);
      const ic = String(iss.iar_issueid || '').toLowerCase().trim();
      const it = String(iss.iar_issuetitle || '').toLowerCase().trim();
      return (
        ig === cleanIssueId ||
        ic === cleanIssueId ||
        it === cleanIssueId ||
        (cleanIssueId.includes('issue-') && ic.includes(cleanIssueId.replace('issue-', 'iss-')))
      );
    });

    if (foundIssue) {
      resolvedIssueGuid = extractCleanGuid(foundIssue.iar_issuesid || foundIssue.id);
      if (!resolvedEngagementGuid) {
        resolvedEngagementGuid = extractCleanGuid(
          foundIssue._iar_engagementid_value ||
          foundIssue.iar_engagementid
        );
      }
    } else if (!resolvedIssueGuid && issuesList.length > 0) {
      resolvedIssueGuid = extractCleanGuid(issuesList[0].iar_issuesid || issuesList[0].id);
      if (!resolvedEngagementGuid) {
        resolvedEngagementGuid = extractCleanGuid(
          issuesList[0]._iar_engagementid_value ||
          issuesList[0].iar_engagementid
        );
      }
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed looking up issue for comment binding:', err);
  }

  // 2. Resolve engagement GUID if not yet resolved
  if (!resolvedEngagementGuid) {
    try {
      const engRes = await Iar_engagementsesService.getAll();
      const engList = extractDataverseArray(engRes as any);
      const foundEng = engList.find((e: any) => {
        const eg = extractCleanGuid(e.iar_engagementsid || e.id);
        const ec = String(e.iar_name || e.iar_engagementcode || '').toLowerCase().trim();
        const en = String(e.iar_engagementname || '').toLowerCase().trim();
        return eg === cleanEngId || ec === cleanEngId || en === cleanEngId;
      });
      if (foundEng) {
        resolvedEngagementGuid = extractCleanGuid(foundEng.iar_engagementsid || foundEng.id);
      } else if (engList.length > 0) {
        resolvedEngagementGuid = extractCleanGuid(engList[0].iar_engagementsid || engList[0].id);
      }
    } catch (err) {
      console.warn('[DataverseReportingService] Failed looking up engagement for comment binding:', err);
    }
  }

  // 3. Resolve author user GUID
  let resolvedAuthorGuid = isGuid(commentData.authorId) ? extractCleanGuid(commentData.authorId) : '';
  let resolvedTaggedGuid = isGuid(commentData.taggedUserId) ? extractCleanGuid(commentData.taggedUserId) : '';
  let resolvedTaggedEmail = (commentData.taggedUserEmail || '').trim().toLowerCase();

  try {
    const usersRes = await SystemusersService.getAll();
    const usersList = extractDataverseArray(usersRes as any);

    if (!resolvedAuthorGuid) {
      const emailToMatch = (commentData.authorEmail || '').toLowerCase().trim();
      const nameToMatch = (commentData.authorName || '').toLowerCase().trim();
      const matchedAuthor = usersList.find((u: any) => {
        const em = String(u.internalemailaddress || '').toLowerCase().trim();
        const fn = String(u.fullname || '').toLowerCase().trim();
        return (
          (emailToMatch && em === emailToMatch) ||
          (nameToMatch && (fn === nameToMatch || fn.includes(nameToMatch.split(' ')[0])))
        );
      });
      if (matchedAuthor) {
        resolvedAuthorGuid = extractCleanGuid(matchedAuthor.systemuserid || matchedAuthor.id);
      } else if (usersList.length > 0) {
        resolvedAuthorGuid = extractCleanGuid(usersList[0].systemuserid || usersList[0].id);
      }
    }

    if (commentData.taggedUserId || commentData.taggedUserName || resolvedTaggedEmail) {
      const tagNameToMatch = (commentData.taggedUserName || '').toLowerCase().trim();
      const tagIdToMatch = (resolvedTaggedGuid || commentData.taggedUserId || '').toLowerCase().trim();
      const matchedTag = usersList.find((u: any) => {
        const ug = extractCleanGuid(u.systemuserid || u.id);
        const em = String(u.internalemailaddress || '').toLowerCase().trim();
        const fn = String(u.fullname || '').toLowerCase().trim();
        return (
          (tagIdToMatch && ug === tagIdToMatch) ||
          (resolvedTaggedEmail && em === resolvedTaggedEmail) ||
          (tagIdToMatch && em === tagIdToMatch) ||
          (tagNameToMatch && fn === tagNameToMatch)
        );
      });
      if (matchedTag) {
        if (!resolvedTaggedGuid) {
          resolvedTaggedGuid = extractCleanGuid(matchedTag.systemuserid || matchedTag.id);
        }
        if (!resolvedTaggedEmail) {
          resolvedTaggedEmail = String(matchedTag.internalemailaddress || '').trim().toLowerCase();
        }
      }
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed looking up systemusers for comment author/tagged:', err);
  }

  // 4. If all required Dataverse navigation properties are valid GUIDs, persist to Dataverse table
  if (resolvedIssueGuid && resolvedEngagementGuid && resolvedAuthorGuid) {
    try {
      const payload: any = {
        iar_comment: (commentData.content || '').trim(),
        iar_commentcompletionstatus: 1, // 1 = Pending
        iar_commenteddatetime: new Date().toISOString(),
        iar_field: fieldOption,
        iar_issuecommentid: commentCode,
        'iar_IssueID@odata.bind': `/iar_issueses(${resolvedIssueGuid})`,
        'iar_EngagementID@odata.bind': `/iar_engagementses(${resolvedEngagementGuid})`,
        'iar_CommentedBy@odata.bind': `/systemusers(${resolvedAuthorGuid})`,
        statecode: 0,
        statuscode: 1,
      };

      if (resolvedTaggedGuid) {
        payload['iar_TaggedTo@odata.bind'] = `/systemusers(${resolvedTaggedGuid})`;
      }

      console.info('[DataverseReportingService] Creating comment in Dataverse table iar_issuecommentses:', payload);
      const res = await withTimeout(
        Iar_issuecommentsesService.create(payload),
        15000,
        'Iar_issuecommentsesService.create'
      );
      const createdItem = (res as any)?.data || (res as any)?.value || res;
      const createdId = extractCleanGuid(createdItem?.iar_issuecommentsid || createdItem?.id) || commentCode;

      console.info('[DataverseReportingService] Successfully recorded comment in Dataverse table iar_issuecommentses. ID:', createdId);

      const savedComment: IssueComment = {
        commentId: createdId,
        issueId: commentData.issueId || resolvedIssueGuid,
        fieldKey: commentData.fieldKey || 'title',
        content: (commentData.content || '').trim(),
        authorId: resolvedAuthorGuid,
        authorName: commentData.authorName || 'Current Auditor',
        authorRole: commentData.authorRole,
        taggedUserId: resolvedTaggedGuid || null,
        taggedUserName: commentData.taggedUserName || null,
        isResolved: false,
        createdAt: new Date().toISOString(),
      };

      // Also sync into mock provider cache so in-memory store remains updated
      mockDataverseProvider.addComment(savedComment);

      // Dispatch @mention notification in Dataverse iar_usernotificationses for tagged user
      const isSelfMention =
        Boolean(resolvedTaggedEmail && commentData.authorEmail && resolvedTaggedEmail === commentData.authorEmail.trim().toLowerCase());
      if (resolvedTaggedEmail && !isSelfMention) {
        resolveNotificationDisplayNames(
          resolvedEngagementGuid,
          resolvedIssueGuid,
          commentData.engagementName,
          commentData.issueTitle
        )
          .then(({ engagementName, issueTitle }) =>
            NotificationService.notifyCommentMention({
              taggedUserEmail: resolvedTaggedEmail,
              taggedUserGuid: resolvedTaggedGuid || undefined,
              commentText: (commentData.content || '').trim(),
              senderName: commentData.authorName || 'Auditor',
              senderGuid: resolvedAuthorGuid || undefined,
              engagementId: resolvedEngagementGuid,
              engagementName,
              issueId: resolvedIssueGuid,
              issueTitle,
              commentId: createdId,
              fieldKey: commentData.fieldKey,
            })
          )
          .catch((e) => console.warn('[DataverseReportingService] Notice dispatching comment mention notification:', e));
      }

      return savedComment;
    } catch (err) {
      console.warn('[DataverseReportingService] Failed to create comment in iar_issuecommentses table, falling back to mock provider:', err);
    }
  } else {
    console.warn('[DataverseReportingService] Missing navigation GUIDs for comment creation. Issue GUID:', resolvedIssueGuid, 'Eng GUID:', resolvedEngagementGuid, 'Author GUID:', resolvedAuthorGuid);
  }

  return mockDataverseProvider.addComment(commentData);
}

/**
 * Resolves a comment record in iar_issuecommentses table.
 */
export async function resolveDataverseComment(
  commentId: string,
  resolvedByUserId: string,
  resolvedByName?: string
): Promise<IssueComment> {
  const cleanCommentId = (commentId || '').replace(/[{}]/g, '').toLowerCase().trim();
  let resolvedCommentGuid = isGuid(cleanCommentId) ? cleanCommentId : '';

  // 1. Resolve comment GUID if commentId was a custom code like COM-12345
  if (!resolvedCommentGuid) {
    try {
      const commRes = await Iar_issuecommentsesService.getAll();
      const rawCommList = extractDataverseArray(commRes as any);
      const found = rawCommList.find((c: any) => {
        const cg = extractCleanGuid(c.iar_issuecommentsid || c.id);
        const cc = String(c.iar_issuecommentid || '').toLowerCase().trim();
        return cg === cleanCommentId || cc === cleanCommentId;
      });
      if (found) {
        resolvedCommentGuid = extractCleanGuid(found.iar_issuecommentsid || found.id);
      }
    } catch {
      // ignore comment lookup error
    }
  }

  // 2. Resolve resolver systemuser GUID
  let resolverGuid = isGuid(resolvedByUserId) ? extractCleanGuid(resolvedByUserId) : '';
  if (!resolverGuid) {
    try {
      const usersRes = await SystemusersService.getAll();
      const usersList = extractDataverseArray(usersRes as any);
      const matched = usersList.find((u: any) => {
        const ug = extractCleanGuid(u.systemuserid || u.id);
        const em = String(u.internalemailaddress || '').toLowerCase().trim();
        const fn = String(u.fullname || '').toLowerCase().trim();
        return (
          ug === resolvedByUserId.toLowerCase() ||
          (em && em === resolvedByUserId.toLowerCase()) ||
          (resolvedByName && fn.includes(resolvedByName.toLowerCase()))
        );
      });
      if (matched) {
        resolverGuid = extractCleanGuid(matched.systemuserid || matched.id);
      } else if (usersList.length > 0) {
        resolverGuid = extractCleanGuid(usersList[0].systemuserid || usersList[0].id);
      }
    } catch {
      // ignore user resolution error
    }
  }

  // 3. Update Dataverse record completion status
  if (resolvedCommentGuid) {
    try {
      const updatePayload: any = {
        iar_commentcompletionstatus: 2, // 2 = Done
        iar_completeddatetime: new Date().toISOString(),
      };
      if (resolverGuid) {
        updatePayload['iar_CompletedBy@odata.bind'] = `/systemusers(${resolverGuid})`;
      }

      await withTimeout(
        Iar_issuecommentsesService.update(resolvedCommentGuid, updatePayload),
        15000,
        'Iar_issuecommentsesService.update'
      );
      console.info('[DataverseReportingService] Successfully marked comment completion status to Done (2) in iar_issuecommentses:', resolvedCommentGuid);
    } catch (err) {
      console.warn('[DataverseReportingService] Failed to update comment completion status in Dataverse:', err);
    }
  }

  // Keep mock provider in sync
  mockDataverseProvider.resolveComment(commentId, resolvedByUserId);

  return {
    commentId,
    issueId: '',
    fieldKey: '',
    content: '',
    authorId: '',
    authorName: '',
    isResolved: true,
    resolvedById: resolverGuid || resolvedByUserId,
    resolvedByName: resolvedByName || 'Reviewer',
    resolvedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Helper to resolve an issue's clean GUID and engagement GUID from any ID, code, or title
 */
async function resolveIssueGuidAndEngagementGuid(issueId: string, engagementId?: string) {
  let cleanIssueGuid = extractCleanGuid(issueId);
  let cleanEngGuid = extractCleanGuid(engagementId);

  if (!isGuid(cleanIssueGuid) || !isGuid(cleanEngGuid)) {
    try {
      const issuesRes = await Iar_issuesesService.getAll();
      const issuesList = extractDataverseArray(issuesRes as any);
      const targetLower = (issueId || '').toLowerCase().trim();
      const matched = issuesList.find((iss: any) => {
        const ig = extractCleanGuid(iss.iar_issuesid || iss.id);
        const ic = String(iss.iar_issueid || '').toLowerCase().trim();
        const it = String(iss.iar_issuetitle || '').toLowerCase().trim();
        return ig === targetLower || ic === targetLower || it === targetLower;
      });
      if (matched) {
        cleanIssueGuid = extractCleanGuid(matched.iar_issuesid || matched.id);
        if (!cleanEngGuid) {
          cleanEngGuid = extractCleanGuid(matched._iar_engagementid_value || matched.iar_engagementid);
        }
      }
    } catch (e) {
      console.warn('[DataverseReportingService] Failed resolving issue GUID:', e);
    }
  }

  return { cleanIssueGuid, cleanEngGuid };
}



/**
 * Acquires a soft record lock on an issue in Dataverse (iar_issueses),
 * updates lock status and timestamp, binds iar_LockedBy,
 * and emits a GxP audit trail log into iar_issuelogses (iar_logsubtype: 4 Locking).
 */
export async function acquireIssueLock(
  issueId: string,
  engagementId?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  assignedUsers?: any[]
): Promise<IssueLock> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = await resolveUserGuid(user);
  const nowIso = new Date().toISOString();
  const userName = user?.name || 'Current Auditor';
  const lockActorRole = resolveActorRoleFromEngagement(user, assignedUsers, 'Auditor');

  console.info(`[DataverseReportingService] Acquiring lock for issue ${cleanIssueGuid} by ${userName} (${cleanUserGuid})`);

  if (isGuid(cleanIssueGuid)) {
    try {
      const payload: any = {
        iar_lockstatus: true,
        iar_lockeddatetime: nowIso,
      };
      if (cleanUserGuid) {
        payload['iar_LockedBy@odata.bind'] = `/systemusers(${cleanUserGuid})`;
      }

      await withTimeout(
        Iar_issuesesService.update(cleanIssueGuid, payload),
        15000,
        'Iar_issuesesService.update(acquireLock)'
      );
      console.info(`[DataverseReportingService] Successfully updated iar_issueses lockstatus=true for issue ${cleanIssueGuid}`);
    } catch (err) {
      console.warn(`[DataverseReportingService] Failed updating lock in Dataverse table iar_issueses:`, err);
    }

    // Step 2: GxP audit trail log into iar_issuelogses (subtype 4: Locking)
    if (cleanEngGuid) {
      try {
        await Iar_issuelogsesService.create({
          iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
          iar_modules: 822500001 as any, // 822500001: Audit Report
          iar_logtype: 2 as any, // 2: Workflow
          iar_logsubtype: 4 as any, // 4: Locking
          iar_fieldreference: 'iar_lockstatus',
          iar_fromdata: 'Unlocked',
          iar_todata: `Locked by ${userName}`,
          iar_workflowremarks: `Record lock acquired by ${userName}`,
          iar_loggeddatetime: nowIso,
          'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_LoggedBy@odata.bind': cleanUserGuid ? `/systemusers(${cleanUserGuid})` : (undefined as any),
          statecode: 0 as any,
          statuscode: 1 as any,
        });
        console.info(`[DataverseReportingService] Successfully logged lock event to iar_issuelogses for issue ${cleanIssueGuid}`);
      } catch (logErr) {
        console.warn(`[DataverseReportingService] Notice logging lock event to iar_issuelogses:`, logErr);
      }
    }
  }

  // Also sync in-memory mock provider
  mockDataverseProvider.acquireIssueLock(issueId, engagementId, user);

  return {
    isLocked: true,
    lockedBy: {
      userId: cleanUserGuid || user?.userId,
      name: userName,
      email: user?.email,
      role: lockActorRole,
      avatar: userName.slice(0, 2).toUpperCase(),
      avatarBg: '#000099',
      timestamp: 'just now',
      activity: 'Reviewing finding workpaper',
    },
    lockedAt: nowIso,
  };
}

/**
 * Releases a soft record lock on an issue in Dataverse (iar_issueses),
 * clears lock status, datetime, and iar_LockedBy binding,
 * and emits an audit trail log into iar_issuelogses (iar_logsubtype: 4 Locking).
 */
export async function releaseIssueLock(
  issueId: string,
  engagementId?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  reason?: string
): Promise<IssueLock> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = await resolveUserGuid(user);
  const nowIso = new Date().toISOString();
  const userName = user?.name || 'User';

  console.info(`[DataverseReportingService] Releasing lock for issue ${cleanIssueGuid} (reason: ${reason || 'normal exit'})`);

  if (isGuid(cleanIssueGuid)) {
    try {
      const payload: any = {
        iar_lockstatus: false,
        iar_lockeddatetime: null,
      };

      const releaseRes = await withTimeout(
        Iar_issuesesService.update(cleanIssueGuid, payload),
        15000,
        'Iar_issuesesService.update(releaseLock)'
      );
      assertDataverseSuccess(releaseRes, 'Iar_issuesesService.update(releaseLock)');
      console.info(`[DataverseReportingService] Successfully released iar_issueses lock for issue ${cleanIssueGuid}`);
    } catch (err) {
      console.warn(`[DataverseReportingService] Failed releasing lock in Dataverse table iar_issueses:`, err);
    }

    // Step 2: GxP audit trail log into iar_issuelogses (subtype 4: Locking)
    if (cleanEngGuid) {
      try {
        await Iar_issuelogsesService.create({
          iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
          iar_modules: 822500001 as any, // 822500001: Audit Report
          iar_logtype: 2 as any, // 2: Workflow
          iar_logsubtype: 4 as any, // 4: Locking
          iar_fieldreference: 'iar_lockstatus',
          iar_fromdata: 'Locked',
          iar_todata: 'Unlocked',
          iar_workflowremarks: reason || `Record lock released by ${userName}`,
          iar_loggeddatetime: nowIso,
          'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_LoggedBy@odata.bind': cleanUserGuid ? `/systemusers(${cleanUserGuid})` : (undefined as any),
          statecode: 0 as any,
          statuscode: 1 as any,
        });
        console.info(`[DataverseReportingService] Successfully logged unlock event to iar_issuelogses for issue ${cleanIssueGuid}`);
      } catch (logErr) {
        console.warn(`[DataverseReportingService] Notice logging unlock event to iar_issuelogses:`, logErr);
      }
    }
  }

  // Also sync in-memory mock provider
  mockDataverseProvider.releaseIssueLock(issueId, engagementId, user, reason);

  return {
    isLocked: false,
    lockedBy: null,
    lockedAt: null,
  };
}

/**
 * Toggle Issue Function ("Mark Not My Function"):
 * - Switches an issue's function track between IT (822500000) and FinOps (822500001)
 * - Routes ONLY this issue to Pending Staff (822500000)
 * - Assigns iar_CurrentOwner strictly to the target function's Staff Auditor (or 'Unassigned' / cleared if absent)
 * - Releases any active edit lock and runs Universal Report Unbundling if triggered from report-level stage
 * - Logs the transition in iar_issuelogses and notifies the target-function Staff Auditor
 */
export async function toggleIssueFunction(
  issueId: string,
  engagementId?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  forcedTargetFunction?: 'IT' | 'FinOps',
  allEngagementIssues?: any[],
  assignedUsers?: any[]
): Promise<{
  function: 'IT' | 'FinOps';
  tech: 'IT' | 'FinOps';
  status: string;
  currentOwner: string;
  currentOwnerId?: string;
  currentOwnerEmail?: string;
  unbundledSiblings?: Issue[];
}> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = await resolveUserGuid(user);
  const actorName = user?.name || 'Reviewer';
  const actorRole = resolveActorRoleFromEngagement(user, assignedUsers, user?.role || 'Reviewer');
  const actorBaseRole = getRoleDetails(actorRole).baseRole;
  const nowIso = new Date().toISOString();

  const existingIssueObj = (allEngagementIssues || []).find(
    (i) => i.id === issueId || extractCleanGuid(i.id).toLowerCase() === cleanIssueGuid.toLowerCase()
  );
  let currentFunctionStr: 'IT' | 'FinOps' =
    existingIssueObj?.function === 'FinOps' || existingIssueObj?.tech === 'FinOps' ? 'FinOps' : 'IT';
  let previousStatus = String(existingIssueObj?.status || 'Pending Staff');

  // 1. Determine current function & status from Dataverse when available
  if (isGuid(cleanIssueGuid)) {
    try {
      const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
      const currData = curr?.data || curr;
      if (currData?.iar_function === 822500001) {
        currentFunctionStr = 'FinOps';
      } else if (currData?.iar_function === 822500000) {
        currentFunctionStr = 'IT';
      }
      if (currData?.iar_issuestatus !== undefined && ISSUE_STATUS_MAP[currData.iar_issuestatus]) {
        previousStatus = ISSUE_STATUS_MAP[currData.iar_issuestatus];
      }
    } catch {
      // fallback to in-memory values
    }
  }

  const nextFunction: 'IT' | 'FinOps' = forcedTargetFunction || (currentFunctionStr === 'IT' ? 'FinOps' : 'IT');
  const nextFunctionCode = nextFunction === 'FinOps' ? 822500001 : 822500000;
  const targetStatusText = 'Pending Staff';
  const targetStatusCode = 822500000;

  // Strictly match Staff Auditor (`baseRole === 'auditor'`) of the target function on this engagement.
  // If none exists, show 'Unassigned' and clear iar_CurrentOwner.
  let resolvedAssignedUsers = Array.isArray(assignedUsers) ? assignedUsers : [];
  if (resolvedAssignedUsers.length === 0 && _cachedReportingPayload?.jobs && (cleanEngGuid || engagementId)) {
    const targetEngNorm = (cleanEngGuid || engagementId || '').toLowerCase();
    const cachedJob = _cachedReportingPayload.jobs.find(
      (j: any) =>
        (extractCleanGuid(j.id).toLowerCase() || String(j.id || '').toLowerCase()) === targetEngNorm ||
        String(j.jobId || '').toLowerCase() === targetEngNorm
    );
    if (Array.isArray(cachedJob?.assignedUsers)) {
      resolvedAssignedUsers = cachedJob.assignedUsers;
    }
  }

  const targetStaffUser = resolvedAssignedUsers.find((u: any) => {
    const { baseRole, domain } = getRoleDetails(u.roleId || u.roleName || u.roleAbbr);
    return baseRole === 'auditor' && domain === nextFunction;
  });

  const targetOwnerName = targetStaffUser?.displayName || targetStaffUser?.name || 'Unassigned';
  const targetOwnerEmail = targetStaffUser?.email || '';
  let targetOwnerGuid =
    targetStaffUser?.systemUserId && isGuid(extractCleanGuid(targetStaffUser.systemUserId))
      ? extractCleanGuid(targetStaffUser.systemUserId)
      : '';
  if (targetStaffUser && !targetOwnerGuid && (targetOwnerEmail || targetOwnerName !== 'Unassigned')) {
    targetOwnerGuid = await resolveUserGuid({ name: targetOwnerName, email: targetOwnerEmail });
  }

  const remarkText = `Function re-assigned from ${currentFunctionStr} to ${nextFunction} via "Mark Not My Function" by ${actorName}; routed to ${targetStatusText} (${targetOwnerName})`;
  console.info(`[DataverseReportingService] Toggling issue ${cleanIssueGuid} function from ${currentFunctionStr} to ${nextFunction} -> ${targetStatusText} (Owner: ${targetOwnerName}) by ${actorName}`);

  // 2. Update Dataverse table iar_issueses
  if (isGuid(cleanIssueGuid)) {
    const payload: any = {
      iar_function: nextFunctionCode,
      iar_issuestatus: targetStatusCode,
      iar_workflowremarks: remarkText,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (isGuid(targetOwnerGuid)) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${targetOwnerGuid})`;
    }

    const toggleRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(toggleIssueFunction)'
    );
    assertDataverseSuccess(toggleRes, 'Iar_issuesesService.update(toggleIssueFunction)');
    invalidateReportingFetchCache();
    if (isGuid(cleanEngGuid)) {
      flagExecutiveReportIssuesUpdated(cleanEngGuid).catch(() => {});
    }
    console.info(`[DataverseReportingService] Successfully updated iar_issueses iar_function=${nextFunctionCode}, iar_issuestatus=${targetStatusCode}, owner=${targetOwnerName}`);

    // 3. Log event into iar_issuelogses
    if (cleanEngGuid) {
      try {
        await Iar_issuelogsesService.create({
          iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
          iar_modules: 822500001 as any, // 822500001: Audit Report
          iar_logtype: 2 as any, // 2: Workflow
          iar_logsubtype: 1 as any, // 1: Update
          iar_fieldreference: 'iar_function',
          iar_fromdata: `${currentFunctionStr} (${previousStatus})`,
          iar_todata: `${nextFunction} (${targetStatusText})`,
          iar_workflowremarks: remarkText,
          iar_loggeddatetime: nowIso,
          'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_LoggedBy@odata.bind': cleanUserGuid ? `/systemusers(${cleanUserGuid})` : (undefined as any),
          statecode: 0 as any,
          statuscode: 1 as any,
        });
        console.info(`[DataverseReportingService] Successfully logged toggle function event to iar_issuelogses`);
      } catch (logErr) {
        console.warn('[DataverseReportingService] Notice logging toggle function event to iar_issuelogses:', logErr);
      }
    }
  }

  // 4. Report Unbundling when triggered from report-level stage (Director / Director Completed / VP / Completed)
  let unbundledSiblings: Issue[] = [];
  const prevLower = previousStatus.toLowerCase().trim();
  const isDirectorOrVP = actorBaseRole === 'director' || actorBaseRole === 'vp';
  const isReportLevelStage = isBundledReportStageStatus(prevLower);

  if ((isDirectorOrVP || isReportLevelStage) && allEngagementIssues && allEngagementIssues.length > 0) {
    const siblingsToRevert = allEngagementIssues.filter(
      (iss) =>
        iss.id !== issueId &&
        extractCleanGuid(iss.id).toLowerCase() !== cleanIssueGuid.toLowerCase() &&
        iss.status !== 'Excluded' &&
        !(iss as any).isExcluded &&
        isBundledReportStageStatus(iss.status)
    );

    unbundledSiblings = await revertReportSiblingsInDataverse({
      siblingsToRevert,
      targetStatusCode: 822500003,
      targetStatusText: 'Manager Completed',
      logSubtype: 1,
      remarkText: `Report unbundled: returned to Manager Completed following "Mark Not My Function" by ${actorName} (${actorRole})`,
      cleanEngGuid,
      cleanActorGuid: cleanUserGuid,
      resetReportStatus: true,
      assignedUsers: resolvedAssignedUsers,
    });

    if (unbundledSiblings.length > 0) {
      const managerUser = resolvedAssignedUsers.find(
        (u: any) => getRoleDetails(u.roleName || u.roleId).baseRole === 'manager'
      );
      if (managerUser?.email) {
        NotificationService.createNotification({
          title: 'Audit Report Unbundled',
          message: `${actorName} (${actorRole}) marked an issue as Not My Function (${nextFunction}). Bundled report findings have reverted to Manager Completed.`,
          workflowRemarks: remarkText,
          type: 'queue_transition',
          severity: 'action_required',
          recipientEmail: managerUser.email,
          engagementGuid: cleanEngGuid,
          issueGuid: cleanIssueGuid,
        }).catch((e) => console.warn('[DataverseReportingService] Failed to notify manager on unbundle:', e));
      }
    }
  }

  // 5. Dispatch Queue Arrival Notification to the target-function Staff Auditor (if assigned)
  if (targetOwnerEmail) {
    const { engagementName: resolvedEngName, issueTitle: resolvedIssTitle } = await resolveNotificationDisplayNames(
      cleanEngGuid || engagementId,
      cleanIssueGuid || issueId,
      (existingIssueObj as any)?.engagementName,
      existingIssueObj?.title
    );
    NotificationService.notifyQueueArrival({
      issueTitle: resolvedIssTitle,
      targetRole: targetOwnerName,
      track: nextFunction,
      statusLabel: targetStatusText,
      recipientEmail: targetOwnerEmail,
      recipientGuid: targetOwnerGuid || undefined,
      senderName: actorName,
      senderGuid: cleanUserGuid || undefined,
      engagementId: cleanEngGuid || engagementId || '',
      engagementName: resolvedEngName,
      issueId: cleanIssueGuid || issueId,
      remarks: remarkText,
    }).catch((e) => console.warn('[DataverseReportingService] Failed sending queue notification on Not My Function:', e));
  }

  invalidateReportingFetchCache();

  // 6. Update in-memory mock provider
  try {
    const mockIssue = mockDataverseProvider.findOrCreateIssue(issueId, engagementId);
    if (mockIssue) {
      mockIssue.function = nextFunction;
      mockIssue.tech = nextFunction;
      mockIssue.status = targetStatusText as any;
      mockIssue.currentLevel = targetStatusText;
      mockIssue.currentOwner = targetOwnerName;
    }
  } catch (mErr) {
    console.warn('[DataverseReportingService] Mock provider notice:', mErr);
  }

  return {
    function: nextFunction,
    tech: nextFunction,
    status: targetStatusText,
    currentOwner: targetOwnerName,
    currentOwnerId: targetOwnerGuid || '',
    currentOwnerEmail: targetOwnerEmail || '',
    unbundledSiblings,
  };
}

/**
 * Fetches regulatory audit trail logs from Dataverse table iar_issuelogses for an issue
 */
async function resolveAuditLogLookupMaps(): Promise<{
  userMap: Map<string, string>;
}> {
  const userMap = new Map<string, string>();
  try {
    const uRes = await fetchAllDataversePages<any>(
      (opts) => SystemusersService.getAll(opts),
      {
        maxPageSize: 5000,
        select: ['systemuserid', 'fullname', 'internalemailaddress'],
        opName: 'SystemusersService.getAll(auditLogs)',
      }
    );
    const uList = extractDataverseArray(uRes as any);
    uList.forEach((u: any) => {
      const ug = extractCleanGuid(u.systemuserid || u.id);
      if (ug) userMap.set(ug, u.fullname || u.internalemailaddress || 'Audit Team Member');
    });
  } catch {
    // ignore user map resolution error
  }
  return { userMap };
}

function mapDataverseIssueLogsToAuditTrail(
  matched: any[],
  userMap: Map<string, string>,
  fallbackRecordId = '',
  roleByUserIdMap?: Map<string, string>
): AuditTrailLog[] {
  const moduleLabels: Record<number, string> = {
    822500000: 'Issues',
    822500001: 'Audit Report',
    822500002: 'Executive Report',
  };

  return matched
    .map((l: any, idx: number) => {
      const loggedById = extractCleanGuid(l._iar_loggedby_value || l.iar_loggedby || l._createdby_value);
      const userName = userMap.get(loggedById) || l.iar_loggedbyname || 'Audit Team Member';
      const issueGuid = extractCleanGuid(l._iar_issueid_value || l.iar_issueid) || fallbackRecordId;
      const engGuid = extractCleanGuid(l._iar_engagementid_value || l.iar_engagementid);

      const subType = Number(l.iar_logsubtype || 0);
      const logType = Number(l.iar_logtype || 0);
      const fromStr = String(l.iar_fromdata || '');
      const toStr = String(l.iar_todata || '');
      const toLower = toStr.toLowerCase();

      let actionType = 'STATE_TRANSITION';
      if (subType === 9 || logType === 1) {
        actionType = 'CREATION';
      } else if (subType === 17) {
        actionType = 'AUTO_UNLOCK';
      } else if (subType === 16) {
        actionType = 'SAVE';
      } else if (subType === 15) {
        actionType = 'EXEC_REGENERATED';
      } else if (subType === 14) {
        actionType = 'PUSH_TO_TEAMMATE';
      } else if (subType === 13) {
        actionType = 'COMPLETE_BOTH_FUNCTIONS';
      } else if (subType === 12) {
        actionType = 'SIGN_OFF';
      } else if (subType === 11) {
        actionType = 'PULL_SUMMARY';
      } else if (subType === 10) {
        actionType = 'BUSINESS_RESPONSE';
      } else if (subType === 7) {
        actionType = 'AI_FIELD_EDIT';
      } else if (subType === 8 || (logType === 3 && subType !== 7)) {
        actionType = 'FIELD_EDIT';
      } else if (subType === 6) {
        actionType = 'REPORT_DOWNLOAD';
      } else if (subType === 5) {
        actionType = 'EXCLUSION';
      } else if (subType === 4) {
        actionType = 'LOCK_CHANGE';
      } else if (subType === 3) {
        actionType = 'SEND_TO';
      } else if (subType === 2) {
        actionType = 'CALL_BACK';
      } else if (subType === 1) {
        if (fromStr.toLowerCase() === 'excluded') {
          actionType = 'INCLUSION';
        } else if (toLower.includes('completed') || toLower.includes('signed off')) {
          actionType = 'SIGN_OFF';
        } else {
          actionType = 'STATE_TRANSITION';
        }
      }

      const modCode = Number(l.iar_modules);
      return {
        logId: l.iar_issuelogsid || l.iar_issuelogid || `LOG-${idx + 1}`,
        entityName: modCode === 822500002 ? 'iar_executivereports' : 'iar_issues',
        recordId: issueGuid || engGuid || '',
        engagementId: engGuid || undefined,
        action: actionType,
        fieldChanged: l.iar_fieldreference || '',
        logType,
        logSubType: subType,
        functionType: l.iar_functiontype ? Number(l.iar_functiontype) : undefined,
        moduleName: moduleLabels[modCode] || l.iar_modulesname || 'Audit Report',
        orderByExecutiveReport: l.iar_orderbyexecutivereport ? Number(l.iar_orderbyexecutivereport) : undefined,
        orderByEngagement: l.iar_orderbyengagement ? Number(l.iar_orderbyengagement) : undefined,
        previousState: l.iar_fromdata || null,
        newState: l.iar_todata || null,
        performedByUserId: loggedById,
        performedByUserName: userName,
        userRole: (loggedById && roleByUserIdMap?.get(loggedById.toLowerCase())) || '',
        timestamp: l.iar_loggeddatetime || l.createdon || '',
        remarks: l.iar_workflowremarks || '',
      } as AuditTrailLog;
    })
    .sort((a, b) => {
      if (a.orderByExecutiveReport && b.orderByExecutiveReport && a.orderByExecutiveReport !== b.orderByExecutiveReport) {
        return b.orderByExecutiveReport - a.orderByExecutiveReport;
      }
      return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
    });
}

/**
 * Flags iar_issuesupdateflag = true on an engagement's active Executive Report
 * whenever a tracked Audit Report issue property changes (unless Pushed to TeamMate).
 */
export async function flagExecutiveReportIssuesUpdated(engagementId: string): Promise<void> {
  const cleanEngGuid = extractCleanGuid(engagementId);
  if (!isGuid(cleanEngGuid)) return;
  try {
    const res = await fetchAllDataversePages<any>(
      (opts) => Iar_executivereportsesService.getAll(opts),
      {
        filter: `_iar_engagementid_value eq ${cleanEngGuid} and statecode eq 0`,
        select: ['iar_executivereportsid', 'iar_issuesupdateflag', 'iar_teammatestatus'],
        maxPageSize: 10,
        opName: 'Iar_executivereportsesService.getAll(flagUpdate)',
      }
    );
    const rows = extractDataverseArray(res);
    if (rows.length === 0) return;
    const target = rows[0];
    if (Number(target.iar_teammatestatus) === 2 || target.iar_issuesupdateflag === true) return;
    const execId = extractCleanGuid(target.iar_executivereportsid);
    if (isGuid(execId)) {
      await Iar_executivereportsesService.update(execId, { iar_issuesupdateflag: true });
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Unable to flag Executive Report update:', err);
  }
}

export async function fetchAuditTrailLogsForIssue(
  issueId: string,
  _engagementId?: string
): Promise<AuditTrailLog[]> {
  const { cleanIssueGuid } = await resolveIssueGuidAndEngagementGuid(issueId, _engagementId);
  const targetGuid = cleanIssueGuid.toLowerCase();
  if (!targetGuid) return [];

  try {
    const [res, { userMap }] = await Promise.all([
      fetchAllDataversePages<any>(
        (opts) => Iar_issuelogsesService.getAll(opts),
        {
          filter: `_iar_issueid_value eq ${targetGuid}`,
          maxPageSize: 5000,
          opName: 'Iar_issuelogsesService.getAll(fetchIssueAuditLogs)',
        }
      ).then(async (filtered) => {
        if (filtered.success) return filtered;
        return fetchAllDataversePages<any>(
          (opts) => Iar_issuelogsesService.getAll(opts),
          { maxPageSize: 5000, opName: 'Iar_issuelogsesService.getAll(fetchIssueAuditLogsFallback)' }
        );
      }),
      resolveAuditLogLookupMaps(),
    ]);
    const allLogs = extractDataverseArray(res as any);
    const matched = allLogs.filter((l: any) => {
      const iGuid = extractCleanGuid(l._iar_issueid_value || l.iar_issueid).toLowerCase();
      return iGuid === targetGuid;
    });

    if (matched.length > 0) {
      return mapDataverseIssueLogsToAuditTrail(matched, userMap, issueId);
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed fetching issue audit logs from iar_issuelogses:', err);
  }

  return [];
}

/**
 * Fetches live engagement-wide / report-level audit logs directly from iar_issuelogses (newest first).
 */
export async function fetchAuditTrailLogsForEngagement(
  engagementId: string,
  options?: { moduleFilter?: 'audit_and_issues' | 'executive' | 'all' }
): Promise<AuditTrailLog[]> {
  const { cleanEngGuid } = await resolveIssueGuidAndEngagementGuid('', engagementId);
  const targetEngGuid = (cleanEngGuid || extractCleanGuid(engagementId)).toLowerCase();
  if (!targetEngGuid) return [];
  const modFilter = options?.moduleFilter ?? 'audit_and_issues';

  try {
    const [res, { userMap }] = await Promise.all([
      fetchAllDataversePages<any>(
        (opts) => Iar_issuelogsesService.getAll(opts),
        {
          filter: `_iar_engagementid_value eq ${targetEngGuid}`,
          maxPageSize: 5000,
          opName: 'Iar_issuelogsesService.getAll(fetchEngagementAuditLogs)',
        }
      ).then(async (filtered) => {
        if (filtered.success) return filtered;
        return fetchAllDataversePages<any>(
          (opts) => Iar_issuelogsesService.getAll(opts),
          { maxPageSize: 5000, opName: 'Iar_issuelogsesService.getAll(fetchEngagementAuditLogsFallback)' }
        );
      }),
      resolveAuditLogLookupMaps(),
    ]);
    const allLogs = extractDataverseArray(res as any);
    const matched = allLogs.filter((l: any) => {
      const eGuid = extractCleanGuid(l._iar_engagementid_value || l.iar_engagementid).toLowerCase();
      if (eGuid !== targetEngGuid) return false;
      const mod = Number(l.iar_modules || 0);
      if (modFilter === 'executive') return mod === 822500002;
      if (modFilter === 'audit_and_issues') return mod !== 822500002;
      return true;
    });

    if (matched.length > 0) {
      return mapDataverseIssueLogsToAuditTrail(matched, userMap);
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed fetching engagement audit logs from iar_issuelogses:', err);
  }

  return [];
}

/**
 * Fetches Executive Summary Audit Trail logs (iar_modules = 822500002) with
 * actor role resolved dynamically from engagement security assignments (Q27).
 */
export async function fetchExecutiveAuditTrailLogs(
  engagementId: string,
  assignees: Array<{ id?: string; email?: string; roleName?: string; roleAbbr?: string }> = []
): Promise<AuditTrailLog[]> {
  const { cleanEngGuid } = await resolveIssueGuidAndEngagementGuid('', engagementId);
  const targetEngGuid = (cleanEngGuid || extractCleanGuid(engagementId)).toLowerCase();
  if (!targetEngGuid) return [];

  try {
    const roleMap = new Map<string, string>();
    assignees.forEach((a) => {
      const gid = extractCleanGuid(a.id).toLowerCase();
      if (gid && (a.roleName || a.roleAbbr)) {
        roleMap.set(gid, a.roleName || a.roleAbbr || '');
      }
    });

    const [res, { userMap }] = await Promise.all([
      fetchAllDataversePages<any>(
        (opts) => Iar_issuelogsesService.getAll(opts),
        {
          filter: `_iar_engagementid_value eq ${targetEngGuid} and iar_modules eq 822500002`,
          maxPageSize: 5000,
          opName: 'Iar_issuelogsesService.getAll(fetchExecutiveLogs)',
        }
      ).then(async (filtered) => {
        if (filtered.success) return filtered;
        return fetchAllDataversePages<any>(
          (opts) => Iar_issuelogsesService.getAll(opts),
          { maxPageSize: 5000, opName: 'Iar_issuelogsesService.getAll(fetchExecutiveLogsFallback)' }
        );
      }),
      resolveAuditLogLookupMaps(),
    ]);

    const allLogs = extractDataverseArray(res as any);
    const matched = allLogs.filter((l: any) => {
      const eGuid = extractCleanGuid(l._iar_engagementid_value || l.iar_engagementid).toLowerCase();
      return eGuid === targetEngGuid && Number(l.iar_modules) === 822500002;
    });

    if (matched.length > 0) {
      return mapDataverseIssueLogsToAuditTrail(matched, userMap, '', roleMap);
    }
  } catch (err) {
    console.warn('[DataverseReportingService] Failed fetching executive audit logs:', err);
  }
  return [];
}

export const STATUS_TEXT_TO_CODE: Record<string, number> = {
  ...ISSUE_STATUS_TO_DATAVERSE_CODE,
};

export function deriveTargetStatusForRole(roleStr?: string): { statusCode: number; statusText: string } {
  const { baseRole } = getRoleDetails(roleStr);
  if (baseRole === 'vp') {
    return { statusCode: 822500007, statusText: 'Pending VP' };
  }
  if (baseRole === 'director') {
    return { statusCode: 822500005, statusText: 'Pending Director' };
  }
  if (baseRole === 'manager') {
    return { statusCode: 822500002, statusText: 'Pending Manager' };
  }
  if (baseRole === 'team-coordinator') {
    return { statusCode: 822500001, statusText: 'Pending TC' };
  }
  return { statusCode: 822500000, statusText: 'Pending Staff' };
}

function isBundledReportStageStatus(status?: string | null): boolean {
  const s = String(status || '').toLowerCase().trim();
  return (
    s === 'ready for director submission' ||
    s === 'pending director' ||
    s === 'in progress director' ||
    s === 're-evaluation director' ||
    s === 'director completed' ||
    s === 'pending vp' ||
    s === 'in progress vp' ||
    s === 're-evaluation vp' ||
    s === 'completed' ||
    s === 'signed off'
  );
}

function isVpOrCompletedStageStatus(status?: string | null): boolean {
  const s = String(status || '').toLowerCase().trim();
  return (
    s === 'pending vp' ||
    s === 'in progress vp' ||
    s === 're-evaluation vp' ||
    s === 'completed' ||
    s === 'signed off'
  );
}

function isCompletedStageStatus(status?: string | null): boolean {
  const s = String(status || '').toLowerCase().trim();
  return s === 'completed' || s === 'signed off';
}

function isIssueTrackIT(iss: Partial<Issue>): boolean {
  const fn = String(iss.function || (iss as any).functionType || iss.tech || '').toUpperCase().trim();
  return !(fn.includes('FINOPS') || fn.includes('FIN'));
}

async function revertReportSiblingsInDataverse(params: {
  siblingsToRevert: Issue[];
  targetStatusCode: number;
  targetStatusText: string;
  logSubtype: number;
  remarkText: string;
  cleanEngGuid: string;
  cleanActorGuid?: string;
  resetReportStatus?: boolean;
  assignedUsers?: any[];
}): Promise<Issue[]> {
  const {
    siblingsToRevert,
    targetStatusCode,
    targetStatusText,
    logSubtype,
    remarkText,
    cleanEngGuid,
    cleanActorGuid,
    resetReportStatus = false,
    assignedUsers,
  } = params;

  let resolvedAssignedUsers = Array.isArray(assignedUsers) ? assignedUsers : [];
  if (resolvedAssignedUsers.length === 0 && _cachedReportingPayload?.jobs && cleanEngGuid) {
    const targetEngNorm = cleanEngGuid.toLowerCase();
    const cachedJob = _cachedReportingPayload.jobs.find(
      (j: any) =>
        (extractCleanGuid(j.id).toLowerCase() || String(j.id || '').toLowerCase()) === targetEngNorm ||
        String(j.jobId || '').toLowerCase() === targetEngNorm
    );
    if (Array.isArray(cachedJob?.assignedUsers)) {
      resolvedAssignedUsers = cachedJob.assignedUsers;
    }
  }

  const reverted: Issue[] = [];
  const nowIso = new Date().toISOString();

  for (const sib of siblingsToRevert) {
    const cleanSibGuid = extractCleanGuid(sib.id);
    const sibTargetOwner = await resolveTargetOwnerForStatusAsync(
      targetStatusText,
      resolvedAssignedUsers,
      sib
    );

    if (isGuid(cleanSibGuid)) {
      try {
        const sibUpdatePayload: any = {
          iar_issuestatus: targetStatusCode,
          iar_workflowremarks: remarkText,
          iar_lockstatus: false,
          iar_lockeddatetime: null,
        };
        if (isGuid(sibTargetOwner.ownerGuid)) {
          sibUpdatePayload['iar_CurrentOwner@odata.bind'] = `/systemusers(${sibTargetOwner.ownerGuid})`;
        }
        const sibRes = await withTimeout(
          Iar_issuesesService.update(cleanSibGuid, sibUpdatePayload),
          10000,
          `Iar_issuesesService.update(revertSibling:${cleanSibGuid})`
        );
        assertDataverseSuccess(sibRes, `Iar_issuesesService.update(revertSibling:${cleanSibGuid})`);

        if (cleanEngGuid) {
          await Iar_issuelogsesService.create({
            iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
            iar_modules: 822500001 as any,
            iar_logtype: 2 as any,
            iar_logsubtype: logSubtype as any,
            iar_fieldreference: 'iar_issuestatus',
            iar_fromdata: sib.status,
            iar_todata: targetStatusText,
            iar_workflowremarks: remarkText,
            iar_loggeddatetime: nowIso,
            'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
            'iar_IssueID@odata.bind': `/iar_issueses(${cleanSibGuid})`,
            'iar_LoggedBy@odata.bind': cleanActorGuid ? `/systemusers(${cleanActorGuid})` : (undefined as any),
            statecode: 0 as any,
            statuscode: 1 as any,
          });
        }
      } catch (sibErr) {
        console.warn(`[DataverseReportingService] Notice reverting sibling issue ${cleanSibGuid}:`, sibErr);
      }
    }

    reverted.push({
      ...sib,
      status: targetStatusText as any,
      currentOwner: sibTargetOwner.ownerName || sib.currentOwner,
      currentOwnerId: sibTargetOwner.ownerGuid || sib.currentOwnerId,
      currentOwnerEmail: sibTargetOwner.ownerEmail || sib.currentOwnerEmail,
      workflowRemarks: remarkText,
      isLocked: false,
      lockedBy: undefined,
      lockedAt: undefined,
    });
  }

  if (resetReportStatus && reverted.length > 0 && cleanEngGuid && isGuid(cleanEngGuid)) {
    try {
      await withTimeout(
        Iar_engagementsesService.update(cleanEngGuid, {
          iar_reportstatus: 822500001, // Audit Report Inprogress
        }),
        10000,
        'Iar_engagementsesService.update(unbundleReportStatus)'
      );
    } catch (engErr) {
      console.warn('[DataverseReportingService] Notice resetting engagement report status:', engErr);
    }
  }

  return reverted;
}

/**
 * Derives the target Re-evaluation status when an issue is called back or handed over via Send To.
 * Per Updated Workflow Specification (Section 4 & Section 9):
 * - Staff: Re-evaluation Staff (822500013)
 * - TC: Re-evaluation TC (822500014)
 * - Manager: Re-evaluation Manager (822500015)
 * - Director: Re-evaluation Director (822500016)
 * - VP: Re-evaluation VP (822500017)
 */
export function deriveReevaluationStatusForRole(roleStr?: string): { statusCode: number; statusText: IssueStatus } {
  const { baseRole } = getRoleDetails(roleStr);
  if (baseRole === 'vp') {
    return { statusCode: 822500017, statusText: 'Re-evaluation VP' };
  }
  if (baseRole === 'director') {
    return { statusCode: 822500016, statusText: 'Re-evaluation Director' };
  }
  if (baseRole === 'manager') {
    return { statusCode: 822500015, statusText: 'Re-evaluation Manager' };
  }
  if (baseRole === 'team-coordinator') {
    return { statusCode: 822500014, statusText: 'Re-evaluation TC' };
  }
  return { statusCode: 822500013, statusText: 'Re-evaluation Staff' };
}

/**
 * Call Back Issue:
 * Flexible PULL mechanism enabling any persona to recall an issue from any upper-level review
 * down into their own pending/re-evaluation review stage with mandatory justification.
 * Updates iar_issueses (iar_issuestatus, iar_workflowremarks, iar_CurrentOwner, releases lock),
 * and creates an immutable GxP audit log in iar_issuelogses (iar_logsubtype: 2 Call Back).
 *
 * Universal Report Unbundling:
 * When Director or VP recalls an issue, the specific issue moves to Re-evaluation [Role],
 * and all sibling active issues in the engagement report revert to Audit Manager's queue
 * as "Review Completed Manager" (822500003), with engagement status reset to Audit Report Inprogress.
 */
export async function callBackIssue(
  issueId: string,
  engagementId?: string,
  callerUser?: { userId?: string; name?: string; email?: string; role?: string },
  reason?: string,
  targetStatusText?: string,
  allEngagementIssues?: Issue[],
  assignedUsers?: any[]
): Promise<Issue & { unbundledSiblings?: Issue[] }> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanCallerUserGuid = await resolveUserGuid(callerUser);
  const callerName = callerUser?.name || 'Reviewer';
  const callerRole = resolveActorRoleFromEngagement(callerUser, assignedUsers, 'Staff Auditor');
  const { baseRole: callerBaseRole } = getRoleDetails(callerRole);

  // Determine target status: default to Re-evaluation [Caller Role]
  const targetInfo = targetStatusText && STATUS_TEXT_TO_CODE[targetStatusText] !== undefined
    ? { statusCode: STATUS_TEXT_TO_CODE[targetStatusText], statusText: targetStatusText as IssueStatus }
    : deriveReevaluationStatusForRole(callerRole);

  const nowIso = new Date().toISOString();
  console.info(`[DataverseReportingService] Executing Call Back for issue ${cleanIssueGuid} down to ${targetInfo.statusText} by ${callerName}`);

  let previousStatus = 'In Review';
  if (isGuid(cleanIssueGuid)) {
    try {
      const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
      const currData = curr?.data || curr;
      if (currData?.iar_issuestatus != null) {
        previousStatus = ISSUE_STATUS_MAP[currData.iar_issuestatus as number] || 'In Review';
      }
    } catch {
      // proceed if fetch fails
    }

    const payload: any = {
      iar_issuestatus: targetInfo.statusCode,
      iar_workflowremarks: reason || `Called back to ${targetInfo.statusText} by ${callerName}`,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (cleanCallerUserGuid) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${cleanCallerUserGuid})`;
    }

    const cbRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(callBackIssue)'
    );
    assertDataverseSuccess(cbRes, 'Iar_issuesesService.update(callBackIssue)');
    invalidateReportingFetchCache();
    console.info(`[DataverseReportingService] Successfully updated iar_issueses for Call Back (status: ${targetInfo.statusCode})`);

    if (cleanEngGuid) {
      try {
        await Iar_issuelogsesService.create({
          iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
          iar_modules: 822500001 as any, // 822500001: Audit Report
          iar_logtype: 2 as any, // 2: Workflow
          iar_logsubtype: 2 as any, // 2: Call Back
          iar_fieldreference: 'iar_issuestatus',
          iar_fromdata: previousStatus,
          iar_todata: targetInfo.statusText,
          iar_workflowremarks: reason || `Called back by ${callerName}: ${reason}`,
          iar_loggeddatetime: nowIso,
          'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_LoggedBy@odata.bind': cleanCallerUserGuid ? `/systemusers(${cleanCallerUserGuid})` : (undefined as any),
          statecode: 0 as any,
          statuscode: 1 as any,
        });
        console.info(`[DataverseReportingService] Successfully logged Call Back event to iar_issuelogses`);
      } catch (logErr) {
        console.warn('[DataverseReportingService] Notice logging Call Back event to iar_issuelogses:', logErr);
      }
    }
  }

  // Precision Report Unbundling on Call Back (CB5, CB6, 1.2, Rule #2):
  let unbundledSiblings: Issue[] = [];
  if (allEngagementIssues && allEngagementIssues.length > 0) {
    const activeOtherSiblings = allEngagementIssues.filter(
      (iss) =>
        iss.id !== issueId &&
        extractCleanGuid(iss.id).toLowerCase() !== cleanIssueGuid.toLowerCase() &&
        iss.status !== 'Excluded' &&
        !(iss as any).isExcluded
    );

    const calledFromCompleted = isCompletedStageStatus(previousStatus);
    const callerIsLowerTier =
      callerBaseRole === 'auditor' ||
      callerBaseRole === 'team-coordinator' ||
      callerBaseRole === 'manager';

    let sibTargetCode: number | null = null;
    let sibTargetText = '';
    let siblingsToRevert: Issue[] = [];
    let shouldResetEngReportStatus = false;

    if (callerIsLowerTier && isBundledReportStageStatus(previousStatus)) {
      // Staff/TC/Manager calling back Director / Director Completed / VP / Completed -> all remaining bundled siblings (IT + FinOps) -> Manager Completed
      sibTargetCode = 822500003;
      sibTargetText = 'Manager Completed';
      siblingsToRevert = activeOtherSiblings.filter((iss) => isBundledReportStageStatus(iss.status));
      shouldResetEngReportStatus = true;
    } else if (callerBaseRole === 'director' && calledFromCompleted) {
      // Post-Completion Call Back by Director (CB6): remaining same-function Completed -> Pending Director
      const callerIsIT = getRoleDetails(callerRole).domain !== 'FinOps';
      sibTargetCode = 822500005;
      sibTargetText = 'Pending Director';
      siblingsToRevert = activeOtherSiblings.filter(
        (iss) => isCompletedStageStatus(iss.status) && isIssueTrackIT(iss) === callerIsIT
      );
      shouldResetEngReportStatus = true;
    } else if (callerBaseRole === 'director' && isVpOrCompletedStageStatus(previousStatus)) {
      // Director calling back from VP (Rows 141-144, Rule #2): all VP/Completed siblings (across IT + FinOps) -> Director Completed
      sibTargetCode = 822500020;
      sibTargetText = 'Director Completed';
      siblingsToRevert = activeOtherSiblings.filter((iss) => isVpOrCompletedStageStatus(iss.status));
    } else if (callerBaseRole === 'vp' && calledFromCompleted) {
      // Post-Completion Call Back by VP (CB6): remaining same-function Completed -> Pending VP
      const callerIsIT = getRoleDetails(callerRole).domain !== 'FinOps';
      sibTargetCode = 822500007;
      sibTargetText = 'Pending VP';
      siblingsToRevert = activeOtherSiblings.filter(
        (iss) => isCompletedStageStatus(iss.status) && isIssueTrackIT(iss) === callerIsIT
      );
      shouldResetEngReportStatus = true;
    }

    if (sibTargetCode !== null && siblingsToRevert.length > 0) {
      unbundledSiblings = await revertReportSiblingsInDataverse({
        siblingsToRevert,
        targetStatusCode: sibTargetCode,
        targetStatusText: sibTargetText,
        logSubtype: 2,
        remarkText: `Report unbundled: reverted to ${sibTargetText} following Call Back by ${callerName} (${callerRole})`,
        cleanEngGuid,
        cleanActorGuid: cleanCallerUserGuid,
        resetReportStatus: shouldResetEngReportStatus,
        assignedUsers,
      });

      const managerUser = (assignedUsers || []).find(
        (u: any) => getRoleDetails(u.roleName || u.roleId).baseRole === 'manager'
      );
      if (managerUser?.email && sibTargetCode === 822500003) {
        NotificationService.createNotification({
          title: 'Audit Report Unbundled',
          message: `${callerName} (${callerRole}) called back an issue. Bundled report findings have reverted to Manager Completed.`,
          workflowRemarks: reason || `Called back by ${callerName}`,
          type: 'queue_transition',
          severity: 'action_required',
          recipientEmail: managerUser.email,
          engagementGuid: cleanEngGuid,
          issueGuid: cleanIssueGuid,
        }).catch((e) => console.warn('[DataverseReportingService] Failed to notify manager on unbundle:', e));
      }
    } else if (calledFromCompleted && isGuid(cleanEngGuid)) {
      // CB6 single-issue / zero-sibling post-completion call back: ensure parent engagement returns to Audit Report Inprogress (822500001)
      try {
        await withTimeout(
          Iar_engagementsesService.update(cleanEngGuid, {
            iar_reportstatus: 822500001, // Audit Report Inprogress
          }),
          10000,
          'Iar_engagementsesService.update(singleIssuePostCompletionCallback)'
        );
      } catch (engErr) {
        console.warn('[DataverseReportingService] Notice resetting engagement report status on post-completion call back:', engErr);
      }
    }
  }

  const targetCallbackIssue = (allEngagementIssues || []).find(
    (i) => i.id === issueId || extractCleanGuid(i.id).toLowerCase() === cleanIssueGuid.toLowerCase()
  );
  const { engagementName: cbEngName, issueTitle: cbIssueTitle } = await resolveNotificationDisplayNames(
    cleanEngGuid || engagementId,
    cleanIssueGuid || issueId,
    (targetCallbackIssue as any)?.engagementName,
    targetCallbackIssue?.title
  );

  // Notify calling user / previous reviewer
  if (callerUser?.email) {
    NotificationService.createNotification({
      title: `${cbEngName} · ${cbIssueTitle}`,
      message: `Issue "${cbIssueTitle}" called back to ${targetInfo.statusText}.`,
      workflowRemarks: reason,
      type: 'queue_transition',
      severity: 'info',
      recipientEmail: callerUser.email,
      recipientGuid: cleanCallerUserGuid || undefined,
      senderName: callerName,
      senderGuid: cleanCallerUserGuid || undefined,
      engagementGuid: cleanEngGuid,
      engagementName: cbEngName,
      issueGuid: cleanIssueGuid,
      issueTitle: cbIssueTitle,
      navigationContext: {
        engagementId: cleanEngGuid || engagementId,
        issueId: cleanIssueGuid || issueId,
        tab: 'workpaper',
      },
    }).catch((e) => console.warn('[DataverseReportingService] Notice creating callback notification:', e));
  }

  let updatedMock: any = {};
  try {
    updatedMock = await mockDataverseProvider.callBackIssue(issueId, engagementId, callerUser, reason, targetInfo.statusText);
  } catch (mErr) {
    console.warn('[DataverseReportingService] Mock provider notice:', mErr);
  }
  return {
    ...updatedMock,
    id: issueId,
    status: targetInfo.statusText as any,
    workflowRemarks: reason,
    currentOwner: callerName,
    isLocked: false,
    lockedBy: undefined,
    lockedAt: undefined,
    unbundledSiblings,
  };
}

/**
 * Derives the target status when an upper-tier reviewer pulls an issue forward into their queue (PI-01):
 * - TC -> In progress TC (822500011)
 * - Manager -> In Progress Manager (822500012)
 * - Director -> In progress Director (822500018)
 * - VP -> In progress VP (822500019)
 */
export function derivePullTargetStatusForRole(roleStr?: string): { statusCode: number; statusText: IssueStatus } {
  const { baseRole } = getRoleDetails(roleStr);
  if (baseRole === 'vp') {
    return { statusCode: 822500019, statusText: 'In progress VP' };
  }
  if (baseRole === 'director') {
    return { statusCode: 822500018, statusText: 'In progress Director' };
  }
  if (baseRole === 'manager') {
    return { statusCode: 822500012, statusText: 'In Progress Manager' };
  }
  return { statusCode: 822500011, statusText: 'In progress TC' };
}

/**
 * Pull Issue Forward (US 103, 104, 105, 137):
 * Enables a higher-tier reviewer (same Function track only) to pull an issue forward from a lower tier
 * into their own In progress queue (or Director Completed / Manager Completed).
 * Updates iar_issueses, logs iar_logsubtype: 11 (Pull Summary) in iar_issuelogses,
 * notifies the lower-tier/previous owner, and leaves remaining siblings unchanged.
 */
export async function pullIssue(
  issueId: string,
  engagementId?: string,
  callerUser?: { userId?: string; name?: string; email?: string; role?: string },
  reason?: string,
  allEngagementIssues?: Issue[],
  assignedUsers?: any[]
): Promise<Issue & { unbundledSiblings?: Issue[] }> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanCallerUserGuid = await resolveUserGuid(callerUser);
  const callerName = callerUser?.name || 'Reviewer';
  const callerRole = resolveActorRoleFromEngagement(callerUser, assignedUsers, callerUser?.role || 'Reviewer');
  const targetInfo = derivePullTargetStatusForRole(callerRole);

  const nowIso = new Date().toISOString();
  const targetIssueRecord = (allEngagementIssues || []).find(
    (i) => i.id === issueId || (cleanIssueGuid && extractCleanGuid(i.id).toLowerCase() === cleanIssueGuid.toLowerCase())
  );
  let previousStatus = targetIssueRecord?.status || 'Pending Staff';
  const previousOwnerEmail =
    (targetIssueRecord as any)?.currentOwnerEmail ||
    (assignedUsers || []).find(
      (u: any) =>
        (u.id && (targetIssueRecord as any)?.currentOwnerId && extractCleanGuid(u.id).toLowerCase() === extractCleanGuid((targetIssueRecord as any).currentOwnerId).toLowerCase()) ||
        (u.name && targetIssueRecord?.currentOwner && u.name.trim().toLowerCase() === targetIssueRecord.currentOwner.trim().toLowerCase())
    )?.email;

  if (isGuid(cleanIssueGuid)) {
    try {
      const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
      const currData = curr?.data || curr;
      if (currData?.iar_issuestatus != null) {
        previousStatus = (ISSUE_STATUS_MAP[currData.iar_issuestatus as number] as IssueStatus) || previousStatus;
      }
    } catch {
      // proceed with snapshot status
    }

    const payload: any = {
      iar_issuestatus: targetInfo.statusCode,
      iar_workflowremarks: reason || `Pulled forward to ${targetInfo.statusText} by ${callerName}`,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (cleanCallerUserGuid) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${cleanCallerUserGuid})`;
    }

    const pullRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(pullIssue)'
    );
    assertDataverseSuccess(pullRes, 'Iar_issuesesService.update(pullIssue)');
    invalidateReportingFetchCache();

    if (cleanEngGuid) {
      try {
        await Iar_issuelogsesService.create({
          iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
          iar_modules: 822500001 as any, // Audit Report
          iar_logtype: 2 as any, // Workflow
          iar_logsubtype: 11 as any, // Pull Summary (shared choice for Pull Issue)
          iar_fieldreference: 'iar_issuestatus',
          iar_fromdata: previousStatus,
          iar_todata: targetInfo.statusText,
          iar_workflowremarks: reason || `Pulled forward by ${callerName}`,
          iar_loggeddatetime: nowIso,
          'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_LoggedBy@odata.bind': cleanCallerUserGuid ? `/systemusers(${cleanCallerUserGuid})` : (undefined as any),
          statecode: 0 as any,
          statuscode: 1 as any,
        });
      } catch (logErr) {
        console.warn('[DataverseReportingService] Notice logging Pull Issue event to iar_issuelogses:', logErr);
      }
    }
  }

  // Per finalized Stream 4 (PI-02): Status of remaining issues remains untouched on Pull Issue (no sibling unbundling)
  const unbundledSiblings: Issue[] = [];

  const { engagementName: pullEngName, issueTitle: pullIssueTitle } = await resolveNotificationDisplayNames(
    cleanEngGuid || engagementId,
    cleanIssueGuid || issueId,
    (targetIssueRecord as any)?.engagementName,
    targetIssueRecord?.title
  );

  // Notify previous owner / lower-tier queue owner (avoid duplicating if same as caller)
  if (
    previousOwnerEmail &&
    (!callerUser?.email || previousOwnerEmail.toLowerCase() !== callerUser.email.toLowerCase())
  ) {
    NotificationService.createNotification({
      title: `${pullEngName} · ${pullIssueTitle}`,
      message: `Issue "${pullIssueTitle}" was pulled forward from ${previousStatus} to ${targetInfo.statusText} by ${callerName}.`,
      workflowRemarks: reason || `Pulled forward to ${targetInfo.statusText} by ${callerName}`,
      type: 'queue_transition',
      severity: 'info',
      recipientEmail: previousOwnerEmail,
      senderName: callerName,
      senderGuid: cleanCallerUserGuid || undefined,
      engagementGuid: cleanEngGuid || engagementId || '',
      engagementName: pullEngName,
      issueGuid: cleanIssueGuid || issueId,
      issueTitle: pullIssueTitle,
      navigationContext: {
        engagementId: cleanEngGuid || engagementId,
        issueId: cleanIssueGuid || issueId,
        tab: 'workpaper',
      },
    }).catch((e) => console.warn('[DataverseReportingService] Notice creating pull issue notification:', e));
  }

  let updatedMock: any = {};
  try {
    updatedMock = await mockDataverseProvider.pullIssue(
      issueId,
      engagementId,
      callerUser,
      reason,
      allEngagementIssues,
      assignedUsers,
      targetInfo.statusText
    );
  } catch (mErr) {
    console.warn('[DataverseReportingService] Mock provider notice (pullIssue):', mErr);
  }

  return {
    ...updatedMock,
    id: issueId,
    status: targetInfo.statusText as any,
    workflowRemarks: reason,
    currentOwner: callerName,
    currentOwnerId: cleanCallerUserGuid || callerUser?.userId || '',
    currentOwnerEmail: callerUser?.email || '',
    isLocked: false,
    lockedBy: undefined,
    lockedAt: undefined,
    unbundledSiblings,
  };
}

/**
 * Send To Peer:
 * Dedicated PUSH mechanism enabling any peer handover within the engagement team.
 * Transitions iar_issuestatus to the recipient's Re-evaluation review stage, binds iar_CurrentOwner to recipient,
 * stores handover notes in iar_workflowremarks, releases lock, and logs to iar_issuelogses (iar_logsubtype: 3 Send To).
 *
 * Universal Report Unbundling:
 * When Director or VP sends an issue backward to Manager, TC, or Staff, all other sibling issues in the
 * report automatically unbundle and revert to the Manager's queue as "Review Completed Manager" (822500003).
 */
export async function sendToPeer(
  issueId: string,
  engagementId?: string,
  senderUser?: { userId?: string; name?: string; email?: string; role?: string },
  recipient?: { id?: string; userId?: string; name: string; displayName?: string; email?: string; roleName?: string; roleId?: string; roleAbbr?: string },
  remarks?: string,
  allEngagementIssues?: Issue[],
  assignedUsers?: any[]
): Promise<Issue & { unbundledSiblings?: Issue[] }> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanSenderUserGuid = await resolveUserGuid(senderUser);
  const cleanRecipientGuid = await resolveUserGuid(recipient ? { userId: recipient.userId || recipient.id, name: recipient.name || recipient.displayName, email: recipient.email } : undefined);
  
  const senderName = senderUser?.name || 'Auditor';
  const senderRole = resolveActorRoleFromEngagement(senderUser, assignedUsers, 'Reviewer');
  const { baseRole: senderBaseRole } = getRoleDetails(senderRole);
  const recipientName = recipient?.displayName || recipient?.name || 'Peer Reviewer';
  const recipientRole = recipient?.roleName || recipient?.roleId || 'Auditor';

  // Per Updated Workflow Specification, Send To routes to Re-evaluation [Recipient Role]
  const targetInfo = deriveReevaluationStatusForRole(recipientRole);
  const nowIso = new Date().toISOString();

  console.info(`[DataverseReportingService] Executing Send To peer for issue ${cleanIssueGuid} to ${recipientName} (${targetInfo.statusText})`);

  let previousStatus = 'In Review';
  if (isGuid(cleanIssueGuid)) {
    try {
      const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
      const currData = curr?.data || curr;
      if (currData?.iar_issuestatus != null) {
        previousStatus = ISSUE_STATUS_MAP[currData.iar_issuestatus as number] || 'In Review';
      }
    } catch {
      // proceed if fetch fails
    }

    const payload: any = {
      iar_issuestatus: targetInfo.statusCode,
      iar_workflowremarks: remarks || `Handed over to ${recipientName} (${targetInfo.statusText})`,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (cleanRecipientGuid) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${cleanRecipientGuid})`;
    }

    const sendRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(sendToPeer)'
    );
    assertDataverseSuccess(sendRes, 'Iar_issuesesService.update(sendToPeer)');
    invalidateReportingFetchCache();
    console.info(`[DataverseReportingService] Successfully updated iar_issueses for Send To (status: ${targetInfo.statusCode}, owner: ${cleanRecipientGuid})`);

    if (cleanEngGuid) {
      try {
        await Iar_issuelogsesService.create({
          iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
          iar_modules: 822500001 as any, // 822500001: Audit Report
          iar_logtype: 2 as any, // 2: Workflow
          iar_logsubtype: 3 as any, // 3: Send To
          iar_fieldreference: 'iar_CurrentOwner',
          iar_fromdata: `${senderName} (${previousStatus})`,
          iar_todata: `${recipientName} (${targetInfo.statusText})`,
          iar_workflowremarks: remarks || `Handover notes from ${senderName}`,
          iar_loggeddatetime: nowIso,
          'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
          'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
          'iar_LoggedBy@odata.bind': cleanSenderUserGuid ? `/systemusers(${cleanSenderUserGuid})` : (undefined as any),
          statecode: 0 as any,
          statuscode: 1 as any,
        });
        console.info(`[DataverseReportingService] Successfully logged Send To event to iar_issuelogses`);
      } catch (logErr) {
        console.warn('[DataverseReportingService] Notice logging Send To event to iar_issuelogses:', logErr);
      }
    }
  }

  // Precision Report Unbundling on Director or VP Send To backward (ST-02):
  // - Staff, TC, Manager Send To (including Manager -> VP): no sibling bundling/unbundling
  // - VP -> Director: remaining VP/Completed siblings across IT + FinOps -> Director Completed (822500020)
  // - VP -> Manager/TC/Staff & Director -> Manager/TC/Staff: remaining bundled siblings across IT + FinOps -> Manager Completed (822500003)
  let unbundledSiblings: Issue[] = [];
  const recipientBaseRole = getRoleDetails(recipientRole).baseRole;
  const isSenderDirectorOrVP = senderBaseRole === 'director' || senderBaseRole === 'vp';

  if (isSenderDirectorOrVP && allEngagementIssues && allEngagementIssues.length > 0) {
    const activeOtherSiblings = allEngagementIssues.filter(
      (iss) =>
        iss.id !== issueId &&
        extractCleanGuid(iss.id).toLowerCase() !== cleanIssueGuid.toLowerCase() &&
        iss.status !== 'Excluded' &&
        !(iss as any).isExcluded
    );

    const isVpToDirector = senderBaseRole === 'vp' && recipientBaseRole === 'director';
    const isBackwardToMgrOrLower =
      recipientBaseRole === 'manager' ||
      recipientBaseRole === 'team-coordinator' ||
      recipientBaseRole === 'auditor';

    if (isVpToDirector) {
      const siblingsToRevert = activeOtherSiblings.filter((iss) => isVpOrCompletedStageStatus(iss.status));
      unbundledSiblings = await revertReportSiblingsInDataverse({
        siblingsToRevert,
        targetStatusCode: 822500020,
        targetStatusText: 'Director Completed',
        logSubtype: 3,
        remarkText: `Report unbundled: reverted to Director Completed following handover by ${senderName} (${senderRole})`,
        cleanEngGuid,
        cleanActorGuid: cleanSenderUserGuid,
        resetReportStatus: false,
        assignedUsers,
      });
    } else if (isBackwardToMgrOrLower) {
      const siblingsToRevert = activeOtherSiblings.filter((iss) => isBundledReportStageStatus(iss.status));
      unbundledSiblings = await revertReportSiblingsInDataverse({
        siblingsToRevert,
        targetStatusCode: 822500003,
        targetStatusText: 'Manager Completed',
        logSubtype: 3,
        remarkText: `Report unbundled: reverted to Manager Completed following handover by ${senderName} (${senderRole})`,
        cleanEngGuid,
        cleanActorGuid: cleanSenderUserGuid,
        resetReportStatus: true,
        assignedUsers,
      });

      if (unbundledSiblings.length > 0) {
        const managerUser = (assignedUsers || []).find(
          (u: any) => getRoleDetails(u.roleName || u.roleId).baseRole === 'manager'
        );
        if (managerUser?.email) {
          NotificationService.createNotification({
            title: 'Audit Report Unbundled',
            message: `${senderName} (${senderRole}) handed over an issue to ${recipientName}. Bundled report findings have reverted to Manager Completed.`,
            workflowRemarks: remarks || `Handed over by ${senderName}`,
            type: 'queue_transition',
            severity: 'action_required',
            recipientEmail: managerUser.email,
            engagementGuid: cleanEngGuid,
            issueGuid: cleanIssueGuid,
          }).catch((e) => console.warn('[DataverseReportingService] Failed to notify manager on unbundle:', e));
        }
      }
    }
  }

  // Notify the recipient with resolved engagement name, finding title, and function track
  if (recipient?.email) {
    const targetSentIssue = (allEngagementIssues || []).find(
      (i) => i.id === issueId || extractCleanGuid(i.id).toLowerCase() === cleanIssueGuid.toLowerCase()
    );
    const { engagementName: stEngName, issueTitle: stIssueTitle } = await resolveNotificationDisplayNames(
      cleanEngGuid || engagementId,
      cleanIssueGuid || issueId,
      (targetSentIssue as any)?.engagementName,
      targetSentIssue?.title
    );
    const rawFn = String((targetSentIssue as any)?.function || (targetSentIssue as any)?.tech || '').toUpperCase();
    const resolvedTrack = rawFn.includes('FIN') ? 'FinOps' : 'IT';
    NotificationService.notifyQueueArrival({
      engagementId: cleanEngGuid || engagementId,
      engagementName: stEngName,
      issueId: cleanIssueGuid || issueId,
      issueTitle: stIssueTitle,
      recipientEmail: recipient.email,
      recipientGuid: cleanRecipientGuid || undefined,
      targetRole: targetInfo.statusText,
      track: resolvedTrack,
      statusLabel: targetInfo.statusText,
      remarks: remarks || `Handed over by ${senderName}`,
      senderName,
      senderGuid: cleanSenderUserGuid || undefined,
    }).catch((e) => console.warn('[DataverseReportingService] Notice notifying recipient on sendToPeer:', e));
  }

  let updatedMock: any = {};
  try {
    updatedMock = await mockDataverseProvider.sendToPeer(issueId, engagementId, senderUser, recipient, remarks, targetInfo.statusText);
  } catch (mErr) {
    console.warn('[DataverseReportingService] Mock provider notice:', mErr);
  }
  return {
    ...updatedMock,
    id: issueId,
    status: targetInfo.statusText as any,
    workflowRemarks: remarks,
    currentOwner: recipientName,
    isLocked: false,
    lockedBy: undefined,
    lockedAt: undefined,
    unbundledSiblings,
  };
}

/**
 * Exclude Issue:
 * Soft exclusion of finding from audit report compilation per GxP compliance.
 * Sets iar_issuestatus: 822500009 (Excluded), stores mandatory reason in iar_workflowremarks,
 * releases any active lock, and creates an immutable regulatory audit log in iar_issuelogses (iar_logsubtype: 5 Exclude).
 */
export async function excludeIssue(
  issueId: string,
  engagementId?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  reason?: string,
  newReportRef?: number
): Promise<Issue> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = await resolveUserGuid(user);
  const actorName = user?.name || 'Reviewer';
  const nowIso = new Date().toISOString();

  console.info(`[DataverseReportingService] Executing Exclude Issue for ${cleanIssueGuid} by ${actorName}`);

  let resolvedEngGuid = cleanEngGuid;
  let previousStatus = 'Pending TC';
  if (isGuid(cleanIssueGuid)) {
    try {
      const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
      const currData = curr?.data || curr;
      if (currData?.iar_issuestatus != null) {
        previousStatus = ISSUE_STATUS_MAP[currData.iar_issuestatus as number] || 'Pending TC';
      }
      if (!isGuid(resolvedEngGuid) && currData?._iar_engagementid_value) {
        resolvedEngGuid = extractCleanGuid(currData._iar_engagementid_value);
      }
    } catch {
      // ignore
    }

    const payload: any = {
      iar_issuestatus: 822500009, // Excluded
      iar_workflowremarks: `[EXCLUDED_FROM:${previousStatus}] ${reason || 'Excluded from report'}`,
      iar_reportreference: null,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (newReportRef !== undefined && newReportRef > 0) {
      payload.iar_reportreference = newReportRef;
    }

    const exclRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(excludeIssue)'
    );
    assertDataverseSuccess(exclRes, 'Iar_issuesesService.update(excludeIssue)');
    invalidateReportingFetchCache();
    if (isGuid(resolvedEngGuid)) {
      flagExecutiveReportIssuesUpdated(resolvedEngGuid).catch(() => {});
    }
    console.info(`[DataverseReportingService] Successfully updated iar_issueses for Exclude (status: 822500009)`);

    try {
      const excludeLogPayload: any = {
        iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
        iar_modules: 822500001 as any, // 822500001: Audit Report
        iar_logtype: 2 as any, // 2: Workflow
        iar_logsubtype: 5 as any, // 5: Exclude
        iar_fieldreference: 'iar_issuestatus',
        iar_fromdata: previousStatus,
        iar_todata: 'Excluded',
        iar_workflowremarks: reason || `Excluded by ${actorName}`,
        iar_loggeddatetime: nowIso,
        'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
        statecode: 0 as any,
        statuscode: 1 as any,
      };
      if (isGuid(resolvedEngGuid)) {
        excludeLogPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${resolvedEngGuid})`;
      }
      if (isGuid(cleanUserGuid)) {
        excludeLogPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${cleanUserGuid})`;
      }
      await Iar_issuelogsesService.create(excludeLogPayload);
      console.info(`[DataverseReportingService] Successfully logged Exclude event to iar_issuelogses`);
    } catch (logErr) {
      console.warn('[DataverseReportingService] Notice logging Exclude event to iar_issuelogses:', logErr);
    }
  }

  let updatedMock: any = {};
  try {
    updatedMock = await mockDataverseProvider.excludeIssue(issueId, engagementId, user, reason, previousStatus);
  } catch (mErr) {
    console.warn('[DataverseReportingService] Mock provider notice:', mErr);
  }
  return {
    ...updatedMock,
    id: issueId,
    status: 'Excluded',
    isExcluded: true,
    excludedBy: actorName,
    lastEditedBy: actorName,
    excludedTimestamp: nowIso,
    previousStatus: previousStatus,
    workflowRemarks: reason,
    reportRef: undefined,
    reportReference: undefined,
    isLocked: false,
    lockedBy: null,
    lockedAt: null,
  };
}

export function deriveInProgressStatusTextForRole(roleStr?: string): { statusCode: number; statusText: IssueStatus } {
  const { baseRole } = getRoleDetails(roleStr);
  if (baseRole === 'vp') {
    return { statusCode: 822500019, statusText: 'In progress VP' };
  }
  if (baseRole === 'director') {
    return { statusCode: 822500018, statusText: 'In progress Director' };
  }
  if (baseRole === 'manager') {
    return { statusCode: 822500012, statusText: 'In Progress Manager' };
  }
  if (baseRole === 'team-coordinator') {
    return { statusCode: 822500011, statusText: 'In progress TC' };
  }
  return { statusCode: 822500010, statusText: 'In progress Staff' };
}

/**
 * Include Issue (Re-inclusion):
 * Restores an excluded finding directly into In progress [Actor Role] (preserving Function),
 * updates iar_reportreference, and (if lower-tier reviewer restores while siblings are bundled)
 * reverts bundled higher siblings to Manager Completed (E2).
 */
export async function includeIssue(
  issueId: string,
  engagementId?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  reason?: string,
  targetStatusText?: string,
  assignedUsers?: any[],
  currentIssue?: Partial<Issue>,
  newReportRef?: number,
  allEngagementIssues?: Issue[]
): Promise<Issue & { unbundledSiblings?: Issue[] }> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = await resolveUserGuid(user);
  const actorName = user?.name || 'Reviewer';
  const actorRole = resolveActorRoleFromEngagement(user, assignedUsers, 'Staff Auditor');
  const { baseRole: actorBaseRole } = getRoleDetails(actorRole);

  // Restore into In progress [Actor Role] (IN-01)
  const derivedTarget = deriveInProgressStatusTextForRole(actorRole);
  const effectiveStatusText =
    targetStatusText && STATUS_TEXT_TO_CODE[targetStatusText] !== undefined
      ? targetStatusText
      : derivedTarget.statusText;
  const targetInfo = {
    statusCode: STATUS_TEXT_TO_CODE[effectiveStatusText] ?? derivedTarget.statusCode,
    statusText: effectiveStatusText,
  };

  // Resolve target owner for the actor's tier & issue function
  const targetOwner = await resolveTargetOwnerForStatusAsync(
    targetInfo.statusText,
    assignedUsers,
    currentIssue,
    user
  );

  const nowIso = new Date().toISOString();
  console.info(
    `[DataverseReportingService] Executing Re-include Issue for ${cleanIssueGuid} into ${targetInfo.statusText} (Owner: ${targetOwner.ownerName}, Ref: ${newReportRef || 'auto'}) by ${actorName}`
  );

  let resolvedIncEngGuid = cleanEngGuid || extractCleanGuid(currentIssue?.engagementId);
  if (isGuid(cleanIssueGuid)) {
    if (!isGuid(resolvedIncEngGuid)) {
      try {
        const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
        const currData = curr?.data || curr;
        if (currData?._iar_engagementid_value) {
          resolvedIncEngGuid = extractCleanGuid(currData._iar_engagementid_value);
        }
      } catch {
        // ignore
      }
    }

    const payload: any = {
      iar_issuestatus: targetInfo.statusCode,
      iar_workflowremarks: reason || `Re-included in audit report by ${actorName} (${targetInfo.statusText})`,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (newReportRef !== undefined && newReportRef > 0) {
      payload.iar_reportreference = newReportRef;
    }
    if (targetOwner.ownerGuid && isGuid(targetOwner.ownerGuid)) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${targetOwner.ownerGuid})`;
    } else if (cleanUserGuid) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${cleanUserGuid})`;
    }

    const inclRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(includeIssue)'
    );
    assertDataverseSuccess(inclRes, 'Iar_issuesesService.update(includeIssue)');
    invalidateReportingFetchCache();
    if (isGuid(resolvedIncEngGuid)) {
      flagExecutiveReportIssuesUpdated(resolvedIncEngGuid).catch(() => {});
    }
    console.info(`[DataverseReportingService] Successfully updated iar_issueses for Include (status: ${targetInfo.statusCode})`);

    try {
      const includeLogPayload: any = {
        iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
        iar_modules: 822500001 as any, // 822500001: Audit Report
        iar_logtype: 2 as any, // 2: Workflow
        iar_logsubtype: 1 as any, // 1: Submit (Re-inclusion)
        iar_fieldreference: 'iar_issuestatus',
        iar_fromdata: 'Excluded',
        iar_todata: targetInfo.statusText,
        iar_workflowremarks: reason || `Restored and included in report by ${actorName}`,
        iar_loggeddatetime: nowIso,
        'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
        statecode: 0 as any,
        statuscode: 1 as any,
      };
      if (isGuid(resolvedIncEngGuid)) {
        includeLogPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${resolvedIncEngGuid})`;
      }
      if (isGuid(cleanUserGuid)) {
        includeLogPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${cleanUserGuid})`;
      }
      await Iar_issuelogsesService.create(includeLogPayload);
      console.info(`[DataverseReportingService] Successfully logged Include event to iar_issuelogses`);
    } catch (logErr) {
      console.warn('[DataverseReportingService] Notice logging Include event to iar_issuelogses:', logErr);
    }
  }

  // E2: If Staff, TC, or Manager restores an Excluded issue while bundled report siblings exist (Director/VP/Completed),
  // revert those bundled siblings to Manager Completed (822500003) and reset iar_reportstatus to Audit Report Inprogress (822500001).
  let unbundledSiblings: Issue[] = [];
  const actorIsLowerTier =
    actorBaseRole === 'auditor' ||
    actorBaseRole === 'team-coordinator' ||
    actorBaseRole === 'manager';

  if (actorIsLowerTier && allEngagementIssues && allEngagementIssues.length > 0) {
    const siblingsToRevert = allEngagementIssues.filter(
      (iss) =>
        iss.id !== issueId &&
        extractCleanGuid(iss.id).toLowerCase() !== cleanIssueGuid.toLowerCase() &&
        iss.status !== 'Excluded' &&
        !(iss as any).isExcluded &&
        isBundledReportStageStatus(iss.status)
    );
    if (siblingsToRevert.length > 0) {
      unbundledSiblings = await revertReportSiblingsInDataverse({
        siblingsToRevert,
        targetStatusCode: 822500003,
        targetStatusText: 'Manager Completed',
        logSubtype: 1,
        remarkText: `Report unbundled: reverted to Manager Completed following Include Issue by ${actorName} (${actorRole})`,
        cleanEngGuid: resolvedIncEngGuid || cleanEngGuid,
        cleanActorGuid: cleanUserGuid,
        resetReportStatus: true,
        assignedUsers,
      });

      if (unbundledSiblings.length > 0) {
        const managerUser = (assignedUsers || []).find(
          (u: any) => getRoleDetails(u.roleName || u.roleId).baseRole === 'manager'
        );
        if (managerUser?.email) {
          NotificationService.createNotification({
            title: 'Audit Report Unbundled',
            message: `${actorName} (${actorRole}) re-included an excluded issue. Bundled report findings have reverted to Manager Completed.`,
            workflowRemarks: reason || `Re-included by ${actorName}`,
            type: 'queue_transition',
            severity: 'action_required',
            recipientEmail: managerUser.email,
            engagementGuid: resolvedIncEngGuid || cleanEngGuid || '',
            issueGuid: cleanIssueGuid,
          }).catch((e) => console.warn('[DataverseReportingService] Failed to notify manager on include unbundle:', e));
        }
      }
    }
  }

  // Also ensure engagement iar_reportstatus returns to Audit Report Inprogress (822500001)
  // if any reviewer (including Director/VP) restores an excluded finding onto a completed/exec-stage engagement.
  const targetIncEngGuid = resolvedIncEngGuid || cleanEngGuid;
  if (isGuid(targetIncEngGuid) && unbundledSiblings.length === 0) {
    try {
      const engRes: any = await Iar_engagementsesService.get(targetIncEngGuid);
      const engData = engRes?.data || engRes;
      if (
        engData?.iar_reportstatus === 822500004 ||
        engData?.iar_reportstatus === 822500002 ||
        engData?.iar_reportstatus === 822500003
      ) {
        await Iar_engagementsesService.update(targetIncEngGuid, {
          iar_reportstatus: 822500001 as any,
        });
      }
    } catch {
      // Safe ignore
    }
  }

  let updatedMock: any = {};
  try {
    updatedMock = await mockDataverseProvider.includeIssue(issueId, engagementId, user, reason, targetInfo.statusText);
  } catch (mErr) {
    console.warn('[DataverseReportingService] Mock provider notice:', mErr);
  }
  return {
    ...updatedMock,
    id: issueId,
    status: targetInfo.statusText as any,
    isExcluded: false,
    excludedBy: null,
    excludedAt: null,
    excludedTimestamp: null,
    workflowRemarks: reason,
    currentOwner: targetOwner.ownerName || actorName,
    ...(newReportRef ? { reportRef: newReportRef, reportReference: newReportRef } : {}),
    isLocked: false,
    lockedBy: null,
    lockedAt: null,
    unbundledSiblings,
  };
}

/**
 * Advance single issue workflow to a target review status.
 * Updates iar_issueses, releases locks, and records immutable audit log in iar_issuelogses.
 */
export async function advanceIssueWorkflow(
  issueId: string,
  engagementId?: string,
  targetStatusText?: string,
  remarks?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  assignedUsers?: any[],
  currentIssue?: Partial<Issue>
): Promise<Issue> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = await resolveUserGuid(user);
  const actorName = user?.name || 'Reviewer';
  const actorRole = resolveActorRoleFromEngagement(user, assignedUsers, 'Staff Auditor');

  const targetInfo = targetStatusText && STATUS_TEXT_TO_CODE[targetStatusText] !== undefined
    ? { statusCode: STATUS_TEXT_TO_CODE[targetStatusText], statusText: targetStatusText }
    : deriveTargetStatusForRole(actorRole);

  const targetOwner = await resolveTargetOwnerForStatusAsync(
    targetInfo.statusText,
    assignedUsers,
    currentIssue,
    user
  );

  const nowIso = new Date().toISOString();
  console.info(`[DataverseReportingService] Advancing issue ${cleanIssueGuid} to ${targetInfo.statusText} (Owner: ${targetOwner.ownerName}) by ${actorName}`);

  let previousStatus = 'Pending';
  if (isGuid(cleanIssueGuid)) {
    try {
      const curr: any = await Iar_issuesesService.get(cleanIssueGuid);
      const currData = curr?.data || curr;
      if (currData?.iar_issuestatus != null) {
        previousStatus = ISSUE_STATUS_MAP[currData.iar_issuestatus as number] || 'In Review';
      }
    } catch {
      // proceed if fetch fails
    }

    const persistedRemarks = remarks || `Advanced to ${targetInfo.statusText} by ${actorName} (${actorRole})`;

    const payload: any = {
      iar_issuestatus: targetInfo.statusCode,
      iar_workflowremarks: persistedRemarks,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };
    if (targetInfo.statusCode === 822500006) {
      // When advancing to Pending Business, set business response status to Pending with Business (2)
      payload.iar_businessresponsestatus = 2;
    }
    if (targetOwner.ownerGuid && isGuid(targetOwner.ownerGuid)) {
      payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${targetOwner.ownerGuid})`;
    }
    if (currentIssue) {
      if (currentIssue.title) payload.iar_issuetitle = currentIssue.title;
      if (currentIssue.description || currentIssue.issueNarrative) {
        payload.iar_description = currentIssue.description || currentIssue.issueNarrative;
      }
      if (currentIssue.rootCause) payload.iar_rootcause = currentIssue.rootCause;
      if (currentIssue.impact) payload.iar_impact = currentIssue.impact;
      if (currentIssue.recommendation) payload.iar_recommendation = currentIssue.recommendation;
      if (currentIssue.businessManagementReason) {
        payload.iar_businessmanagementreason = currentIssue.businessManagementReason;
      }
      if (currentIssue.businessManagementResponse || currentIssue.managementResponse) {
        payload.iar_businessmanagementresponse =
          currentIssue.businessManagementResponse || currentIssue.managementResponse;
      }
      const advAgreedRaw =
        currentIssue.agreedRemediationDate !== undefined
          ? (currentIssue.agreedRemediationDate || (currentIssue as any).initialAgreedRemediationDate || '')
          : ((currentIssue as any).initialAgreedRemediationDate !== undefined
              ? (currentIssue as any).initialAgreedRemediationDate
              : currentIssue.remediationTargetDate);
      if (advAgreedRaw !== undefined) {
        assignSanitizedDateTimePatch(payload, 'iar_agreedremediationdate', advAgreedRaw);
      }
      const advRevisedRaw =
        currentIssue.revisedRemediationDate !== undefined
          ? currentIssue.revisedRemediationDate
          : currentIssue.exceptionRemedDate;
      if (advRevisedRaw !== undefined) {
        assignSanitizedDateTimePatch(payload, 'iar_exceptionremeddate', advRevisedRaw);
      }
      const advProcGuid = await resolveProcedureGuidForIssue(
        currentIssue as any,
        cleanEngGuid || engagementId || (currentIssue as any).engagementId
      );
      if (isGuid(advProcGuid)) {
        payload['iar_TestProcedure@odata.bind'] = `/iar_procedureses(${advProcGuid})`;
      }
      const pboGuid = extractCleanGuid(currentIssue.primaryBusinessOwnerId || currentIssue.businessContactId);
      if (isGuid(pboGuid)) {
        payload['iar_PrimaryBusinessOwner@odata.bind'] = `/systemusers(${pboGuid})`;
      }
    }

    const advRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(advanceIssueWorkflow)'
    );
    assertDataverseSuccess(advRes, 'Iar_issuesesService.update(advanceIssueWorkflow)');
    invalidateReportingFetchCache();
    console.info(`[DataverseReportingService] Successfully updated iar_issueses status to ${targetInfo.statusCode}`);

    try {
      // Create immutable audit log in iar_issuelogses
      const logPayload: any = {
        iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
        iar_modules: 822500001, // Audit Report
        iar_logtype: 2, // Workflow
        iar_logsubtype: 1, // Submit
        iar_fieldreference: 'iar_issuestatus',
        iar_fromdata: previousStatus,
        iar_todata: targetInfo.statusText,
        iar_workflowremarks: persistedRemarks,
        iar_loggeddatetime: nowIso,
        'iar_IssueID@odata.bind': `/iar_issueses(${cleanIssueGuid})`,
        statecode: 0,
        statuscode: 1,
      };
      if (cleanUserGuid) {
        logPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${cleanUserGuid})`;
      }
      if (cleanEngGuid) {
        logPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${cleanEngGuid})`;
      }

      await withTimeout(
        Iar_issuelogsesService.create(logPayload),
        15000,
        'Iar_issuelogsesService.create(advanceIssueWorkflow)'
      );
      console.info(`[DataverseReportingService] Successfully created workflow submit audit log in iar_issuelogses`);
    } catch (logErr: any) {
      console.warn('[DataverseReportingService] Notice creating workflow submit audit log in iar_issuelogses:', logErr);
    }

    if (targetOwner.ownerEmail) {
      const { engagementName: advEngName, issueTitle: advIssTitle } = await resolveNotificationDisplayNames(
        cleanEngGuid || engagementId,
        cleanIssueGuid || issueId,
        (currentIssue as any)?.engagementName,
        currentIssue?.title
      );
      NotificationService.notifyQueueArrival({
        engagementId: cleanEngGuid || engagementId || '',
        engagementName: advEngName,
        issueId: cleanIssueGuid || issueId,
        issueTitle: advIssTitle,
        recipientEmail: targetOwner.ownerEmail,
        recipientGuid: targetOwner.ownerGuid || undefined,
        targetRole: targetInfo.statusText,
        track: ((currentIssue as any)?.function === 822500000 || (currentIssue as any)?.track === 'IT' || (currentIssue as any)?.function === 'IT') ? 'IT' : 'FinOps',
        statusLabel: targetInfo.statusText,
        remarks: persistedRemarks,
        senderName: actorName,
        senderGuid: cleanUserGuid || undefined,
      }).catch((e) => console.warn('[DataverseReportingService] Failed to notify queue arrival:', e));
    }
  }

  // Update mock cache for fallback consistency
  try {
    await mockDataverseProvider.updateIssueStatus(
      issueId,
      targetInfo.statusText as any,
      remarks || `Advanced to ${targetInfo.statusText} by ${actorName}`
    );
  } catch {
    // ignore mock fallback notice
  }

  return {
    ...(currentIssue || {}),
    id: issueId,
    status: targetInfo.statusText as any,
    currentLevel: targetInfo.statusText,
    currentOwner: targetOwner.ownerName,
    currentOwnerId: targetOwner.ownerGuid || '',
    currentOwnerEmail: targetOwner.ownerEmail || '',
    businessResponseStatus: targetInfo.statusCode === 822500006 ? 'Pending with Business' : (currentIssue?.businessResponseStatus || 'Not Started'),
    isLocked: false,
    lockedBy: null,
    lockedAt: null,
    workflowRemarks: remarks,
  } as Issue;
}

/**
 * Handles Manager submission of an issue (SS-03).
 * Always transitions ONLY this submitted issue directly to "Manager Completed" (822500003);
 * eliminates automatic batch promotion to "Ready for Director Submission".
 */
export async function managerSubmitIssueWorkflow(
  issueId: string,
  engagementId: string,
  allEngagementIssues: Issue[],
  remarks?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  assignedUsers?: any[]
): Promise<{ nextStatus: string; isBatchReadyForDirector: boolean; updatedIssues: Issue[] }> {
  const activeIssues = allEngagementIssues.filter(
    (i) => i.status !== 'Excluded' && !(i as any).isExcluded
  );
  const cleanCurrentId = extractCleanGuid(issueId).toLowerCase();
  const currentSelf = activeIssues.find(
    (i) => i.id === issueId || extractCleanGuid(i.id).toLowerCase() === cleanCurrentId
  );

  const targetStatus = 'Manager Completed';
  const updatedSelf = await advanceIssueWorkflow(
    issueId,
    engagementId,
    targetStatus,
    remarks || 'Manager completed review on this issue (Manager Completed).',
    user,
    assignedUsers,
    currentSelf
  );

  return {
    nextStatus: targetStatus,
    isBatchReadyForDirector: false,
    updatedIssues: [updatedSelf],
  };
}

/**
 * Batch advance all active issues in an engagement to a target status.
 */
export async function batchAdvanceEngagementIssues(
  engagementId: string,
  issues: Issue[],
  targetStatusText: string,
  remarks?: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  assignedUsers?: any[]
): Promise<Issue[]> {
  const activeIssues = issues.filter(
    (i) => i.status !== 'Excluded' && !(i as any).isExcluded
  );
  console.info(`[DataverseReportingService] Batch advancing ${activeIssues.length} active issues to ${targetStatusText}`);

  // When Director submits to Business Management, set engagement-level flag iar_businessresponserequested = true (Yes)
  if (targetStatusText === 'Pending Business') {
    const cleanEngGuid = extractCleanGuid(engagementId);
    if (isGuid(cleanEngGuid)) {
      const engFlagRes = await withTimeout(
        Iar_engagementsesService.update(cleanEngGuid, {
          iar_businessresponserequested: true,
        } as any),
        15000,
        'Iar_engagementsesService.update(iar_businessresponserequested: true)'
      );
      assertDataverseSuccess(engFlagRes, 'Iar_engagementsesService.update(iar_businessresponserequested)');
      console.info(`[DataverseReportingService] Set iar_businessresponserequested = true on engagement ${cleanEngGuid}`);
    }
  }

  const updatedList: Issue[] = [];
  for (const iss of activeIssues) {
    // Preserve findings already at or past the target batch stage
    const sLow = String(iss.status || '').toLowerCase().trim();
    const alreadyBeyondTarget =
      (targetStatusText === 'Pending Director' &&
        (sLow === 'pending director' ||
          sLow === 'in progress director' ||
          sLow === 're-evaluation director' ||
          sLow === 'director completed' ||
          sLow.includes('vp') ||
          isCompletedStageStatus(sLow))) ||
      (targetStatusText === 'Pending VP' &&
        (sLow.includes('vp') || isCompletedStageStatus(sLow)));
    if (alreadyBeyondTarget) {
      updatedList.push(iss);
      continue;
    }
    const upd = await advanceIssueWorkflow(
      iss.id,
      engagementId,
      targetStatusText,
      remarks,
      user,
      assignedUsers,
      iss
    );
    updatedList.push(upd);
  }

  return updatedList;
}

/**
 * Saves a Business Management Response added on behalf by the Audit Team.
 * Updates iar_issueses with the official response, attribution, and status.
 * If the issue was currently at "Pending Business", automatically transitions it
 * back to "Pending Manager" (822500002) for supervisory evaluation.
 * Records immutable version entries in iar_issuelogses (subtype 10: Business Response).
 */
export async function saveBusinessResponseOnBehalf(
  issueId: string,
  engagementId: string,
  user?: { userId?: string; name?: string; email?: string; role?: string },
  responsePayload: {
    businessManagementResponse: string;
    businessManagementReason: string;
    businessManagementAttachment?: string;
    attachmentFile?: File | null;
    agreedRemediationDate?: string;
  } = { businessManagementResponse: '', businessManagementReason: '' },
  currentIssue?: Issue,
  assignedUsers?: any[]
): Promise<Issue> {
  const { cleanIssueGuid, cleanEngGuid } = await resolveIssueGuidAndEngagementGuid(issueId, engagementId);
  const cleanUserGuid = extractCleanGuid(user?.userId);
  const actorName = user?.name || user?.email || 'Auditor';
  const actorRole = resolveActorRoleFromEngagement(user, assignedUsers, 'Auditor');
  const nowIso = new Date().toISOString();
  const nowFormatted = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const isCurrentlyPendingBusiness =
    currentIssue?.status === 'Pending Business' ||
    currentIssue?.status === 'Pending Business Manager' ||
    (currentIssue as any)?.currentLevel === 'Pending Business' ||
    (currentIssue as any)?.currentLevel === 'Pending Business Manager' ||
    (currentIssue as any)?.iar_issuestatus === 822500006;

  // MR1: Adding/editing management response moves Pending Business Manager -> In Progress Manager (822500012),
  // and moves active Pending/Re-evaluation [Role] -> In progress [Role] preserving Function.
  const actorInProgress = deriveInProgressStatusTextForRole(actorRole);
  const nextStatus = isCurrentlyPendingBusiness
    ? 'In Progress Manager'
    : actorInProgress.statusText;
  const nextStatusCode = isCurrentlyPendingBusiness
    ? 822500012
    : actorInProgress.statusCode;

  const nextOwner = isCurrentlyPendingBusiness
    ? await resolveTargetOwnerForStatusAsync('In Progress Manager', assignedUsers, currentIssue, user)
    : { ownerName: currentIssue?.currentOwner, ownerGuid: undefined, ownerEmail: undefined };

  if (isGuid(cleanIssueGuid)) {
    const payload: any = {
      iar_businessmanagementresponse: responsePayload.businessManagementResponse.trim(),
      iar_businessmanagementreason: responsePayload.businessManagementReason.trim(),
      iar_businessresponsestatus: 3, // Completed
      iar_businessresponseby: 2, // Audit Team
      iar_businessresponseprovidedby: actorName,
      iar_businessresponseprovidedat: nowIso,
      iar_issuestatus: nextStatusCode,
      iar_lockstatus: false,
      iar_lockeddatetime: null,
    };

    const validRespAgreedDate = sanitizeDataverseDateTime(responsePayload.agreedRemediationDate);
    if (validRespAgreedDate) {
      payload.iar_agreedremediationdate = validRespAgreedDate;
    }

    if (isCurrentlyPendingBusiness) {
      payload.iar_workflowremarks = `Returned to In Progress Manager for supervisory review following on-behalf response by ${actorName}`;

      if (nextOwner?.ownerGuid && isGuid(nextOwner.ownerGuid)) {
        payload['iar_CurrentOwner@odata.bind'] = `/systemusers(${nextOwner.ownerGuid})`;
      }
    }

    const bizRes = await withTimeout(
      Iar_issuesesService.update(cleanIssueGuid, payload),
      15000,
      'Iar_issuesesService.update(saveBusinessResponseOnBehalf)'
    );
    assertDataverseSuccess(bizRes, 'Iar_issuesesService.update(saveBusinessResponseOnBehalf)');
    invalidateReportingFetchCache();

    try {

      if (responsePayload.attachmentFile instanceof File) {
        try {
          await Iar_issuesesService.upload(
            cleanIssueGuid,
            'iar_businessmanagementattachment',
            responsePayload.attachmentFile,
            responsePayload.attachmentFile.name
          );
        } catch (uploadErr) {
          console.warn('[DataverseReportingService] Notice uploading on-behalf attachment:', uploadErr);
        }
      }

      // Create immutable version snapshot in iar_issuelogses with iar_logsubtype = 10 (Business Response)
      const logPayload: any = {
        iar_issuelogid: `LOG-${Date.now().toString().slice(-6)}`,
        iar_modules: 822500000, // Issues
        iar_logtype: 2, // Workflow
        iar_logsubtype: 10, // Business Response
        iar_fieldreference: 'Business Management Response',
        iar_fromdata: currentIssue?.businessManagementResponse || currentIssue?.managementResponse || 'Pending Response',
        iar_todata: responsePayload.businessManagementResponse.trim(),
        iar_workflowremarks: responsePayload.businessManagementReason.trim()
          ? `Business response added on behalf by ${actorName} (${actorRole}): ${responsePayload.businessManagementReason.trim()}`
          : `Business management response added on behalf by ${actorName} (${actorRole})`,
        iar_loggeddatetime: nowIso,
        statecode: 0,
        statuscode: 1,
      };

      if (cleanIssueGuid && isGuid(cleanIssueGuid)) {
        logPayload['iar_IssueID@odata.bind'] = `/iar_issueses(${cleanIssueGuid})`;
      }
      if (cleanEngGuid && isGuid(cleanEngGuid)) {
        logPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${cleanEngGuid})`;
      }
      if (cleanUserGuid && isGuid(cleanUserGuid)) {
        logPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${cleanUserGuid})`;
      }

      await withTimeout(
        Iar_issuelogsesService.create(logPayload),
        15000,
        'Iar_issuelogsesService.create(BusinessResponseLog)'
      );

      // Record workflow transition log when status changes (Pending Business Manager -> In Progress Manager or Pending/Re-evaluation -> In progress)
      const prevStatusText = String(currentIssue?.status || '').trim();
      const statusChangedOnSave =
        isCurrentlyPendingBusiness ||
        (Boolean(prevStatusText) && prevStatusText.toLowerCase() !== nextStatus.toLowerCase());
      if (statusChangedOnSave) {
        const statusLogPayload: any = {
          iar_issuelogid: `LOG-${(Date.now() + 1).toString().slice(-6)}`,
          iar_modules: 822500001, // Audit Report
          iar_logtype: 2, // Workflow
          iar_logsubtype: 1, // Submit
          iar_fieldreference: 'iar_issuestatus',
          iar_fromdata: isCurrentlyPendingBusiness ? 'Pending Business Manager' : prevStatusText,
          iar_todata: nextStatus,
          iar_workflowremarks: isCurrentlyPendingBusiness
            ? `Returned to In Progress Manager for review following on-behalf response by ${actorName}`
            : `Updated to ${nextStatus} following on-behalf management response by ${actorName}`,
          iar_loggeddatetime: nowIso,
          statecode: 0,
          statuscode: 1,
        };
        if (cleanIssueGuid && isGuid(cleanIssueGuid)) {
          statusLogPayload['iar_IssueID@odata.bind'] = `/iar_issueses(${cleanIssueGuid})`;
        }
        if (cleanEngGuid && isGuid(cleanEngGuid)) {
          statusLogPayload['iar_EngagementID@odata.bind'] = `/iar_engagementses(${cleanEngGuid})`;
        }
        if (cleanUserGuid && isGuid(cleanUserGuid)) {
          statusLogPayload['iar_LoggedBy@odata.bind'] = `/systemusers(${cleanUserGuid})`;
        }

        await withTimeout(
          Iar_issuelogsesService.create(statusLogPayload),
          15000,
          'Iar_issuelogsesService.create(ReturnToManagerLog)'
        );

        if (isCurrentlyPendingBusiness && nextOwner?.ownerEmail) {
          resolveNotificationDisplayNames(
            cleanEngGuid || engagementId,
            cleanIssueGuid || issueId,
            (currentIssue as any)?.engagementName,
            currentIssue?.title
          )
            .then(({ engagementName: bizEngName, issueTitle: bizIssTitle }) =>
              NotificationService.notifyBusinessResponse({
                engagementId: cleanEngGuid || engagementId,
                engagementName: bizEngName,
                issueId: cleanIssueGuid || issueId,
                issueTitle: bizIssTitle,
                managerEmail: nextOwner.ownerEmail!,
                businessContactName: `${actorName} (On Behalf)`,
                managementResponse: responsePayload.businessManagementResponse.trim(),
                agreedDate: responsePayload.agreedRemediationDate,
              })
            )
            .catch((e) => console.warn('[DataverseReportingService] Failed to notify manager on behalf:', e));
        }
      }
    } catch (err) {
      console.warn('[DataverseReportingService] Notice saving on-behalf response in Dataverse:', err);
    }
  }

  return {
    ...(currentIssue || {}),
    id: issueId,
    businessManagementResponse: responsePayload.businessManagementResponse.trim(),
    businessManagementReason: responsePayload.businessManagementReason.trim(),
    businessManagementAttachment:
      responsePayload.businessManagementAttachment?.trim() ||
      responsePayload.attachmentFile?.name ||
      currentIssue?.businessManagementAttachment ||
      '',
    managementResponse: responsePayload.businessManagementResponse.trim(),
    businessResponseStatus: 'Completed',
    businessResponseBy: 'Audit Team',
    businessResponseProvidedBy: actorName,
    businessResponseProvidedAt: nowIso,
    businessResponseAddedOnBehalfBy: actorName,
    businessResponseAddedOnBehalfRole: actorRole,
    businessResponseAddedOnBehalfAt: nowFormatted,
    agreedRemediationDate: responsePayload.agreedRemediationDate || currentIssue?.agreedRemediationDate,
    remediationTargetDate: responsePayload.agreedRemediationDate || currentIssue?.remediationTargetDate,
    status: nextStatus as any,
    currentLevel: nextStatus,
    currentOwner: isCurrentlyPendingBusiness ? (nextOwner?.ownerName || 'Audit Manager') : currentIssue?.currentOwner,
    currentOwnerId: isCurrentlyPendingBusiness ? (nextOwner?.ownerGuid || (currentIssue as any)?.currentOwnerId) : (currentIssue as any)?.currentOwnerId,
    currentOwnerEmail: isCurrentlyPendingBusiness ? (nextOwner?.ownerEmail || (currentIssue as any)?.currentOwnerEmail) : (currentIssue as any)?.currentOwnerEmail,
    workflowRemarks: isCurrentlyPendingBusiness
      ? `Returned to Manager for supervisory review following on-behalf response by ${actorName}`
      : currentIssue?.workflowRemarks,
    isLocked: false,
    lockedBy: null,
    lockedAt: null,
  } as Issue;
}

/**
 * Official Audit Report Sign-Off and Seal (Function-Wise RL3):
 * Transitions caller-scoped active issues to Completed (822500008).
 * Advances iar_engagementses.iar_reportstatus to Audit Report Completed (822500004)
 * (or Executive Report Inprogress 822500002) ONLY when every active issue across BOTH IT and FinOps is Completed.
 */
export async function signOffAuditReport(
  engagementId: string,
  issues: Issue[],
  user?: { userId?: string; name?: string; email?: string; role?: string },
  remarks?: string,
  assignedUsers?: any[],
  isExecutiveReportStarted?: boolean,
  allEngagementIssues?: Issue[]
): Promise<{ updatedIssues: Issue[]; reportStatus: number; allEngagementCompleted: boolean }> {
  const actorName = user?.name || 'Reviewer';
  const actorRole = resolveActorRoleFromEngagement(user, assignedUsers, 'Audit Director');

  // 1. Advance the caller-scoped active issues (functionIssues) to Completed
  const updatedIssues = await batchAdvanceEngagementIssues(
    engagementId,
    issues,
    'Completed',
    remarks || `Audit report officially signed off and sealed by ${actorName} (${actorRole})`,
    { ...user, role: actorRole },
    assignedUsers
  );

  // 2. Check whether EVERY active issue across BOTH IT and FinOps is now Completed
  const signedIds = new Set(
    updatedIssues.map((u) => (extractCleanGuid(u.id) || u.id).toLowerCase())
  );
  const fullPortfolio = Array.isArray(allEngagementIssues) && allEngagementIssues.length > 0
    ? allEngagementIssues
    : issues;
  const activePortfolio = fullPortfolio.filter(
    (i) => i.status !== 'Excluded' && !(i as any).isExcluded
  );
  const allEngagementCompleted =
    activePortfolio.length > 0 &&
    activePortfolio.every((i) => {
      const k = (extractCleanGuid(i.id) || i.id).toLowerCase();
      return signedIds.has(k) || isCompletedStageStatus(i.status);
    });

  // 3. Only transition engagement iar_reportstatus and notify milestone once BOTH IT & FinOps are Completed
  const targetReportStatus = allEngagementCompleted
    ? (isExecutiveReportStarted ? 822500002 : 822500004)
    : 822500001; // Audit Report Inprogress while sibling track remains open
  const cleanEngGuid = extractCleanGuid(engagementId);
  if (allEngagementCompleted && isGuid(cleanEngGuid)) {
    const signOffEngRes = await withTimeout(
      Iar_engagementsesService.update(cleanEngGuid, {
        iar_reportstatus: targetReportStatus,
      }),
      15000,
      `Iar_engagementsesService.update(iar_reportstatus: ${targetReportStatus})`
    );
    assertDataverseSuccess(signOffEngRes, 'Iar_engagementsesService.update(signOffAuditReport)');
    invalidateReportingFetchCache();
    console.info(`[DataverseReportingService] All functions Completed — updated engagement ${cleanEngGuid} iar_reportstatus to ${targetReportStatus}`);
  } else if (isGuid(cleanEngGuid)) {
    console.info(`[DataverseReportingService] Signed off function issues for ${cleanEngGuid}; opposite function still active so iar_reportstatus remains 822500001.`);
  }

  // 4. Dispatch Audit Report Milestone notification only when entire engagement Audit Report is Completed
  if (allEngagementCompleted) {
    const recipientEmails = Array.from(
      new Set(
        (assignedUsers || [])
          .map((u: any) => String(u?.email || '').trim().toLowerCase())
          .filter(Boolean)
      )
    );
    if (recipientEmails.length > 0) {
      const cleanActorGuid = await resolveUserGuid(user);
      const { engagementName: signOffEngName } = await resolveNotificationDisplayNames(
        cleanEngGuid || engagementId,
        undefined,
        (issues?.[0] as any)?.engagementName
      );
      NotificationService.notifyReportMilestone({
        engagementId: cleanEngGuid || engagementId,
        engagementName: signOffEngName,
        milestoneType: 'audit_report_completed',
        recipientEmails,
        senderName: `${actorName} (${actorRole})`,
        senderGuid: cleanActorGuid || undefined,
        remarks: remarks || `Audit Report officially completed and signed off by ${actorName} (${actorRole})`,
      }).catch((e) => console.warn('[DataverseReportingService] Failed to notify report sign-off milestone:', e));
    }
  }

  return {
    updatedIssues,
    reportStatus: targetReportStatus,
    allEngagementCompleted,
  };
}

export type BuiltInAiFormatAction = 'rewrite' | 'tone' | 'detailed' | 'shorter';

export interface AiFormattingContextOption {
  id?: string;
  formattingId?: string;
  action: BuiltInAiFormatAction | string;
  label: string;
  instruction: string;
  sortOrder: number;
}

export const DEFAULT_AI_FORMATTING_OPTIONS: AiFormattingContextOption[] = [
  {
    action: 'rewrite',
    label: 'Auto-rewrite with AI',
    instruction:
      'Rewrite and optimize the text with precision, technical accuracy, and adherence to GxP and internal audit reporting standards.',
    sortOrder: 1,
  },
  {
    action: 'tone',
    label: 'Adjust tone professionally',
    instruction:
      'Adjust the tone to be formal, professional, objective, and executive-ready for audit committee presentation.',
    sortOrder: 2,
  },
  {
    action: 'detailed',
    label: 'Make it more detailed',
    instruction:
      'Expand and elaborate with specific operational context, evidence criteria, and risk exposure clarity.',
    sortOrder: 3,
  },
  {
    action: 'shorter',
    label: 'Make it concise / shorter',
    instruction:
      'Condense and summarize the text into a clear, punchy executive-level statement preserving key findings.',
    sortOrder: 4,
  },
];

let _cachedFormattingContexts: AiFormattingContextOption[] | null = null;
let _formattingContextsPromise: Promise<AiFormattingContextOption[]> | null = null;

function inferIconActionFromFormattingName(name: string, idx: number): BuiltInAiFormatAction {
  const lower = (name || '').toLowerCase();
  if (lower.includes('concise') || lower.includes('short') || lower.includes('summar')) return 'shorter';
  if (lower.includes('detail') || lower.includes('expand') || lower.includes('elabor')) return 'detailed';
  if (lower.includes('tone') || lower.includes('profess') || lower.includes('formal') || lower.includes('exec')) {
    return 'tone';
  }
  if (lower.includes('rewrite') || lower.includes('optim') || lower.includes('rephras')) return 'rewrite';
  const cycle: BuiltInAiFormatAction[] = ['rewrite', 'tone', 'detailed', 'shorter'];
  return cycle[idx % cycle.length];
}

function normalizeFormattingGuid(val: any): string {
  if (!val) return '';
  return String(val).replace(/[{}]/g, '').trim().toLowerCase();
}

export async function fetchAiFormattingContexts(forceRefresh = false): Promise<AiFormattingContextOption[]> {
  if (!forceRefresh && _cachedFormattingContexts && _cachedFormattingContexts.length > 0) {
    return _cachedFormattingContexts;
  }
  if (!forceRefresh && _formattingContextsPromise) {
    return _formattingContextsPromise;
  }

  _formattingContextsPromise = (async () => {
    try {
      const res: any = await withTimeout(
        Iar_aiformattingcontextsesService.getAll({
          filter: 'statecode eq 0',
          orderBy: ['iar_sortorder asc'],
        }),
        10000,
        'Iar_aiformattingcontextsesService.getAll'
      );
      const rows = Array.isArray(res?.data) ? res.data : [];
      if (rows.length > 0) {
        const mapped: AiFormattingContextOption[] = rows
          .filter((r: any) => r?.iar_name && r?.iar_instruction)
          .sort((a: any, b: any) => Number(a.iar_sortorder ?? 999) - Number(b.iar_sortorder ?? 999))
          .map((r: any, idx: number) => ({
            id: normalizeFormattingGuid(r.iar_aiformattingcontextsid),
            formattingId: r.iar_formattingid || '',
            action: inferIconActionFromFormattingName(r.iar_name, idx),
            label: String(r.iar_name).trim(),
            instruction: String(r.iar_instruction).trim(),
            sortOrder: Number(r.iar_sortorder ?? idx + 1),
          }));
        if (mapped.length > 0) {
          _cachedFormattingContexts = mapped;
          return mapped;
        }
      }
    } catch (err) {
      console.warn('[fetchAiFormattingContexts] Unable to load iar_aiformattingcontextses, using defaults:', err);
    } finally {
      _formattingContextsPromise = null;
    }
    _cachedFormattingContexts = DEFAULT_AI_FORMATTING_OPTIONS;
    return DEFAULT_AI_FORMATTING_OPTIONS;
  })();

  return _formattingContextsPromise;
}

export interface ReformatFieldTextParams {
  auditableEntity?: string;
  engagementId?: string;
  jobId?: string;
  issueId: string;
  inputField: string;
  inputText: string;
  action: BuiltInAiFormatAction | string;
  instruction?: string;
  formattingContextId?: string;
  issueHeader?: string;
  issue?: string;
  rootCause?: string;
  impact?: string;
  recommendations?: string;
  technologyRelated?: boolean;
  module?: 'issue' | 'executive';
}

function mapInputFieldToFormattedLogChoice(
  inputField: string,
  module: 'issue' | 'executive' = 'issue'
): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 {
  const lower = (inputField || '').toLowerCase().trim();
  if (module === 'executive') {
    if (lower.includes('assessment') || lower.includes('period')) return 7;
    if (lower.includes('sector')) return 8;
    if (lower.includes('location')) return 9;
    if (lower.includes('metric')) return 10;
    if (lower.includes('objective')) return 11;
    if (lower.includes('background')) return 12;
    if (lower.includes('insight')) return 13;
    if (lower.includes('process')) return 15;
    if (lower.includes('critical') || lower.includes('major') || lower.includes('header') || lower.includes('desc')) return 14;
    return 11;
  }
  if (lower.includes('original')) return 1;
  if (lower.includes('title') || lower.includes('header')) return 2;
  if (lower.includes('desc') || lower.includes('narrative') || lower === 'issue') return 3;
  if (lower.includes('root')) return 4;
  if (lower.includes('impact')) return 5;
  if (lower.includes('recommend')) return 6;
  return 3;
}

function extractRegeneratedText(response: any): string {
  if (!response) return '';
  if (response.success === false) {
    const errMsg =
      response?.error?.message ||
      response?.error?.description ||
      (typeof response?.error === 'string' ? response.error : '') ||
      'Power Automate AITextFormatting flow returned an error.';
    throw new Error(errMsg);
  }

  const raw =
    response?.data?.regenerateoutput ??
    response?.data?.RegenerateOutput ??
    response?.data?.output ??
    response?.data;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const inner =
          parsed?.regenerateoutput ??
          parsed?.RegenerateOutput ??
          parsed?.response?.regenerateoutput ??
          parsed?.response?.text ??
          parsed?.formatted_text ??
          parsed?.output ??
          parsed?.result ??
          parsed?.text;
        if (typeof inner === 'string' && inner.trim()) {
          return inner.trim();
        }
      } catch {
        // Treat as plain text string when not valid JSON
      }
    }
    return trimmed;
  }

  if (raw && typeof raw === 'object') {
    const candidate =
      raw.regenerateoutput ??
      raw.RegenerateOutput ??
      raw.formatted_text ??
      raw.output ??
      raw.result ??
      raw.text;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  return '';
}

export async function reformatFieldTextWithAi(params: ReformatFieldTextParams): Promise<string> {
  const cleanText = stripHtmlToText(params.inputText);
  if (!cleanText) {
    throw new Error('Please enter text before running AI formatting.');
  }

  const contexts = await fetchAiFormattingContexts().catch(() => DEFAULT_AI_FORMATTING_OPTIONS);
  const matchedContext =
    (params.formattingContextId &&
      contexts.find((c) => c.id === normalizeFormattingGuid(params.formattingContextId))) ||
    contexts.find((c) => c.formattingId === params.action || c.id === params.action || c.action === params.action) ||
    DEFAULT_AI_FORMATTING_OPTIONS.find((c) => c.action === params.action);

  const instructions =
    (params.instruction || '').trim() ||
    matchedContext?.instruction ||
    'Improve and professionalize audit finding text.';

  const response: any = await withTimeout(
    AITextFormattingService.Run({
      text: (params.auditableEntity || '').trim(),
      text_1: (params.engagementId || '').trim(),
      text_2: (params.jobId || params.engagementId || '').trim(),
      text_3: (params.issueId || '').trim(),
      text_5: params.inputField || 'Description',
      text_6: cleanText,
      text_7: instructions,
      text_8: stripHtmlToText(params.issueHeader),
      text_9: stripHtmlToText(params.issue),
      text_10: stripHtmlToText(params.rootCause),
      text_11: stripHtmlToText(params.impact),
      text_12: stripHtmlToText(params.recommendations),
      boolean: Boolean(params.technologyRelated),
    }),
    45000,
    'AITextFormattingService.Run'
  );

  const generated = extractRegeneratedText(response);
  if (!generated) {
    throw new Error('AITextFormatting flow completed without returning formatted text.');
  }

  // Persist execution telemetry in iar_aiformattedlogses (non-blocking if optional binding unavailable)
  const resolvedContextGuid = normalizeFormattingGuid(params.formattingContextId || matchedContext?.id || '');
  const resolvedModule = params.module === 'executive' ? 822500001 : 822500000;
  const logPayload: Record<string, any> = {
    iar_id: `FMT-${Date.now().toString().slice(-6)}`,
    iar_idreferences: (params.issueId || params.engagementId || 'DRAFT').trim(),
    iar_module: resolvedModule, // 822500000: Issue Generation | 822500001: Executive Summary
    iar_fields: mapInputFieldToFormattedLogChoice(params.inputField, params.module || 'issue'),
    iar_textinput: cleanText,
    iar_airesult: generated,
    iar_isedited: false,
    statecode: 0,
    statuscode: 1,
  };
  if (resolvedContextGuid && resolvedContextGuid.includes('-')) {
    logPayload['iar_FormattingID@odata.bind'] = `/iar_aiformattingcontextses(${resolvedContextGuid})`;
  }

  Iar_aiformattedlogsesService.create(logPayload as any).catch((logErr) => {
    console.warn('[reformatFieldTextWithAi] Unable to log to iar_aiformattedlogses:', logErr);
  });

  return generated;
}

export interface EvaluateIssueWithAiParams {
  auditableEntity?: string;
  engagementId?: string;
  jobId?: string;
  issueId: string;
  issueHeader?: string;
  issue?: string;
  rootCause?: string;
  impact?: string;
  recommendations?: string;
  contextFields?: Record<string, any> | string;
  supportingContext?: string;
  acronymDefinitions?: Record<string, any> | string;
}

export function normalizeEvaluationFieldKey(rawField?: string | null): string {
  const clean = String(rawField || '').trim();
  if (!clean) return '';
  const upper = clean.toUpperCase().replace(/[\s-]+/g, '_');
  if (upper === 'ISSUE_HEADER' || upper === 'ISSUE_TITLE' || upper === 'TITLE') return 'ISSUE_HEADER';
  if (upper === 'ISSUE' || upper === 'ISSUE_STATEMENT' || upper === 'DESCRIPTION' || upper === 'RECTIFIED_ISSUE') {
    return 'ISSUE_STATEMENT';
  }
  if (upper === 'ROOT_CAUSE') return 'ROOT_CAUSE';
  if (upper === 'IMPACT') return 'IMPACT';
  if (upper === 'RECOMMENDATIONS' || upper === 'RECOMMENDATION') return 'RECOMMENDATIONS';
  return upper;
}

function extractEvaluationPayload(response: any): QualityGuidelinesPayload {
  if (!response) {
    throw new Error('AIIssueEvaluation flow returned an empty response.');
  }
  if (response.success === false) {
    const errMsg =
      response?.error?.message ||
      response?.error?.description ||
      (typeof response?.error === 'string' ? response.error : '') ||
      'Power Automate AIIssueEvaluation flow returned an error.';
    throw new Error(errMsg);
  }

  const raw =
    response?.data?.generateoutput ??
    response?.data?.GenerateOutput ??
    response?.data?.output ??
    response?.data;

  let parsed: any = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      throw new Error('AIIssueEvaluation flow completed without returning evaluation output.');
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('AIIssueEvaluation flow returned malformed JSON output.');
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AIIssueEvaluation flow completed without returning evaluation data.');
  }

  const evalRoot = parsed.evaluation && typeof parsed.evaluation === 'object' ? parsed.evaluation : parsed;
  const mapList = <T extends { field_name?: string }>(arr: any): T[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        ...item,
        field_name: normalizeEvaluationFieldKey(item.field_name),
      }));
  };

  return {
    strengths: mapList(evalRoot.strengths),
    pef_violations: mapList(evalRoot.pef_violations),
    clarifying_questions: mapList(evalRoot.clarifying_questions),
    review_comments: mapList(evalRoot.review_comments),
    undefined_acronyms: mapList(evalRoot.undefined_acronyms),
    improvement_recommendations: mapList(evalRoot.improvement_recommendations),
  };
}

export async function evaluateIssueWithAi(
  params: EvaluateIssueWithAiParams
): Promise<QualityGuidelinesPayload> {
  const issueHeader = stripHtmlToText(params.issueHeader).trim();
  const issue = stripHtmlToText(params.issue).trim();
  const rootCause = stripHtmlToText(params.rootCause).trim();
  const impact = stripHtmlToText(params.impact).trim();
  const recommendations = stripHtmlToText(params.recommendations).trim();

  if (!issueHeader && !issue && !rootCause && !impact && !recommendations) {
    throw new Error('Please enter finding details before running AI POV evaluation.');
  }

  const payload: any = {
    text: (params.auditableEntity || '').trim(),
    text_1: (params.engagementId || '').trim(),
    text_2: (params.jobId || params.engagementId || '').trim(),
    text_3: (params.issueId || '').trim(),
    text_4: issueHeader,
    text_5: issue,
    text_6: rootCause,
    text_7: impact,
    text_8: recommendations,
  };

  if (params.contextFields) {
    payload.text_9 =
      typeof params.contextFields === 'string'
        ? params.contextFields.trim()
        : JSON.stringify(params.contextFields);
  }
  if (params.supportingContext) {
    const cleanSupporting = stripHtmlToText(params.supportingContext).trim();
    if (cleanSupporting) payload.text_10 = cleanSupporting;
  }
  if (params.acronymDefinitions) {
    payload.text_11 =
      typeof params.acronymDefinitions === 'string'
        ? params.acronymDefinitions.trim()
        : JSON.stringify(params.acronymDefinitions);
  }

  const response: any = await withTimeout(
    AIIssueEvaluationService.Run(payload),
    60000,
    'AIIssueEvaluationService.Run'
  );

  return extractEvaluationPayload(response);
}

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  txt: 'text/plain;charset=utf-8',
  csv: 'text/csv;charset=utf-8',
  log: 'text/plain;charset=utf-8',
  html: 'text/html;charset=utf-8',
  htm: 'text/html;charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function decodeBase64ToUint8Array(base64Str: string): Uint8Array {
  const sanitized = base64Str.replace(/\s+/g, '');
  const binary = atob(sanitized);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface PolicyDocumentResult {
  blob: Blob;
  extension: string;
  mimeType: string;
  htmlPreview?: string;
}

/**
 * Retrieves a reference/policy document from SharePoint via the GettingPolicyDocument Power Automate flow
 * and converts the returned base64/content payload into a browser Blob.
 */
export async function fetchPolicyDocumentFromFlow(documentName: string): Promise<PolicyDocumentResult> {
  const cleanName = String(documentName || '').trim();
  if (!cleanName) {
    throw new Error('No document name or identifier found on this reference.');
  }

  const res: any = await withTimeout(
    GettingPolicyDocumentService.Run({ text: cleanName }),
    45000,
    'GettingPolicyDocumentService.Run'
  );

  if (res && res.success === false) {
    const errMsg =
      res?.error?.message ||
      (typeof res?.error === 'string' ? res.error : 'Failed to fetch policy document from flow.');
    throw new Error(errMsg);
  }

  const payload = res?.data || res?.value || res || {};
  let rawContent: any = payload.filecontent ?? payload.FileContent ?? '';
  let ext = String(payload.fileextension ?? payload.FileExtension ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
  let contentTypeFromWrapper = '';

  if (typeof rawContent === 'string') {
    const trimmed = rawContent.trim();
    if (trimmed.startsWith('{') && trimmed.includes('$content')) {
      try {
        rawContent = JSON.parse(trimmed);
      } catch {
        // Keep as string if not valid JSON
      }
    }
  }

  if (rawContent && typeof rawContent === 'object') {
    contentTypeFromWrapper = String(rawContent['$content-type'] || rawContent.contentType || '').trim();
    rawContent = rawContent['$content'] ?? rawContent.content ?? '';
  }

  let contentStr = String(rawContent || '').trim();
  if (!contentStr) {
    throw new Error('Policy document flow returned empty file content.');
  }

  // Extract MIME if returned as data URI (e.g. data:application/pdf;base64,...)
  let dataUriMime = '';
  const dataUriMatch = contentStr.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    dataUriMime = dataUriMatch[1].trim();
    contentStr = dataUriMatch[2].trim();
  }

  if (!ext && cleanName.includes('.')) {
    ext = cleanName.split('.').pop()?.toLowerCase() || '';
  }

  const bytes = decodeBase64ToUint8Array(contentStr);
  if (!ext) {
    const sniffed = sniffExtensionFromBytes(bytes);
    if (sniffed) ext = sniffed;
  }

  const mimeType =
    dataUriMime ||
    (contentTypeFromWrapper && contentTypeFromWrapper !== 'application/octet-stream' ? contentTypeFromWrapper : '') ||
    MIME_BY_EXTENSION[ext] ||
    'application/pdf';

  if (!ext) {
    const matchedEntry = Object.entries(MIME_BY_EXTENSION).find(([, mime]) => mime.startsWith(mimeType));
    ext = matchedEntry ? matchedEntry[0] : 'pdf';
  }

  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });

  let htmlPreview: string | undefined;
  if (ext === 'docx' || mimeType.includes('wordprocessingml')) {
    try {
      htmlPreview = await convertDocxBlobToHtml(blob);
    } catch (docxErr) {
      console.warn('[DataverseReportingService] Failed to parse DOCX for inline preview:', docxErr);
    }
  } else if (ext === 'doc' || mimeType === 'application/msword') {
    try {
      htmlPreview = await convertDocBlobToHtml(blob);
    } catch (docErr) {
      console.warn('[DataverseReportingService] Failed to parse DOC for inline preview:', docErr);
    }
  }

  return { blob, extension: ext, mimeType, htmlPreview };
}

export interface ParsedAiGeneratedIssueFields {
  updatedIssueHeader: string;
  description: string;
  rootCause: string;
  impact: string;
  recommendation: string;
  nonComplianceReferences: string;
}

/**
 * Parses `AIIssueGeneration` flow `generateoutput` payload across both legacy (`rectified_issue`)
 * and updated (`issue` + nested `framework` / `violations` references) response schemas.
 */
export function parseAiIssueGenerationOutput(
  rawOutput: any,
  fallbackReferences: string = ''
): ParsedAiGeneratedIssueFields | null {
  if (!rawOutput) return null;
  let parsed: any = rawOutput;
  if (typeof rawOutput === 'string') {
    const trimmed = rawOutput.trim();
    if (!trimmed) return null;
    parsed = JSON.parse(trimmed);
  }
  const resp = parsed?.response || parsed;
  if (
    !resp ||
    !(resp.issue_header || resp.rectified_issue || resp.issue || resp.root_cause || resp.impact)
  ) {
    return null;
  }

  const refsVal = resp.non_compliance_references;
  const serializedRefs =
    typeof refsVal === 'string'
      ? refsVal
      : refsVal !== undefined && refsVal !== null
        ? JSON.stringify(refsVal)
        : fallbackReferences;

  return {
    updatedIssueHeader: String(resp.issue_header || ''),
    description: String(resp.rectified_issue || resp.issue || ''),
    rootCause: String(resp.root_cause || ''),
    impact: String(resp.impact || ''),
    recommendation: String(resp.recommendations || resp.recommendation || ''),
    nonComplianceReferences: serializedRefs,
  };
}



