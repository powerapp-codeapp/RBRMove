export type CriticalityLevel = 'Critical' | 'Major' | 'Moderate' | 'Minor' | 'Informational';

export type IssueStatus =
  | 'Pending Staff'
  | 'Pending TC'
  | 'Pending Manager'
  | 'Review Completed Manager'
  | 'Ready for Director Submission'
  | 'Pending Director'
  | 'Pending Business Manager'
  | 'Pending Business'
  | 'Pending with Business'
  | 'Pending VP'
  | 'Completed'
  | 'Signed Off'
  | 'Called Back'
  | 'Excluded'
  | 'Not My Function Issue'
  | 'In progress Staff'
  | 'In progress TC'
  | 'In Progress Manager'
  | 'In progress Manager'
  | 'In progress Director'
  | 'In Progress Director'
  | 'In progress VP'
  | 'In Progress VP'
  | 'Director Completed'
  | 'Re-evaluation Staff'
  | 'Re-evaluation TC'
  | 'Re-evaluation Manager'
  | 'Re-evaluation Director'
  | 'Re-evaluation VP'
  | 'Manager Completed'
  | 'Manager Completed (Waiting for Other Issues)';

export type EngagementStatus =
  | 'Not Started'
  | 'Audit Report Inprogress'
  | 'Audit Report In Progress'
  | 'Audit Report Completed'
  | 'Executive Report Inprogress'
  | 'Executive Report In Progress'
  | 'Completed';

export interface Assessment {
  assessmentId: string;
  name: string;
  year: number;
  status: 'Open' | 'Closed' | 'Re-Opened';
}

export interface Engagement {
  id: string;
  reportId: string;
  assessmentId: string;
  title: string;
  engagement: string;
  domain: 'IT' | 'FinOps';
  leadAuditor: string;
  status: EngagementStatus;
  subStatus?: string;
  criticality: CriticalityLevel;
  totalIssuesCount?: number;
  criticalIssuesCount?: number;
  plantLocation?: string;
  businessUnit?: string;
  lastUpdated?: string;
}

export interface Assignment {
  assignmentId: string;
  engagementId: string;
  role: string;
  userIds: string[];
}

export interface TestProcedure {
  id: string;
  code: string;
  title: string;
  domain: string;
  engagementId?: string;
}

export interface IssueLock {
  isLocked: boolean;
  lockedBy: {
    userId?: string;
    name: string;
    email?: string;
    role: string;
    avatar?: string;
    avatarBg?: string;
    timestamp?: string;
    activity?: string;
  } | null;
  lockedAt: string | null;
}

export interface Issue {
  id: string;
  jobId?: string;
  engagementId: string;
  engagementName?: string;
  testProcedureCode: string;
  testProcedureId?: string;
  testProcedureTitle?: string;
  title: string;
  header?: string;
  criticality: CriticalityLevel;
  status: IssueStatus;
  reportRef?: number;
  
  // Workpaper Narrative Content
  description?: string;
  originalIssue?: string;
  issueNarrative?: string;
  issue?: string;
  rootCause?: string;
  rootCauseType?: string;
  impact?: string;
  recommendation?: string;
  mitigatingControls?: string;
  auditableEntity?: string;
  
  // Business Management Response Loop
  accountableFunction?: string;
  accountableProcessArea?: string;
  function?: string;
  processArea?: string;
  repeatFinding?: string;
  issueCauseType?: string;
  soxReportable?: string;
  businessContactId?: string;
  businessContactName?: string;
  accountableContact?: string;
  managementResponse?: string;
  remediationTargetDate?: string;
  agreedRemediationDate?: string;
  managementActionPlan?: string;
  businessManagementReason?: string;
  businessManagementResponse?: string;
  businessManagementAttachment?: string;
  businessResponseProvidedBy?: string;
  businessResponseProvidedAt?: string;
  businessResponseStatus?: 'Not Started' | 'Pending with Business' | 'Completed' | number;
  businessResponseBy?: 'Business Owner' | 'Audit Team' | number;
  businessResponseAddedOnBehalfBy?: string;
  businessResponseAddedOnBehalfRole?: string;
  businessResponseAddedOnBehalfAt?: string;

  // Active AI Version Tracking
  activeAiVersionId?: string;
  activeAiVersionNumber?: number;

  // Concurrency & Lock Mechanism
  isLocked?: boolean;
  lockedBy?: IssueLock['lockedBy'];
  lockedAt?: string | null;

  // Exclusion & Callback Mechanism
  isExcluded?: boolean;
  excludedBy?: string | null;
  excludedAt?: string | null;
  excludedTimestamp?: string | null;
  previousStatus?: string | null;
  callbackReason?: string | null;
  callbackTimestamp?: string | null;

