// ==============================================================================
// Executive Summary Dataverse, AI & Workflow Service
// Johnson & Johnson Internal Audit Reporting (IAR)
// Spec: docs/EXECUTIVE_SUMMARY_REQUIREMENTS.md (Q1-Q35)
// ==============================================================================

import { Iar_executivereportsesService } from '../generated/services/Iar_executivereportsesService';
import { Iar_executivereportcommentsesService } from '../generated/services/Iar_executivereportcommentsesService';
import { Iar_aiexecutivegeneratedlogsesService } from '../generated/services/Iar_aiexecutivegeneratedlogsesService';
import { Iar_aiexecutivefieldlogsesService } from '../generated/services/Iar_aiexecutivefieldlogsesService';
import { Iar_aiexecutivefieldeditlogsesService } from '../generated/services/Iar_aiexecutivefieldeditlogsesService';
import { Iar_issuelogsesService } from '../generated/services/Iar_issuelogsesService';
import { Iar_engagementsesService } from '../generated/services/Iar_engagementsesService';
import { SystemusersService } from '../generated/services/SystemusersService';
import { AIExecutiveGenerationService } from '../generated/services/AIExecutiveGenerationService';
import { AIExecutiveReGenerationService } from '../generated/services/AIExecutiveReGenerationService';

import type {
  Iar_executivereportses,
  Iar_executivereportsesBase,
} from '../generated/models/Iar_executivereportsesModel';
import type { Iar_aiexecutivefieldlogsesiar_fieldname } from '../generated/models/Iar_aiexecutivefieldlogsesModel';
import type { Iar_aiexecutivefieldeditlogsesiar_edittype } from '../generated/models/Iar_aiexecutivefieldeditlogsesModel';
import type { Iar_executivereportcommentsesiar_field } from '../generated/models/Iar_executivereportcommentsesModel';
import type {
  Iar_issuelogsesiar_functiontype,
  Iar_issuelogsesiar_logsubtype,
  Iar_issuelogsesiar_logtype,
} from '../generated/models/Iar_issuelogsesModel';

import {
  extractCleanGuid,
  extractDataverseArray,
  fetchAllDataversePages,
  invalidateReportingFetchCache,
  isGuid,
  resolveUserGuid,
  withTimeout,
} from './dataverseReportingService';
import { NotificationService } from './notificationService';
import { NOTIFICATION_SEVERITY_CODES, NOTIFICATION_TYPE_CODES } from '../types/notification';
import { stripHtmlToText } from '../utils/richTextUtils';
import type { EngagementAssignee } from '../modules/reporting/utils/reportingWorkflowEngine';
import {
  applyAiPayloadToExecutiveRecord,
  buildSummaryPayloadFromRecord,
  parseExecutiveAiResponseJson,
  parseExecutiveIssueBundleJson,
  parseExecutiveProcessJson,
  serializeExecutiveIssueBundleJson,
  serializeExecutiveProcessJson,
} from '../modules/reporting/utils/execReportData';
import {
  analyzeEngagementExecAssignments,
  buildExecAiRequestFieldsAndSnapshots,
  decodeExecTrackStatus,
  encodeExecTrackStatus,
  getNextAssignedExecTier,
  getPrimaryAssigneeForTrackTier,
  resolveInitialExecTrackState,
} from '../modules/reporting/utils/executiveWorkflowEngine';
import { invokePushToTeammateFlow } from './pushToTeammateService';
import type {
  ExecutiveAiFieldChoiceCode,
  ExecutiveBaselineIssueSnapshot,
  ExecutiveComment,
  ExecutiveCommentFieldCode,
  ExecutiveIssueEligibilityItem,
  ExecutiveOverallStatusCode,
  ExecutivePersonaTier,
  ExecutiveSummaryRecord,
  ExecutiveTeammateStatusCode,
  ExecutiveTrack,
  ExecutiveTrackStatusCode,
  Issue,
} from '../types/dataverse.types';

export interface ExecActorUser {
  userId?: string;
  name?: string;
  email?: string;
  roleName?: string;
}

const EXEC_COMMENT_FIELD_LABELS: Record<ExecutiveCommentFieldCode, string> = {
  1: 'Assessment Period',
  2: 'Entity Sector',
  3: 'Entity Location',
  4: 'Metric',
  5: 'Objective',
  6: 'Process Area',
  7: 'Background',
  8: 'Audit Insights',
  9: 'IT Issue Critical',
  10: 'IT Issue Major',
  11: 'Fin Issue Critical',
  12: 'Fin Issue Major',
};

const EXEC_STATUS_LABELS: Record<ExecutiveOverallStatusCode, string> = {
  1: 'Not Started',
  2: 'In Progress',
  3: 'Completed',
};

const TEAMMATE_STATUS_LABELS: Record<ExecutiveTeammateStatusCode, string> = {
  1: 'Failed',
  2: 'Pushed to Teammate',
  3: 'Pending',
};

