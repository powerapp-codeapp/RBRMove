import type { Issue } from '../../../types/dataverse.types';
import { stripHtmlToText } from '../../../utils/richTextUtils';

export interface Stage2ValidationResult {
  isValid: boolean;
  missingFields: { key: string; label: string }[];
}

export interface AiIssueBaseInputsValidation {
  isValid: boolean;
  hasValidTestProcedure: boolean;
  hasValidFunction: boolean;
  hasValidOriginalIssue: boolean;
  normalizedTestProcedure: string;
  normalizedFunction: 'IT' | 'FinOps' | null;
  normalizedOriginalIssue: string;
  missingFields: string[];
}

const PLACEHOLDER_TEST_PROCEDURES = new Set([
  'select',
  'select...',
  'select test procedure',
  'select test procedure...',
  'none',
  'n/a',
]);

/**
 * Normalizes a finding Function value strictly into 'IT' | 'FinOps' | null.
 */
export function normalizeAiIssueFunction(functionValue?: string | null): 'IT' | 'FinOps' | null {
  const upper = String(functionValue || '').trim().toUpperCase();
  if (!upper) return null;
  if (upper.includes('FINOPS') || upper.includes('FIN')) return 'FinOps';
  if (upper === 'IT' || /\bIT\b/.test(upper) || upper.includes('INFORMATION TECHNOLOGY')) return 'IT';
  return null;
}

/**
 * Checks whether Original Issue plain text contains meaningful content (not empty HTML, whitespace, or punctuation-only).
 */
export function isValidOriginalIssueText(value?: string | null): boolean {
  const plain = stripHtmlToText(value).trim();
  if (!plain) return false;
  return /[\p{L}\p{N}]/u.test(plain);
}

/**
 * Validates the 3 mandatory AI generation/regeneration inputs:
 * Test Procedure, Function (IT / FinOps), and Original Issue.
 */
export function validateAiIssueBaseInputs(params: {
  testProcedure?: string | null;
  functionValue?: string | null;
  originalIssue?: string | null;
  validTestProcedureValues?: string[];
}): AiIssueBaseInputsValidation {
  const normalizedTestProcedure = String(params.testProcedure || '').trim();
  const isPlaceholderProc = PLACEHOLDER_TEST_PROCEDURES.has(normalizedTestProcedure.toLowerCase());
  const matchesOption =
    !params.validTestProcedureValues ||
    params.validTestProcedureValues.length === 0 ||
    params.validTestProcedureValues.some(
      (opt) => String(opt || '').trim().toLowerCase() === normalizedTestProcedure.toLowerCase()
    );
  const hasValidTestProcedure = Boolean(normalizedTestProcedure) && !isPlaceholderProc && matchesOption;

  const normalizedFunction = normalizeAiIssueFunction(params.functionValue);
  const hasValidFunction = normalizedFunction !== null;

  const normalizedOriginalIssue = stripHtmlToText(params.originalIssue).trim();
  const hasValidOriginalIssue = isValidOriginalIssueText(params.originalIssue);

  const missingFields: string[] = [];
  if (!hasValidTestProcedure) missingFields.push('Test Procedure');
  if (!hasValidFunction) missingFields.push('Function');
  if (!hasValidOriginalIssue) missingFields.push('Original Issue');

  return {
    isValid: hasValidTestProcedure && hasValidFunction && hasValidOriginalIssue,
    hasValidTestProcedure,
    hasValidFunction,
    hasValidOriginalIssue,
    normalizedTestProcedure,
    normalizedFunction,
    normalizedOriginalIssue,
    missingFields,
  };
}

export const TBD_RATING_SUBMISSION_ERROR = 'Please choose the rating except TBD for submission.';

export function isTbdRating(rating?: string | null): boolean {
  return String(rating || '').trim().toUpperCase() === 'TBD';
}

export function isValidSubmissionRating(rating?: string | null): boolean {
  const clean = String(rating || '').trim();
  return Boolean(clean) && !isTbdRating(clean);
}

/**
 * Checks whether rich text / HTML content contains meaningful non-whitespace characters.
 */
