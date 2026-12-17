import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { Issue, IssueStatus, IssueComment } from '../../../types/dataverse.types';
import { FieldCommentPopover, type CommentUser } from './FieldCommentPopover';
import {
  SharedTooltip,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from '../../../components/shared';
import { MessageSquare, PanelLeftOpen } from 'lucide-react';
import {
  AI_GENERATION_FAILED_MESSAGE,
  runWithAiTimeout,
} from '../utils/aiGenerationTimeout';
import {
  deriveInProgressStatusForRole,
  getRoleDetails,
  isDirectorCompletedStatus,
  isITIssue,
  isManagerCompletedStatus,
  isSameFunctionForRole,
} from '../utils/reportingWorkflowEngine';
import { validateAiIssueBaseInputs } from '../utils/workflowValidation';
import { AiVersionCompareModal, type AiFields } from './AiVersionCompareModal';
import { formatAiRegenValidationHint } from './AiRegenerationBanner';
import { AIIssueGenerationService } from '../../../generated/services/AIIssueGenerationService';
import { GuidelinesDrawer } from './GuidelinesDrawer';
import { WorkflowRemarksModal } from './WorkflowRemarksModal';
import type { AssignedTeamMember } from './SendToModal';
import { useTaxonomies } from '../../../services/taxonomyService';
import { useSplitContactSearches } from '../hooks/useSystemUserSearch';
import {
  reformatFieldTextWithAi,
  evaluateIssueWithAi,
  fetchAiFormattingContexts,
  parseAiIssueGenerationOutput,
  DEFAULT_AI_FORMATTING_OPTIONS,
} from '../../../services/dataverseReportingService';
import type { QualityGuidelinesPayload } from '../data/mockGuidelinesData';

import {
  WorkpaperHeaderToolbar,
  type SectionTab,
} from './workpaper/WorkpaperHeaderToolbar';
import { WorkpaperPrimaryInputsTab } from './workpaper/WorkpaperPrimaryInputsTab';
import {
  WorkpaperAiFieldsTab,
  type FieldRemarksState,
} from './workpaper/WorkpaperAiFieldsTab';
import { WorkpaperTaxonomiesTab } from './workpaper/WorkpaperTaxonomiesTab';
import { WorkpaperBusinessResponseTab } from './workpaper/WorkpaperBusinessResponseTab';
import {
  WorkpaperRespondOnBehalfDialog,
  type BizOnBehalfDraft,
  type BizOnBehalfErrors,
} from './workpaper/WorkpaperRespondOnBehalfDialog';

interface FindingWorkpaperCardProps {
  issue: Issue;
  onUpdateIssue: (updated: Issue) => void;
  onSaveWorkpaper?: (updated: Issue) => Promise<void> | void;
  persistedSaveTick?: number;
  onOpenAiCompare?: () => void;
  onOpenLogs: () => void;
  onOpenWorkflow?: () => void;
  onOpenComments?: (fieldKey: string, fieldLabel: string) => void;
  commentCounts?: Record<string, number>;
  comments?: IssueComment[];
  onAddComment?: (fieldKey: string, fieldLabel: string, content: string, taggedUser?: CommentUser) => void;
  onResolveComment?: (commentId: string) => void;
  isAiSynthesizing?: boolean;
  onTriggerAiSynthesis?: () => void;
  canEdit: boolean;
  isCrossFunction?: boolean;
  editRestrictionReason?: string | null;
  onExcludeIssue?: (issueId: string) => void;
  onIncludeIssue?: (issueId: string) => void;
  onToggleLock?: (issueId: string) => void;
  onAcquireLock?: (issueId: string) => void;
  onOpenCallback?: (issueId: string) => void;
  onOpenPullIssue?: (issueId: string) => void;
  onOpenSendTo?: (issueId: string) => void;
  onMarkNotAnIssue?: (issueId: string) => void;
  isCollapsed?: boolean;
  onToggleCollapse?: (collapsed: boolean) => void;
  currentUser?: { name?: string; role?: string; avatar?: string; userId?: string; email?: string; isAdmin?: boolean };
  assignedUsers?: AssignedTeamMember[];
  isAdmin?: boolean;
  onAdvanceWorkflow?: (targetStatus: IssueStatus, remarks?: string) => Promise<boolean | void> | void;
  userRole?: string;
  hasCriticalFinding?: boolean;
  testProcedureOptions?: { value: string; label: string; id?: string; code?: string; name?: string }[];
  onSaveBusinessResponseOnBehalf?: (
    issueId: string,
    payload: { reason: string; response: string; attachment?: string; attachmentFile?: File | null }
  ) => Promise<void>;
}

export const FindingWorkpaperCard: React.FC<FindingWorkpaperCardProps> = ({
  issue,
  onUpdateIssue,
  onSaveWorkpaper,
  persistedSaveTick = 0,
  onOpenAiCompare: _onOpenAiCompare,
  onOpenLogs,
  onOpenWorkflow,
  comments = [],
  onAddComment,
  onResolveComment,
  canEdit,
  isCrossFunction = false,
  editRestrictionReason,
  onExcludeIssue,
  onIncludeIssue,
  onToggleLock,
  onAcquireLock,
  onOpenCallback,
  onOpenPullIssue,
  onOpenSendTo,
  onMarkNotAnIssue,
  isCollapsed = false,
  onToggleCollapse,
  currentUser,
  assignedUsers = [],
  isAdmin: _isAdmin = false,
  onAdvanceWorkflow,
  userRole,
  testProcedureOptions = [],
  onSaveBusinessResponseOnBehalf,
}) => {
  const isExcluded = Boolean(issue.isExcluded || issue.status === 'Excluded');

  const { getOptions: getTaxonomyOpts } = useTaxonomies();
  const withCurrentValue = (
    opts: { value: string; label: string }[],
    currentVal?: string | null
  ) => {
    const clean = (currentVal || '').trim();
    if (!clean || opts.some((o) => o.value === clean)) return opts;
    return [{ value: clean, label: clean }, ...opts];
  };

  const criticalityOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('criticality'), issue.criticality),
    [getTaxonomyOpts, issue.criticality]
  );
  const rootCauseTypeOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('issue_cause_type'), issue.rootCauseType || issue.issueCauseType),
    [getTaxonomyOpts, issue.rootCauseType, issue.issueCauseType]
  );
  const keyThemeOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('key_theme'), issue.keyTheme),
    [getTaxonomyOpts, issue.keyTheme]
  );
  const processAreaOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('process_area'), issue.processArea || issue.accountableProcessArea),
    [getTaxonomyOpts, issue.processArea, issue.accountableProcessArea]
  );
  const repeatFindingOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('repeat_finding'), issue.repeatFinding),
    [getTaxonomyOpts, issue.repeatFinding]
  );
  const itAssetAccountableSectorOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('it_asset_accountable_sector'), issue.itAssetAccountableSector),
    [getTaxonomyOpts, issue.itAssetAccountableSector]
  );
  const accountableFunctionOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('accountable_function'), issue.accountableFunction),
    [getTaxonomyOpts, issue.accountableFunction]
  );
  const impactedRegionOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('impacted_region'), issue.impactedRegion),
    [getTaxonomyOpts, issue.impactedRegion]
  );
  const impactedSectorOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('impacted_sector'), issue.impactedSector),
    [getTaxonomyOpts, issue.impactedSector]
  );
  const impactedMrcOptions = useMemo(
    () => withCurrentValue(getTaxonomyOpts('impacted_mrc'), issue.impactedMrc),
    [getTaxonomyOpts, issue.impactedMrc]
  );
  const soxReportableOptions = useMemo(() => {
    const opts = getTaxonomyOpts('sox_reportable');
    const base =
      opts && opts.length > 0
        ? opts
        : [
            { value: 'Yes', label: 'Yes' },
            { value: 'No', label: 'No' },
            { value: 'TBD', label: 'TBD' },
          ];
    return withCurrentValue(base, issue.soxReportable);
  }, [getTaxonomyOpts, issue.soxReportable]);

  const [activeSectionTab, setActiveSectionTab] = useState<SectionTab>('all');
  const [activeCommentField, setActiveCommentField] = useState<string | null>(null);
  const [aiFormattingOptions, setAiFormattingOptions] = useState<AiFormattingMenuOption[]>(
    DEFAULT_AI_FORMATTING_OPTIONS
  );

  useEffect(() => {
    fetchAiFormattingContexts()
      .then((opts) => {
        if (opts && opts.length > 0) setAiFormattingOptions(opts);
      })
      .catch(() => {
        // Fallback options stay active
      });
  }, []);

  const [remarksModalConfig, setRemarksModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    actionLabel: string;
    targetStatus: IssueStatus;
  } | null>(null);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [saveButtonPhase, setSaveButtonPhase] = useState<'idle' | 'saving' | 'saved'>('idle');
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (savedBadgeTimerRef.current) {
        clearTimeout(savedBadgeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setHasUnsavedEdits(false);
  }, [issue.id, persistedSaveTick]);

  useEffect(() => {
    if (savedBadgeTimerRef.current) {
      clearTimeout(savedBadgeTimerRef.current);
      savedBadgeTimerRef.current = null;
    }
    setSaveButtonPhase('idle');
  }, [issue.id]);

  const getStatusTier = (status?: string): number => {
    const s = (status || '').toLowerCase().trim();
    if (!s || s.includes('staff') || s.includes('draft') || s.includes('auditor')) return 1;
    if ((s.includes('tc') || s.includes('coordinator')) && !s.includes('manager')) return 2;
    if (s.includes('business')) return 3.5;
    if (isManagerCompletedStatus(s) || s.includes('manager') || s.includes('mgr')) return 3;
    if (isDirectorCompletedStatus(s)) return 4.5;
    if (s.includes('director')) return 4;
    if (s.includes('vp')) return 5;
    if (s.includes('completed') || s.includes('signed off')) return 6;
    return 1;
  };

  const getUserTier = (roleStr?: string): number => {
    const rLower = (roleStr || '').trim().toLowerCase();
    if (rLower.includes('admin')) return 99;
    const roleDetails = getRoleDetails(roleStr);
    const base = roleDetails.baseRole;
    if (base === 'admin') return 99;
    if (base === 'vp') return 5;
    if (base === 'director') return 4;
    if (base === 'manager') return 3;
    if (base === 'team-coordinator') return 2;
    if (base === 'primary-business-contact') return 0;
    return 1;
  };

  const effectiveRoleStr = userRole || currentUser?.role;
  const statusNorm = (issue.status || '').toLowerCase().trim();
  const issueTier = getStatusTier(issue.status);
  const userTier = getUserTier(effectiveRoleStr);
  const isUserAdmin = userTier === 99;
  const isFurtherStage = !isUserAdmin && issueTier > userTier;
  const isSameFunction = isSameFunctionForRole(issue, effectiveRoleStr) && !isCrossFunction;

  const isExcludedStatus = isExcluded || statusNorm === 'excluded';
  const isCompletedStatus = statusNorm === 'completed' || statusNorm === 'signed off';
  const isBusinessStage = statusNorm.includes('business');
  const isManagerCompleted = isManagerCompletedStatus(statusNorm);
  const isDirectorCompleted = isDirectorCompletedStatus(statusNorm);
  const isReevaluationStage = statusNorm.includes('re-evaluation');

  const isStaffActiveStage =
    !statusNorm ||
    statusNorm === 'draft' ||
    statusNorm === 'drafting' ||
    statusNorm === 'pending staff' ||
    statusNorm === 'in progress staff' ||
    statusNorm === 're-evaluation staff' ||
    ((statusNorm.includes('staff') || statusNorm.includes('auditor')) &&
      !isManagerCompleted &&
      !isBusinessStage);

  const isTcActiveStage =
    statusNorm === 'pending tc' ||
    statusNorm === 'in progress tc' ||
    statusNorm === 're-evaluation tc' ||
    ((statusNorm.includes('tc') || statusNorm.includes('coordinator')) &&
      !statusNorm.includes('manager') &&
      !isManagerCompleted &&
      !isBusinessStage);

  const isManagerActiveStage =
    !isManagerCompleted &&
    !isBusinessStage &&
    (statusNorm === 'pending manager' ||
      statusNorm === 'in progress manager' ||
      statusNorm === 're-evaluation manager' ||
      statusNorm.includes('manager') ||
      statusNorm.includes('mgr'));

  const isDirectorActiveStage =
    !isDirectorCompleted &&
    !isManagerCompleted &&
    !isBusinessStage &&
    (statusNorm === 'pending director' ||
      statusNorm === 'in progress director' ||
      statusNorm === 're-evaluation director' ||
      statusNorm.includes('director'));

  const isVpActiveStage =
    statusNorm === 'pending vp' ||
    statusNorm === 'in progress vp' ||
    statusNorm === 're-evaluation vp' ||
    statusNorm.includes('vp');

  const isStageEditable = useMemo(() => {
    if (
      isExcludedStatus ||
      isCompletedStatus ||
      isBusinessStage ||
      isManagerCompleted ||
      isDirectorCompleted
    ) {
      return false;
    }
    if (userTier === 0) return false;
    if (userTier === 99) return true;
    if (userTier === 1) return isStaffActiveStage;
    if (userTier === 2) return isTcActiveStage;
    if (userTier === 3) return isManagerActiveStage;
    if (userTier === 4) return isDirectorActiveStage;
    if (userTier === 5) return isVpActiveStage;
    return false;
  }, [
    isExcludedStatus,
    isCompletedStatus,
    isBusinessStage,
    isManagerCompleted,
    isDirectorCompleted,
    userTier,
    isStaffActiveStage,
    isTcActiveStage,
    isManagerActiveStage,
    isDirectorActiveStage,
    isVpActiveStage,
  ]);

  const isAlreadyInProgressState = useMemo(() => {
    if (!isStageEditable) return false;
    if (userTier === 1) return statusNorm === 'in progress staff';
    if (userTier === 2) return statusNorm === 'in progress tc';
    if (userTier === 3) return statusNorm === 'in progress manager';
    if (userTier === 4) return statusNorm === 'in progress director';
    if (userTier === 5) return statusNorm === 'in progress vp';
    if (userTier === 99) {
      return (
        statusNorm === 'in progress staff' ||
        statusNorm === 'in progress tc' ||
        statusNorm === 'in progress manager' ||
        statusNorm === 'in progress director' ||
        statusNorm === 'in progress vp'
      );
    }
    return false;
  }, [isStageEditable, userTier, statusNorm]);

  const isLocked = Boolean(issue.isLocked);
  const currentUserId = (currentUser?.userId || '').trim().toLowerCase();
  const currentUserName = (currentUser?.name || '').trim().toLowerCase();
  const currentUserEmail = (currentUser?.email || '').trim().toLowerCase();
  const lockedById = (issue.lockedBy?.userId || (issue as any).lockedByUserId || '').trim().toLowerCase();
  const lockedByName = (issue.lockedBy?.name || (typeof (issue as any).lockedBy === 'string' ? (issue as any).lockedBy : '')).trim().toLowerCase();
  const lockedByEmail = (issue.lockedBy?.email || '').trim().toLowerCase();

  const isLockedByCurrentUser = Boolean(
    isLocked && (
      (currentUserId && lockedById && currentUserId === lockedById) ||
      (currentUserEmail && lockedByEmail && currentUserEmail === lockedByEmail) ||
      (currentUserName && lockedByName && currentUserName === lockedByName)
    )
  );

  const canCallBack = useMemo(() => {
    if (isExcludedStatus) return false;
    if (!canEdit) return false;
    if (!isSameFunction) return false; // CB3: strict same-function Call Back
    if (isLocked && !isLockedByCurrentUser) return false;
    if (isReevaluationStage) return false; // RE1 (3.2): cannot Call Back during Re-evaluation

    // CB6: Post-Completion Call Back permitted for all 5 review tiers (Staff–VP) unless read-only/sealed
    if (isCompletedStatus) {
      return userTier >= 1 && userTier <= 5;
    }

    // CB4: Pending Business Manager Call Back permitted strictly for Manager only
    if (isBusinessStage) {
      return userTier === 3;
    }

    // Director (4) can Call Back VP stages (Pending VP / In progress VP — Re-eval blocked above)
    if (userTier === 4) {
      return issueTier === 5;
    }

    // Staff (1), TC (2), Manager (3) can Call Back strictly higher stages (including Manager Completed & Director Completed)
    if (userTier >= 1 && userTier < 4) {
      return issueTier > userTier;
    }

    if (userTier === 99) {
      const s = (issue.status || '').trim();
      return s !== 'Pending Staff' && s !== 'Draft';
    }

    return false;
  }, [
    isExcludedStatus,
    canEdit,
    isSameFunction,
    isLocked,
    isLockedByCurrentUser,
    isReevaluationStage,
    isCompletedStatus,
    isBusinessStage,
    userTier,
    issueTier,
    issue.status,
  ]);

  const { canPullIssue, pullDisabledTooltip } = useMemo(() => {
    if (isExcludedStatus) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: 'Excluded issues cannot be pulled forward.',
      };
    }
    if (!canEdit) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: editRestrictionReason || 'You do not have edit permission to pull this issue forward.',
      };
    }
    if (isLocked && !isLockedByCurrentUser) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: `This finding is locked by ${issue.lockedBy?.name || 'another user'}.`,
      };
    }
    if (isCompletedStatus) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: 'Completed findings cannot be pulled forward.',
      };
    }
    if (isBusinessStage) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: 'Issues pending with Business Management cannot be pulled forward.',
      };
    }
    if (isReevaluationStage) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: 'Issues currently in Re-evaluation cannot be pulled forward.',
      };
    }
    if (userTier < 2 || userTier > 5) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: 'Only Team Coordinator, Manager, Director, and VP reviewers can pull lower-tier issues forward.',
      };
    }
    const roleDomain = getRoleDetails(userRole || currentUser?.role).domain;
    const issueIsIT = isITIssue(issue);
    const isCrossFunctionForPull =
      (roleDomain === 'IT' && !issueIsIT) ||
      (roleDomain === 'FinOps' && issueIsIT);
    if (isCrossFunctionForPull) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: `Cross-function pull is not allowed: this finding belongs to ${issueIsIT ? 'IT' : 'FinOps'}.`,
      };
    }

    const canPullFromTier =
      (userTier === 2 && issueTier === 1) ||
      (userTier === 3 && (issueTier === 1 || issueTier === 2)) ||
      (userTier === 4 && (issueTier === 1 || issueTier === 2 || issueTier === 3)) ||
      (userTier === 5 && issueTier >= 1 && issueTier <= 4.5 && issueTier !== 3.5);

    if (!canPullFromTier) {
      return {
        canPullIssue: false,
        pullDisabledTooltip: `Pull Issue is only available when the finding is in a strictly lower review stage than your role (${userRole || 'Reviewer'}).`,
      };
    }

    return {
      canPullIssue: true,
      pullDisabledTooltip: '',
    };
  }, [
    isExcludedStatus,
    canEdit,
    editRestrictionReason,
    isLocked,
    isLockedByCurrentUser,
    issue,
    isCompletedStatus,
    isBusinessStage,
    isReevaluationStage,
    userTier,
    userRole,
    currentUser?.role,
    issueTier,
  ]);

  // ST-03: Active queue same-function reviewers can always use Send To without requiring explicit iar_CurrentOwner match
  const canSendTo =
    canEdit &&
    isSameFunction &&
    !isExcludedStatus &&
    isStageEditable &&
    (!isLocked || isLockedByCurrentUser);

  // NMF-01: Enabled on active stages + Manager Completed (Manager) + Director Completed (Director); blocked on Completed
  const canMarkNotMyFunction =
    canEdit &&
    isSameFunction &&
    !isExcludedStatus &&
    !isCompletedStatus &&
    !isBusinessStage &&
    (!isLocked || isLockedByCurrentUser) &&
    (isStageEditable ||
      (userTier === 3 && isManagerCompleted) ||
      (userTier === 4 && isDirectorCompleted));

  const isFieldDisabled = !canEdit || isExcluded || !isStageEditable || (isLocked && !isLockedByCurrentUser);

  const canSaveDraft =
    Boolean(onSaveWorkpaper || onUpdateIssue) &&
    canEdit &&
    !isExcluded &&
    (!isLocked || isLockedByCurrentUser) &&
    isStageEditable &&
    (!isAlreadyInProgressState || hasUnsavedEdits);

  const saveTooltip = useMemo(() => {
    if (!canEdit) {
      return editRestrictionReason || 'Read-only oversight mode: editing and saving are disabled.';
    }
    if (isLocked && !isLockedByCurrentUser) {
      return `Locked by ${issue.lockedBy?.name || 'another reviewer'}. Cannot save modifications.`;
    }
    if (!isStageEditable) {
      if (isFurtherStage) {
        return `Read-only: Finding is currently in ${issue.status || 'a higher stage'}. Call back to edit.`;
      }
      return `Save is disabled while finding status is "${issue.status || 'current stage'}".`;
    }
    if (isAlreadyInProgressState && !hasUnsavedEdits) {
      return 'All changes saved. Edit any field to enable Save.';
    }
    if (hasUnsavedEdits) {
      return 'Save unsaved changes immediately';
    }
    let nextLabel = 'In progress Staff';
    if (userTier === 2) nextLabel = 'In progress TC';
    else if (userTier === 3) nextLabel = 'In Progress Manager';
    else if (userTier === 4) nextLabel = 'In progress Director';
    else if (userTier === 5) nextLabel = 'In progress VP';
    else if (userTier === 99) {
      if (isTcActiveStage) nextLabel = 'In progress TC';
      else if (isManagerActiveStage) nextLabel = 'In Progress Manager';
      else if (isDirectorActiveStage) nextLabel = 'In progress Director';
      else if (isVpActiveStage) nextLabel = 'In progress VP';
    }
    return `Save and mark issue as ${nextLabel}`;
  }, [
    canEdit,
    editRestrictionReason,
    isLocked,
    isLockedByCurrentUser,
    issue.lockedBy?.name,
    isStageEditable,
    isFurtherStage,
    issue.status,
    isAlreadyInProgressState,
    hasUnsavedEdits,
    userTier,
    isTcActiveStage,
    isManagerActiveStage,
    isDirectorActiveStage,
    isVpActiveStage,
  ]);

  // EX-01 / EX-02 / IN-02: Strict same-function (IT vs FinOps, including VP) for Exclude & Include
  const canExclude =
    canEdit &&
    isSameFunction &&
    !isExcludedStatus &&
    isStageEditable &&
    !isCompletedStatus &&
    (!isLocked || isLockedByCurrentUser);

  const canInclude =
    canEdit &&
    isSameFunction &&
    isExcludedStatus;

  const canShowIssueButtons = !isExcluded;

  const accountableSeedUsers = useMemo(() => {
    const pboId = issue.primaryBusinessOwnerId || issue.businessContactId;
    const pboName =
      issue.primaryBusinessOwnerName || issue.accountableContact || issue.businessContactName;
    return pboId && pboName
      ? [{ value: pboId, label: pboName, email: (issue as any).primaryBusinessOwnerEmail || '' }]
      : [];
  }, [
    issue.primaryBusinessOwnerId,
    issue.businessContactId,
    issue.primaryBusinessOwnerName,
    issue.accountableContact,
    issue.businessContactName,
    (issue as any).primaryBusinessOwnerEmail,
  ]);

  const observerSeedUsers = useMemo(() => {
    return issue.complianceObserverId && issue.complianceObserverName
      ? [
          {
            value: issue.complianceObserverId,
            label: issue.complianceObserverName,
            email: issue.complianceObserverEmail || '',
          },
        ]
      : [];
  }, [issue.complianceObserverId, issue.complianceObserverName, issue.complianceObserverEmail]);

  const findingOwnerSeedUsers = useMemo(() => {
    const seeds: Array<{ value: string; label: string; email?: string }> = [];
    if (Array.isArray(issue.findingOwners)) {
      for (const fo of issue.findingOwners) {
        const foId = fo?.ownerId || fo?.id;
        const foName = fo?.ownerName;
        if (foId && foName) {
          seeds.push({
            value: foId,
            label: foName,
            email: fo?.ownerEmail || '',
          });
        }
      }
    }
    return seeds;
  }, [issue.findingOwners]);

  const supportingSeedUsers = useMemo(() => {
    const seeds: Array<{ value: string; label: string; email?: string }> = [];
    if (Array.isArray(issue.secondaryBusinessOwnerIds) && issue.secondaryBusinessOwnerIds.length > 0) {
      const nameParts = String(issue.secondaryBusinessOwnerNames || '')
        .split(',')
        .map((s) => s.trim());
      issue.secondaryBusinessOwnerIds.forEach((secId, idx) => {
        const secName = nameParts[idx];
        if (secId && secName) {
          seeds.push({
            value: secId,
            label: secName,
          });
        }
      });
    }
    return seeds.length > 0 ? seeds : findingOwnerSeedUsers;
  }, [issue.secondaryBusinessOwnerIds, issue.secondaryBusinessOwnerNames, findingOwnerSeedUsers]);

  const accountableSelectedIds = useMemo(() => {
    const id = issue.primaryBusinessOwnerId || issue.businessContactId;
    return id ? [id] : [];
  }, [issue.primaryBusinessOwnerId, issue.businessContactId]);

  const observerSelectedIds = useMemo(
    () => (issue.complianceObserverId ? [issue.complianceObserverId] : []),
    [issue.complianceObserverId]
  );

  const supportingSelectedIds = useMemo(() => {
    if (Array.isArray(issue.secondaryBusinessOwnerIds)) {
      return issue.secondaryBusinessOwnerIds;
    }
    if (Array.isArray(issue.findingOwners)) {
      return issue.findingOwners.map((fo) => fo?.ownerId || fo?.id).filter(Boolean) as string[];
    }
    return [];
  }, [issue.secondaryBusinessOwnerIds, issue.findingOwners]);

  const findingOwnerSelectedIds = useMemo(() => {
    if (Array.isArray(issue.findingOwners)) {
      return issue.findingOwners.map((fo) => fo?.ownerId || fo?.id).filter(Boolean) as string[];
    }
    return [];
  }, [issue.findingOwners]);

  const { accountableSearch, supportingSearch, observerSearch, findingOwnerSearch } = useSplitContactSearches({
    enabled: true,
    accountableSeedUsers,
    accountableSelectedIds,
    supportingSeedUsers,
    supportingSelectedIds,
    observerSeedUsers,
    observerSelectedIds,
    findingOwnerSeedUsers,
    findingOwnerSelectedIds,
  });

  const systemUsers = accountableSearch.systemUsers;
  const isUsersLoading = accountableSearch.isUsersLoading;
  const isLoadingMoreUsers = accountableSearch.isLoadingMoreUsers;
  const hasMoreUsers = accountableSearch.hasMoreUsers;
  const handleSearchUsers = accountableSearch.handleSearchUsers;
  const handleLoadMoreUsers = accountableSearch.handleLoadMoreUsers;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (document.querySelector('[data-field-comment-drawer="true"]')) {
        return;
      }
      const target = e.target as HTMLElement;
      if (!target.closest('.field-comment-container')) {
        setActiveCommentField(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const availableUsers: CommentUser[] = useMemo(() => {
    if (Array.isArray(assignedUsers) && assignedUsers.length > 0) {
      const colors = ['#000099', '#eb1700', '#059669', '#D97706', '#7C3AED', '#0D9488'];
      const seen = new Set<string>();
      const engagementMembers: CommentUser[] = [];

      assignedUsers.forEach((u, idx) => {
        const cleanName = (u.displayName || u.name || '').trim();
        if (!cleanName) return;
        const uniqueKey = (u.email || u.userId || u.id || cleanName).toLowerCase().trim();
        if (seen.has(uniqueKey)) return;
        seen.add(uniqueKey);

        const initials =
          u.initials ||
          cleanName
            .split(' ')
            .map((p) => p[0])
            .filter(Boolean)
            .join('')
            .slice(0, 2)
            .toUpperCase() ||
          'U';

        engagementMembers.push({
          userId: (u as any).systemUserId || u.userId || u.id || u.email || `ENG-USR-${idx + 1}`,
          name: cleanName,
          role: u.roleName || u.roleAbbr || u.roleId || 'Auditor',
          avatar: initials,
          avatarBg: colors[engagementMembers.length % colors.length],
        });
      });

      if (engagementMembers.length > 0) {
        return engagementMembers;
      }
    }

    return [
      {
        userId: currentUser?.userId || 'USR-CURRENT',
        name: currentUser?.name || 'Assigned Auditor',
        role: userRole || 'Auditor',
        avatar: (currentUser?.name || 'AU').slice(0, 2).toUpperCase(),
        avatarBg: '#000099',
      },
    ];
  }, [assignedUsers, currentUser, userRole]);

  const currentCommentUser: CommentUser = useMemo(() => {
    const cId = (currentUser?.userId || '').trim().toLowerCase();
    const cName = (currentUser?.name || '').trim().toLowerCase();
    const cEmail = (currentUser?.email || '').trim().toLowerCase();
    const matchedMember = Array.isArray(assignedUsers)
      ? assignedUsers.find((u) => {
        const uId = (u.userId || u.id || '').trim().toLowerCase();
        const uEmail = (u.email || '').trim().toLowerCase();
        const uName = (u.displayName || u.name || '').trim().toLowerCase();
        return (
          (cEmail && uEmail && cEmail === uEmail) ||
          (cId && uId && cId === uId) ||
          (cName && uName && (cName === uName || uName.includes(cName) || cName.includes(uName)))
        );
      })
      : undefined;

    return {
      userId: currentUser?.userId || (matchedMember as any)?.systemUserId || matchedMember?.userId || matchedMember?.id || 'USR-001',
      name: currentUser?.name || matchedMember?.displayName || matchedMember?.name || 'Current Auditor',
      role: matchedMember?.roleName || userRole || matchedMember?.roleAbbr || 'Auditor',
      avatar: (currentUser?.name || 'CA')
        .split(' ')
        .map((n) => n[0])
        .filter(Boolean)
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'CA',
      avatarBg: '#000099',
    };
  }, [assignedUsers, currentUser, userRole]);

  // Determine if function is IT or FinOps via engine helper (no TP hardcoding)
  const isIT = isITIssue(issue);

  const [lastGeneratedParams, setLastGeneratedParams] = useState<{
    originalIssue: string;
    function: 'IT' | 'FinOps' | '';
    testProcedureCode: string;
  } | null>(null);
  const editedOriginalIssueIdsRef = useRef<Set<string>>(new Set());
  const editedTestProcIdsRef = useRef<Set<string>>(new Set());

  const [isBannerDismissed, setIsBannerDismissed] = useState(false);
  const [isAiLoadingLocal, setIsAiLoadingLocal] = useState(false);
  const [aiRegenError, setAiRegenError] = useState<string | null>(null);
  const regenRequestSeqRef = useRef<number>(0);
  const activeIssueIdRef = useRef<string>(issue.id);
  useEffect(() => {
    return () => {
      regenRequestSeqRef.current += 1;
    };
  }, []);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [isGuidelinesDrawerOpen, setIsGuidelinesDrawerOpen] = useState(false);
  const [aiEvaluationData, setAiEvaluationData] = useState<QualityGuidelinesPayload | null>(null);
  const [isEvaluatingAi, setIsEvaluatingAi] = useState(false);
  const [aiEvaluationError, setAiEvaluationError] = useState<string | null>(null);
  const lastEvalSigRef = React.useRef<string>('');

  const [previousAiData, setPreviousAiData] = useState<AiFields | null>(null);
  const [candidateAiData, setCandidateAiData] = useState<AiFields | null>(null);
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
  const [fieldRemarks, setFieldRemarks] = useState<FieldRemarksState>({
    title: '',
    issueNarrative: '',
    rootCause: '',
    impact: '',
    recommendation: '',
  });

  const [isEditingBizOnBehalf, setIsEditingBizOnBehalf] = useState(false);
  const [bizOnBehalfDraft, setBizOnBehalfDraft] = useState<BizOnBehalfDraft>({
    reason: '',
    response: '',
    attachment: '',
    attachmentFile: null,
  });
  const [bizOnBehalfErrors, setBizOnBehalfErrors] = useState<BizOnBehalfErrors>({});

  const isBizResponseEmpty = !(issue.businessManagementResponse || issue.managementResponse || '').trim();

  // Stream 7 (MR1–MR3): Staff, TC, Manager can Add & Edit (same function, active stage + Manager on Pending Business Manager);
  // Director & VP can ONLY Edit existing response (cannot Add when empty).
  const isBizQueueEligible =
    isSameFunction &&
    canEdit &&
    !isExcludedStatus &&
    !isCompletedStatus &&
    (!isLocked || isLockedByCurrentUser) &&
    (isStageEditable || (userTier === 3 && isBusinessStage));

  const canAddBizOnBehalf = isBizQueueEligible && (userTier <= 3 || !isBizResponseEmpty);
  const canViewBizTab = true;

  const bizOnBehalfBlockedReason = useMemo(() => {
    if (canAddBizOnBehalf) return undefined;
    if (!canEdit) {
      return editRestrictionReason || 'Read-only mode: Management Response cannot be added or modified.';
    }
    if (isLocked && !isLockedByCurrentUser) {
      return `Locked by ${issue.lockedBy?.name || 'another user'}.`;
    }
    if (!isSameFunction) {
      return `Cross-function restriction: only ${issue.function || 'assigned'} reviewers can add or edit the Management Response.`;
    }
    if (isCompletedStatus) {
      return 'Finding is Completed; Management Response is locked.';
    }
    if (userTier >= 4 && isBizResponseEmpty && isStageEditable) {
      return 'Director and VP can edit an existing Management Response, but cannot add a missing response (must originate from Business or Staff/TC/Manager before report submission).';
    }
    return `Management Response edits are only permitted when the finding is in your active review queue (${issue.status || 'current stage'}).`;
  }, [
    canAddBizOnBehalf,
    canEdit,
    editRestrictionReason,
    isLocked,
    isLockedByCurrentUser,
    issue.lockedBy?.name,
    isSameFunction,
    issue.function,
    isCompletedStatus,
    userTier,
    isBizResponseEmpty,
    isStageEditable,
    issue.status,
  ]);

  useEffect(() => {
    if (!canViewBizTab && activeSectionTab === 'biz') {
      setActiveSectionTab('all');
    }
  }, [canViewBizTab, activeSectionTab]);

  const handleToggleBizOnBehalf = (checked: boolean) => {
    if (checked) {
      if (!canAddBizOnBehalf) return;
      setBizOnBehalfDraft({
        reason: issue.businessManagementReason || '',
        response: issue.businessManagementResponse || issue.managementResponse || '',
        attachment: issue.businessManagementAttachment || '',
        attachmentFile: null,
      });
      setBizOnBehalfErrors({});
      setIsEditingBizOnBehalf(true);
    } else {
      setIsEditingBizOnBehalf(false);
      setBizOnBehalfErrors({});
    }
  };

  const handleSaveBizOnBehalf = async (): Promise<boolean> => {
    if (!canAddBizOnBehalf) return false;
    const errors: BizOnBehalfErrors = {};

    if (!bizOnBehalfDraft.response.trim()) {
      errors.response = 'Please enter the Business Management Response.';
    }
    if (!bizOnBehalfDraft.reason.trim()) {
      errors.reason = 'Please provide the reason for adding this response on behalf of the Business Manager.';
    }

    if (Object.keys(errors).length > 0) {
      setBizOnBehalfErrors(errors);
      return false;
    }

    if (onSaveBusinessResponseOnBehalf) {
      try {
        await onSaveBusinessResponseOnBehalf(issue.id, {
          reason: bizOnBehalfDraft.reason.trim(),
          response: bizOnBehalfDraft.response.trim(),
          attachment: bizOnBehalfDraft.attachment.trim(),
          attachmentFile: bizOnBehalfDraft.attachmentFile || null,
        });
      } catch {
        return false;
      }
    } else {
      const nowFormatted = new Date().toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      onUpdateIssue({
        ...issue,
        businessManagementReason: bizOnBehalfDraft.reason.trim(),
        businessManagementResponse: bizOnBehalfDraft.response.trim(),
        managementResponse: bizOnBehalfDraft.response.trim(),
        businessManagementAttachment: bizOnBehalfDraft.attachment.trim(),
        businessResponseStatus: 'Completed',
        businessResponseBy: 'Audit Team',
        businessResponseProvidedBy: currentCommentUser.name || currentUser?.name || 'Auditor',
        businessResponseProvidedAt: new Date().toISOString(),
        businessResponseAddedOnBehalfBy: currentCommentUser.name || currentUser?.name || 'Auditor',
        businessResponseAddedOnBehalfRole: currentCommentUser.role || currentUser?.role || userRole || 'Auditor',
        businessResponseAddedOnBehalfAt: nowFormatted,
      });
    }

    setBizOnBehalfErrors({});
    return true;
  };

  useEffect(() => {
    activeIssueIdRef.current = issue.id;
    regenRequestSeqRef.current += 1;
    setIsAiLoadingLocal(false);
    setAiRegenError(null);
    setAiEvaluationData(null);
    setAiEvaluationError(null);
    lastEvalSigRef.current = '';
    setIsBannerDismissed(false);
    setIsCompareOpen(false);
    setIsEditingBizOnBehalf(false);
    setBizOnBehalfErrors({});
    const initialOriginalIssue = (issue.originalIssue || '').trim();
    const initialValidation = validateAiIssueBaseInputs({
      testProcedure: issue.testProcedureCode,
      functionValue: issue.function || (issue as any).functionType || issue.tech,
      originalIssue: initialOriginalIssue,
    });
    setLastGeneratedParams({
      originalIssue: initialValidation.normalizedOriginalIssue,
      function: initialValidation.normalizedFunction || '',
      testProcedureCode: initialValidation.normalizedTestProcedure,
    });
    setFieldRemarks({
      title: '',
      issueNarrative: '',
      rootCause: '',
      impact: '',
      recommendation: '',
    });
  }, [issue.id]);

  const hasUserEditedOriginalIssue = editedOriginalIssueIdsRef.current.has(issue.id);
  const hasUserEditedTestProc = editedTestProcIdsRef.current.has(issue.id);
  const effectiveOriginalIssue = issue.originalIssue ?? '';

  const aiInputsValidation = validateAiIssueBaseInputs({
    testProcedure: issue.testProcedureCode,
    functionValue: issue.function || (issue as any).functionType || issue.tech,
    originalIssue: effectiveOriginalIssue,
  });

  const currentOriginalIssue = effectiveOriginalIssue;
  const normalizedOriginalIssue = aiInputsValidation.normalizedOriginalIssue;
  const currentFunction: 'IT' | 'FinOps' = aiInputsValidation.normalizedFunction || (isIT ? 'IT' : 'FinOps');
  const currentFunctionKey: 'IT' | 'FinOps' | '' = aiInputsValidation.normalizedFunction || '';
  const currentTestProc = aiInputsValidation.normalizedTestProcedure;

  const hasParamsChanged = Boolean(
    lastGeneratedParams && (
      lastGeneratedParams.originalIssue !== normalizedOriginalIssue ||
      lastGeneratedParams.function !== currentFunctionKey ||
      lastGeneratedParams.testProcedureCode !== currentTestProc
    )
  );

  const isRegenerateActive =
    !isExcluded &&
    canEdit &&
    !isFurtherStage &&
    hasParamsChanged &&
    aiInputsValidation.isValid &&
    !isBannerDismissed;

  const regenerateInactiveHint =
    !aiInputsValidation.isValid && (hasParamsChanged || hasUserEditedOriginalIssue || hasUserEditedTestProc)
      ? formatAiRegenValidationHint(aiInputsValidation.missingFields)
      : undefined;

  const originalIssueValidationError =
    !isFieldDisabled && (hasUserEditedOriginalIssue || hasParamsChanged) && !aiInputsValidation.hasValidOriginalIssue
      ? 'Please enter a valid Original Issue.'
      : undefined;

  const testProcedureValidationError =
    !isFieldDisabled && (hasUserEditedTestProc || hasParamsChanged) && !aiInputsValidation.hasValidTestProcedure
      ? 'Please select a valid Test Procedure.'
      : undefined;

  const handleFieldRemarkChange = (field: keyof FieldRemarksState, remark: string) => {
    setFieldRemarks((prev) => ({
      ...prev,
      [field]: remark,
    }));
  };

  const handleRegenerateAi = async () => {
    if (isFieldDisabled || !aiInputsValidation.isValid) return;
    const targetIssueId = issue.id;
    const requestId = ++regenRequestSeqRef.current;
    const isStale = () =>
      !isMountedRef.current ||
      regenRequestSeqRef.current !== requestId ||
      activeIssueIdRef.current !== targetIssueId;

    setAiRegenError(null);
    setIsAiLoadingLocal(true);

    const prev: AiFields = {
      updatedIssueHeader: issue.title || '',
      description: issue.issueNarrative || issue.description || issue.issue || '',
      rootCause: issue.rootCause || '',
      impact: issue.impact || '',
      recommendation: issue.recommendation || '',
      nonComplianceReferences: issue.nonComplianceReferences || '',
    };
    setPreviousAiData(prev);

    let candidate: AiFields | null = null;

    try {
      const cleanOrig = currentOriginalIssue
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const flowRes: any = await runWithAiTimeout(() =>
        AIIssueGenerationService.Run({
          text: issue.engagementId || issue.jobId || 'Engagement',
          text_1: issue.engagementId || issue.jobId || '',
          text_2: `${issue.engagementId || issue.jobId || 'ENG'}_${Date.now()}`,
          text_3: issue.id || `GEN-${Date.now().toString().slice(-6)}`,
          boolean: currentFunction === 'IT',
          text_4: cleanOrig,
          text_5: 'Regeneration',
          text_7: JSON.stringify({
            criticality: issue.criticality,
            processArea: issue.processArea,
            remarks: fieldRemarks,
          }),
        })
      );

      if (isStale()) return;

      const hasFlowError =
        flowRes?.isSuccess === false ||
        flowRes?.success === false ||
        Boolean(flowRes?.error);

      if (!hasFlowError && flowRes?.data?.generateoutput) {
        candidate = parseAiIssueGenerationOutput(flowRes.data.generateoutput, '');
      }
    } catch (flowErr) {
      console.warn('[FindingWorkpaperCard] Regeneration flow failed or timed out after 2 minutes:', flowErr);
    }

    if (isStale()) return;

    if (!candidate) {
      setIsAiLoadingLocal(false);
      setAiRegenError(AI_GENERATION_FAILED_MESSAGE);
      return;
    }

    setCandidateAiData(candidate);
    setSelectedComparisonVersions({
      updatedIssueHeader: 'candidate',
      description: 'candidate',
      rootCause: 'candidate',
      impact: 'candidate',
      recommendation: 'candidate',
      nonComplianceReferences: 'candidate',
    });

    setAiRegenError(null);
    setIsAiLoadingLocal(false);
    setIsCompareOpen(true);
  };

  const handleKeepPreviousVersion = () => {
    if (previousAiData) {
      setHasUnsavedEdits(true);
      onUpdateIssue({
        ...issue,
        title: previousAiData.updatedIssueHeader,
        issueNarrative: previousAiData.description,
        description: previousAiData.description,
        rootCause: previousAiData.rootCause,
        impact: previousAiData.impact,
        recommendation: previousAiData.recommendation,
        nonComplianceReferences: previousAiData.nonComplianceReferences ?? issue.nonComplianceReferences,
      });
    }
    setLastGeneratedParams({
      originalIssue: normalizedOriginalIssue,
      function: currentFunctionKey,
      testProcedureCode: currentTestProc,
    });
    setIsBannerDismissed(true);
    setIsCompareOpen(false);
  };

  const handleApplyAiMerge = () => {
    if (!previousAiData || !candidateAiData) {
      setIsCompareOpen(false);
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

    setHasUnsavedEdits(true);
    onUpdateIssue({
      ...issue,
      title: merged.updatedIssueHeader,
      issueNarrative: merged.description,
      description: merged.description,
      rootCause: merged.rootCause,
      impact: merged.impact,
      recommendation: merged.recommendation,
      nonComplianceReferences: merged.nonComplianceReferences ?? issue.nonComplianceReferences,
      activeAiVersionNumber: (issue.activeAiVersionNumber || 1) + 1,
    });
    setLastGeneratedParams({
      originalIssue: normalizedOriginalIssue,
      function: currentFunctionKey,
      testProcedureCode: currentTestProc,
    });
    setIsBannerDismissed(false);
    setIsCompareOpen(false);
  };

  const handleDiscardCompare = () => {
    setLastGeneratedParams({
      originalIssue: normalizedOriginalIssue,
      function: currentFunctionKey,
      testProcedureCode: currentTestProc,
    });
    setIsBannerDismissed(true);
    setIsCompareOpen(false);
  };

  const handleFieldChange = (field: keyof Issue, value: any) => {
    if (isFieldDisabled) return;
    if (field === 'originalIssue') {
      editedOriginalIssueIdsRef.current.add(issue.id);
    }
    if (field === 'testProcedureCode') {
      editedTestProcIdsRef.current.add(issue.id);
    }
    if (field === 'originalIssue' || field === 'testProcedureCode' || field === 'function') {
      setIsBannerDismissed(false);
      setAiRegenError(null);
    }
    setHasUnsavedEdits(true);
    const extraPatch: Partial<Issue> = {};
    if (field === 'issueNarrative') {
      extraPatch.description = value;
      extraPatch.issue = value;
    } else if (field === 'description') {
      extraPatch.issueNarrative = value;
      extraPatch.issue = value;
    } else if (field === 'testProcedureCode') {
      const matchedOpt = testProcedureOptions.find(
        (o) => o.value === value || (o.id && o.id === value)
      );
      (extraPatch as any).testProcedureId = matchedOpt?.id || undefined;
      if (matchedOpt?.name || matchedOpt?.label) {
        extraPatch.testProcedureTitle = matchedOpt.name || matchedOpt.label;
      }
    }
    onUpdateIssue({
      ...issue,
      ...extraPatch,
      [field]: value,
    });
  };

  const handleFieldsPatch = (patch: Partial<Issue>) => {
    if (isFieldDisabled) return;
    if (patch.originalIssue !== undefined) {
      editedOriginalIssueIdsRef.current.add(issue.id);
    }
    if (patch.testProcedureCode !== undefined) {
      editedTestProcIdsRef.current.add(issue.id);
    }
    if (
      patch.originalIssue !== undefined ||
      patch.testProcedureCode !== undefined ||
      patch.function !== undefined
    ) {
      setIsBannerDismissed(false);
      setAiRegenError(null);
    }
    setHasUnsavedEdits(true);
    onUpdateIssue({
      ...issue,
      ...patch,
    });
  };

  const runAiEvaluation = async (force = false) => {
    const titleText = issue.title || '';
    const descText = issue.issueNarrative || issue.description || issue.issue || '';
    const rootCauseText = issue.rootCause || '';
    const impactText = issue.impact || '';
    const recText = issue.recommendation || '';
    const sig = JSON.stringify([issue.id, titleText, descText, rootCauseText, impactText, recText]);

    setIsGuidelinesDrawerOpen(true);
    if (!force && aiEvaluationData && lastEvalSigRef.current === sig && !aiEvaluationError) {
      return;
    }

    setIsEvaluatingAi(true);
    setAiEvaluationError(null);
    try {
      const result = await evaluateIssueWithAi({
        auditableEntity:
          (issue as any).auditableEntity ||
          (issue as any).plant ||
          (issue as any).engagementName ||
          '',
        engagementId: issue.engagementId || issue.jobId,
        jobId: issue.jobId || issue.engagementId,
        issueId: issue.id,
        issueHeader: titleText,
        issue: descText,
        rootCause: rootCauseText,
        impact: impactText,
        recommendations: recText,
        contextFields: {
          testProcedureCode: issue.testProcedureCode || undefined,
          criticality: issue.criticality || undefined,
          function: isIT ? 'IT' : 'FinOps',
          accountableFunction: issue.accountableFunction || undefined,
          processArea: issue.processArea || issue.accountableProcessArea || undefined,
          soxReportable: issue.soxReportable || undefined,
          repeatFinding: issue.repeatFinding || undefined,
        },
        supportingContext: issue.originalIssue || undefined,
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

  // Field-level AI text formatting calling the Power Automate flow
  const handleAiRewriteField = async (
    fieldKey: string,
    action: AiRewriteAction,
    inputText?: string,
    option?: AiFormattingMenuOption
  ): Promise<string> => {
    return reformatFieldTextWithAi({
      auditableEntity:
        (issue as any).auditableEntity ||
        (issue as any).plant ||
        (issue as any).engagementName ||
        '',
      engagementId: issue.engagementId || issue.jobId,
      jobId: issue.jobId,
      issueId: issue.id,
      inputField: fieldKey,
      inputText: inputText || '',
      action,
      instruction: option?.instruction,
      formattingContextId: option?.id,
      issueHeader: issue.title,
      issue: issue.issueNarrative || issue.description,
      rootCause: issue.rootCause,
      impact: issue.impact,
      recommendations: issue.recommendation,
      technologyRelated: isIT,
    });
  };

  const renderCommentTrigger = (fieldKey: string, fieldLabel: string, isRowLevel = false) => {
    const commentsList = comments.filter((c) => c.fieldKey === fieldKey);
    const count = commentsList.length;
    const isOpen = activeCommentField === fieldKey;
    const popoverPlacement: 'up' | 'down' = 'down';

    return (
      <div className="field-comment-container" style={{ position: 'relative', display: 'inline-block' }}>
        {count > 0 ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveCommentField(isOpen ? null : fieldKey);
            }}
            title={`${count} comment${count > 1 ? 's' : ''} on ${fieldLabel}`}
            style={{
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: isRowLevel ? '2px 6px' : '2px 8px',
              borderRadius: '12px',
              backgroundColor: isOpen ? '#DBEAFE' : '#EFF6FF',
              color: '#000099',
              fontSize: 'var(--type-caption-size, 10.5px)',
              fontWeight: 700,
              transition: 'background-color 0.15s ease',
            }}
          >
            <MessageSquare style={{ width: '10px', height: '10px', color: '#000099', fill: '#000099' }} />
            <span>{count}</span>
          </button>
        ) : (
          <SharedTooltip title={`Add comment on ${fieldLabel}`} placement="top">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveCommentField(isOpen ? null : fieldKey);
              }}
              style={{
                padding: isRowLevel ? '2px 5px' : '1px 6px',
                fontSize: 'var(--type-caption-size, 9.5px)',
                fontWeight: 600,
                borderRadius: '10px',
                border: isOpen ? '1px solid #000099' : '1px dashed #CBD5E1',
                backgroundColor: isOpen ? '#EFF6FF' : '#F8FAFC',
                color: isOpen ? '#000099' : '#64748B',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
                transition: 'all 0.15s ease',
              }}
            >
              <MessageSquare style={{ width: '9px', height: '9px', color: isOpen ? '#000099' : '#94A3B8' }} />
              <span>{isRowLevel ? '' : 'Comment'}</span>
            </button>
          </SharedTooltip>
        )}

        <FieldCommentPopover
          isOpen={isOpen}
          onClose={() => setActiveCommentField(null)}
          engagementId={issue.engagementId || issue.id}
          fieldKey={fieldKey}
          fieldLabel={fieldLabel}
          comments={commentsList}
          currentUser={currentCommentUser}
          availableUsers={availableUsers}
          placement={popoverPlacement}
          onAddComment={(text, taggedUser) => {
            onAddComment?.(fieldKey, fieldLabel, text, taggedUser);
          }}
          onResolveComment={(commentId) => {
            onResolveComment?.(commentId);
          }}
        />
      </div>
    );
  };

  // If collapsed, render 36px vertical rail
  if (isCollapsed) {
    return (
      <div
        style={{
          width: '36px',
          minWidth: '36px',
          backgroundColor: '#ffffff',
          borderRight: '1px solid #CBD5E1',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: '10px',
          gap: '16px',
          userSelect: 'none',
          flexShrink: 0,
          height: '100%',
        }}
      >
        <button
          onClick={() => onToggleCollapse?.(false)}
          title="Expand Form Editor"
          style={{
            background: 'none',
            border: 'none',
            padding: '4px',
            color: '#64748B',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'color 0.15s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = '#000099')}
          onMouseLeave={(e) => (e.currentTarget.style.color = '#64748B')}
        >
          <PanelLeftOpen style={{ width: '16px', height: '16px' }} />
        </button>
        <div
          style={{
            writingMode: 'vertical-rl',
            transform: 'rotate(180deg)',
            fontSize: '10.5px',
            fontWeight: 800,
            color: '#475569',
            letterSpacing: '1px',
            whiteSpace: 'nowrap',
          }}
        >
          FORM EDITOR
        </div>
      </div>
    );
  }

  const handleSaveDraft = async () => {
    if (!canSaveDraft || saveButtonPhase === 'saving') return;

    if (savedBadgeTimerRef.current) {
      clearTimeout(savedBadgeTimerRef.current);
      savedBadgeTimerRef.current = null;
    }

    const nextDraftStatus =
      userTier === 99
        ? isTcActiveStage
          ? 'In progress TC'
          : isManagerActiveStage
            ? 'In Progress Manager'
            : isDirectorActiveStage
              ? 'In progress Director'
              : isVpActiveStage
                ? 'In progress VP'
                : 'In progress Staff'
        : deriveInProgressStatusForRole(effectiveRoleStr);

    setSaveButtonPhase('saving');
    const updatedIssue: Issue = {
      ...issue,
      status: nextDraftStatus as IssueStatus,
      currentLevel: nextDraftStatus,
      workflowRemarks: `Saved as draft (${nextDraftStatus}) by ${currentUser?.name || 'Reviewer'}`,
    };

    if (onSaveWorkpaper) {
      try {
        await onSaveWorkpaper(updatedIssue);
        if (!isMountedRef.current) return;
        setHasUnsavedEdits(false);
        setSaveButtonPhase('saved');
        savedBadgeTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setSaveButtonPhase('idle');
          }
        }, 900);
      } catch {
        if (!isMountedRef.current) return;
        setHasUnsavedEdits(true);
        setSaveButtonPhase('idle');
      }
    } else {
      setHasUnsavedEdits(false);
      onUpdateIssue(updatedIssue);
      setSaveButtonPhase('saved');
      savedBadgeTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setSaveButtonPhase('idle');
        }
      }, 900);
    }
  };

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        maxHeight: '100%',
        backgroundColor: '#ffffff',
        overflow: 'hidden',
      }}
    >
      {/* Pane 2 Top Header Toolbar Section */}
      <WorkpaperHeaderToolbar
        issue={issue}
        isExcluded={isExcluded}
        isLocked={isLocked}
        isLockedByCurrentUser={isLockedByCurrentUser}
        canEdit={canEdit}
        isCrossFunction={isCrossFunction}
        editRestrictionReason={editRestrictionReason}
        isFurtherStage={isFurtherStage}
        isStageEditable={isStageEditable}
        canSaveDraft={canSaveDraft}
        saveTooltip={saveTooltip}
        saveButtonPhase={saveButtonPhase}
        userTier={userTier}
        userRole={userRole}
        canCallBack={canCallBack}
        canPullIssue={canPullIssue}
        pullDisabledTooltip={pullDisabledTooltip}
        canSendTo={canSendTo}
        canMarkNotMyFunction={canMarkNotMyFunction}
        canExclude={canExclude}
        canInclude={canInclude}
        canShowIssueButtons={canShowIssueButtons}
        showBizTab={canViewBizTab}
        activeSectionTab={activeSectionTab}
        onTabChange={(tab) => setActiveSectionTab(tab)}
        onToggleCollapse={onToggleCollapse}
        onToggleLock={onToggleLock}
        onIncludeIssue={onIncludeIssue}
        onAdvanceWorkflow={onAdvanceWorkflow}
        onSaveDraft={handleSaveDraft}
        onOpenRemarksModal={(cfg) => setRemarksModalConfig(cfg)}
        onOpenCallback={onOpenCallback}
        onOpenPullIssue={onOpenPullIssue}
        onOpenSendTo={onOpenSendTo}
        onMarkNotAnIssue={onMarkNotAnIssue}
        onExcludeIssue={onExcludeIssue}
        onOpenLogs={onOpenLogs}
        onOpenWorkflow={onOpenWorkflow}
      />

      {/* Pane 2 Main Body */}
      <div
        className="slim-light-scrollbar"
        onFocusCapture={() => {
          if (!isLocked && canEdit && !isExcluded && onAcquireLock) {
            onAcquireLock(issue.id);
          }
        }}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '24px clamp(16px, 1.6vw, 24px) 24px clamp(16px, 1.6vw, 24px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'clamp(16px, 1.8vh, 22px)',
          backgroundColor: '#ffffff',
          scrollbarWidth: 'thin',
          scrollbarColor: '#CBD5E1 transparent',
        }}
      >
        {/* 1. PRIMARY INPUTS SECTION */}
        {(activeSectionTab === 'all' || activeSectionTab === 'basic') && (
          <WorkpaperPrimaryInputsTab
            issue={issue}
            originalIssueValue={effectiveOriginalIssue}
            originalIssueError={originalIssueValidationError}
            testProcedureError={testProcedureValidationError}
            isFieldDisabled={isFieldDisabled}
            testProcedureOptions={testProcedureOptions}
            onFieldChange={handleFieldChange}
            renderCommentTrigger={renderCommentTrigger}
          />
        )}

        {/* 2. AI GENERATED FIELDS SECTION */}
        {(activeSectionTab === 'all' || activeSectionTab === 'ai') && (
          <WorkpaperAiFieldsTab
            issue={issue}
            isFieldDisabled={isFieldDisabled}
            isRegenerateActive={isRegenerateActive}
            regenerateInactiveHint={regenerateInactiveHint}
            isAiLoadingLocal={isAiLoadingLocal}
            aiRegenError={aiRegenError}
            onDismissAiRegenError={() => setAiRegenError(null)}
            fieldRemarks={fieldRemarks}
            onFieldChange={handleFieldChange}
            onFieldRemarkChange={handleFieldRemarkChange}
            onRegenerateAi={handleRegenerateAi}
            onDismissRegenerateBanner={() => setIsBannerDismissed(true)}
            onOpenGuidelinesDrawer={() => {
              void runAiEvaluation(false);
            }}
            aiFormattingOptions={aiFormattingOptions}
            onAiRewriteField={handleAiRewriteField}
            renderCommentTrigger={renderCommentTrigger}
          />
        )}

        {/* 3. TAXONOMY & EXTENDED GOVERNANCE FIELDS (MASTER SCREENSHOT ORDER) */}
        {(activeSectionTab === 'all' || activeSectionTab === 'taxonomies') && (
          <WorkpaperTaxonomiesTab
            issue={issue}
            isFieldDisabled={isFieldDisabled}
            criticalityOptions={criticalityOptions}
            rootCauseTypeOptions={rootCauseTypeOptions}
            soxReportableOptions={soxReportableOptions}
            keyThemeOptions={keyThemeOptions}
            processAreaOptions={processAreaOptions}
            repeatFindingOptions={repeatFindingOptions}
            itAssetAccountableSectorOptions={itAssetAccountableSectorOptions}
            accountableFunctionOptions={accountableFunctionOptions}
            impactedRegionOptions={impactedRegionOptions}
            impactedSectorOptions={impactedSectorOptions}
            impactedMrcOptions={impactedMrcOptions}
            systemUsers={systemUsers}
            isUsersLoading={isUsersLoading}
            isLoadingMoreUsers={isLoadingMoreUsers}
            hasMoreUsers={hasMoreUsers}
            onSearchUsers={handleSearchUsers}
            onLoadMoreUsers={handleLoadMoreUsers}
            accountableSearch={accountableSearch}
            supportingSearch={supportingSearch}
            observerSearch={observerSearch}
            findingOwnerSearch={findingOwnerSearch}
            onFieldChange={handleFieldChange}
            onFieldsPatch={handleFieldsPatch}
            renderCommentTrigger={renderCommentTrigger}
            canAddBizOnBehalf={canAddBizOnBehalf && !(activeSectionTab === 'all' && canViewBizTab)}
            onOpenBizOnBehalf={
              activeSectionTab === 'all' && canViewBizTab
                ? undefined
                : () => handleToggleBizOnBehalf(true)
            }
          />
        )}

        {/* 4. BUSINESS MANAGEMENT RESPONSE (shown to Staff strictly read-only once filled by upper level) */}
        {(activeSectionTab === 'all' || activeSectionTab === 'biz') && canViewBizTab && (
          <WorkpaperBusinessResponseTab
            issue={issue}
            isBizResponseEmpty={isBizResponseEmpty}
            isEditingBizOnBehalf={isEditingBizOnBehalf}
            canAddBizOnBehalf={canAddBizOnBehalf}
            bizOnBehalfBlockedReason={bizOnBehalfBlockedReason}
            onToggleBizOnBehalf={handleToggleBizOnBehalf}
            currentCommentUserName={currentCommentUser.name}
            currentCommentUserRole={currentCommentUser.role}
            userRole={userRole}
            renderCommentTrigger={renderCommentTrigger}
          />
        )}
      </div>

      {/* Respond on Behalf of Business Modal */}
      <WorkpaperRespondOnBehalfDialog
        isOpen={isEditingBizOnBehalf}
        onClose={() => handleToggleBizOnBehalf(false)}
        findingTitle={issue.title || issue.testProcedureCode || issue.id || 'Finding'}
        draft={bizOnBehalfDraft}
        errors={bizOnBehalfErrors}
        onChangeDraft={setBizOnBehalfDraft}
        onClearError={(field) => setBizOnBehalfErrors((prev) => ({ ...prev, [field]: undefined }))}
        onSave={handleSaveBizOnBehalf}
      />

      {/* AI Version Compare Modal (Same Rich Text Compare Dialog as Draft Issues) */}
      <AiVersionCompareModal
        open={isCompareOpen}
        currentVersionNumber={issue.activeAiVersionNumber || 1}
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
        onKeepSelected={handleApplyAiMerge}
        onDiscard={handleDiscardCompare}
      />

      {/* Workflow Transition with Remarks Modal */}
      <WorkflowRemarksModal
        isOpen={Boolean(remarksModalConfig?.isOpen)}
        onClose={() => setRemarksModalConfig(null)}
        title={remarksModalConfig?.title || 'Workflow Transition'}
        actionLabel={remarksModalConfig?.actionLabel || 'Submit'}
        itemTitle={issue.title || issue.id}
        currentStatusText={issue.status}
        targetStatusText={remarksModalConfig?.targetStatus}
        onConfirm={async (remarks) => {
          if (!remarksModalConfig) return false;
          if (onAdvanceWorkflow) {
            return await onAdvanceWorkflow(remarksModalConfig.targetStatus, remarks);
          }
          return true;
        }}
      />

      {/* AI POV / Quality Guidelines Drawer */}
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
    </div>
  );
};