function parseBaselineJson(raw?: string | null): ExecutiveBaselineIssueSnapshot[] {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function resolveUserDirectoryMaps(): Promise<{
  nameMap: Map<string, string>;
  emailMap: Map<string, string>;
}> {
  const nameMap = new Map<string, string>();
  const emailMap = new Map<string, string>();
  try {
    const res = await fetchAllDataversePages<any>(
      (opts) => SystemusersService.getAll(opts),
      {
        maxPageSize: 5000,
        select: ['systemuserid', 'fullname', 'internalemailaddress'],
        opName: 'SystemusersService.getAll(execReport)',
      }
    );
    extractDataverseArray(res).forEach((u: any) => {
      const gid = extractCleanGuid(u.systemuserid || u.id).toLowerCase();
      if (gid) {
        nameMap.set(gid, u.fullname || u.internalemailaddress || 'Audit Team Member');
        if (u.internalemailaddress) {
          emailMap.set(gid, String(u.internalemailaddress).trim().toLowerCase());
        }
      }
    });
  } catch {
    // Non-fatal fallback to OData formatted values
  }
  return { nameMap, emailMap };
}

async function resolveUserLookupMap(): Promise<Map<string, string>> {
  const { nameMap } = await resolveUserDirectoryMaps();
  return nameMap;
}

export function mapDataverseToExecutiveRecord(
  raw: Iar_executivereportses | any,
  userMap?: Map<string, string>,
  fallbackEngagementName?: string
): ExecutiveSummaryRecord {
  const id = extractCleanGuid(raw.iar_executivereportsid || raw.id);
  const engagementId = extractCleanGuid(raw._iar_engagementid_value || raw.iar_engagementid);
  const itOwnerId = extractCleanGuid(raw._iar_itcurrentowner_value || raw.iar_itcurrentowner);
  const finOwnerId = extractCleanGuid(raw._iar_finopscurrentowner_value || raw.iar_finopscurrentowner);
  const lockedById = extractCleanGuid(raw._iar_lockedby_value || raw.iar_lockedby);
  const tmById = extractCleanGuid(raw._iar_tmprocessby_value || raw.iar_tmprocessby);

  const execCode = (Number(raw.iar_execstatus || 1) as ExecutiveOverallStatusCode) || 1;
  const itStatusCode = raw.iar_itworkflowstatus ? (Number(raw.iar_itworkflowstatus) as ExecutiveTrackStatusCode) : null;
  const finStatusCode = raw.iar_finopsworkflowstatus ? (Number(raw.iar_finopsworkflowstatus) as ExecutiveTrackStatusCode) : null;
  const tmStatusCode = (Number(raw.iar_teammatestatus || 3) as ExecutiveTeammateStatusCode) || 3;

  const lookupName = (guid: string, formattedKey?: string): string => {
    if (guid && userMap?.has(guid)) return userMap.get(guid)!;
    return (formattedKey && raw[formattedKey]) || '';
  };

  return {
    id,
    executiveReportId: String(raw.iar_executivereportid || id || ''),
    engagementId,
    engagementName:
      (fallbackEngagementName && fallbackEngagementName !== 'Executive Summary'
        ? fallbackEngagementName
        : '') ||
      '',
    assessmentPeriod: String(raw.iar_assessmentperiod || ''),
    entitySector: String(raw.iar_entitysector || ''),
    entityLocation: String(raw.iar_entitylocation || ''),
    metric: String(raw.iar_metric || ''),
    objective: String(raw.iar_objective || ''),
    processBreakdown: parseExecutiveProcessJson(raw.iar_process),
    background: String(raw.iar_background || ''),
    criticalIssuesIT: parseExecutiveIssueBundleJson(raw.iar_itissuecritical),
    majorIssuesIT: parseExecutiveIssueBundleJson(raw.iar_itissuemajor),
    criticalIssuesFinOps: parseExecutiveIssueBundleJson(raw.iar_finissuecritical),
    majorIssuesFinOps: parseExecutiveIssueBundleJson(raw.iar_finissuemajor),
    auditInsights: String(raw.iar_auditinsights || ''),
    execStatusCode: execCode,
    execStatusLabel: EXEC_STATUS_LABELS[execCode] || raw.iar_execstatusname || 'Not Started',
    itWorkflowStatusCode: itStatusCode,
    itWorkflowStatusLabel: itStatusCode ? decodeExecTrackStatus(itStatusCode, 'IT').label : 'Not Started',
    itCurrentOwnerId: itOwnerId || undefined,
    itCurrentOwnerName: lookupName(itOwnerId, '_iar_itcurrentowner_value@OData.Community.Display.V1.FormattedValue') || undefined,
    finOpsWorkflowStatusCode: finStatusCode,
    finOpsWorkflowStatusLabel: finStatusCode ? decodeExecTrackStatus(finStatusCode, 'FinOps').label : 'Not Started',
    finOpsCurrentOwnerId: finOwnerId || undefined,
    finOpsCurrentOwnerName: lookupName(finOwnerId, '_iar_finopscurrentowner_value@OData.Community.Display.V1.FormattedValue') || undefined,
    isLocked: Boolean(raw.iar_lockstatus),
    lockedByUserId: lockedById || undefined,
    lockedByName: lookupName(lockedById, '_iar_lockedby_value@OData.Community.Display.V1.FormattedValue') || undefined,
    lockedDateTime: raw.iar_lockeddatetime || null,
    issuesUpdateFlag: Boolean(raw.iar_issuesupdateflag),
    regenerationIssuesBaseline: parseBaselineJson(raw.iar_regenerationissues),
    latestAiResponse: parseExecutiveAiResponseJson(raw.iar_latestairesponse),
    teammateStatusCode: tmStatusCode,
    teammateStatusLabel: TEAMMATE_STATUS_LABELS[tmStatusCode] || raw.iar_teammatestatusname || 'Pending',
    isPushedToTeamMate: tmStatusCode === 2,
    tmProcessedById: tmById || undefined,
    tmProcessedByName: lookupName(tmById, '_iar_tmprocessby_value@OData.Community.Display.V1.FormattedValue') || undefined,
    tmProcessedOn: raw.iar_tmprocessedon || null,
    modifiedOn: raw.modifiedon,
    createdOn: raw.createdon,
  };
}

export async function fetchExecutiveReportByEngagement(
  engagementId: string,
  engagementName?: string
): Promise<ExecutiveSummaryRecord | null> {
  const cleanEngGuid = extractCleanGuid(engagementId);
  if (!isGuid(cleanEngGuid)) return null;

  const cleanProvidedName =
    engagementName && engagementName !== 'Executive Summary' ? engagementName.trim() : '';

  const [res, userMap, engLookupRes] = await Promise.all([
    fetchAllDataversePages<Iar_executivereportses>(
      (opts) => Iar_executivereportsesService.getAll(opts),
      {
        filter: `_iar_engagementid_value eq ${cleanEngGuid} and statecode eq 0`,
        maxPageSize: 50,
        opName: 'Iar_executivereportsesService.getAll(byEngagement)',
      }
    ).then(async (filtered) => {
      if (filtered.success) return filtered;
      return fetchAllDataversePages<Iar_executivereportses>(
        (opts) => Iar_executivereportsesService.getAll(opts),
        { maxPageSize: 5000, opName: 'Iar_executivereportsesService.getAll(byEngagementFallback)' }
      );
    }),
    resolveUserLookupMap(),
    cleanProvidedName
      ? Promise.resolve(null)
      : Iar_engagementsesService.get(cleanEngGuid, {
          select: ['iar_engagementname'],
        }).catch(() => null),
  ]);

  const resolvedEngName =
    cleanProvidedName ||
    String((engLookupRes as any)?.data?.iar_engagementname || (engLookupRes as any)?.iar_engagementname || '').trim() ||
    engagementName;

  const rows = extractDataverseArray(res).filter((r: any) => {
    const eGuid = extractCleanGuid(r._iar_engagementid_value || r.iar_engagementid).toLowerCase();
    return eGuid === cleanEngGuid.toLowerCase() && (r.statecode === undefined || Number(r.statecode) === 0);
  });
  if (rows.length === 0) return null;
  // Most recent active executive report for engagement (1:1 invariant)
  const sorted = [...rows].sort(
    (a: any, b: any) => new Date(b.createdon || 0).getTime() - new Date(a.createdon || 0).getTime()
  );
  return mapDataverseToExecutiveRecord(sorted[0], userMap, resolvedEngName);
}

export interface LatestExecutiveAiFieldLogsResult {
  fieldLogIdMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>>;
  remarksMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>>;
}

export async function fetchLatestExecutiveAiFieldLogs(
  executiveReportId: string
): Promise<LatestExecutiveAiFieldLogsResult> {
  const cleanExecGuid = extractCleanGuid(executiveReportId);
  if (!isGuid(cleanExecGuid)) return { fieldLogIdMap: {}, remarksMap: {} };

  try {
    const genRes = await fetchAllDataversePages<any>(
      (opts) => Iar_aiexecutivegeneratedlogsesService.getAll(opts),
      {
        filter: `_iar_executivereportid_value eq ${cleanExecGuid} and statecode eq 0`,
        maxPageSize: 50,
        opName: 'Iar_aiexecutivegeneratedlogsesService.getAll(byReport)',
      }
    );
    const genRows = extractDataverseArray(genRes).filter((g: any) => {
      const rId = extractCleanGuid(g._iar_executivereportid_value || g.iar_executivereportid).toLowerCase();
      return rId === cleanExecGuid.toLowerCase() && (g.statecode === undefined || Number(g.statecode) === 0);
    });
    if (genRows.length === 0) return { fieldLogIdMap: {}, remarksMap: {} };

    const successRows = genRows.filter((g: any) => Number(g.iar_aigeneratedstatus) === 2);
    const pool = successRows.length > 0 ? successRows : genRows;
    const latestGen = [...pool].sort(
      (a: any, b: any) => new Date(b.createdon || 0).getTime() - new Date(a.createdon || 0).getTime()
    )[0];
    const latestGenGuid = extractCleanGuid(
      latestGen?.iar_aiexecutivegeneratedlogsid || latestGen?.id
    );
    if (!isGuid(latestGenGuid)) return { fieldLogIdMap: {}, remarksMap: {} };

    const flRes = await fetchAllDataversePages<any>(
      (opts) => Iar_aiexecutivefieldlogsesService.getAll(opts),
      {
        filter: `_iar_aiexecutivegenerationid_value eq ${latestGenGuid} and statecode eq 0`,
        maxPageSize: 50,
        opName: 'Iar_aiexecutivefieldlogsesService.getAll(byGen)',
      }
    );
    const flRows = extractDataverseArray(flRes).filter((f: any) => {
      const gId = extractCleanGuid(
        f._iar_aiexecutivegenerationid_value || f.iar_aiexecutivegenerationid
      ).toLowerCase();
      return gId === latestGenGuid.toLowerCase() && (f.statecode === undefined || Number(f.statecode) === 0);
    });

    const fieldLogIdMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>> = {};
    const remarksMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>> = {};
    for (const f of flRows) {
      const fieldCode = Number(f.iar_fieldname) as ExecutiveAiFieldChoiceCode;
      const flGuid = extractCleanGuid(f.iar_aiexecutivefieldlogsid || f.id);
      if (fieldCode && isGuid(flGuid)) {
        fieldLogIdMap[fieldCode] = flGuid;
        if (f.iar_remark) {
          remarksMap[fieldCode] = String(f.iar_remark);
        }
      }
    }
    return { fieldLogIdMap, remarksMap };
  } catch (err) {
    console.warn('[ExecutiveReportService] Unable to load latest AI field logs:', err);
    return { fieldLogIdMap: {}, remarksMap: {} };
  }
}

export async function fetchAllExecutiveReportsMap(): Promise<Map<string, ExecutiveSummaryRecord>> {
  const result = new Map<string, ExecutiveSummaryRecord>();
  try {
    const res = await fetchAllDataversePages<Iar_executivereportses>(
      (opts) => Iar_executivereportsesService.getAll(opts),
      { filter: 'statecode eq 0', maxPageSize: 5000, opName: 'Iar_executivereportsesService.getAll(all)' }
    );
    const rows = extractDataverseArray(res);
    rows.forEach((raw: any) => {
      const mapped = mapDataverseToExecutiveRecord(raw);
      if (mapped.engagementId) {
        result.set(mapped.engagementId.toLowerCase(), mapped);
      }
    });
  } catch (err) {
    console.warn('[ExecutiveReportService] Failed fetching executive reports map:', err);
  }
  return result;
}

// ==============================================================================
// Unified Audit Trail Logging (iar_issuelogses, iar_modules = 822500002)
// ==============================================================================

async function getNextExecLogOrderIndices(engagementGuid: string): Promise<{
  orderByEngagement: number;
  orderByExecutiveReport: number;
}> {
  try {
    const res = await fetchAllDataversePages<any>(
      (opts) => Iar_issuelogsesService.getAll(opts),
      {
        filter: `_iar_engagementid_value eq ${engagementGuid}`,
        select: ['iar_modules', 'iar_orderbyengagement', 'iar_orderbyexecutivereport'],
        maxPageSize: 5000,
        opName: 'Iar_issuelogsesService.getAll(orderSeq)',
      }
    );
    const rows = extractDataverseArray(res);
    let maxEng = 0;
    let maxExec = 0;
    for (const r of rows) {
      const engOrd = Number(r.iar_orderbyengagement || 0);
      if (engOrd > maxEng) maxEng = engOrd;
      if (Number(r.iar_modules) === 822500002) {
        const execOrd = Number(r.iar_orderbyexecutivereport || 0);
        if (execOrd > maxExec) maxExec = execOrd;
      }
    }
    return {
      orderByEngagement: maxEng + 1,
      orderByExecutiveReport: maxExec + 1,
    };
  } catch {
    return { orderByEngagement: 1, orderByExecutiveReport: 1 };
  }
}

export async function logExecutiveAuditEvent(params: {
  engagementId: string;
  logType: Iar_issuelogsesiar_logtype;
  logSubType: Iar_issuelogsesiar_logsubtype;
  fieldReference: string;
  fromData: string;
  toData: string;
  actorUser?: ExecActorUser;
  remarks?: string;
  functionType?: Iar_issuelogsesiar_functiontype;
}): Promise<void> {
  const cleanEngGuid = extractCleanGuid(params.engagementId);
  if (!isGuid(cleanEngGuid)) return;

  const actorGuid = await resolveUserGuid(params.actorUser);
  const { orderByEngagement, orderByExecutiveReport } =
    await getNextExecLogOrderIndices(cleanEngGuid);

  const safeTruncate100k = (val: string): string => {
    const s = String(val ?? '').trim() || '(Empty)';
    return s.length > 99500 ? `${s.slice(0, 99497)}...` : s;
  };

  const payload: any = {
    iar_issuelogid: `EXECLOG-${Date.now().toString().slice(-6)}`,
    iar_modules: 822500002, // Executive Report
    iar_logtype: params.logType,
    iar_logsubtype: params.logSubType,
    iar_fieldreference: String(params.fieldReference || 'Executive Summary').slice(0, 100),
    iar_fromdata: safeTruncate100k(params.fromData),
    iar_todata: safeTruncate100k(params.toData),
    iar_loggeddatetime: new Date().toISOString(),
    iar_orderbyengagement: orderByEngagement,
    iar_orderbyexecutivereport: orderByExecutiveReport,
    'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
    statecode: 0,
    statuscode: 1,
  };
  if (params.remarks) {
    payload.iar_workflowremarks = String(params.remarks).slice(0, 4000);
  }
  if (params.functionType) {
    payload.iar_functiontype = params.functionType;
  }
  if (isGuid(actorGuid)) {
    payload['iar_LoggedBy@odata.bind'] = `/systemusers(${actorGuid})`;
  }

  try {
    await withTimeout(
      Iar_issuelogsesService.create(payload),
      15000,
      'Iar_issuelogsesService.create(execLog)'
    );
  } catch (err) {
    console.warn('[ExecutiveReportService] Failed writing audit trail log:', err);
  }
}

// ==============================================================================
// Tracked Issue Change Flagger (Called from Issue Save / Submit / Exclude / Include)
// ==============================================================================

export async function markExecutiveIssuesUpdatedIfExists(
  engagementId: string
): Promise<boolean> {
  const cleanEngGuid = extractCleanGuid(engagementId);
  if (!isGuid(cleanEngGuid)) return false;

  try {
    const res = await fetchAllDataversePages<Iar_executivereportses>(
      (opts) => Iar_executivereportsesService.getAll(opts),
      {
        filter: `_iar_engagementid_value eq ${cleanEngGuid} and statecode eq 0`,
        select: ['iar_executivereportsid', 'iar_issuesupdateflag', 'iar_teammatestatus'],
        maxPageSize: 10,
        opName: 'Iar_executivereportsesService.getAll(flagUpdate)',
      }
    );
    const rows = extractDataverseArray(res);
    if (rows.length === 0) return false;

    const target = rows[0];
    // Once Pushed to TeamMate (2 = Success), report is permanently sealed (Q21)
    if (Number(target.iar_teammatestatus) === 2) return false;
    if (target.iar_issuesupdateflag === true) return true;

    const execId = extractCleanGuid(target.iar_executivereportsid);
    if (!isGuid(execId)) return false;

    await Iar_executivereportsesService.update(execId, {
      iar_issuesupdateflag: true,
    });
    return true;
  } catch (err) {
    console.warn('[ExecutiveReportService] Unable to flag iar_issuesupdateflag:', err);
    return false;
  }
}

// ==============================================================================
// Notification Dispatcher (iar_usernotificationses — Q29 & Q34)
// ==============================================================================

export async function notifyExecUsers(params: {
  recipients: Array<{ userId?: string; email?: string; name?: string }>;
  title: string;
  message: string;
  type: number;
  severity?: number;
  sender?: ExecActorUser;
  engagementId: string;
  engagementName?: string;
  executiveReportId?: string;
  remarks?: string;
  fieldKey?: string;
}): Promise<void> {
  const senderGuid = await resolveUserGuid(params.sender);
  const seen = new Set<string>();
  const cleanEngGuid = extractCleanGuid(params.engagementId);

  const uniqueRecipients = params.recipients.filter((r) => {
    const key = (r.email || r.userId || r.name || '').toLowerCase().trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  await Promise.all(
    uniqueRecipients.map((recipient) =>
      NotificationService.createNotification({
        title: params.title,
        message: params.message,
        type: params.type as any,
        severity: (params.severity ?? NOTIFICATION_SEVERITY_CODES.INFO) as any,
        recipientEmail: recipient.email || '',
        recipientGuid: isGuid(recipient.userId) ? recipient.userId : undefined,
        senderGuid: isGuid(senderGuid) ? senderGuid : undefined,
        senderName: params.sender?.name || 'IAR System',
        engagementGuid: isGuid(cleanEngGuid) ? cleanEngGuid : undefined,
        engagementName: params.engagementName,
        workflowRemarks: params.remarks,
        fieldKey: params.fieldKey,
        navigationContext: {
          tab: 'executive',
          engagementId: cleanEngGuid || params.engagementId,
          engagementName: params.engagementName,
          fieldKey: params.fieldKey,
        },
      }).catch((e) => console.warn('[ExecutiveReportService] Notification notice:', e))
    )
  );
}

// ==============================================================================
// AI Generation & Regeneration Orchestrator (Q1-Q13, Q18, Q22, Q34)
// ==============================================================================

function extractExecFlowOutputString(response: any, mode: 'generate' | 'regenerate'): string {
  if (!response) return '';
  if (response.success === false) {
    const errMsg =
      response?.error?.message ||
      response?.error?.description ||
      (typeof response?.error === 'string' ? response.error : '') ||
      'Power Automate Executive AI flow returned an error.';
    throw new Error(errMsg);
  }
  const d = response?.data || response;
  const candidate =
    mode === 'generate'
      ? d?.generateoutput ?? d?.GenerateOutput ?? d?.output ?? d
      : d?.regenerateoutput ?? d?.ReGenerateOutput ?? d?.RegenerateOutput ?? d?.generateoutput ?? d?.output ?? d;

  return typeof candidate === 'string' ? candidate : JSON.stringify(candidate || '');
}

const EXEC_AI_SECTION_LOG_SPECS: Array<{
  fieldCode: ExecutiveAiFieldChoiceCode;
  extract: (rec: Partial<ExecutiveSummaryRecord>) => string;
}> = [
  { fieldCode: 822500005, extract: (r) => String(r.objective || '') },
  { fieldCode: 822500003, extract: (r) => serializeExecutiveProcessJson(r.processBreakdown || []) },
  { fieldCode: 822500006, extract: (r) => String(r.background || '') },
  { fieldCode: 822500007, extract: (r) => String(r.auditInsights || '') },
  { fieldCode: 822500009, extract: (r) => serializeExecutiveIssueBundleJson(r.criticalIssuesIT || []) },
  { fieldCode: 822500008, extract: (r) => serializeExecutiveIssueBundleJson(r.majorIssuesIT || []) },
  { fieldCode: 822500011, extract: (r) => serializeExecutiveIssueBundleJson(r.criticalIssuesFinOps || []) },
  { fieldCode: 822500010, extract: (r) => serializeExecutiveIssueBundleJson(r.majorIssuesFinOps || []) },
];

export interface RunExecutiveAiResult {
  record: ExecutiveSummaryRecord;
  fieldLogIdMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>>;
  aiGenerationLogId: string;
  previousRecordBeforeRegen: ExecutiveSummaryRecord | null;
}

export async function runExecutiveAiGenerationOrRegeneration(params: {
  mode: 'generate' | 'regenerate';
  engagementId: string;
  engagementName: string;
  assignees: EngagementAssignee[];
  selectedEligibleIssues: ExecutiveIssueEligibilityItem[];
  existingRecord: ExecutiveSummaryRecord | null;
  actorUser: ExecActorUser;
}): Promise<RunExecutiveAiResult> {
  const {
    mode,
    engagementId,
    engagementName,
    assignees,
    selectedEligibleIssues,
    existingRecord,
    actorUser,
  } = params;

  const cleanEngGuid = extractCleanGuid(engagementId);
  if (!isGuid(cleanEngGuid)) {
    throw new Error('Valid Engagement GUID is required for Executive Summary generation.');
  }

  const profile = analyzeEngagementExecAssignments(assignees);
  if (!profile.hasAnyAssignments) {
    throw new Error(
      'Executive summary cannot be created since there are no assignments for this engagement.'
    );
  }

  let resolvedExistingRecord = existingRecord;
  if (!resolvedExistingRecord || !isGuid(resolvedExistingRecord.id)) {
    resolvedExistingRecord =
      (await fetchExecutiveReportByEngagement(cleanEngGuid, engagementName).catch(() => null)) ||
      existingRecord;
  }

  const previousSnapshotCopy = resolvedExistingRecord ? { ...resolvedExistingRecord } : null;
  const itInit = resolveInitialExecTrackState(profile, 'IT');
  const finInit = resolveInitialExecTrackState(profile, 'FinOps');

  const itOwnerGuid = await resolveUserGuid({
    userId: itInit.owner?.id,
    email: itInit.owner?.email,
    name: itInit.owner?.name,
  });
  const finOwnerGuid = await resolveUserGuid({
    userId: finInit.owner?.id,
    email: finInit.owner?.email,
    name: finInit.owner?.name,
  });

  // 1. Ensure parent Executive Report record exists (strict 1:1 per engagement; starts at 1 Not Started until AI succeeds)
  let execReportGuid = resolvedExistingRecord?.id || '';
  if (!isGuid(execReportGuid)) {
    const createPayload: Omit<Iar_executivereportsesBase, 'iar_executivereportsid'> & Record<string, any> = {
      iar_executivereportid: `EXEC-${cleanEngGuid.slice(0, 8).toUpperCase()}`,
      'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
      iar_execstatus: 1, // Not Started until AI generation succeeds
      iar_issuesupdateflag: false,
      iar_teammatestatus: 3, // Pending TeamMate push
      iar_itworkflowstatus: itInit.statusCode as any,
      iar_finopsworkflowstatus: finInit.statusCode as any,
      statecode: 0,
      statuscode: 1,
    };
    if (isGuid(itOwnerGuid)) {
      createPayload['iar_ITCurrentOwner@odata.bind'] = `/systemusers(${itOwnerGuid})`;
    }
    if (isGuid(finOwnerGuid)) {
      createPayload['iar_FinOpsCurrentOwner@odata.bind'] = `/systemusers(${finOwnerGuid})`;
    }
    const createdRes = await withTimeout(
      Iar_executivereportsesService.create(createPayload as any),
      30000,
      'Iar_executivereportsesService.create'
    );
    if (createdRes && createdRes.success === false) {
      throw new Error((createdRes as any)?.error?.message || 'Failed creating initial Executive Report.');
    }
    execReportGuid = extractCleanGuid((createdRes as any)?.data?.iar_executivereportsid || (createdRes as any)?.data?.id);
    if (!isGuid(execReportGuid)) {
      throw new Error('Dataverse created Executive Report without returning primary GUID.');
    }
  }

  // 2. Build AI payload (strips HTML, preserves manual fields a-d)
  const { reportFields, baselineSnapshots } = buildExecAiRequestFieldsAndSnapshots(selectedEligibleIssues);
  const requestBodyObj =
    mode === 'generate'
      ? {
          auditable_entity: engagementName,
          audit_engagement_id: cleanEngGuid,
          report_fields: reportFields,
        }
      : {
          updated_report: {
            auditable_entity: engagementName,
            audit_engagement_id: cleanEngGuid,
            report_fields: reportFields,
          },
          latest_generated_summary:
            resolvedExistingRecord?.latestAiResponse ||
            buildSummaryPayloadFromRecord(resolvedExistingRecord || {}),
          user_modified_summary: buildSummaryPayloadFromRecord(resolvedExistingRecord || {}),
        };
  const requestJsonText = JSON.stringify(requestBodyObj);

  // 3. Create AI Generation Log row (1: Pending)
  const genLogRes = await withTimeout(
    Iar_aiexecutivegeneratedlogsesService.create({
      iar_aiexecutivegenerationid: `EXECAI-${Date.now().toString().slice(-6)}`,
      'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
      'iar_ExecutiveReportID@odata.bind': `/iar_executivereportses(${execReportGuid})`,
      iar_requestpayload: requestJsonText,
      iar_aigeneratedstatus: 1, // Pending
      iar_type: mode === 'generate' ? 1 : 2,
      statecode: 0,
      statuscode: 1,
    }),
    20000,
    'Iar_aiexecutivegeneratedlogsesService.create'
  );
  const aiGenLogGuid = extractCleanGuid(
    (genLogRes as any)?.data?.iar_aiexecutivegeneratedlogsid || (genLogRes as any)?.data?.id
  );

  // 4. Invoke Power Automate AIExecutiveGeneration / AIExecutiveReGeneration
  let parsedAiOutput = null;
  let rawResponseText = '';
  try {
    const flowRes = await withTimeout<any>(
      mode === 'generate'
        ? AIExecutiveGenerationService.Run({ text: requestJsonText })
        : AIExecutiveReGenerationService.Run({ text: requestJsonText }),
      120000,
      mode === 'generate' ? 'AIExecutiveGenerationService.Run' : 'AIExecutiveReGenerationService.Run'
    );
    rawResponseText = extractExecFlowOutputString(flowRes, mode);
    parsedAiOutput = parseExecutiveAiResponseJson(rawResponseText);
    if (!parsedAiOutput) {
      throw new Error('Executive AI flow returned an unrecognized JSON response format.');
    }

    if (isGuid(aiGenLogGuid)) {
      await Iar_aiexecutivegeneratedlogsesService.update(aiGenLogGuid, {
        iar_aigeneratedstatus: 2, // Success
        iar_responsepayload: rawResponseText,
      });
    }
  } catch (err) {
    if (isGuid(aiGenLogGuid)) {
      await Iar_aiexecutivegeneratedlogsesService
        .update(aiGenLogGuid, { iar_aigeneratedstatus: 3 })
        .catch(() => {});
    }
    throw err;
  }

  // 5. Merge AI response onto record preserving manual fields a-d (Q1)
  const applied = applyAiPayloadToExecutiveRecord(parsedAiOutput, resolvedExistingRecord || {});

  // 6. Create 8 granular AI Field Logs in iar_aiexecutivefieldlogses
  const fieldLogIdMap: Partial<Record<ExecutiveAiFieldChoiceCode, string>> = {};
  if (isGuid(aiGenLogGuid)) {
    await Promise.all(
      EXEC_AI_SECTION_LOG_SPECS.map(async (spec) => {
        try {
          const flRes = await Iar_aiexecutivefieldlogsesService.create({
            iar_aiexecutivefieldlogid: `EXECFL-${spec.fieldCode}-${Date.now().toString().slice(-4)}`,
            'iar_AIExecutiveGenerationID@odata.bind': `/iar_aiexecutivegeneratedlogses(${aiGenLogGuid})`,
            iar_fieldname: spec.fieldCode as Iar_aiexecutivefieldlogsesiar_fieldname,
            iar_aigeneratedtext: spec.extract(applied) || '(Empty)',
            iar_remark: '',
            statecode: 0,
            statuscode: 1,
          });
          const flGuid = extractCleanGuid((flRes as any)?.data?.iar_aiexecutivefieldlogsid || (flRes as any)?.data?.id);
          if (isGuid(flGuid)) {
            fieldLogIdMap[spec.fieldCode] = flGuid;
          }
        } catch (err) {
          console.warn(`[ExecutiveReportService] Field log notice (${spec.fieldCode}):`, err);
        }
      })
    );
  }

  // 7. Persist updated Executive Report + Option A baseline + reset dual tracks to Staff (Q18, Q22)
  const updatePayload: Record<string, any> = {
    iar_objective: applied.objective || '',
    iar_background: applied.background || '',
    iar_auditinsights: applied.auditInsights || '',
    iar_process: serializeExecutiveProcessJson(applied.processBreakdown || []),
    iar_itissuecritical: serializeExecutiveIssueBundleJson(applied.criticalIssuesIT || []),
    iar_itissuemajor: serializeExecutiveIssueBundleJson(applied.majorIssuesIT || []),
    iar_finissuecritical: serializeExecutiveIssueBundleJson(applied.criticalIssuesFinOps || []),
    iar_finissuemajor: serializeExecutiveIssueBundleJson(applied.majorIssuesFinOps || []),
    iar_latestairesponse: JSON.stringify(parsedAiOutput),
    iar_regenerationissues: JSON.stringify(baselineSnapshots),
    iar_issuesupdateflag: false,
    iar_execstatus: 2, // In Progress (reverts from Completed if regenerated per Q18)
    iar_itworkflowstatus: itInit.statusCode,
    iar_finopsworkflowstatus: finInit.statusCode,
    iar_lockstatus: false,
    iar_lockeddatetime: null as any,
  };
  if (isGuid(itOwnerGuid)) {
    updatePayload['iar_ITCurrentOwner@odata.bind'] = `/systemusers(${itOwnerGuid})`;
  }
  if (isGuid(finOwnerGuid)) {
    updatePayload['iar_FinOpsCurrentOwner@odata.bind'] = `/systemusers(${finOwnerGuid})`;
  }

  await withTimeout(
    Iar_executivereportsesService.update(execReportGuid, updatePayload),
    30000,
    'Iar_executivereportsesService.update(applyAI)'
  );

  // Sync parent Engagement status -> Executive Report Inprogress (822500002)
  await Iar_engagementsesService.update(cleanEngGuid, {
    iar_reportstatus: 822500002,
  }).catch((e) => console.warn('[ExecutiveReportService] Engagement status update notice:', e));
  invalidateReportingFetchCache();

  // 8. Audit Trail Entry (Q18 / Track Changes)
  await logExecutiveAuditEvent({
    engagementId: cleanEngGuid,
    logType: mode === 'generate' ? 1 : 2,
    logSubType: mode === 'generate' ? 9 : 15, // 9: Created, 15: Exec Summary Regenerated
    functionType: mode === 'generate' ? 1 : 2, // 1: AI Generated, 2: Scope Modified
    fieldReference: 'Executive Summary AI',
    fromData: resolvedExistingRecord?.execStatusLabel || 'Not Started',
    toData: `IT: ${decodeExecTrackStatus(itInit.statusCode, 'IT').label} | FinOps: ${decodeExecTrackStatus(finInit.statusCode, 'FinOps').label}`,
    actorUser,
    remarks:
      mode === 'generate'
        ? `Initial Executive Summary generated by ${actorUser.name || 'Auditor'}`
        : `Executive Summary regenerated by ${actorUser.name || 'Auditor'} (${selectedEligibleIssues.length} issues)`,
  });

  // 9. Broadcast notification to ALL engagement-assigned personas on BOTH Gen & Regen (Q34 + Screenshot #1)
  const assigneeRecipients = assignees.map((a) => ({
    userId: a.id,
    email: a.email,
    name: a.displayName || a.name,
  }));
  await notifyExecUsers({
    recipients: assigneeRecipients,
    title:
      mode === 'generate'
        ? 'Executive Summary Generated'
        : 'Executive Summary Regenerated',
    message:
      mode === 'generate'
        ? `${actorUser.name || 'Auditor'} generated the initial Executive Summary for "${engagementName}".`
        : `${actorUser.name || 'Auditor'} regenerated the Executive Summary for "${engagementName}" following Audit Report changes.`,
    type: NOTIFICATION_TYPE_CODES.QUEUE_TRANSITION,
    severity: NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED,
    sender: actorUser,
    engagementId: cleanEngGuid,
    engagementName,
    executiveReportId: execReportGuid,
  });

  const refreshed = await fetchExecutiveReportByEngagement(cleanEngGuid, engagementName);
  if (!refreshed) {
    throw new Error('Failed reloading Executive Summary after AI generation.');
  }

  return {
    record: refreshed,
    fieldLogIdMap,
    aiGenerationLogId: aiGenLogGuid,
    previousRecordBeforeRegen: previousSnapshotCopy,
  };
}

// ==============================================================================
// Save Fields, AI Edit Logs & Feedback (iar_executivereportses / fieldeditlogs)
// ==============================================================================

const EXEC_FIELD_DIFF_SPECS: Array<{
  key: keyof ExecutiveSummaryRecord;
  label: string;
  isAiField: boolean;
  fieldCode?: ExecutiveAiFieldChoiceCode;
  serialize: (rec: ExecutiveSummaryRecord) => string;
}> = [
  { key: 'assessmentPeriod', label: 'Assessment Period', isAiField: false, serialize: (r) => r.assessmentPeriod || '' },
  { key: 'entitySector', label: 'Entity Sector', isAiField: false, serialize: (r) => r.entitySector || '' },
  { key: 'entityLocation', label: 'Entity Location', isAiField: false, serialize: (r) => r.entityLocation || '' },
  { key: 'metric', label: 'Metric', isAiField: false, serialize: (r) => r.metric || '' },
  { key: 'objective', label: 'Objective', isAiField: true, fieldCode: 822500005, serialize: (r) => r.objective || '' },
  { key: 'processBreakdown', label: 'Process Breakdown Matrix', isAiField: true, fieldCode: 822500003, serialize: (r) => serializeExecutiveProcessJson(r.processBreakdown || []) },
  { key: 'background', label: 'Background', isAiField: true, fieldCode: 822500006, serialize: (r) => r.background || '' },
  { key: 'criticalIssuesIT', label: 'Critical Issues - IT', isAiField: true, fieldCode: 822500009, serialize: (r) => serializeExecutiveIssueBundleJson(r.criticalIssuesIT || []) },
  { key: 'majorIssuesIT', label: 'Major Issues - IT', isAiField: true, fieldCode: 822500008, serialize: (r) => serializeExecutiveIssueBundleJson(r.majorIssuesIT || []) },
  { key: 'criticalIssuesFinOps', label: 'Critical Issues - FinOps', isAiField: true, fieldCode: 822500011, serialize: (r) => serializeExecutiveIssueBundleJson(r.criticalIssuesFinOps || []) },
  { key: 'majorIssuesFinOps', label: 'Major Issues - FinOps', isAiField: true, fieldCode: 822500010, serialize: (r) => serializeExecutiveIssueBundleJson(r.majorIssuesFinOps || []) },
  { key: 'auditInsights', label: 'Audit Insights', isAiField: true, fieldCode: 822500007, serialize: (r) => r.auditInsights || '' },
];

export async function saveExecutiveReportDraft(params: {
  previousRecord: ExecutiveSummaryRecord;
  nextRecord: ExecutiveSummaryRecord;
  activeTrack?: ExecutiveTrack;
  actorUser: ExecActorUser;
  isAutoSave?: boolean;
  aiFieldLogIdMap?: Partial<Record<ExecutiveAiFieldChoiceCode, string>>;
}): Promise<ExecutiveSummaryRecord> {
  const { previousRecord, nextRecord, activeTrack, actorUser, isAutoSave, aiFieldLogIdMap } = params;

  const lengthLimits: Array<{ label: string; value: string; max: number }> = [
    { label: 'Assessment Period', value: nextRecord.assessmentPeriod || '', max: 100 },
    { label: 'Entity Sector', value: nextRecord.entitySector || '', max: 100 },
    { label: 'Entity Location', value: nextRecord.entityLocation || '', max: 100 },
    { label: 'Metric', value: nextRecord.metric || '', max: 100 },
    { label: 'Objective', value: nextRecord.objective || '', max: 4000 },
    { label: 'Background', value: nextRecord.background || '', max: 4000 },
    { label: 'Audit Insights', value: nextRecord.auditInsights || '', max: 4000 },
  ];
  for (const item of lengthLimits) {
    if (item.value.length > item.max) {
      throw new Error(
        `${item.label} exceeds the ${item.max.toLocaleString()}-character Dataverse storage limit (currently ${item.value.length.toLocaleString()} characters).`
      );
    }
  }

  const updatePayload: Record<string, any> = {
    iar_assessmentperiod: nextRecord.assessmentPeriod || '',
    iar_entitysector: nextRecord.entitySector || '',
    iar_entitylocation: nextRecord.entityLocation || '',
    iar_metric: nextRecord.metric || '',
    iar_objective: nextRecord.objective || '',
    iar_process: serializeExecutiveProcessJson(nextRecord.processBreakdown || []),
    iar_background: nextRecord.background || '',
    iar_itissuecritical: serializeExecutiveIssueBundleJson(nextRecord.criticalIssuesIT || []),
    iar_itissuemajor: serializeExecutiveIssueBundleJson(nextRecord.majorIssuesIT || []),
    iar_finissuecritical: serializeExecutiveIssueBundleJson(nextRecord.criticalIssuesFinOps || []),
    iar_finissuemajor: serializeExecutiveIssueBundleJson(nextRecord.majorIssuesFinOps || []),
    iar_auditinsights: nextRecord.auditInsights || '',
    iar_execstatus: 2,
  };

  if (activeTrack) {
    const rawCode =
      activeTrack === 'IT'
        ? previousRecord.itWorkflowStatusCode
        : previousRecord.finOpsWorkflowStatusCode;
    const decoded = decodeExecTrackStatus(rawCode, activeTrack);
    if (decoded.family !== 'Completed' && decoded.tier) {
      const inProgressCode = encodeExecTrackStatus('In Progress', decoded.tier);
      if (activeTrack === 'IT') updatePayload.iar_itworkflowstatus = inProgressCode;
      else updatePayload.iar_finopsworkflowstatus = inProgressCode;
    }
  }

  await withTimeout(
    Iar_executivereportsesService.update(nextRecord.id, updatePayload),
    30000,
    'Iar_executivereportsesService.update(saveDraft)'
  );
  invalidateReportingFetchCache();

  // Record granular field diffs in iar_issuelogses + overall Save event
  const changedFields = EXEC_FIELD_DIFF_SPECS.filter(
    (s) => s.serialize(previousRecord).trim() !== s.serialize(nextRecord).trim()
  );
  for (const spec of changedFields) {
    const prevSerialized = spec.serialize(previousRecord);
    const nextSerialized = spec.serialize(nextRecord);
    await logExecutiveAuditEvent({
      engagementId: nextRecord.engagementId,
      logType: 3, // Field Edits
      logSubType: spec.isAiField ? 7 : 8, // 7: AI Field, 8: Normal Field
      fieldReference: spec.label,
      fromData: sStripForDiff(prevSerialized),
      toData: sStripForDiff(nextSerialized),
      actorUser,
      remarks: `${isAutoSave ? 'Auto-saved' : 'Saved'} by ${actorUser.name || 'Auditor'}`,
    });
    if (spec.isAiField && spec.fieldCode && aiFieldLogIdMap?.[spec.fieldCode]) {
      await logExecutiveAiFieldEdit({
        aiExecutiveFieldLogId: aiFieldLogIdMap[spec.fieldCode],
        fieldCode: spec.fieldCode,
        editType: 2, // 2: Edited Manually
        fromText: prevSerialized,
        editedText: nextSerialized,
      });
    }
  }
  await logExecutiveAuditEvent({
    engagementId: nextRecord.engagementId,
    logType: 2,
    logSubType: 16, // 16: Save
    fieldReference: activeTrack ? `${activeTrack} Track` : 'Executive Summary',
    fromData: previousRecord.execStatusLabel,
    toData: 'In Progress',
    actorUser,
    remarks: isAutoSave ? '5-minute / screen-leave auto-save' : 'Manual Save',
  });

  return (
    (await fetchExecutiveReportByEngagement(nextRecord.engagementId, nextRecord.engagementName)) ||
    nextRecord
  );
}

function sStripForDiff(raw: string): string {
  if (!raw) return '(Empty)';
  if (raw.startsWith('[')) return raw;
  return stripHtmlToText(raw) || raw;
}

export async function logExecutiveAiFieldEdit(params: {
  aiExecutiveFieldLogId?: string;
  fieldCode: ExecutiveAiFieldChoiceCode;
  editType: Iar_aiexecutivefieldeditlogsesiar_edittype;
  fromText: string;
  editedText: string;
}): Promise<void> {
  if (!isGuid(params.aiExecutiveFieldLogId)) return;
  try {
    await Iar_aiexecutivefieldeditlogsesService.create({
      iar_aiexecutivefieldeditlogid: `EXECED-${Date.now().toString().slice(-6)}`,
      'iar_AIExecutiveFieldLogID@odata.bind': `/iar_aiexecutivefieldlogses(${params.aiExecutiveFieldLogId})`,
      iar_fieldname: params.fieldCode as any,
      iar_edittype: params.editType,
      iar_fromtext: params.fromText || '(Empty)',
      iar_editedtext: params.editedText || '(Empty)',
      statecode: 0,
      statuscode: 1,
    });
  } catch (err) {
    console.warn('[ExecutiveReportService] Notice logging iar_aiexecutivefieldeditlogs:', err);
  }
}

export async function saveExecutiveAiFieldRemark(
  aiExecutiveFieldLogId: string,
  remark: string
): Promise<boolean> {
  const cleanId = extractCleanGuid(aiExecutiveFieldLogId);
  if (!isGuid(cleanId)) return false;
  try {
    await Iar_aiexecutivefieldlogsesService.update(cleanId, {
      iar_remark: String(remark || '').slice(0, 4000),
    });
    return true;
  } catch (err) {
    console.warn('[ExecutiveReportService] Failed saving iar_remark:', err);
    return false;
  }
}

// ==============================================================================
// Whole-Report Concurrency Locking & 30-Min Auto-Unlock (Q25, Q33)
// ==============================================================================

export async function acquireExecutiveLock(params: {
  record: ExecutiveSummaryRecord;
  actorUser: ExecActorUser;
  activeTrack?: ExecutiveTrack;
}): Promise<ExecutiveSummaryRecord> {
  const { record, actorUser, activeTrack } = params;
  const userGuid = await resolveUserGuid(actorUser);
  const myGuidLow = (userGuid || actorUser.userId || '').toLowerCase().trim();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Check latest lock state in Dataverse to prevent concurrent overwrite race
  try {
    const latestRes: any = await withTimeout(
      Iar_executivereportsesService.get(record.id, {
        select: ['iar_lockstatus', '_iar_lockedby_value', 'iar_lockeddatetime'],
      }),
      10000,
      'Iar_executivereportsesService.get(lockCheck)'
    );
    const latest: any = latestRes?.data || latestRes;
    if (latest?.iar_lockstatus) {
      const holderGuid = extractCleanGuid(latest._iar_lockedby_value || latest.iar_lockedby).toLowerCase();
      const lockedAtMs = latest.iar_lockeddatetime ? new Date(latest.iar_lockeddatetime).getTime() : nowMs;
      const isExpired = !Number.isNaN(lockedAtMs) && nowMs - lockedAtMs >= 30 * 60 * 1000;
      if (!isExpired && holderGuid && (!myGuidLow || holderGuid !== myGuidLow)) {
        const holderName =
          latest['_iar_lockedby_value@OData.Community.Display.V1.FormattedValue'] ||
          record.lockedByName ||
          'another user';
        throw new Error(`Executive Summary is currently locked for editing by ${holderName}.`);
      }
    }
  } catch (checkErr: any) {
    if (String(checkErr?.message || '').includes('currently locked for editing')) {
      throw checkErr;
    }
  }

  const patch: Record<string, any> = {
    iar_lockstatus: true,
    iar_lockeddatetime: nowIso,
  };
  if (isGuid(userGuid)) {
    patch['iar_LockedBy@odata.bind'] = `/systemusers(${userGuid})`;
  }

  let nextItStatusCode = record.itWorkflowStatusCode;
  let nextItStatusLabel = record.itWorkflowStatusLabel;
  let nextFinStatusCode = record.finOpsWorkflowStatusCode;
  let nextFinStatusLabel = record.finOpsWorkflowStatusLabel;

  // Screenshot 6 Rule 4: Entering edit mode moves active track to In Progress while leaving other track unchanged
  if (activeTrack) {
    const rawTrackCode =
      activeTrack === 'IT' ? record.itWorkflowStatusCode : record.finOpsWorkflowStatusCode;
    const decodedTrack = decodeExecTrackStatus(rawTrackCode, activeTrack);
    if (
      decodedTrack.family !== 'Completed' &&
      decodedTrack.family !== 'In Progress' &&
      decodedTrack.tier
    ) {
      const inProgressCode = encodeExecTrackStatus('In Progress', decodedTrack.tier);
      const inProgressLabel = decodeExecTrackStatus(inProgressCode, activeTrack).label;
      if (activeTrack === 'IT') {
        patch.iar_itworkflowstatus = inProgressCode;
        nextItStatusCode = inProgressCode;
        nextItStatusLabel = inProgressLabel;
      } else {
        patch.iar_finopsworkflowstatus = inProgressCode;
        nextFinStatusCode = inProgressCode;
        nextFinStatusLabel = inProgressLabel;
      }
    }
  }

  await withTimeout(
    Iar_executivereportsesService.update(record.id, patch),
    15000,
    'Iar_executivereportsesService.update(acquireLock)'
  );
  invalidateReportingFetchCache();

  await logExecutiveAuditEvent({
    engagementId: record.engagementId,
    logType: 2,
    logSubType: 4, // Locking
    fieldReference: 'iar_lockstatus',
    fromData: 'Unlocked',
    toData: `Locked by ${actorUser.name || 'Auditor'}`,
    actorUser,
  });

  return {
    ...record,
    isLocked: true,
    lockedByUserId: userGuid || actorUser.userId,
    lockedByName: actorUser.name,
    lockedDateTime: nowIso,
    itWorkflowStatusCode: nextItStatusCode,
    itWorkflowStatusLabel: nextItStatusLabel,
    finOpsWorkflowStatusCode: nextFinStatusCode,
    finOpsWorkflowStatusLabel: nextFinStatusLabel,
  };
}

export async function releaseExecutiveLock(params: {
  record: ExecutiveSummaryRecord;
  actorUser: ExecActorUser;
  isAutoUnlock?: boolean;
}): Promise<ExecutiveSummaryRecord> {
  const { record, actorUser, isAutoUnlock } = params;

  await withTimeout(
    Iar_executivereportsesService.update(record.id, {
      iar_lockstatus: false,
      iar_lockeddatetime: null as any,
    }),
    15000,
    'Iar_executivereportsesService.update(releaseLock)'
  );

  await logExecutiveAuditEvent({
    engagementId: record.engagementId,
    logType: 2,
    logSubType: isAutoUnlock ? 17 : 4, // 17: Auto-Unlock, 4: Locking
    fieldReference: 'iar_lockstatus',
    fromData: `Locked by ${record.lockedByName || actorUser.name || 'Auditor'}`,
    toData: isAutoUnlock ? 'Auto-Unlocked (30-min inactivity)' : 'Unlocked',
    actorUser,
  });

  return {
    ...record,
    isLocked: false,
    lockedByUserId: undefined,
    lockedByName: undefined,
    lockedDateTime: null,
  };
}

// ==============================================================================
// Dual-Track Workflow Transitions (Submit, Pull, Call Back, Send To, Sign Off, TeamMate)
// ==============================================================================

export async function transitionExecutiveTrackWorkflow(params: {
  record: ExecutiveSummaryRecord;
  action: 'submit' | 'sign_off' | 'complete_both' | 'pull' | 'call_back' | 'send_to';
  track: ExecutiveTrack;
  assignees: EngagementAssignee[];
  actorUser: ExecActorUser;
  targetTierOverride?: ExecutivePersonaTier;
  remarks?: string;
}): Promise<ExecutiveSummaryRecord> {
  const { record, action, track, assignees, actorUser, targetTierOverride, remarks } = params;
  const profile = analyzeEngagementExecAssignments(assignees);

  const prevTrackCode =
    track === 'IT' ? record.itWorkflowStatusCode : record.finOpsWorkflowStatusCode;
  const prevDecoded = decodeExecTrackStatus(prevTrackCode, track);
  const prevOwnerId = track === 'IT' ? record.itCurrentOwnerId : record.finOpsCurrentOwnerId;
  const prevOwnerName = track === 'IT' ? record.itCurrentOwnerName : record.finOpsCurrentOwnerName;

  let nextTrackCode: ExecutiveTrackStatusCode = 16;
  let nextOwnerTier: ExecutivePersonaTier | null = null;
  let nextOtherTrackCode: ExecutiveTrackStatusCode | undefined;
  let subType: Iar_issuelogsesiar_logsubtype = 1;

  if (action === 'submit') {
    const curTier = prevDecoded.tier || 'Staff';
    const nextTier = getNextAssignedExecTier(profile, track, curTier);
    if (nextTier) {
      nextTrackCode = encodeExecTrackStatus('Pending', nextTier);
      nextOwnerTier = nextTier;
    } else {
      nextTrackCode = 16; // Completed when all remaining upper tiers unassigned (Q35)
    }
    subType = 1;
  } else if (action === 'sign_off') {
    nextTrackCode = 16;
    subType = 12; // Sign Off
  } else if (action === 'complete_both') {
    nextTrackCode = 16;
    nextOtherTrackCode = 16;
    subType = 13; // Mark Completed for Both Functions
  } else if (action === 'pull') {
    const callerTier = targetTierOverride || 'TC';
    nextTrackCode = encodeExecTrackStatus('In Progress', callerTier);
    nextOwnerTier = callerTier;
    subType = 11; // Pull Summary
  } else if (action === 'call_back') {
    const callerTier = targetTierOverride || 'Staff';
    nextTrackCode = encodeExecTrackStatus('Re-evaluation', callerTier);
    nextOwnerTier = callerTier;
    subType = 2; // Call Back
  } else if (action === 'send_to') {
    const targetTier = targetTierOverride || 'Staff';
    nextTrackCode = encodeExecTrackStatus('Re-evaluation', targetTier);
    nextOwnerTier = targetTier;
    subType = 3; // Send To
  }

  const nextOwner = nextOwnerTier
    ? getPrimaryAssigneeForTrackTier(profile, track, nextOwnerTier)
    : null;
  const nextOwnerGuid = nextOwner
    ? await resolveUserGuid({ userId: nextOwner.id, email: nextOwner.email, name: nextOwner.name })
    : '';

  const finalItCode =
    track === 'IT' ? nextTrackCode : (nextOtherTrackCode ?? record.itWorkflowStatusCode ?? 16);
  const finalFinCode =
    track === 'FinOps' ? nextTrackCode : (nextOtherTrackCode ?? record.finOpsWorkflowStatusCode ?? 16);
  const bothCompleted = Number(finalItCode) === 16 && Number(finalFinCode) === 16;

  const patch: Record<string, any> = {
    iar_execstatus: bothCompleted ? 3 : 2,
    iar_lockstatus: false, // release edit lock on handoff
    iar_lockeddatetime: null as any,
  };
  if (track === 'IT' || nextOtherTrackCode !== undefined) {
    patch.iar_itworkflowstatus = finalItCode;
    if (track === 'IT' && isGuid(nextOwnerGuid)) {
      patch['iar_ITCurrentOwner@odata.bind'] = `/systemusers(${nextOwnerGuid})`;
    }
  }
  if (track === 'FinOps' || nextOtherTrackCode !== undefined) {
    patch.iar_finopsworkflowstatus = finalFinCode;
    if (track === 'FinOps' && isGuid(nextOwnerGuid)) {
      patch['iar_FinOpsCurrentOwner@odata.bind'] = `/systemusers(${nextOwnerGuid})`;
    }
  }

  await withTimeout(
    Iar_executivereportsesService.update(record.id, patch),
    30000,
    'Iar_executivereportsesService.update(workflowTransition)'
  );

  // Sync parent Engagement report status (822500003 Completed vs 822500002 Executive Report Inprogress)
  await Iar_engagementsesService.update(record.engagementId, {
    iar_reportstatus: bothCompleted ? 822500003 : 822500002,
  }).catch((e) => console.warn('[ExecutiveReportService] Engagement reportstatus notice:', e));
  invalidateReportingFetchCache();

  const nextLabel = decodeExecTrackStatus(nextTrackCode, track).label;
  await logExecutiveAuditEvent({
    engagementId: record.engagementId,
    logType: 2,
    logSubType: subType,
    fieldReference: action === 'complete_both' ? 'IT & FinOps Tracks' : `${track} Track Workflow`,
    fromData: prevDecoded.label,
    toData: action === 'complete_both' ? 'IT & FinOps Completed' : nextLabel,
    actorUser,
    remarks,
  });

  // Notifications: Queue Arrival + Removed From Queue (Q29) + Milestone
  if (nextOwner && (action === 'submit' || action === 'call_back' || action === 'send_to')) {
    await notifyExecUsers({
      recipients: [{ userId: nextOwner.id, email: nextOwner.email, name: nextOwner.displayName || nextOwner.name }],
      title: `Executive Summary Assigned (${nextLabel})`,
      message: `${actorUser.name || 'Auditor'} routed the ${track} Executive Summary for "${record.engagementName}" to your queue (${nextLabel}).`,
      type: NOTIFICATION_TYPE_CODES.QUEUE_TRANSITION,
      severity: NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED,
      sender: actorUser,
      engagementId: record.engagementId,
      engagementName: record.engagementName,
      executiveReportId: record.id,
      remarks,
    });
  }

  const actorGuid = await resolveUserGuid(actorUser);
  if (
    prevOwnerId &&
    (action === 'pull' || action === 'call_back' || action === 'send_to') &&
    extractCleanGuid(prevOwnerId).toLowerCase() !== actorGuid.toLowerCase()
  ) {
    const cleanPrevOwnerGuid = extractCleanGuid(prevOwnerId).toLowerCase();
    const prevAssignee = assignees.find(
      (a) =>
        extractCleanGuid((a as any).systemUserId || (a as any).userId || a.id).toLowerCase() ===
        cleanPrevOwnerGuid
    );
    let resolvedPrevEmail = prevAssignee?.email || '';
    if (!resolvedPrevEmail && isGuid(cleanPrevOwnerGuid)) {
      const { emailMap } = await resolveUserDirectoryMaps();
      resolvedPrevEmail = emailMap.get(cleanPrevOwnerGuid) || '';
    }
    if (resolvedPrevEmail || isGuid(prevOwnerId)) {
      await notifyExecUsers({
        recipients: [{
          userId: prevOwnerId,
          email: resolvedPrevEmail,
          name: prevOwnerName || prevAssignee?.displayName,
        }],
        title: 'Executive Summary Moved From Your Queue',
        message: `${actorUser.name || 'Auditor'} moved the ${track} Executive Summary for "${record.engagementName}" out of your queue (${nextLabel}).`,
        type: NOTIFICATION_TYPE_CODES.QUEUE_TRANSITION,
        severity: NOTIFICATION_SEVERITY_CODES.INFO,
        sender: actorUser,
        engagementId: record.engagementId,
        engagementName: record.engagementName,
        executiveReportId: record.id,
        remarks,
      });
    }
  }

  if (action === 'sign_off' || action === 'complete_both') {
    await notifyExecUsers({
      recipients: assignees.map((a) => ({ userId: a.id, email: a.email, name: a.displayName || a.name })),
      title: bothCompleted ? 'Executive Summary Completed' : `${track} Executive Track Signed Off`,
      message: `${actorUser.name || 'Reviewer'} completed sign-off for "${record.engagementName}".`,
      type: NOTIFICATION_TYPE_CODES.REPORT_MILESTONE,
      severity: NOTIFICATION_SEVERITY_CODES.INFO,
      sender: actorUser,
      engagementId: record.engagementId,
      engagementName: record.engagementName,
      executiveReportId: record.id,
    });
  }

  return (
    (await fetchExecutiveReportByEngagement(record.engagementId, record.engagementName)) ||
    record
  );
}

export async function pushExecutiveReportToTeamMate(params: {
  record: ExecutiveSummaryRecord;
  assignees: EngagementAssignee[];
  actorUser: ExecActorUser;
  engagementCode?: string;
  issues?: Issue[];
  skipFlowForZeroIssues?: boolean;
}): Promise<ExecutiveSummaryRecord> {
  const { record, assignees, actorUser, engagementCode, issues, skipFlowForZeroIssues } = params;
  const userGuid = await resolveUserGuid(actorUser);
  const nowIso = new Date().toISOString();

  // Invoke Power Automate PushToTeammate with consolidated engagement JSON when active issues exist
  if (!skipFlowForZeroIssues) {
    try {
      await invokePushToTeammateFlow({
        engagementId: record.engagementId,
        engagementName: record.engagementName,
        engagementCode,
        issues,
      });
    } catch (flowErr: any) {
      const errMsg = flowErr?.message || 'PushToTeammate Power Automate flow failed.';
      try {
        await withTimeout(
          Iar_executivereportsesService.update(record.id, {
            iar_teammatestatus: 1, // 1: Failed — keep unsealed so VP can retry
            iar_lockstatus: false,
            iar_lockeddatetime: null as any,
          }),
          15000,
          'Iar_executivereportsesService.update(pushToTeamMateFailed)'
        );
        invalidateReportingFetchCache();
      } catch (statusErr) {
        console.warn('[ExecutiveReportService] Unable to persist iar_teammatestatus=1 (Failed):', statusErr);
      }

      await logExecutiveAuditEvent({
        engagementId: record.engagementId,
        logType: 2,
        logSubType: 14, // Push to TeamMate
        fieldReference: 'iar_teammatestatus',
        fromData: record.teammateStatusLabel || 'Pending',
        toData: 'Failed',
        actorUser,
        remarks: `Push to TeamMate failed: ${errMsg}`,
      }).catch(() => {});

      throw new Error(errMsg);
    }
  }

  const patch: Record<string, any> = {
    iar_teammatestatus: 2, // Success / Pushed to Teammate
    iar_tmprocessedon: nowIso,
    iar_lockstatus: false,
    iar_lockeddatetime: null as any,
  };
  if (isGuid(userGuid)) {
    patch['iar_TMprocessBy@odata.bind'] = `/systemusers(${userGuid})`;
  }

  await withTimeout(
    Iar_executivereportsesService.update(record.id, patch),
    20000,
    'Iar_executivereportsesService.update(pushToTeamMate)'
  );
  invalidateReportingFetchCache();

  await logExecutiveAuditEvent({
    engagementId: record.engagementId,
    logType: 2,
    logSubType: 14, // Push to TeamMate
    fieldReference: 'iar_teammatestatus',
    fromData: record.teammateStatusLabel || 'Pending',
    toData: 'Pushed to Teammate',
    actorUser,
    remarks: skipFlowForZeroIssues
      ? `Zero-issue engagement finalized and sealed as Pushed to TeamMate by ${actorUser.name || 'VP'}`
      : `Sealed and pushed to TeamMate by ${actorUser.name || 'VP'}`,
  });

  await notifyExecUsers({
    recipients: assignees.map((a) => ({ userId: a.id, email: a.email, name: a.displayName || a.name })),
    title: 'Executive Summary Pushed to TeamMate',
    message: `${actorUser.name || 'VP'} finalized and sealed "${record.engagementName}" as Pushed to Teammate.`,
    type: NOTIFICATION_TYPE_CODES.REPORT_MILESTONE,
    severity: NOTIFICATION_SEVERITY_CODES.INFO,
    sender: actorUser,
    engagementId: record.engagementId,
    engagementName: record.engagementName,
    executiveReportId: record.id,
  });

  return (
    (await fetchExecutiveReportByEngagement(record.engagementId, record.engagementName)) ||
    { ...record, teammateStatusCode: 2, teammateStatusLabel: 'Pushed to Teammate', isPushedToTeamMate: true }
  );
}

// ==============================================================================
// Comments CRUD (iar_executivereportcommentses — Q25, Q32)
// ==============================================================================

export async function fetchExecutiveComments(
  executiveReportId: string
): Promise<ExecutiveComment[]> {
  const cleanExecGuid = extractCleanGuid(executiveReportId);
  if (!isGuid(cleanExecGuid)) return [];

  const [res, userMap] = await Promise.all([
    fetchAllDataversePages<any>(
      (opts) => Iar_executivereportcommentsesService.getAll(opts),
      {
        filter: `_iar_executivereportid_value eq ${cleanExecGuid} and statecode eq 0`,
        maxPageSize: 5000,
        opName: 'Iar_executivereportcommentsesService.getAll',
      }
    ).then(async (filtered) => {
      if (filtered.success) return filtered;
      return fetchAllDataversePages<any>(
        (opts) => Iar_executivereportcommentsesService.getAll(opts),
        { maxPageSize: 5000, opName: 'Iar_executivereportcommentsesService.getAllFallback' }
      );
    }),
    resolveUserLookupMap(),
  ]);

  const rows = extractDataverseArray(res).filter((c: any) => {
    const execId = extractCleanGuid(c._iar_executivereportid_value || c.iar_executivereportid).toLowerCase();
    return execId === cleanExecGuid.toLowerCase() && (c.statecode === undefined || Number(c.statecode) === 0);
  });
  return rows
    .map((c: any) => {
      const fieldCode = (Number(c.iar_field || 5) as ExecutiveCommentFieldCode) || 5;
      const authorId = extractCleanGuid(c._iar_commentedby_value || c.iar_commentedby);
      const taggedId = extractCleanGuid(c._iar_taggedto_value || c.iar_taggedto) || null;
      const completedId = extractCleanGuid(c._iar_completedby_value || c.iar_completedby) || null;
      return {
        commentId: extractCleanGuid(c.iar_executivereportcommentsid || c.id),
        executiveCommentId: String(c.iar_executivecommentid || ''),
        executiveReportId: cleanExecGuid,
        engagementId: extractCleanGuid(c._iar_engagementid_value || c.iar_engagementid),
        fieldCode,
        fieldLabel: EXEC_COMMENT_FIELD_LABELS[fieldCode] || c.iar_fieldname || 'Field',
        content: String(c.iar_comment || ''),
        authorId,
        authorName: userMap.get(authorId) || c.iar_commentedbyname || 'Auditor',
        taggedUserId: taggedId,
        taggedUserName: taggedId ? userMap.get(taggedId) || c.iar_taggedtoname || null : null,
        isResolved: Number(c.iar_commentcompletionstatus) === 2,
        resolvedById: completedId,
        resolvedByName: completedId ? userMap.get(completedId) || c.iar_completedbyname || null : null,
        resolvedAt: c.iar_completeddatetime || null,
        createdAt: c.iar_commenteddatetime || c.createdon || new Date().toISOString(),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createExecutiveComment(params: {
  executiveReportId: string;
  engagementId: string;
  engagementName?: string;
  fieldCode: ExecutiveCommentFieldCode;
  content: string;
  actorUser: ExecActorUser;
  taggedUser?: { userId?: string; email?: string; name?: string } | null;
  activeQueueOwners?: Array<{ userId?: string; email?: string; name?: string }>;
}): Promise<ExecutiveComment> {
  const cleanExecGuid = extractCleanGuid(params.executiveReportId);
  const cleanEngGuid = extractCleanGuid(params.engagementId);
  if (!isGuid(cleanExecGuid) || !isGuid(cleanEngGuid)) {
    throw new Error('Valid Engagement and Executive Report GUIDs are required to add a comment.');
  }
  const actorGuid = await resolveUserGuid(params.actorUser);
  if (!isGuid(actorGuid)) {
    throw new Error('Unable to resolve current user identity in Dataverse for comment attribution.');
  }
  const taggedGuid = params.taggedUser ? await resolveUserGuid(params.taggedUser) : '';
  const nowIso = new Date().toISOString();

  const payload: Record<string, any> = {
    iar_executivecommentid: `EXECCMT-${Date.now().toString().slice(-6)}`,
    'iar_EngagementID@odata.bind': `/iar_engagementses(${cleanEngGuid})`,
    'iar_ExecutiveReportID@odata.bind': `/iar_executivereportses(${cleanExecGuid})`,
    iar_field: params.fieldCode as Iar_executivereportcommentsesiar_field,
    iar_comment: String(params.content || '').slice(0, 4000),
    iar_commentcompletionstatus: 1, // Pending
    iar_commenteddatetime: nowIso,
    statecode: 0,
    statuscode: 1,
  };
  if (isGuid(actorGuid)) {
    payload['iar_CommentedBy@odata.bind'] = `/systemusers(${actorGuid})`;
  }
  if (isGuid(taggedGuid)) {
    payload['iar_TaggedTo@odata.bind'] = `/systemusers(${taggedGuid})`;
  }

  const res = await withTimeout(
    Iar_executivereportcommentsesService.create(payload as any),
    20000,
    'Iar_executivereportcommentsesService.create'
  );
  const createdId = extractCleanGuid((res as any)?.data?.iar_executivereportcommentsid || (res as any)?.data?.id);
  const fieldLabel = EXEC_COMMENT_FIELD_LABELS[params.fieldCode] || 'Executive Summary';

  // Notifications: (a) @mention user AND (b) notify active queue owners (Q29 + Notifications Screenshot #3)
  if (isGuid(taggedGuid) && params.taggedUser) {
    await notifyExecUsers({
      recipients: [params.taggedUser],
      title: `Tagged in Executive Summary (${fieldLabel})`,
      message: `${params.actorUser.name || 'Auditor'} mentioned you on "${fieldLabel}" in "${params.engagementName || 'Executive Summary'}".`,
      type: NOTIFICATION_TYPE_CODES.COMMENT_MENTION,
      severity: NOTIFICATION_SEVERITY_CODES.ACTION_REQUIRED,
      sender: params.actorUser,
      engagementId: cleanEngGuid,
      engagementName: params.engagementName,
      executiveReportId: cleanExecGuid,
      fieldKey: fieldLabel,
    });
  }
  if (params.activeQueueOwners && params.activeQueueOwners.length > 0) {
    const others = params.activeQueueOwners.filter((o) => {
      const oGuid = extractCleanGuid(o.userId).toLowerCase();
      return oGuid !== actorGuid.toLowerCase() && (!isGuid(taggedGuid) || oGuid !== taggedGuid.toLowerCase());
    });
    if (others.length > 0) {
      await notifyExecUsers({
        recipients: others,
        title: `New Comment on Executive Summary (${fieldLabel})`,
        message: `${params.actorUser.name || 'Auditor'} commented on "${fieldLabel}" while in your active queue.`,
        type: NOTIFICATION_TYPE_CODES.COMMENT_MENTION,
        severity: NOTIFICATION_SEVERITY_CODES.INFO,
        sender: params.actorUser,
        engagementId: cleanEngGuid,
        engagementName: params.engagementName,
        executiveReportId: cleanExecGuid,
        fieldKey: fieldLabel,
      });
    }
  }

  return {
    commentId: createdId || `CMT-${Date.now()}`,
    executiveCommentId: payload.iar_executivecommentid,
    executiveReportId: cleanExecGuid,
    engagementId: cleanEngGuid,
    fieldCode: params.fieldCode,
    fieldLabel,
    content: params.content,
    authorId: actorGuid,
    authorName: params.actorUser.name || 'Auditor',
    taggedUserId: isGuid(taggedGuid) ? taggedGuid : null,
    taggedUserName: params.taggedUser?.name || null,
    isResolved: false,
    resolvedById: null,
    resolvedByName: null,
    resolvedAt: null,
    createdAt: nowIso,
  };
}

export async function resolveExecutiveComment(
  commentId: string,
  actorUser: ExecActorUser
): Promise<boolean> {
  const cleanId = extractCleanGuid(commentId);
  if (!isGuid(cleanId)) return false;

  const actorGuid = await resolveUserGuid(actorUser);
  const nowIso = new Date().toISOString();
  const patch: Record<string, any> = {
    iar_commentcompletionstatus: 2, // Done
    iar_completeddatetime: nowIso,
  };
  if (isGuid(actorGuid)) {
    patch['iar_CompletedBy@odata.bind'] = `/systemusers(${actorGuid})`;
  }

  await withTimeout(
    Iar_executivereportcommentsesService.update(cleanId, patch),
    20000,
    'Iar_executivereportcommentsesService.update(resolve)'
  );
  return true;
}