  // Additional Finding Narrative & Governance Fields
  details?: string;
  recommendationTitle?: string;
  recommendationDetails?: string;
  workflow?: string;
  properties?: string;
  assignments?: string;
  initialAgreedRemediationDate?: string;
  revisedRemediationDate?: string;
  revisedRemedDate?: string;
  nonComplianceReferences?: string;
  summaryFinding?: string;
  auditorResponse?: string;
  mitigatingControl?: string;
  exceptionRemedComments?: string;
  exceptionRemedDate?: string;
  hasExceptionRemedDate?: boolean;
  issueType?: string;
  issueSource?: string;
  keyTheme?: string;
  itAssetAccountableSector?: string;
  impactedRegion?: string;
  impactedSector?: string;
  impactedMrc?: string;
  quarterImpacted?: string;
  primaryBusinessOwnerId?: string;
  primaryBusinessOwnerName?: string;
  secondaryBusinessOwnerIds?: string[];
  secondaryBusinessOwnerNames?: string;
  complianceObserverId?: string;
  complianceObserverName?: string;
  complianceObserverEmail?: string;
  findingOwners?: IssueOwner[];
  findingOwnerIds?: string[];
  findingOwnerNames?: string[];
  salesUsd?: number | string;
  ibtUsd?: number | string;
  netIncomeUsd?: number | string;
  totalAssetsUsd?: number | string;
  workflowRemarks?: string;
  currentLevel?: string;
  tech?: 'IT' | 'FinOps' | string;
  reportReference?: number;
  lockStatus?: boolean;
  primaryContact?: string;
  owner?: string;
  currentOwner?: string;
  currentOwnerId?: string;
  currentOwnerEmail?: string;
  createdBy?: string;
  lastEditedBy?: string;
  createdAt?: string;
  updatedAt?: string;

  unresolvedCommentsCount?: number;
}

export interface IssueAiVersion {
  versionId: string;
  issueId: string;
  versionNumber: number;
  status: 'ACTIVE' | 'PREVIOUS' | 'CANDIDATE' | 'DISCARDED';
  synthesizedHeader: string;
  synthesizedDescription: string;
  synthesizedRootCause: string;
  synthesizedImpact: string;
  synthesizedRecommendation: string;
  adoptedFieldsMap?: Record<string, number>;
  generatedByUserId: string;
  generatedAt: string;
}

export interface IssueComment {
  commentId: string;
  issueId: string;
  fieldKey: string;
  content: string;
  authorId: string;
  authorName: string;
  authorRole?: string;
  authorAvatar?: string;
  taggedUserId?: string | null;
  taggedUserName?: string | null;
  isResolved: boolean;
  resolvedById?: string | null;
  resolvedByName?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  engagementId?: string;
}

export interface AuditTrailLog {
  logId: string;
  entityName: string;
  recordId: string;
  action: string;
  fieldChanged?: string;
  logType?: number;
  logSubType?: number;
  functionType?: number;
  moduleName?: string;
  engagementId?: string;
  engagementName?: string;
  orderByExecutiveReport?: number;
  orderByEngagement?: number;
  previousState: string | null;
  newState: string | null;
  performedByUserId: string;
  performedByUserName: string;
  userRole: string;
  remarks?: string;
  timestamp: string;
}

export interface IssueOwner {
  id: string;
  ioId?: string;
  issueId: string;
  ownerId: string;
  ownerName?: string;
  ownerEmail: string;
  avatar?: string;
}

// ==============================================================================
// Executive Summary Domain & Dataverse Models (iar_executivereportses ecosystem)
// ==============================================================================

export type ExecutiveTrack = 'IT' | 'FinOps';

export type ExecutivePersonaTier = 'Staff' | 'TC' | 'Manager' | 'Director' | 'VP';

export type ExecutiveWorkflowStateFamily = 'Pending' | 'In Progress' | 'Re-evaluation' | 'Completed';

export type ExecutiveTrackStatusCode =
  | 1 | 2 | 3 | 4 | 5
  | 6 | 7 | 8 | 9 | 10
  | 11 | 12 | 13 | 14 | 15
  | 16;

export type ExecutiveOverallStatusCode = 1 | 2 | 3; // 1: Not Started, 2: In Progress, 3: Completed

export type ExecutiveTeammateStatusCode = 1 | 2 | 3; // 1: Failed, 2: Success (Pushed to Teammate), 3: Pending

export type ExecutiveCommentFieldCode = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type ExecutiveAiFieldChoiceCode =
  | 822500003 // Process Area
  | 822500005 // Objective
  | 822500006 // Background
  | 822500007 // Audit Insights
  | 822500008 // IT Issue Major
  | 822500009 // IT Issue Critical
  | 822500010 // Fin Issue Major
  | 822500011; // Fin Issue Critical