export function hasMandatoryFieldContent(value?: string | null): boolean {
  return stripHtmlToText(value).trim().length > 0;
}

/**
 * Validates the 5 mandatory narrative AI fields required on any finding submission
 * (Staff, TC, Manager, Director, VP):
 * Issue/Finding Title, Issue/Finding, Root Cause, Impact, and Recommendation.
 * References may legitimately remain blank.
 */
export function validateMandatoryAiFields(fields: {
  title?: string | null;
  description?: string | null;
  rootCause?: string | null;
  impact?: string | null;
  recommendation?: string | null;
}): Stage2ValidationResult {
  const missing: { key: string; label: string }[] = [];

  if (!hasMandatoryFieldContent(fields.title)) {
    missing.push({ key: 'title', label: 'Issue/Finding Title' });
  }
  if (!hasMandatoryFieldContent(fields.description)) {
    missing.push({ key: 'issueNarrative', label: 'Issue/Finding' });
  }
  if (!hasMandatoryFieldContent(fields.rootCause)) {
    missing.push({ key: 'rootCause', label: 'Root Cause' });
  }
  if (!hasMandatoryFieldContent(fields.impact)) {
    missing.push({ key: 'impact', label: 'Impact' });
  }
  if (!hasMandatoryFieldContent(fields.recommendation)) {
    missing.push({ key: 'recommendation', label: 'Recommendation' });
  }

  return {
    isValid: missing.length === 0,
    missingFields: missing,
  };
}

/**
 * Extracts and validates the 5 mandatory narrative AI fields from an Issue object.
 */
export function getIssueMandatoryAiFields(issue?: Partial<Issue> | null): Stage2ValidationResult {
  return validateMandatoryAiFields({
    title: issue?.title ?? (issue as any)?.updatedIssueHeader ?? (issue as any)?.header,
    description: issue?.issueNarrative ?? issue?.description ?? issue?.issue,
    rootCause: issue?.rootCause,
    impact: issue?.impact,
    recommendation: issue?.recommendation ?? (issue as any)?.recommendations,
  });
}

export interface RemediationDateValidationResult {
  isValid: boolean;
  isInitialPast: boolean;
  isRevisedPast: boolean;
  errorMessage: string | null;
}

/**
 * Returns today's local calendar date formatted as YYYY-MM-DD.
 */
export function getTodayLocalIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Normalizes a date input or ISO timestamp string into YYYY-MM-DD for calendar comparisons.
 */
export function normalizeToDateOnly(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() < 1753) return '';
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns true if the given filled date string represents a calendar date earlier than today.
 */
export function isPastDate(raw?: string | null): boolean {
  const normalized = normalizeToDateOnly(raw);
  if (!normalized) return false;
  return normalized < getTodayLocalIsoDate();
}

/**
 * Validates that Initial Agreed Remediation Date and Revised Remediation Date are not in the past whenever filled.
 */
export function validateRemediationDates(dates: {
  initialAgreedRemediationDate?: string | null;
  revisedRemediationDate?: string | null;
}): RemediationDateValidationResult {
  const isInitialPast = isPastDate(dates.initialAgreedRemediationDate);
  const isRevisedPast = isPastDate(dates.revisedRemediationDate);

  let errorMessage: string | null = null;
  if (isInitialPast && isRevisedPast) {
    errorMessage = 'Initial agreed remediation date and Revised Remediation date cannot be past dates.';
  } else if (isInitialPast) {
    errorMessage = 'Initial agreed remediation date cannot be a past date.';
  } else if (isRevisedPast) {
    errorMessage = 'Revised Remediation date cannot be a past date.';
  }

  return {
    isValid: !isInitialPast && !isRevisedPast,
    isInitialPast,
    isRevisedPast,
    errorMessage,
  };
}

/**
 * Validates Agreed & Revised Remediation Dates extracted from an Issue record.
 */
