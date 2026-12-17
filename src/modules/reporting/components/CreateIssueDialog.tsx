import React, { useState, useMemo, useEffect, useRef } from 'react';
import { GuidelinesDrawer } from './GuidelinesDrawer';
import {
  derivePendingStatusForRole,
  getRoleDetails,
  getUserRoleOnEngagement,
} from '../utils/reportingWorkflowEngine';
import {
  validateAiIssueBaseInputs,
  validateIssueWorkflowGate,
} from '../utils/workflowValidation';
import {
  insertIssueIntoCriticalityBucket,
  isIssueExcluded,
  sortAndSequenceIssues,
} from '../utils/issueOrdering';
import type { CriticalityLevel, Issue } from '../../../types/dataverse.types';
import {
  SharedConfirmDialog,
  SharedToast,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from '../../../components/shared';

// Dataverse SDK Services & AI Flows
import { AIIssueGenerationService } from '../../../generated/services/AIIssueGenerationService';
import { Iar_aiissuegeneratedlogsesService } from '../../../generated/services/Iar_aiissuegeneratedlogsesService';
import { Iar_aigeneratedfieldlogsesService } from '../../../generated/services/Iar_aigeneratedfieldlogsesService';
import { Iar_aigeneratedfieldeditlogsesService } from '../../../generated/services/Iar_aigeneratedfieldeditlogsesService';
import { useTaxonomies } from '../../../services/taxonomyService';
import {
  fetchProceduresForEngagement,
  fetchAiFormattingContexts,
  reformatFieldTextWithAi,
  evaluateIssueWithAi,
  parseAiIssueGenerationOutput,
  DEFAULT_AI_FORMATTING_OPTIONS,
} from '../../../services/dataverseReportingService';
import type { QualityGuidelinesPayload } from '../data/mockGuidelinesData';
import { useSplitContactSearches } from '../hooks/useSystemUserSearch';
import { stripHtmlToText } from '../../../utils/richTextUtils';
import {
  AI_GENERATION_FAILED_MESSAGE,
  runWithAiTimeout,
} from '../utils/aiGenerationTimeout';

// Subcomponents
import {
  CreateIssueCompactDialog,
  type TestProcedureOption,
} from './CreateIssueCompactDialog';
import { CreateIssueStudioView } from './CreateIssueStudioView';
import { formatAiRegenValidationHint } from './AiRegenerationBanner';
import {
  AiVersionCompareModal,
  type AiFields,
} from './AiVersionCompareModal';
import {
  WorkpaperRespondOnBehalfDialog,
  type BizOnBehalfDraft,
  type BizOnBehalfErrors,
} from './workpaper/WorkpaperRespondOnBehalfDialog';
import type { IssueAdditionalFieldsState } from './IssueAdditionalFieldsSection';

interface CreateIssueDialogProps {
  open: boolean;
  onClose: () => void;
  engagementId: string;
  engagementName?: string;
  job?: any;
  defaultFunction?: 'IT' | 'FinOps';
  userRole?: string;
  currentUser?: { name?: string; email?: string; userId?: string };
  onSave: (newIssue: Partial<Issue>, statusAction?: 'draft' | 'submit') => Promise<boolean | void> | void;
}

export const CreateIssueDialog: React.FC<CreateIssueDialogProps> = ({
  open,
  onClose,
  engagementId,
  engagementName,
  job,
  defaultFunction = 'IT',
  userRole = 'Staff Auditor',
  currentUser,
  onSave,
}) => {
  // Resolve engagement display name
  const resolvedEngagementName = useMemo(() => {
    if (engagementName) return engagementName;
    if (job?.engagementName) return job.engagementName;
    if (job?.title) return job.title;
    if (job?.name) return job.name;
    if (job?.engagement) return job.engagement;
    return engagementId;
  }, [engagementName, job, engagementId]);

  // Live Dataverse active test procedures scoped to this engagement (full pagination)
  const [liveEngProcedures, setLiveEngProcedures] = useState<any[] | null>(null);
  const [isProceduresLoading, setIsProceduresLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!open || !engagementId) {
      setLiveEngProcedures(null);
      setIsProceduresLoading(false);
      return;
    }

    let isSubscribed = true;
    setIsProceduresLoading(true);

    fetchProceduresForEngagement(
      engagementId,
      job?.jobId,
      job?.engagementName || job?.fileName || engagementName
    )
      .then((procs) => {
        if (!isSubscribed) return;
        if (procs !== null) {
          setLiveEngProcedures(procs);
        }
      })
      .catch((err) => {
        console.warn('[CreateIssueDialog] Failed loading live procedures for engagement:', err);
      })
      .finally(() => {
        if (isSubscribed) setIsProceduresLoading(false);
      });

    return () => {
      isSubscribed = false;
    };
  }, [open, engagementId, job?.jobId, job?.engagementName, job?.fileName, engagementName]);

  // Dynamic Test Procedures loaded from Dataverse for the active engagement (no hardcoded fallback)
  const testProcedureOptions: TestProcedureOption[] = useMemo(() => {
    const sourceList =
      liveEngProcedures !== null
        ? liveEngProcedures
        : Array.isArray(job?.testProcedures)
          ? job.testProcedures
          : [];

    if (!Array.isArray(sourceList) || sourceList.length === 0) return [];

    return sourceList.map((tp: any) => {
      const procId = String(tp.id || tp.iar_proceduresid || '').trim();
      const code = String(tp.iar_procedurecode || tp.code || tp.iar_name || '').trim();
      const name = String(tp.iar_procedurename || tp.name || tp.title || '').trim();
      let label = '';
      if (code && name) {
        label =
          name.toLowerCase() === code.toLowerCase() ||
          name.toLowerCase().startsWith(code.toLowerCase())
            ? name
            : `${code}: ${name}`;
      } else {
        label = name || code || tp.fullName || procId || 'Audit Procedure';
      }
      return {
        value: procId || code || label,
        label,
        function: tp.function || '',
        id: procId,
        code: code || name,
        name: name || code,
      };
    });
  }, [liveEngProcedures, job]);

  // Resolve default Function (IT vs FinOps) strictly from user's assigned role on this engagement
  const resolvedDefaultFunction: 'IT' | 'FinOps' = useMemo(() => {
    const engRole = job
      ? getUserRoleOnEngagement(job, currentUser?.email, currentUser?.userId, currentUser?.name) || userRole
      : userRole;
    const roleDomain = getRoleDetails(engRole).domain;
    if (roleDomain === 'FinOps') return 'FinOps';
    if (roleDomain === 'IT') return 'IT';
    return defaultFunction;
  }, [job, currentUser, userRole, defaultFunction]);

  // ---------------------------------------------------------------------------
  // Stage 1 Mandatory Fields State
  // ---------------------------------------------------------------------------
  const [testProcedure, setTestProcedure] = useState<string>('');
  const [originalIssue, setOriginalIssue] = useState<string>('');
  const [selectedFunction, setSelectedFunction] = useState<'IT' | 'FinOps'>(resolvedDefaultFunction);

  // ---------------------------------------------------------------------------
  // Stage 2 Extended & Additional Fields State
  // ---------------------------------------------------------------------------
  const [isAdditionalOpen, setIsAdditionalOpen] = useState(false);

  // Dynamic Taxonomies Hook
  const { getOptions: getTaxonomyOpts } = useTaxonomies();

  // Governance & Contacts
  const [primaryBusinessOwner, setPrimaryBusinessOwner] = useState<string>('');
  const [secondaryBusinessOwners, setSecondaryBusinessOwners] = useState<string[]>([]);
  const [complianceObserver, setComplianceObserver] = useState<string>('');
  const [findingOwners, setFindingOwners] = useState<string[]>([]);
  const [reasonToAddManagementResponse, setReasonToAddManagementResponse] = useState<string>('');
  const [accountableFunction, setAccountableFunction] = useState<string>('');

  const accountableSelectedIds = useMemo(
    () => (primaryBusinessOwner ? [primaryBusinessOwner] : []),
    [primaryBusinessOwner]
  );
  const observerSelectedIds = useMemo(
    () => (complianceObserver ? [complianceObserver] : []),
    [complianceObserver]
  );

  const { accountableSearch, supportingSearch, observerSearch, findingOwnerSearch } = useSplitContactSearches({
    enabled: open,
    accountableSelectedIds,
    supportingSelectedIds: secondaryBusinessOwners,
    observerSelectedIds,
    findingOwnerSelectedIds: findingOwners,
  });

  const systemUsers = accountableSearch.systemUsers;
  const isUsersLoading = accountableSearch.isUsersLoading;
  const isLoadingMoreUsers = accountableSearch.isLoadingMoreUsers;
  const hasMoreUsers = accountableSearch.hasMoreUsers;
  const handleSearchUsers = accountableSearch.handleSearchUsers;
  const handleLoadMoreUsers = accountableSearch.handleLoadMoreUsers;

  // Classifications & Taxonomies
  const [criticality, setCriticality] = useState<CriticalityLevel>('' as CriticalityLevel);
  const [processArea, setProcessArea] = useState<string>('');
  const [issueType, setIssueType] = useState<string>('');
  const [issueCauseType, setRootCauseType] = useState<string>('');
  const [issueSource, setIssueSource] = useState<string>('');
  const [keyTheme, setKeyTheme] = useState<string>('');
  const [repeatFinding, setRepeatFinding] = useState<string>('');
  const [soxReportable, setSoxReportable] = useState<string>('');

  // Enterprise Scope
  const [impactedRegion, setImpactedRegion] = useState<string>('');
  const [impactedSector, setImpactedSector] = useState<string>('');
  const [impactedMrc, setImpactedMrc] = useState<string>('');
  const [itAssetAccountableSector, setItAssetAccountableSector] = useState<string>('');
  const [quarterImpacted, setQuarterImpacted] = useState<string>('');

  // Teammate fields
  const [details, setDetails] = useState<string>('');
  const [summaryFinding, setSummaryFinding] = useState<string>('');
  const [exceptionRemedComments, setExceptionRemedComments] = useState<string>('');
  const [properties, setProperties] = useState<string>('');
  const [reportReference, setReportReference] = useState<number | string>(1);
  const [recommendationTitle, setRecommendationTitle] = useState<string>('');
  const [recommendationDetails, setRecommendationDetails] = useState<string>('');
  const [managementResponse, setManagementResponse] = useState<string>('');
  const [bizAttachment, setBizAttachment] = useState<string>('');
  const [bizAttachmentFile, setBizAttachmentFile] = useState<File | null>(null);
  const [isBizOnBehalfOpen, setIsBizOnBehalfOpen] = useState<boolean>(false);
  const [bizOnBehalfDraft, setBizOnBehalfDraft] = useState<BizOnBehalfDraft>({
    reason: '',
    response: '',
    attachment: '',
    attachmentFile: null,
  });
  const [bizOnBehalfErrors, setBizOnBehalfErrors] = useState<BizOnBehalfErrors>({});

  const resolvedCreatorRole = useMemo(() => {
    return (
      (job ? getUserRoleOnEngagement(job, currentUser?.email, currentUser?.userId, currentUser?.name) : null) ||
      userRole
    );
  }, [job, currentUser?.email, currentUser?.userId, currentUser?.name, userRole]);

  const creatorRoleDetails = useMemo(
    () => getRoleDetails(resolvedCreatorRole),
    [resolvedCreatorRole]
  );
  const creatorBaseRole = creatorRoleDetails.baseRole;
  const isCrossFunctionCreate =
    (creatorRoleDetails.domain === 'IT' && selectedFunction === 'FinOps') ||
    (creatorRoleDetails.domain === 'FinOps' && selectedFunction === 'IT');

  const bizOnBehalfBlockedReason = useMemo(() => {
    if (isCrossFunctionCreate) {
      return `Cross-function restriction: On-behalf Management Response can only be added by ${selectedFunction} reviewers.`;
    }
    if (creatorBaseRole === 'director' || creatorBaseRole === 'vp') {
      return 'On-behalf Management Response cannot be added by Director or VP during creation (must originate from Business or Staff/TC/Manager before report submission).';
    }
    if (creatorBaseRole === 'unknown' || creatorBaseRole === 'primary-business-contact') {
      return 'Only assigned audit team reviewers (Staff, TC, Manager) for this function can add an on-behalf Management Response.';
    }
    return undefined;
  }, [isCrossFunctionCreate, selectedFunction, creatorBaseRole]);

  const canAddBizOnBehalf =
    !isCrossFunctionCreate &&
    (creatorBaseRole === 'auditor' ||
      creatorBaseRole === 'team-coordinator' ||
      creatorBaseRole === 'manager');

  const handleOpenBizOnBehalf = () => {
    if (!canAddBizOnBehalf) return;
    setBizOnBehalfDraft({
      reason: reasonToAddManagementResponse,
      response: managementResponse,
      attachment: bizAttachment,
      attachmentFile: bizAttachmentFile,
    });
    setBizOnBehalfErrors({});
    setIsBizOnBehalfOpen(true);
  };

  const handleSaveBizOnBehalf = (): boolean => {
    const errs: BizOnBehalfErrors = {};
    if (!bizOnBehalfDraft.reason.trim()) {
      errs.reason = 'Please provide the reason for adding this response on behalf of the Business Manager.';
    }
    if (!bizOnBehalfDraft.response.trim()) {
      errs.response = 'Please enter the Business Management Response.';
    }
    if (Object.keys(errs).length > 0) {
      setBizOnBehalfErrors(errs);
      return false;
    }
    setReasonToAddManagementResponse(bizOnBehalfDraft.reason.trim());
    setManagementResponse(bizOnBehalfDraft.response.trim());
    setBizAttachment(bizOnBehalfDraft.attachment.trim());
    setBizAttachmentFile(bizOnBehalfDraft.attachmentFile || null);
    setBizOnBehalfErrors({});
    return true;
  };

  const handleClearBizOnBehalf = () => {
    setReasonToAddManagementResponse('');
    setManagementResponse('');
    setBizAttachment('');
    setBizAttachmentFile(null);
  };
  const [workflow, setWorkflow] = useState<string>('');
  const [initialAgreedRemediationDate, setInitialAgreedRemediationDate] = useState<string>('');
  const [revisedRemediationDate, setRevisedRemediationDate] = useState<string>('');
  const [assignments, setAssignments] = useState<string>('');

  // Auto-calculate Report Reference positioned at the end of the matching criticality bucket
  const nextReportRefNumber = useMemo(() => {
    const existingList = Array.isArray(job?.issuesList) ? job.issuesList : [];
    const activeList = sortAndSequenceIssues(existingList).filter((iss) => !isIssueExcluded(iss));
    return insertIssueIntoCriticalityBucket(activeList, { criticality }).insertedRefNumber;
  }, [job, criticality]);

  useEffect(() => {
    if (open) {
      setReportReference(nextReportRefNumber);
    }
  }, [open, nextReportRefNumber]);

  // Dynamic Taxonomy Dropdown Options from Dataverse
  const rootCauseTypeOptions = useMemo(() => {
    const opts = getTaxonomyOpts('ISSUE_CAUSE_TYPE');
    if (issueCauseType && !opts.some((o) => o.value === issueCauseType)) {
      return [{ value: issueCauseType, label: issueCauseType }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, issueCauseType]);

  const criticalityOptions = useMemo(() => {
    const opts = getTaxonomyOpts('CRITICALITY');
    if (criticality && !opts.some((o) => o.value === criticality)) {
      return [{ value: criticality, label: criticality }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, criticality]);

  const keyThemeOptions = useMemo(() => {
    const opts = getTaxonomyOpts('KEY_THEME');
    if (keyTheme && !opts.some((o) => o.value === keyTheme)) {
      return [{ value: keyTheme, label: keyTheme }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, keyTheme]);

  const processAreaOptions = useMemo(() => {
    const opts = getTaxonomyOpts('PROCESS_AREA');
    if (processArea && !opts.some((o) => o.value === processArea)) {
      return [{ value: processArea, label: processArea }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, processArea]);

  const repeatFindingOptions = useMemo(() => {
    const opts = getTaxonomyOpts('REPEAT_FINDING');
    if (repeatFinding && !opts.some((o) => o.value === repeatFinding)) {
      return [{ value: repeatFinding, label: repeatFinding }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, repeatFinding]);

  const soxReportableOptions = useMemo(() => {
    const opts = getTaxonomyOpts('SR');
    if (soxReportable && !opts.some((o) => o.value === soxReportable)) {
      return [{ value: soxReportable, label: soxReportable }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, soxReportable]);

  const itAssetAccountableSectorOptions = useMemo(() => {
    const opts = getTaxonomyOpts('IT_ASSET_ACCOUNTABLE_SECTOR');
    if (itAssetAccountableSector && !opts.some((o) => o.value === itAssetAccountableSector)) {
      return [{ value: itAssetAccountableSector, label: itAssetAccountableSector }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, itAssetAccountableSector]);

  const accountableFunctionOptions = useMemo(() => {
    const opts = getTaxonomyOpts('ACCOUNTABLE_FUNCTION');
    if (accountableFunction && !opts.some((o) => o.value === accountableFunction)) {
      return [{ value: accountableFunction, label: accountableFunction }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, accountableFunction]);

  const impactedRegionOptions = useMemo(() => {
    const opts = getTaxonomyOpts('IMPACTED_REGION');
    if (impactedRegion && !opts.some((o) => o.value === impactedRegion)) {
      return [{ value: impactedRegion, label: impactedRegion }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, impactedRegion]);

  const impactedSectorOptions = useMemo(() => {
    const opts = getTaxonomyOpts('IMPACTED_SECTOR');
    if (impactedSector && !opts.some((o) => o.value === impactedSector)) {
      return [{ value: impactedSector, label: impactedSector }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, impactedSector]);

  const impactedMrcOptions = useMemo(() => {
    const opts = getTaxonomyOpts('IMPACTED_MRC');
    if (impactedMrc && !opts.some((o) => o.value === impactedMrc)) {
      return [{ value: impactedMrc, label: impactedMrc }, ...opts];
    }
    return opts;
  }, [getTaxonomyOpts, impactedMrc]);

  // ---------------------------------------------------------------------------
  // AI Generation & Studio Mode State
  // ---------------------------------------------------------------------------
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiGenerationError, setAiGenerationError] = useState<string | null>(null);
  const aiRequestSeqRef = useRef<number>(0);
  const failedAiLogIdsRef = useRef<Set<string>>(new Set());
  const [savePhase, setSavePhase] = useState<'idle' | 'saving' | 'saved' | 'submitting' | 'submitted'>('idle');
  const [activeSubmitIntent, setActiveSubmitIntent] = useState<'managerCompleted' | 'submitToBusiness' | null>(null);
  const saveDoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      aiRequestSeqRef.current += 1;
      if (saveDoneTimerRef.current) {
        clearTimeout(saveDoneTimerRef.current);
      }
    };
  }, []);
  const [isAiGenerated, setIsAiGenerated] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [currentVersionNumber, setCurrentVersionNumber] = useState(1);
  const [aiSessionLogId, setAiSessionLogId] = useState<string>('');
  const aiSessionLogIdsRef = useRef<string[]>([]);
  const aiFieldLogIdsRef = useRef<Partial<Record<keyof AiFields, string>>>({});
  const candidateFieldLogIdsRef = useRef<Partial<Record<keyof AiFields, string>>>({});
  const previousFieldLogIdsRef = useRef<Partial<Record<keyof AiFields, string>>>({});
  const baselineAiDataRef = useRef<AiFields | null>(null);
  const candidateBaselineRef = useRef<AiFields | null>(null);
  const fieldEditTypeRef = useRef<Partial<Record<keyof AiFields, 1 | 2 | 3 | 4>>>({});
  const hasSavedIssueRef = useRef<boolean>(false);
  const [aiFormattingOptions, setAiFormattingOptions] = useState<AiFormattingMenuOption[]>(
    DEFAULT_AI_FORMATTING_OPTIONS
  );

  useEffect(() => {
    if (!open) return;
    fetchAiFormattingContexts()
      .then((opts) => {
        if (opts && opts.length > 0) setAiFormattingOptions(opts);
      })
      .catch(() => {
        // Default options remain active
      });
  }, [open]);

  const AI_FIELD_ENUM: Array<{ key: keyof AiFields; num: 1 | 2 | 3 | 4 | 5 | 6 }> = [
    { key: 'updatedIssueHeader', num: 1 },
    { key: 'description', num: 2 },
    { key: 'rootCause', num: 3 },
    { key: 'impact', num: 4 },
    { key: 'recommendation', num: 5 },
    { key: 'nonComplianceReferences', num: 6 },
  ];

  const buildAdditionalInfoPayload = (includeRemarks?: boolean): string =>
    JSON.stringify({
      criticality,
      processArea,
      issueCauseType,
      soxReportable,
      repeatFinding,
      accountableFunction,
      issueType,
      issueSource,
      keyTheme,
      impactedRegion,
      impactedSector,
      impactedMrc,
      itAssetAccountableSector,
      quarterImpacted,
      primaryBusinessOwner,
      secondaryBusinessOwners,
      initialAgreedRemediationDate,
      revisedRemediationDate,
      ...(includeRemarks ? { remarks: fieldRemarks } : {}),
      created_by: currentUser?.email || currentUser?.name || userRole || '',
      created_on: new Date().toISOString(),
    });

  const persistAiFieldLogSnapshots = async (
    parentLogGuid: string,
    fields: AiFields
  ): Promise<Partial<Record<keyof AiFields, string>>> => {
    const createdMap: Partial<Record<keyof AiFields, string>> = {};
    if (!parentLogGuid) return createdMap;
    try {
      for (const item of AI_FIELD_ENUM) {
        const fldRes: any = await Iar_aigeneratedfieldlogsesService.create({
          iar_aigeneratedfieldlogid: `FLD-${Date.now().toString().slice(-6)}-${item.num}`,
          iar_aigeneratedtext: fields[item.key] || '',
          iar_fieldname: item.num as any,
          iar_remark: fieldRemarks[item.key] || '',
          'iar_AIGenerationID@odata.bind': `/iar_aiissuegeneratedlogses(${parentLogGuid})`,
          statecode: 0 as any,
          statuscode: 1 as any,
        });
        const newFldId = fldRes?.data?.iar_aigeneratedfieldlogsid;
        if (newFldId) {
          createdMap[item.key] = String(newFldId).replace(/[{}]/g, '').trim();
        }
      }

      await Iar_aiissuegeneratedlogsesService.update(parentLogGuid, {
        iar_aigenerationstatus: 2 as any,
      });
    } catch (fldErr) {
      console.warn('[CreateIssueDialog] Logging field snapshots encountered error:', fldErr);
    }
    return createdMap;
  };

  // Active AI Generated Fields (All 6 Fields)
  const [aiData, setAiData] = useState<AiFields>({
    updatedIssueHeader: '',
    description: '',
    rootCause: '',
    impact: '',
    recommendation: '',
    nonComplianceReferences: '',
  });

  // Snapshot of parameters used when generating current AI draft
  const [lastGeneratedParams, setLastGeneratedParams] = useState<{
    testProcedure: string;
    originalIssue: string;
    selectedFunction: 'IT' | 'FinOps';
  } | null>(null);

  // Warning banner dismiss state
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(false);

  // Compare Dialog state
  const [isCompareDialogOpen, setIsCompareDialogOpen] = useState<boolean>(false);
  const [previousAiData, setPreviousAiData] = useState<AiFields | null>(null);
  const [candidateAiData, setCandidateAiData] = useState<AiFields | null>(null);

  // Unsaved changes confirmation dialog state
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState<boolean>(false);

  // Guidelines left drawer state + AI POV evaluation
  const [isGuidelinesDrawerOpen, setIsGuidelinesDrawerOpen] = useState<boolean>(false);
  const [aiEvaluationData, setAiEvaluationData] = useState<QualityGuidelinesPayload | null>(null);
  const [isEvaluatingAi, setIsEvaluatingAi] = useState<boolean>(false);
  const [aiEvaluationError, setAiEvaluationError] = useState<string | null>(null);
  const lastEvalSigRef = useRef<string>('');

  // Validation toast state
  const [validationToast, setValidationToast] = useState<{
    title: string;
    description: string;
    severity?: 'warning' | 'error' | 'info' | 'success';
  } | null>(null);

  // Field selection for comparison / hybrid merge: 'candidate' | 'previous'
  const [selectedComparisonVersions, setSelectedComparisonVersions] = useState<
    Record<keyof AiFields, 'candidate' | 'previous'>
  >({
    updatedIssueHeader: 'candidate',
    description: 'candidate',
    rootCause: 'candidate',
    impact: 'candidate',
    recommendation: 'candidate',
    nonComplianceReferences: 'candidate',
  });

  // Field-level remarks for AI fine-tuning
  const [fieldRemarks, setFieldRemarks] = useState<Record<keyof AiFields, string>>({
    updatedIssueHeader: '',
    description: '',
    rootCause: '',
    impact: '',
    recommendation: '',
    nonComplianceReferences: '',
  });

  // Automatically adjust default function when a test procedure explicitly specifies one
  const handleTestProcedureChange = (val: string) => {
    setTestProcedure(val);
    setIsBannerDismissed(false);
    setAiGenerationError(null);
    const found = testProcedureOptions.find((o) => o.value === val);
    if (found?.function === 'IT' || found?.function === 'FinOps') {
      setSelectedFunction(found.function);
    }
  };

  const handleOriginalIssueChange = (val: string) => {
    setOriginalIssue(val);
    setIsBannerDismissed(false);
    setAiGenerationError(null);
  };

  const handleFunctionChange = (func: 'IT' | 'FinOps') => {
    setSelectedFunction(func);
    setIsBannerDismissed(false);
    setAiGenerationError(null);
  };

  const baseInputsValidation = useMemo(
    () =>
      validateAiIssueBaseInputs({
        testProcedure,
        functionValue: selectedFunction,
        originalIssue,
        validTestProcedureValues: testProcedureOptions.map((o) => o.value),
      }),
    [testProcedure, selectedFunction, originalIssue, testProcedureOptions]
  );

  // Check if original issue, function, or test procedure have changed since AI draft was generated
  const hasParamsChanged = useMemo(() => {
    if (!lastGeneratedParams || !isAiGenerated) return false;
    return (
      stripHtmlToText(lastGeneratedParams.originalIssue).trim() !==
        baseInputsValidation.normalizedOriginalIssue ||
      lastGeneratedParams.selectedFunction !== selectedFunction ||
      lastGeneratedParams.testProcedure.trim() !== baseInputsValidation.normalizedTestProcedure
    );
  }, [
    lastGeneratedParams,
    isAiGenerated,
    baseInputsValidation.normalizedOriginalIssue,
    baseInputsValidation.normalizedTestProcedure,
    selectedFunction,
  ]);

  const isRegenerateActive = hasParamsChanged && baseInputsValidation.isValid && !isBannerDismissed;

  const regenerateInactiveHint =
    hasParamsChanged && !baseInputsValidation.isValid && !isBannerDismissed
      ? formatAiRegenValidationHint(baseInputsValidation.missingFields)
      : undefined;

  const studioOriginalIssueError =
    isAiGenerated && !baseInputsValidation.hasValidOriginalIssue
      ? 'Please enter a valid Original Issue.'
      : undefined;

  const studioTestProcedureError =
    isAiGenerated && !baseInputsValidation.hasValidTestProcedure
      ? 'Please select a valid Test Procedure.'
      : undefined;

  // Reset form ONLY when dialog opens (do not depend on async testProcedureOptions!)
  useEffect(() => {
    if (open) {
      setTestProcedure('');
      setOriginalIssue('');
      setSelectedFunction(resolvedDefaultFunction);
      setIsAdditionalOpen(false);

      // Governance & Contacts blank reset
      setPrimaryBusinessOwner('');
      setSecondaryBusinessOwners([]);
      setReasonToAddManagementResponse('');
      setBizAttachment('');
      setBizAttachmentFile(null);
      setIsBizOnBehalfOpen(false);
      setBizOnBehalfErrors({});
      setAccountableFunction('');

      // Classifications & Taxonomies blank reset
      setCriticality('' as CriticalityLevel);
      setProcessArea('');
      setIssueType('');
      setRootCauseType('');
      setIssueSource('');
      setKeyTheme('');
      setRepeatFinding('');
      setSoxReportable('');

      // Scope blank reset
      setImpactedRegion('');
      setImpactedSector('');
      setImpactedMrc('');
      setItAssetAccountableSector('');
      setQuarterImpacted('');

      // Teammate fields reset
      setDetails('');
      setSummaryFinding('');
      setExceptionRemedComments('');
      setProperties('');
      setReportReference(nextReportRefNumber);
      setFindingOwners([]);
      setRecommendationTitle('');
      setRecommendationDetails('');
      setManagementResponse('');
      setWorkflow('');
      setInitialAgreedRemediationDate('');
      setRevisedRemediationDate('');
      setAssignments('');

      // AI States reset
      aiRequestSeqRef.current += 1;
      failedAiLogIdsRef.current.clear();
      setIsAiLoading(false);
      setAiGenerationError(null);
      setIsAiGenerated(false);
      setIsFullScreen(false);
      setCurrentVersionNumber(1);
      setAiSessionLogId('');
      setLastGeneratedParams(null);
      setIsBannerDismissed(false);
      setIsCompareDialogOpen(false);
      if (saveDoneTimerRef.current) {
      clearTimeout(saveDoneTimerRef.current);
      saveDoneTimerRef.current = null;
    }
    setSavePhase('idle');
    setActiveSubmitIntent(null);
    setIsConfirmDialogOpen(false);
      setPreviousAiData(null);
      setCandidateAiData(null);
      setAiEvaluationData(null);
      setAiEvaluationError(null);
      lastEvalSigRef.current = '';
      setAiData({
        updatedIssueHeader: '',
        description: '',
        rootCause: '',
        impact: '',
        recommendation: '',
        nonComplianceReferences: '',
      });
      setFieldRemarks({
        updatedIssueHeader: '',
        description: '',
        rootCause: '',
        impact: '',
        recommendation: '',
        nonComplianceReferences: '',
      });
    } else {
      aiRequestSeqRef.current += 1;
    }
  }, [open, resolvedDefaultFunction]);

  // Keep Test Procedure blank until auditor explicitly picks one; clear stale value if list reloads without it
  useEffect(() => {
    if (!open) return;
    if (
      testProcedure &&
      testProcedureOptions.length > 0 &&
      !testProcedureOptions.some((o) => o.value === testProcedure)
    ) {
      setTestProcedure('');
    }
  }, [open, testProcedure, testProcedureOptions]);

  // Trigger Initial AI Generation (Calls Flow & Logs to Dataverse)
  const handleGenerateAi = async () => {
    if (!baseInputsValidation.hasValidTestProcedure) {
      alert('Please select a Test Procedure.');
      return;
    }
    if (!baseInputsValidation.hasValidFunction) {
      alert('Please select a valid Function (IT or FinOps).');
      return;
    }
    if (!baseInputsValidation.hasValidOriginalIssue) {
      alert('Please enter a valid Original Issue before generating AI fields.');
      return;
    }

    const requestId = ++aiRequestSeqRef.current;
    const isStale = () => !isMountedRef.current || aiRequestSeqRef.current !== requestId;

    setAiGenerationError(null);
    setIsAiLoading(true);

    const logGenId = `GEN-${Date.now().toString().slice(-6)}`;
    let createdParentLogId = '';
    const additionalInfoJson = buildAdditionalInfoPayload(false);

    // Step 1: Create parent log row in iar_aiissuegeneratedlogses (Pending)
    try {
      const cleanEngId = (engagementId || '').replace(/[{}]/g, '').trim();
      const parentLogRes: any = await Iar_aiissuegeneratedlogsesService.create({
        iar_aigenerationid: logGenId,
        iar_aigenerationstatus: 1 as any, // Pending
        iar_type: 822500000 as any, // Generation
        iar_versionnumber: 1,
        iar_function: selectedFunction === 'IT' ? 822500000 : 822500001,
        iar_originalissue: originalIssue.trim(),
        iar_additionalinformation: additionalInfoJson,
        'iar_EngagementID@odata.bind': cleanEngId.includes('-')
          ? `/iar_engagementses(${cleanEngId})`
          : (undefined as any),
        statecode: 0 as any,
        statuscode: 1 as any,
      } as any);

      if (parentLogRes?.data?.iar_aiissuegeneratedlogsid) {
        createdParentLogId = String(parentLogRes.data.iar_aiissuegeneratedlogsid).replace(/[{}]/g, '').trim();
        if (!isStale()) {
          setAiSessionLogId(createdParentLogId);
          if (!aiSessionLogIdsRef.current.includes(createdParentLogId)) {
            aiSessionLogIdsRef.current.push(createdParentLogId);
          }
        }
      }
    } catch (logErr) {
      console.warn('[CreateIssueDialog] Log initialization in Dataverse had error, proceeding with flow:', logErr);
    }

    if (isStale()) return;

    // Step 2: Invoke Power Automate Flow AIIssueGeneration with strict 2-minute timeout
    let synthesizedResult: AiFields | null = null;

    try {
      const flowRes: any = await runWithAiTimeout(() =>
        AIIssueGenerationService.Run({
          text: resolvedEngagementName,
          text_1: engagementId,
          text_2: `${engagementId}_${Date.now()}`,
          text_3: createdParentLogId || logGenId,
          boolean: selectedFunction === 'IT',
          text_4: originalIssue.trim(),
          text_5: 'Generation',
          text_7: additionalInfoJson,
        })
      );

      if (isStale()) return;

      const hasFlowError =
        flowRes?.isSuccess === false ||
        flowRes?.success === false ||
        Boolean(flowRes?.error);

      if (!hasFlowError && flowRes?.data?.generateoutput) {
        synthesizedResult = parseAiIssueGenerationOutput(flowRes.data.generateoutput);
      }
    } catch (flowErr) {
      console.warn('[CreateIssueDialog] AIIssueGeneration flow failed or timed out after 2 minutes:', flowErr);
    }

    if (isStale()) return;

    // Step 3: Surface inline retry prompt on timeout, error, or empty/unparseable response
    if (!synthesizedResult) {
      if (createdParentLogId) {
        failedAiLogIdsRef.current.add(createdParentLogId);
        Iar_aiissuegeneratedlogsesService.update(createdParentLogId, {
          iar_aigenerationstatus: 3 as any, // Failed
        }).catch(() => {});
      }
      setIsAiLoading(false);
      setAiGenerationError(AI_GENERATION_FAILED_MESSAGE);
      return;
    }

    // Step 4: Record 6 field snapshots in iar_aigeneratedfieldlogses
    const fldMap = await persistAiFieldLogSnapshots(createdParentLogId, synthesizedResult);
    if (isStale()) return;

    aiFieldLogIdsRef.current = fldMap;
    baselineAiDataRef.current = { ...synthesizedResult };
    fieldEditTypeRef.current = {};

    setAiData(synthesizedResult);
    setIsAiGenerated(true);
    setCurrentVersionNumber(1);
    setLastGeneratedParams({
      testProcedure,
      originalIssue,
      selectedFunction,
    });
    setIsBannerDismissed(false);
    setAiGenerationError(null);
    setIsAiLoading(false);

    // Transition into studio split view
    setIsFullScreen(true);
  };

  // Trigger AI Regeneration with Remarks & open Compare Dialog
  const handleRegenerateAi = async () => {
    if (!baseInputsValidation.isValid) {
      return;
    }
    const requestId = ++aiRequestSeqRef.current;
    const isStale = () => !isMountedRef.current || aiRequestSeqRef.current !== requestId;

    setAiGenerationError(null);
    setIsAiLoading(true);
    setPreviousAiData({ ...aiData });
    previousFieldLogIdsRef.current = { ...aiFieldLogIdsRef.current };

    const nextVer = currentVersionNumber + 1;
    const regenGenId = `REG-${Date.now().toString().slice(-6)}`;
    let createdRegenLogId = '';
    const additionalInfoJson = buildAdditionalInfoPayload(true);

    // Step 1: Create parent Regeneration log row in iar_aiissuegeneratedlogses (Pending)
    try {
      const cleanEngId = (engagementId || '').replace(/[{}]/g, '').trim();
      const regenLogRes: any = await Iar_aiissuegeneratedlogsesService.create({
        iar_aigenerationid: regenGenId,
        iar_aigenerationstatus: 1 as any, // Pending
        iar_type: 822500001 as any, // Regeneration
        iar_versionnumber: nextVer,
        iar_function: selectedFunction === 'IT' ? 822500000 : 822500001,
        iar_originalissue: originalIssue.trim(),
        iar_additionalinformation: additionalInfoJson,
        'iar_EngagementID@odata.bind': cleanEngId.includes('-')
          ? `/iar_engagementses(${cleanEngId})`
          : (undefined as any),
        statecode: 0 as any,
        statuscode: 1 as any,
      } as any);

      if (regenLogRes?.data?.iar_aiissuegeneratedlogsid) {
        createdRegenLogId = String(regenLogRes.data.iar_aiissuegeneratedlogsid).replace(/[{}]/g, '').trim();
        if (!isStale()) {
          setAiSessionLogId(createdRegenLogId);
          if (!aiSessionLogIdsRef.current.includes(createdRegenLogId)) {
            aiSessionLogIdsRef.current.push(createdRegenLogId);
          }
        }
      }
    } catch (logErr) {
      console.warn('[CreateIssueDialog] Regeneration log initialization failed, proceeding with flow:', logErr);
    }

    if (isStale()) return;

    let regenerated: AiFields | null = null;

    try {
      const flowRes: any = await runWithAiTimeout(() =>
        AIIssueGenerationService.Run({
          text: resolvedEngagementName,
          text_1: engagementId,
          text_2: `${engagementId}_${Date.now()}`,
          text_3: createdRegenLogId || aiSessionLogId || regenGenId,
          boolean: selectedFunction === 'IT',
          text_4: originalIssue.trim(),
          text_5: 'Regeneration',
          text_7: additionalInfoJson,
        })
      );

      if (isStale()) return;

      const hasFlowError =
        flowRes?.isSuccess === false ||
        flowRes?.success === false ||
        Boolean(flowRes?.error);

      if (!hasFlowError && flowRes?.data?.generateoutput) {
        regenerated = parseAiIssueGenerationOutput(flowRes.data.generateoutput);
      }
    } catch (flowErr) {
      console.warn('[CreateIssueDialog] Regeneration flow failed or timed out after 2 minutes:', flowErr);
    }

    if (isStale()) return;

    if (!regenerated) {
      if (createdRegenLogId) {
        failedAiLogIdsRef.current.add(createdRegenLogId);
        Iar_aiissuegeneratedlogsesService.update(createdRegenLogId, {
          iar_aigenerationstatus: 3 as any, // Failed
        }).catch(() => {});
      }
      setIsAiLoading(false);
      setAiGenerationError(AI_GENERATION_FAILED_MESSAGE);
      return;
    }

    const candFldMap = await persistAiFieldLogSnapshots(createdRegenLogId, regenerated);
    if (isStale()) return;

    candidateFieldLogIdsRef.current = candFldMap;
    candidateBaselineRef.current = { ...regenerated };

    setCandidateAiData(regenerated);
    setSelectedComparisonVersions({
      updatedIssueHeader: 'candidate',
      description: 'candidate',
      rootCause: 'candidate',
      impact: 'candidate',
      recommendation: 'candidate',
      nonComplianceReferences: 'candidate',
    });

    setAiGenerationError(null);
    setIsAiLoading(false);
    setIsCompareDialogOpen(true);
  };

  // Apply Hybrid Merge from Comparison Dialog
  const handleApplyComparisonMerge = () => {
    if (!previousAiData || !candidateAiData) {
      setIsCompareDialogOpen(false);
      return;
    }

    const merged: AiFields = {
      updatedIssueHeader:
        selectedComparisonVersions.updatedIssueHeader === 'candidate'
          ? candidateAiData.updatedIssueHeader
          : previousAiData.updatedIssueHeader,
      description:
        selectedComparisonVersions.description === 'candidate'
          ? candidateAiData.description
          : previousAiData.description,
      rootCause:
        selectedComparisonVersions.rootCause === 'candidate'
          ? candidateAiData.rootCause
          : previousAiData.rootCause,
      impact:
        selectedComparisonVersions.impact === 'candidate'
          ? candidateAiData.impact
          : previousAiData.impact,
      recommendation:
        selectedComparisonVersions.recommendation === 'candidate'
          ? candidateAiData.recommendation
          : previousAiData.recommendation,
      nonComplianceReferences:
        selectedComparisonVersions.nonComplianceReferences === 'candidate'
          ? candidateAiData.nonComplianceReferences
          : previousAiData.nonComplianceReferences,
    };

    const nextActiveLogs: Partial<Record<keyof AiFields, string>> = {};
    const nextBaseline: AiFields = { ...merged };
    const nextEditTypes: Partial<Record<keyof AiFields, 1 | 2 | 3 | 4>> = {};

    for (const item of AI_FIELD_ENUM) {
      const k = item.key;
      if (selectedComparisonVersions[k] === 'candidate') {
        nextActiveLogs[k] = candidateFieldLogIdsRef.current[k] || aiFieldLogIdsRef.current[k];
        nextBaseline[k] = candidateAiData[k];
      } else {
        // Record against the new regeneration field snapshot that previous version was chosen
        nextActiveLogs[k] = candidateFieldLogIdsRef.current[k] || previousFieldLogIdsRef.current[k];
        nextBaseline[k] = candidateBaselineRef.current?.[k] ?? candidateAiData[k];
        nextEditTypes[k] = 3; // Selected Previous Version
      }
    }

    aiFieldLogIdsRef.current = nextActiveLogs;
    baselineAiDataRef.current = nextBaseline;
    fieldEditTypeRef.current = nextEditTypes;

    setAiData(merged);
    setCurrentVersionNumber((prev) => prev + 1);
    setLastGeneratedParams({
      testProcedure,
      originalIssue,
      selectedFunction,
    });
    setIsBannerDismissed(false);
    setIsCompareDialogOpen(false);
  };

  const handleKeepPreviousVersion = () => {
    if (previousAiData) {
      setAiData(previousAiData);
      for (const item of AI_FIELD_ENUM) {
        const k = item.key;
        if (candidateFieldLogIdsRef.current[k]) {
          aiFieldLogIdsRef.current[k] = candidateFieldLogIdsRef.current[k];
          if (candidateBaselineRef.current) {
            baselineAiDataRef.current = { ...candidateBaselineRef.current };
          }
          fieldEditTypeRef.current[k] = 3;
        }
      }
    }
    setLastGeneratedParams({
      testProcedure,
      originalIssue,
      selectedFunction,
    });
    setIsBannerDismissed(true);
    setIsCompareDialogOpen(false);
  };

  const handleDiscardComparison = () => {
    if (previousAiData) {
      setAiData(previousAiData);
      for (const item of AI_FIELD_ENUM) {
        const k = item.key;
        if (candidateFieldLogIdsRef.current[k]) {
          aiFieldLogIdsRef.current[k] = candidateFieldLogIdsRef.current[k];
          if (candidateBaselineRef.current) {
            baselineAiDataRef.current = { ...candidateBaselineRef.current };
          }
          fieldEditTypeRef.current[k] = 3;
        }
      }
    }
    setLastGeneratedParams({
      testProcedure,
      originalIssue,
      selectedFunction,
    });
    setIsBannerDismissed(true);
    setIsCompareDialogOpen(false);
  };

  // Field change handler for AI fields
  const handleAiFieldChange = (key: keyof AiFields, val: string) => {
    setAiData((prev) => ({ ...prev, [key]: val }));
    fieldEditTypeRef.current[key] = fieldEditTypeRef.current[key] === 3 || fieldEditTypeRef.current[key] === 4 ? 4 : 2;
  };

  // Mark AI field as formatted via AITextFormatting when user accepts proposal
  const handleAiFormattedField = (key: keyof AiFields) => {
    fieldEditTypeRef.current[key] = 1;
  };

  const runAiEvaluation = async (force = false) => {
    const sig = JSON.stringify([
      aiData.updatedIssueHeader,
      aiData.description,
      aiData.rootCause,
      aiData.impact,
      aiData.recommendation,
    ]);
    setIsGuidelinesDrawerOpen(true);
    if (!force && aiEvaluationData && lastEvalSigRef.current === sig && !aiEvaluationError) {
      return;
    }

    setIsEvaluatingAi(true);
    setAiEvaluationError(null);
    try {
      const result = await evaluateIssueWithAi({
        auditableEntity: job?.auditableEntity || job?.plant || resolvedEngagementName,
        engagementId,
        jobId: job?.jobId || engagementId,
        issueId: aiSessionLogId || `DRAFT-${engagementId}`,
        issueHeader: aiData.updatedIssueHeader,
        issue: aiData.description,
        rootCause: aiData.rootCause,
        impact: aiData.impact,
        recommendations: aiData.recommendation,
        contextFields: {
          testProcedureCode: testProcedure || undefined,
          criticality: criticality || undefined,
          function: selectedFunction,
          accountableFunction: accountableFunction || undefined,
          processArea: processArea || undefined,
          soxReportable: soxReportable || undefined,
          repeatFinding: repeatFinding || undefined,
        },
        supportingContext: originalIssue || undefined,
      });
      setAiEvaluationData(result);
      lastEvalSigRef.current = sig;
    } catch (err: any) {
      setAiEvaluationError(
        err?.message || 'Unable to run AI POV evaluation right now. Please try again.'
      );
    } finally {
      setIsEvaluatingAi(false);
    }
  };

  // Field-level AI text formatting calling the AITextFormatting Power Automate flow
  const handleAiRewriteField = async (
    fieldKey: string,
    action: AiRewriteAction,
    inputText?: string,
    option?: AiFormattingMenuOption
  ): Promise<string> => {
    return reformatFieldTextWithAi({
      auditableEntity: job?.auditableEntity || job?.plant || resolvedEngagementName,
      engagementId,
      jobId: job?.jobId || engagementId,
      issueId: aiSessionLogId || `DRAFT-${engagementId}`,
      inputField: fieldKey,
      inputText: inputText || '',
      action,
      instruction: option?.instruction,
      formattingContextId: option?.id,
      issueHeader: aiData.updatedIssueHeader,
      issue: aiData.description,
      rootCause: aiData.rootCause,
      impact: aiData.impact,
      recommendations: aiData.recommendation,
      technologyRelated: selectedFunction === 'IT',
    });
  };

  // Remark change handler for AI fields
  const handleFieldRemarkChange = (key: keyof AiFields, remarkVal: string) => {
    setFieldRemarks((prev) => ({ ...prev, [key]: remarkVal }));
  };

  // Helper to detect meaningful non-empty content inside HTML or plain text
  const hasRichText = (val?: string | null): boolean => {
    if (!val) return false;
    const stripped = String(val)
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .trim();
    return stripped.length > 0;
  };

  // Build gate validation payload snapshot (reused by both Save/Submit validation & live button disabled tooltips)
  const buildGateSnapshot = () => {
    const selectedProc = testProcedureOptions.find((p) => p.value === testProcedure);
    return {
      testProcedureCode: selectedProc?.code || selectedProc?.name || testProcedure,
      testProcedureTitle: selectedProc?.name || selectedProc?.label,
      testProcedureId: selectedProc?.id || testProcedure,
      function: selectedFunction,
      originalIssue,
      title: aiData.updatedIssueHeader,
      description: aiData.description,
      issueNarrative: aiData.description,
      rootCause: aiData.rootCause,
      impact: aiData.impact,
      recommendation: aiData.recommendation,
      primaryBusinessOwnerId: primaryBusinessOwner || undefined,
      soxReportable,
      criticality,
      managementResponse,
      businessManagementResponse: managementResponse,
      initialAgreedRemediationDate,
      agreedRemediationDate: initialAgreedRemediationDate,
      revisedRemediationDate,
      processArea,
      accountableProcessArea: processArea,
    };
  };

  const hasBizResponse = hasRichText(managementResponse);

  const submitValidationReasons = useMemo(() => {
    const snapshot = buildGateSnapshot();
    const baseGate = validateIssueWorkflowGate(snapshot, 'base');
    const bizGate = validateIssueWorkflowGate(snapshot, 'submitToBusiness');
    const mgrGate = validateIssueWorkflowGate(snapshot, 'managerCompleted');

    const mgrReason = !mgrGate.isValid
      ? mgrGate.errorMessage || 'Mandatory fields are missing.'
      : hasBizResponse && !reasonToAddManagementResponse.trim()
        ? 'Please provide the Reason to add Management Response before completing review submission.'
        : null;

    const bizReason = !bizGate.isValid
      ? bizGate.errorMessage || 'Mandatory fields are missing.'
      : null;

    const primaryReason =
      creatorBaseRole === 'manager'
        ? hasBizResponse
          ? mgrReason
          : bizReason
        : !baseGate.isValid
          ? baseGate.errorMessage || 'Mandatory fields are missing.'
          : null;

    return {
      primaryReason,
      submitToBusinessReason: bizReason,
    };
  }, [
    testProcedureOptions,
    testProcedure,
    selectedFunction,
    originalIssue,
    aiData,
    primaryBusinessOwner,
    soxReportable,
    criticality,
    managementResponse,
    initialAgreedRemediationDate,
    revisedRemediationDate,
    processArea,
    hasBizResponse,
    reasonToAddManagementResponse,
    creatorBaseRole,
  ]);

  // Validate mandatory stage-gate fields before saving ('Add Issue') or submitting
  const validateBeforeSaveOrSubmit = (
    action: 'draft' | 'submit',
    submitIntent?: 'managerCompleted' | 'submitToBusiness'
  ): string | null => {
    const gate =
      action === 'draft' || (creatorBaseRole !== 'manager')
        ? 'base'
        : submitIntent === 'submitToBusiness' || (!submitIntent && !hasBizResponse)
          ? 'submitToBusiness'
          : 'managerCompleted';

    const gateRes = validateIssueWorkflowGate(buildGateSnapshot(), gate);

    if (!gateRes.isValid) {
      const additionalKeys = new Set([
        'primaryBusinessOwner',
        'soxReportable',
        'criticality',
        'managementResponse',
        'agreedRemediationDate',
        'processArea',
      ]);
      if (gateRes.dateError || gateRes.missingFields.some((f) => additionalKeys.has(f.key))) {
        setIsAdditionalOpen(true);
      }
      return gateRes.errorMessage || 'Mandatory fields are missing.';
    }

    if (
      action === 'submit' &&
      gate === 'managerCompleted' &&
      hasBizResponse &&
      !reasonToAddManagementResponse.trim()
    ) {
      setIsAdditionalOpen(true);
      return 'Please provide the Reason to add Management Response before completing review submission.';
    }

    return null;
  };

  // Resolve creator-driven initial review status per updated Add Issue & Submit matrices
  const resolveTargetStatus = (
    action: 'draft' | 'submit',
    submitIntent?: 'managerCompleted' | 'submitToBusiness'
  ): string => {
    if (action === 'draft') {
      // Stream 1 (IC-03): Add Issue places finding directly into Pending [Creator Role] preserving selected Function
      return derivePendingStatusForRole(resolvedCreatorRole);
    }

    if (creatorBaseRole === 'team-coordinator') return 'Pending Manager';
    if (creatorBaseRole === 'manager') {
      const hasBizResponse = hasRichText(managementResponse);
      if (submitIntent === 'submitToBusiness' || (!submitIntent && !hasBizResponse)) {
        return 'Pending Business Manager';
      }
      return 'Manager Completed';
    }
    return 'Pending TC';
  };

  // Save Finding (either as 'Add Issue' or Submit)
  const handleSaveFinding = async (
    action: 'draft' | 'submit' = 'draft',
    isManualDraft = false,
    submitIntent?: 'managerCompleted' | 'submitToBusiness'
  ) => {
    if (savePhase !== 'idle') return;
    if (
      action === 'submit' &&
      (isCrossFunctionCreate ||
        creatorBaseRole === 'director' ||
        creatorBaseRole === 'vp' ||
        creatorBaseRole === 'unknown' ||
        creatorBaseRole === 'primary-business-contact')
    ) {
      return;
    }
    const validationErr = validateBeforeSaveOrSubmit(action, submitIntent);
    if (validationErr) {
      setValidationToast({
        title: 'Mandatory Fields Required',
        description: validationErr,
        severity: 'warning',
      });
      return;
    }

    setActiveSubmitIntent(action === 'submit' ? (submitIntent || null) : null);
    setSavePhase(action === 'submit' ? 'submitting' : 'saving');
    try {

    const selectedProc = testProcedureOptions.find((p) => p.value === testProcedure);
    const procCodeResolved = selectedProc?.code || selectedProc?.name || '';
    const procTitle = selectedProc?.name || selectedProc?.label || 'Audit Review';

    const finalTitle = isManualDraft
      ? originalIssue.slice(0, 80) || `${procCodeResolved ? `${procCodeResolved}: ` : ''}Audit Finding`
      : aiData.updatedIssueHeader || originalIssue.slice(0, 80);

    const finalDescription = isManualDraft
      ? originalIssue.trim()
      : aiData.description || originalIssue.trim();

    const targetStatus = resolveTargetStatus(action, submitIntent);

    const primaryOwnerObj = systemUsers.find((u) => u.value === primaryBusinessOwner);
    const sessionLogIdsSnapshot = Array.from(
      new Set([...aiSessionLogIdsRef.current, ...(aiSessionLogId ? [aiSessionLogId] : [])].filter(Boolean))
    );

    // Log field-level edits to iar_aigeneratedfieldeditlogses before saving issue
    if (isAiGenerated) {
      for (const item of AI_FIELD_ENUM) {
        const fldLogId = aiFieldLogIdsRef.current[item.key];
        if (!fldLogId) continue;
        const baseText = baselineAiDataRef.current?.[item.key] ?? '';
        const currentText = aiData[item.key] ?? '';
        const trackedType = fieldEditTypeRef.current[item.key];
        const isEdited = currentText !== baseText || trackedType === 3 || trackedType === 4;
        if (!isEdited) continue;
        try {
          await Iar_aigeneratedfieldeditlogsesService.create({
            iar_aigeneratedfieldeditlogid: `EDT-${Date.now().toString().slice(-6)}-${item.num}`,
            'iar_AIGeneratedFieldLogID@odata.bind': `/iar_aigeneratedfieldlogses(${fldLogId})`,
            iar_edittype: (trackedType || 2) as any,
            iar_fieldname: item.num as any,
            iar_fromtext: baseText,
            iar_editedtext: currentText,
            statecode: 0 as any,
            statuscode: 1 as any,
          });
        } catch {
          // Safe ignore
        }
      }
    }

      // Call onSave with all fields populated (no fabricated optional defaults)
      const saveResult = await onSave(
        {
          engagementId,
          title: finalTitle.trim(),
          criticality,
          status: targetStatus as any,
          testProcedureCode: procCodeResolved,
          testProcedureTitle: procTitle,
          testProcedureId: selectedProc?.id,
          function: selectedFunction,
          accountableFunction: accountableFunction || '',
          accountableProcessArea: processArea,
          processArea,
          description: finalDescription.trim(),
          issueNarrative: finalDescription.trim(),
          originalIssue: originalIssue.trim(),
          rootCause: aiData.rootCause.trim(),
          rootCauseType: issueCauseType,
          impact: aiData.impact.trim(),
          recommendation: aiData.recommendation.trim(),
          nonComplianceReferences: aiData.nonComplianceReferences.trim(),
          activeAiVersionNumber: isAiGenerated ? currentVersionNumber : 1,
          aiSessionLogIds: sessionLogIdsSnapshot,

          // Extended Governance & Taxonomies
          primaryBusinessOwnerId: primaryBusinessOwner || undefined,
          primaryBusinessOwnerName: primaryOwnerObj?.label || undefined,
          secondaryBusinessOwnerIds: secondaryBusinessOwners.length > 0 ? secondaryBusinessOwners : undefined,
          secondaryBusinessOwnerNames: secondaryBusinessOwners.length > 0
            ? secondaryBusinessOwners
                .map((id) => supportingSearch.systemUsers.find((u) => u.value === id)?.label || id)
                .filter(Boolean)
                .join(', ')
            : undefined,
          complianceObserverId: complianceObserver || undefined,
          complianceObserverName: complianceObserver
            ? (observerSearch.systemUsers.find((u) => u.value === complianceObserver)?.label || undefined)
            : undefined,
          businessContactName: primaryOwnerObj?.label || undefined,
          accountableContact: primaryOwnerObj?.label || undefined,
          businessManagementReason: reasonToAddManagementResponse || undefined,
          repeatFinding: repeatFinding || undefined,
          soxReportable: soxReportable || undefined,
          issueType,
          issueSource,
          keyTheme,
          itAssetAccountableSector,
          impactedRegion,
          impactedSector,
          impactedMrc,
          quarterImpacted,

          // Teammate fields
          details: details || undefined,
          summaryFinding: summaryFinding.trim() || undefined,
          exceptionRemedComments: exceptionRemedComments.trim() || undefined,
          properties: properties || undefined,
          reportRef: reportReference ? Number(reportReference) : nextReportRefNumber,
          reportReference: reportReference ? Number(reportReference) : nextReportRefNumber,
          findingOwners: findingOwners.map((id) => {
            const user =
              findingOwnerSearch.systemUsers.find((u) => u.value === id) ||
              systemUsers.find((u) => u.value === id);
            return {
              id,
              ioid: id,
              issueId: '',
              ownerId: id,
              ownerName: user?.label || id,
              ownerEmail: (user as any)?.email || '',
            };
          }),
          findingOwnerIds: findingOwners.length > 0 ? findingOwners : undefined,
          recommendationTitle: recommendationTitle || undefined,
          recommendationDetails: recommendationDetails || aiData.recommendation.trim() || undefined,
          managementResponse: managementResponse || undefined,
          businessManagementResponse: managementResponse || undefined,
          businessManagementAttachment: bizAttachment || undefined,
          businessManagementAttachmentFile: bizAttachmentFile || undefined,
          workflow: workflow || undefined,
          initialAgreedRemediationDate: initialAgreedRemediationDate || undefined,
          agreedRemediationDate: initialAgreedRemediationDate || undefined,
          revisedRemediationDate: revisedRemediationDate || undefined,
          assignments: assignments || undefined,
          workflowRemarks: `Initial creation by ${currentUser?.name || userRole}`,
        } as any,
        action
      );

      if (!isMountedRef.current) return;
      if (saveResult === false) {
        setSavePhase('idle');
        return;
      }

      setSavePhase(action === 'submit' ? 'submitted' : 'saved');
      hasSavedIssueRef.current = true;
      saveDoneTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          handleClose();
        }
      }, 450);
    } catch {
      if (isMountedRef.current) {
        setSavePhase('idle');
        setActiveSubmitIntent(null);
      }
    }
  };

  // Close handler that thoroughly resets studio and full-screen state
  const handleClose = () => {
    aiRequestSeqRef.current += 1;

    // If user created AI generation/regeneration logs but cancelled without creating issue, mark non-failed logs cancelled (5)
    if (!hasSavedIssueRef.current) {
      const cancelIds = Array.from(
        new Set([...aiSessionLogIdsRef.current, ...(aiSessionLogId ? [aiSessionLogId] : [])].filter(Boolean))
      );
      for (const id of cancelIds) {
        if (failedAiLogIdsRef.current.has(id)) continue;
        Iar_aiissuegeneratedlogsesService.update(id, {
          iar_aigenerationstatus: 5 as any, // Issue Cancelled
        }).catch(() => {});
      }
    }

    failedAiLogIdsRef.current.clear();
    aiSessionLogIdsRef.current = [];
    aiFieldLogIdsRef.current = {};
    candidateFieldLogIdsRef.current = {};
    previousFieldLogIdsRef.current = {};
    baselineAiDataRef.current = null;
    candidateBaselineRef.current = null;
    fieldEditTypeRef.current = {};
    hasSavedIssueRef.current = false;
    setAiSessionLogId('');
    setIsAiLoading(false);
    setAiGenerationError(null);

    if (saveDoneTimerRef.current) {
      clearTimeout(saveDoneTimerRef.current);
      saveDoneTimerRef.current = null;
    }
    setSavePhase('idle');
    setActiveSubmitIntent(null);
    setIsConfirmDialogOpen(false);
    setValidationToast(null);
    setIsFullScreen(false);
    setIsAiGenerated(false);
    setIsAiLoading(false);
    setIsCompareDialogOpen(false);
    setIsBizOnBehalfOpen(false);
    setBizAttachment('');
    setBizAttachmentFile(null);
    setSecondaryBusinessOwners([]);
    setComplianceObserver('');
    onClose();
  };

  if (!open) return null;

  // Bundled additional fields state for reusable consumption
  const additionalFieldsState: IssueAdditionalFieldsState = {
    criticality,
    setCriticality,
    criticalityOptions,

    accountableContact: primaryBusinessOwner,
    setAccountableContact: setPrimaryBusinessOwner,

    supportingContacts: secondaryBusinessOwners,
    setSupportingContacts: setSecondaryBusinessOwners,

    complianceObserver,
    setComplianceObserver,

    reasonToAddManagementResponse,
    setReasonToAddManagementResponse,
    canAddBizOnBehalf,
    bizOnBehalfBlockedReason,
    businessManagementAttachment: bizAttachment,
    onOpenBizOnBehalf: handleOpenBizOnBehalf,
    onClearBizOnBehalf: handleClearBizOnBehalf,

    details,
    setDetails,

    summaryFinding,
    setSummaryFinding,

    exceptionRemedComments,
    setExceptionRemedComments,

    properties,
    setProperties,

    reportReference,
    setReportReference,

    issueCauseType,
    setIssueCauseType: setRootCauseType,
    issueCauseTypeOptions: rootCauseTypeOptions,

    soxReportable,
    setSoxReportable,
    soxReportableOptions,

    keyTheme,
    setKeyTheme,
    keyThemeOptions,

    area: processArea,
    setArea: setProcessArea,
    areaOptions: processAreaOptions,

    repeatFinding,
    setRepeatFinding,
    repeatFindingOptions,

    itAssetAccountableSector,
    setItAssetAccountableSector,
    itAssetAccountableSectorOptions,

    accountableFunction,
    setAccountableFunction,
    accountableFunctionOptions,

    impactedRegion,
    setImpactedRegion,
    impactedRegionOptions,

    impactedSector,
    setImpactedSector,
    impactedSectorOptions,

    impactedMrc,
    setImpactedMrc,
    impactedMrcOptions,

    findingOwners,
    setFindingOwners,

    recommendationTitle,
    setRecommendationTitle,

    recommendationDetails,
    setRecommendationDetails,

    managementResponse,
    setManagementResponse,

    workflow,
    setWorkflow,

    initialAgreedRemediationDate,
    setInitialAgreedRemediationDate,

    revisedRemediationDate,
    setRevisedRemediationDate,

    assignments,
    setAssignments,

    systemUsers,
    isUsersLoading,
    isLoadingMoreUsers,
    hasMoreUsers,
    onSearchUsers: handleSearchUsers,
    onLoadMoreUsers: handleLoadMoreUsers,
    accountableSearch,
    supportingSearch,
    observerSearch,
    findingOwnerSearch,
  };

  // ===========================================================================
  // MODE 1: COMPACT DIALOG (Stage 1 Mandatory Fields + Collapsible Details)
  // ===========================================================================
  if (!isFullScreen) {
    return (
      <>
        <CreateIssueCompactDialog
          open={open && !isFullScreen}
          onClose={() => {
            if (originalIssue.trim()) {
              setIsConfirmDialogOpen(true);
            } else {
              handleClose();
            }
          }}
          resolvedEngagementName={resolvedEngagementName}
          testProcedure={testProcedure}
          onTestProcedureChange={handleTestProcedureChange}
          testProcedureOptions={testProcedureOptions}
          isProceduresLoading={isProceduresLoading}
          selectedFunction={selectedFunction}
          onFunctionChange={handleFunctionChange}
          originalIssue={originalIssue}
          onOriginalIssueChange={handleOriginalIssueChange}
          isAdditionalOpen={isAdditionalOpen}
          onToggleAdditional={() => setIsAdditionalOpen(!isAdditionalOpen)}
          additionalFieldsState={additionalFieldsState}
          isAiLoading={isAiLoading}
          aiError={aiGenerationError}
          onDismissAiError={() => setAiGenerationError(null)}
          onGenerateAi={handleGenerateAi}
        />

        <SharedConfirmDialog
          open={isConfirmDialogOpen}
          title="Unsaved Changes"
          message="Changes have been unsaved. Leaving will discard the draft and any edits. Are you sure you want to go back?"
          confirmLabel="Back"
          cancelLabel="Cancel"
          onConfirm={handleClose}
          onCancel={() => setIsConfirmDialogOpen(false)}
          variant="warning"
        />

        <WorkpaperRespondOnBehalfDialog
          isOpen={isBizOnBehalfOpen}
          onClose={() => setIsBizOnBehalfOpen(false)}
          findingTitle={originalIssue.trim() || resolvedEngagementName || 'New Audit Finding'}
          draft={bizOnBehalfDraft}
          errors={bizOnBehalfErrors}
          onChangeDraft={setBizOnBehalfDraft}
          onClearError={(field) => setBizOnBehalfErrors((prev) => ({ ...prev, [field]: undefined }))}
          onSave={handleSaveBizOnBehalf}
        />
      </>
    );
  }

  // ===========================================================================
  // MODE 2: FULL-PAGE STUDIO SPLIT VIEW (LEFT MANUAL / RIGHT 6 AI FIELDS)
  // ===========================================================================
  return (
    <>
      <CreateIssueStudioView
        resolvedEngagementName={resolvedEngagementName}
        onBack={() => setIsConfirmDialogOpen(true)}
        onCancel={() => setIsConfirmDialogOpen(true)}
        testProcedure={testProcedure}
        onTestProcedureChange={handleTestProcedureChange}
        testProcedureOptions={testProcedureOptions}
        isProceduresLoading={isProceduresLoading}
        testProcedureError={studioTestProcedureError}
        selectedFunction={selectedFunction}
        onFunctionChange={handleFunctionChange}
        originalIssue={originalIssue}
        onOriginalIssueChange={handleOriginalIssueChange}
        originalIssueError={studioOriginalIssueError}
        isAdditionalOpen={isAdditionalOpen}
        onToggleAdditional={() => setIsAdditionalOpen(!isAdditionalOpen)}
        additionalFieldsState={additionalFieldsState}
        isRegenerateActive={isRegenerateActive}
        regenerateInactiveHint={regenerateInactiveHint}
        isAiLoading={isAiLoading}
        aiError={aiGenerationError}
        onDismissAiError={() => setAiGenerationError(null)}
        onDismissRegenerateBanner={() => setIsBannerDismissed(true)}
        onRegenerateAi={handleRegenerateAi}
        aiData={aiData}
        onAiFieldChange={handleAiFieldChange}
        fieldRemarks={fieldRemarks}
        onFieldRemarkChange={handleFieldRemarkChange}
        aiFormattingOptions={aiFormattingOptions}
        onAiRewriteField={handleAiRewriteField}
        onAiFormattedField={handleAiFormattedField}
        onOpenGuidelines={() => {
          void runAiEvaluation(false);
        }}
        onSaveDraft={() => handleSaveFinding('draft', false)}
        onSubmitFinding={(submitIntent) => handleSaveFinding('submit', false, submitIntent)}
        creatorBaseRole={creatorBaseRole}
        isCrossFunction={isCrossFunctionCreate}
        hasBizResponse={hasBizResponse}
        submitDisabledReason={submitValidationReasons.primaryReason}
        submitToBusinessDisabledReason={submitValidationReasons.submitToBusinessReason}
        activeSubmitIntent={activeSubmitIntent}
        savePhase={savePhase}
      />

      {/* Version Comparison Modal Dialog across all 6 fields */}
      <AiVersionCompareModal
        open={isCompareDialogOpen}
        currentVersionNumber={currentVersionNumber}
        previousAiData={previousAiData}
        candidateAiData={candidateAiData}
        selectedComparisonVersions={selectedComparisonVersions}
        onSelectVersion={(field, ver) =>
          setSelectedComparisonVersions((prev) => ({ ...prev, [field]: ver }))
        }
        onEditPreviousField={(field, val) =>
          setPreviousAiData((prev) => (prev ? { ...prev, [field]: val } : null))
        }
        onEditCandidateField={(field, val) =>
          setCandidateAiData((prev) => (prev ? { ...prev, [field]: val } : null))
        }
        onKeepPrevious={handleKeepPreviousVersion}
        onKeepSelected={handleApplyComparisonMerge}
        onDiscard={handleDiscardComparison}
      />

      {/* Unsaved Changes Confirmation Dialog */}
      <SharedConfirmDialog
        open={isConfirmDialogOpen}
        title="Unsaved Changes"
        message="Changes have been unsaved. Leaving will discard the draft and any edits. Are you sure you want to go back?"
        confirmLabel="Back"
        cancelLabel="Cancel"
        onConfirm={handleClose}
        onCancel={() => setIsConfirmDialogOpen(false)}
        variant="warning"
      />

      {/* Guidelines Drawer from Left */}
      <GuidelinesDrawer
        open={isGuidelinesDrawerOpen}
        onClose={() => setIsGuidelinesDrawerOpen(false)}
        guidelines={aiEvaluationData}
        isLoading={isEvaluatingAi}
        errorMessage={aiEvaluationError}
        onReEvaluate={() => {
          void runAiEvaluation(true);
        }}
      />

      <WorkpaperRespondOnBehalfDialog
        isOpen={isBizOnBehalfOpen}
        onClose={() => setIsBizOnBehalfOpen(false)}
        findingTitle={aiData.updatedIssueHeader || originalIssue.trim() || resolvedEngagementName || 'New Audit Finding'}
        draft={bizOnBehalfDraft}
        errors={bizOnBehalfErrors}
        onChangeDraft={setBizOnBehalfDraft}
        onClearError={(field) => setBizOnBehalfErrors((prev) => ({ ...prev, [field]: undefined }))}
        onSave={handleSaveBizOnBehalf}
      />

      <SharedToast
        open={!!validationToast}
        onClose={() => setValidationToast(null)}
        title={validationToast?.title}
        description={validationToast?.description}
        severity={validationToast?.severity || 'warning'}
        position="top-right"
        duration={5000}
      />
    </>
  );
};

export default CreateIssueDialog;