export interface ExecutiveIssueBundleItem {
  id?: string;
  header: string;
  description: string;
}

export interface ExecutiveProcessBreakdownItem {
  id?: string;
  name: string;
  critical: number;
  major: number;
  minor: number;
}

export interface ExecutiveBaselineIssueSnapshot {
  issueId: string;
  issue_header: string;
  issue: string;
  criticality: string;
  function: 'it' | 'finance';
  process_area: string;
}

export interface ExecutiveAiRequestIssueField {
  issue: string;
  criticality: string;
  function: 'it' | 'finance';
  process_area: string;
  issue_header: string;
}

export interface ExecutiveAiPayloadShape {
  scope_summary: {
    objective: string;
    background: string;
    audit_insights: string;
    process: Array<{
      name: string;
      findings: {
        critical: number;
        major: number;
        minor: number;
      };
    }>;
  };
  critical_major_issues: {
    it: {
      critical_issues: Array<{ header: string; description: string }>;
      major_issues: Array<{ header: string; description: string }>;
    };
    finance: {
      critical_issues: Array<{ header: string; description: string }>;
      major_issues: Array<{ header: string; description: string }>;
    };
  };
}

export interface ExecutiveIssueEligibilityItem {
  issue: Issue;
  issueId: string;
  title: string;
  descriptionPlain: string;
  criticality: string;
  processArea: string;
  track: ExecutiveTrack;
  isEligible: boolean;
  missingFields: string[];
  changeType?: 'added' | 'modified' | 'unchanged';
}

export interface ExecutivePreFlightAnalysis {
  hasAnyAssignments: boolean;
  hasItAssignments: boolean;
  hasFinOpsAssignments: boolean;
  isZeroIssueAudit: boolean;
  isFirstGeneration: boolean;
  requiresRegeneration: boolean;
  eligibleIssues: ExecutiveIssueEligibilityItem[];
  ineligibleIssues: ExecutiveIssueEligibilityItem[];
  addedCount: number;
  modifiedCount: number;
  removedCount: number;
}

export interface ExecutiveComment {
  commentId: string;
  executiveCommentId: string;
  executiveReportId: string;
  engagementId: string;
  fieldCode: ExecutiveCommentFieldCode;
  fieldLabel: string;
  content: string;
  authorId: string;
  authorName: string;
  taggedUserId?: string | null;
  taggedUserName?: string | null;
  isResolved: boolean;
  resolvedById?: string | null;
  resolvedByName?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface ExecutiveSummaryRecord {
  id: string; // iar_executivereportsid (GUID)
  executiveReportId: string; // iar_executivereportid
  engagementId: string;
  engagementName?: string;
  // Fields a - l
  assessmentPeriod: string;
  entitySector: string;
  entityLocation: string;
  metric: string;
  objective: string;
  processBreakdown: ExecutiveProcessBreakdownItem[];
  background: string;
  criticalIssuesIT: ExecutiveIssueBundleItem[];
  majorIssuesIT: ExecutiveIssueBundleItem[];
  criticalIssuesFinOps: ExecutiveIssueBundleItem[];
  majorIssuesFinOps: ExecutiveIssueBundleItem[];
  auditInsights: string;
  // Dual-track & lifecycle status
  execStatusCode: ExecutiveOverallStatusCode;
  execStatusLabel: string;
  itWorkflowStatusCode?: ExecutiveTrackStatusCode | null;
  itWorkflowStatusLabel?: string;
  itCurrentOwnerId?: string;
  itCurrentOwnerName?: string;
  finOpsWorkflowStatusCode?: ExecutiveTrackStatusCode | null;
  finOpsWorkflowStatusLabel?: string;
  finOpsCurrentOwnerId?: string;
  finOpsCurrentOwnerName?: string;
  // Concurrency Lock
  isLocked: boolean;
  lockedByUserId?: string;
  lockedByName?: string;
  lockedDateTime?: string | null;
  // AI Regeneration & TeamMate Seal
  issuesUpdateFlag: boolean;
  regenerationIssuesBaseline: ExecutiveBaselineIssueSnapshot[];
  latestAiResponse: ExecutiveAiPayloadShape | null;
  teammateStatusCode: ExecutiveTeammateStatusCode;
  teammateStatusLabel: string;
  isPushedToTeamMate: boolean;
  tmProcessedById?: string;
  tmProcessedByName?: string;
  tmProcessedOn?: string | null;
  modifiedOn?: string;
  createdOn?: string;
}