export function getIssueRemediationDatesValidation(
  issue?: Partial<Issue> | null
): RemediationDateValidationResult {
  const initialDate =
    issue?.initialAgreedRemediationDate !== undefined && issue.initialAgreedRemediationDate !== null
      ? issue.initialAgreedRemediationDate
      : issue?.agreedRemediationDate !== undefined && issue.agreedRemediationDate !== null
        ? issue.agreedRemediationDate
        : issue?.remediationTargetDate;
  const revisedDate =
    issue?.revisedRemediationDate !== undefined && issue.revisedRemediationDate !== null
      ? issue.revisedRemediationDate
      : issue?.exceptionRemedDate;

  return validateRemediationDates({
    initialAgreedRemediationDate: initialDate,
    revisedRemediationDate: revisedDate,
  });
}

export type IssueWorkflowGate = 'base' | 'submitToBusiness' | 'managerCompleted';

export interface IssueGateValidationResult {
  isValid: boolean;
  missingFields: { key: string; label: string }[];
  dateError: string | null;
  errorMessage: string | null;
}

function hasAccountableContactValue(issue: Partial<Issue>): boolean {
  return Boolean(
    (issue.primaryBusinessOwnerId && issue.primaryBusinessOwnerId.trim()) ||
      (issue.primaryBusinessOwnerName && issue.primaryBusinessOwnerName.trim()) ||
      (issue.businessContactId && issue.businessContactId.trim()) ||
      (issue.businessContactName && issue.businessContactName.trim()) ||
      (issue.accountableContact && issue.accountableContact.trim()) ||
      ((issue as any).primaryOwner && String((issue as any).primaryOwner).trim()) ||
      ((issue as any).primaryContact && String((issue as any).primaryContact).trim())
  );
}

function hasProcessAreaValue(issue: Partial<Issue>): boolean {
  return Boolean(
    (issue.processArea && issue.processArea.trim()) ||
      (issue.accountableProcessArea && issue.accountableProcessArea.trim()) ||
      ((issue as any).issueProcessArea && String((issue as any).issueProcessArea).trim())
  );
}

function isValidSoxReportableValue(soxReportable?: string | null): boolean {
  const clean = String(soxReportable || '').trim();
  return Boolean(clean) && !isTbdRating(clean);
}

/**
 * Validates progressive workflow mandatory gates uniformly across Create Issue,
 * Manual Save / Auto-Save, Staff/TC/Manager Submit, Pull Issue, and Report Submit/Sign-Off:
 * - 'base': Test Procedure, Function, Original Issue, 5 narrative AI fields (References optional), non-past dates
 * - 'submitToBusiness': 'base' + Accountable Contact (no Agreed Remediation Date required)
 * - 'managerCompleted': 'base' + SOX Reportable (!TBD) + Criticality (!TBD) + Accountable Contact + Management Response + Agreed Remediation Date + Process Area (Accountable Function optional)
 */
export function validateIssueWorkflowGate(
  issue?: Partial<Issue> | null,
  gate: IssueWorkflowGate = 'base'
): IssueGateValidationResult {
  if (!issue) {
    return {
      isValid: false,
      missingFields: [{ key: 'issue', label: 'Issue record' }],
      dateError: null,
      errorMessage: 'Mandatory fields Issue record is empty',
    };
  }

  const missing: { key: string; label: string }[] = [];

  // 1. Base AI inputs: Test Procedure, Function, Original Issue
  const baseCheck = validateAiIssueBaseInputs({
    testProcedure:
      issue.testProcedureCode ||
      (issue as any).testProcedure ||
      issue.testProcedureTitle ||
      issue.testProcedureId,
    functionValue: issue.function || (issue as any).functionType,
    originalIssue:
      issue.originalIssue ||
      (issue as any).descriptionInitial ||
      issue.description,
  });

  if (!baseCheck.hasValidTestProcedure) missing.push({ key: 'testProcedure', label: 'Test procedure' });
  if (!baseCheck.hasValidFunction) missing.push({ key: 'function', label: 'Function' });
  if (!baseCheck.hasValidOriginalIssue) missing.push({ key: 'originalIssue', label: 'Original issue' });

  // 2. All 5 narrative AI generated fields (References optional)
  const aiCheck = getIssueMandatoryAiFields(issue);
  for (const field of aiCheck.missingFields) {
    missing.push(field);
  }

  // 3. Submit to Business & Manager Completed gates
  if (gate === 'submitToBusiness' || gate === 'managerCompleted') {
    if (!hasAccountableContactValue(issue)) {
      missing.push({ key: 'primaryBusinessOwner', label: 'Accountable contact' });
    }
  }

  // 4. Manager Completed & Report-level gates (RL4)
  if (gate === 'managerCompleted') {
    if (isTbdRating(issue.soxReportable)) {
      missing.push({ key: 'soxReportable', label: 'SOX Reportable (except TBD)' });
    } else if (!isValidSoxReportableValue(issue.soxReportable)) {
      missing.push({ key: 'soxReportable', label: 'SOX Reportable' });
    }

    if (isTbdRating(issue.criticality)) {
      missing.push({ key: 'criticality', label: 'Criticality (except TBD)' });
    } else if (!isValidSubmissionRating(issue.criticality)) {
      missing.push({ key: 'criticality', label: 'Criticality' });
    }

    const mgmtResponse = issue.businessManagementResponse || issue.managementResponse;
    if (!hasMandatoryFieldContent(mgmtResponse)) {
      missing.push({ key: 'managementResponse', label: 'Management response' });
    }

    const agreedDate = normalizeToDateOnly(
      issue.initialAgreedRemediationDate ??
        issue.agreedRemediationDate ??
        issue.remediationTargetDate
    );
    if (!agreedDate) {
      missing.push({ key: 'agreedRemediationDate', label: 'Agreed remediation date' });
    }

    if (!hasProcessAreaValue(issue)) {
      missing.push({ key: 'processArea', label: 'Process Area' });
    }
  }

  // 5. Non-past remediation dates guard (whenever filled)
  const dateValidation = getIssueRemediationDatesValidation(issue);
  const dateError = dateValidation.isValid ? null : dateValidation.errorMessage;

  const missingLabels = missing.map((f) => f.label);
  const errorMessage =
    missingLabels.length > 0
      ? `Mandatory field(s) missing: ${missingLabels.join(', ')}${dateError ? ` (${dateError})` : ''}`
      : dateError;

  return {
    isValid: missing.length === 0 && !dateError,
    missingFields: missing,
    dateError,
    errorMessage,
  };
}

export function validateBaseIssueGate(issue?: Partial<Issue> | null): IssueGateValidationResult {
  return validateIssueWorkflowGate(issue, 'base');
}

export function validateSubmitToBusinessGate(issue?: Partial<Issue> | null): IssueGateValidationResult {
  return validateIssueWorkflowGate(issue, 'submitToBusiness');
}

export function validateManagerCompletedGate(issue?: Partial<Issue> | null): IssueGateValidationResult {
  return validateIssueWorkflowGate(issue, 'managerCompleted');
}

/**
 * Legacy Stage 2 validator retained for compatibility — delegates to Manager Completed gate.
 */
export function validateManagerSubmissionGate(issue: Issue): Stage2ValidationResult {
  const res = validateManagerCompletedGate(issue);
  return {
    isValid: res.isValid,
    missingFields: res.missingFields,
  };
}

export interface PullIssueValidationResult {
  isValid: boolean;
  missingFields: string[];
  errorMessage: string | null;
}

/**
 * Validates mandatory fields required before pulling an issue forward (PI-04):
 * Enforces Base mandatory fields only across all pull tiers (skips Manager-bundling fields).
 * Returns exact error copy: "Mandatory fields <field name> is empty".
 */
export function validatePullIssueFields(
  issue?: Partial<Issue> | null,
  _targetTier: number = 2
): PullIssueValidationResult {
  const baseRes = validateBaseIssueGate(issue);
  const missingLabels = baseRes.missingFields.map((f) => f.label);
  let errorMessage: string | null = null;
  if (missingLabels.length > 0) {
    errorMessage = `Mandatory fields ${missingLabels.join(', ')} is empty`;
  } else if (baseRes.dateError) {
    errorMessage = baseRes.dateError;
  }

  return {
    isValid: baseRes.isValid,
    missingFields: missingLabels,
    errorMessage,
  };
}
