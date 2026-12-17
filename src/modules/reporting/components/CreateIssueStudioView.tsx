import React from 'react';
import {
  Cpu,
  Layers,
  ChevronUp,
  ChevronDown,
  BookOpen,
  Save,
  Send,
  CheckCircle2,
} from 'lucide-react';
import {
  PageHeader,
  SharedSelect,
  SharedFieldLabel,
  SharedButton,
  SharedTooltip,
  SharedRichTextInput,
  SharedAiRichTextInput,
  SharedAiRichTextWithReferenceInput,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from '../../../components/shared';
import {
  IssueAdditionalFieldsSection,
  type IssueAdditionalFieldsState,
} from './IssueAdditionalFieldsSection';
import { AiRegenerationBanner } from './AiRegenerationBanner';
import type { AiFields } from './AiVersionCompareModal';
import type { TestProcedureOption } from './CreateIssueCompactDialog';

export interface CreateIssueStudioViewProps {
  resolvedEngagementName: string;
  onBack: () => void;
  onCancel: () => void;

  // Left column inputs
  testProcedure: string;
  onTestProcedureChange: (val: string) => void;
  testProcedureOptions: TestProcedureOption[];
  isProceduresLoading?: boolean;
  selectedFunction: 'IT' | 'FinOps';
  onFunctionChange: (func: 'IT' | 'FinOps') => void;
  testProcedureError?: string;
  originalIssue: string;
  onOriginalIssueChange: (val: string) => void;
  originalIssueError?: string;
  isAdditionalOpen: boolean;
  onToggleAdditional: () => void;
  additionalFieldsState: IssueAdditionalFieldsState;

  // Right column AI fields
  isRegenerateActive: boolean;
  regenerateInactiveHint?: string;
  isAiLoading: boolean;
  aiError?: string | null;
  onDismissAiError?: () => void;
  onDismissRegenerateBanner: () => void;
  onRegenerateAi: () => void;
  aiData: AiFields;
  onAiFieldChange: (key: keyof AiFields, val: string) => void;
  fieldRemarks: Record<keyof AiFields, string>;
  onFieldRemarkChange: (key: keyof AiFields, val: string) => void;
  aiFormattingOptions?: AiFormattingMenuOption[];
  onAiRewriteField?: (
    fieldKey: string,
    action: AiRewriteAction,
    selectedText?: string,
    option?: AiFormattingMenuOption
  ) => Promise<string>;
  onAiFormattedField?: (key: keyof AiFields) => void;

  // Footer actions
  onOpenGuidelines: () => void;
  onSaveDraft: () => void;
  onSubmitFinding: (submitIntent?: 'managerCompleted' | 'submitToBusiness') => void;
  creatorBaseRole?: string;
  isCrossFunction?: boolean;
  hasBizResponse?: boolean;
  submitDisabledReason?: string | null;
  submitToBusinessDisabledReason?: string | null;
  activeSubmitIntent?: 'managerCompleted' | 'submitToBusiness' | null;
  savePhase?: 'idle' | 'saving' | 'saved' | 'submitting' | 'submitted';
}

export const CreateIssueStudioView: React.FC<CreateIssueStudioViewProps> = ({
  resolvedEngagementName,
  onBack,
  onCancel,
  testProcedure,
  onTestProcedureChange,
  testProcedureOptions,
  isProceduresLoading = false,
  testProcedureError,
  selectedFunction,
  onFunctionChange,
  originalIssue,
  onOriginalIssueChange,
  originalIssueError,
  isAdditionalOpen,
  onToggleAdditional,
  additionalFieldsState,
  isRegenerateActive,
  regenerateInactiveHint,
  isAiLoading,
  aiError,
  onDismissAiError,
  onDismissRegenerateBanner,
  onRegenerateAi,
  aiData,
  onAiFieldChange,
  fieldRemarks,
  onFieldRemarkChange,
  aiFormattingOptions,
  onAiRewriteField,
  onAiFormattedField,
  onOpenGuidelines,
  onSaveDraft,
  onSubmitFinding,
  creatorBaseRole = 'auditor',
  isCrossFunction = false,
  hasBizResponse = false,
  submitDisabledReason = null,
  submitToBusinessDisabledReason = null,
  activeSubmitIntent = null,
  savePhase = 'idle',
}) => {
  const isSaveBusy = savePhase === 'saving' || savePhase === 'submitting' || savePhase === 'saved' || savePhase === 'submitted';
  const isSubmitHidden = creatorBaseRole === 'director' || creatorBaseRole === 'vp' || creatorBaseRole === 'unknown' || creatorBaseRole === 'primary-business-contact';
  const crossFunctionTooltip = `Cross-function finding (${selectedFunction}): only ${selectedFunction} reviewers can submit this issue forward.`;
  const submitLabel =
    creatorBaseRole === 'team-coordinator'
      ? 'Submit to Manager'
      : creatorBaseRole === 'manager'
        ? 'Submit Issue'
        : 'Submit to TC';
  const isPrimarySubmitDisabled =
    isAiLoading || isSaveBusy || isCrossFunction || Boolean(submitDisabledReason);
  const isSubmitToBizDisabled =
    isAiLoading || isSaveBusy || isCrossFunction || Boolean(submitToBusinessDisabledReason);
  return (
    <div
      className="create-issue-studio-root"
      style={{
        position: 'fixed',
        top: 'var(--header-total-height, 71px)',
        left: 0,
        right: 0,
        bottom: 0,
        width: '100vw',
        height: 'calc(100vh - var(--header-total-height, 71px))',
        zIndex: 990,
        backgroundColor: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Standardized Studio Header Toolbar */}
      <PageHeader
        onBack={onBack}
        backTitle="Back"
        title={resolvedEngagementName || 'Engagement'}
      />

      {/* Studio Body: Two Column Split Layout */}
      <div
        style={{
          display: 'flex',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          backgroundColor: '#FFFFFF',
          position: 'relative',
        }}
      >
        {/* ------------------------------------------------------------------- */}
        {/* LEFT COLUMN: MANUAL ENTRY & ALL WORKPAPER CONTEXT                   */}
        {/* ------------------------------------------------------------------- */}
        <div
          className="slim-light-scrollbar"
          style={{
            flex: '0 0 50%',
            width: '50%',
            height: '100%',
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            backgroundColor: '#FFFFFF',
            borderRight: '1px solid #E2E8F0',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              padding: '24px 24px 40px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
            }}
          >
            {/* Row 1: Test Procedure & Function */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 0.75fr)', gap: '16px', alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <SharedSelect
                  label="Test Procedure"
                  value={testProcedure}
                  onChange={(val) => onTestProcedureChange(val as string)}
                  options={testProcedureOptions.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                  loading={isProceduresLoading}
                  placeholder={
                    isProceduresLoading
                      ? 'Loading active procedures...'
                      : testProcedureOptions.length === 0
                        ? 'No active procedures found'
                        : 'Select Test Procedure'
                  }
                  required
                  error={Boolean(testProcedureError)}
                  errorMessage={testProcedureError}
                />
              </div>

              <div>
                <SharedFieldLabel label="Function" required />
                <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => onFunctionChange('IT')}
                    style={{
                      flex: 1,
                      height: '36px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: selectedFunction === 'IT' ? '1.5px solid #000099' : '1px solid #CBD5E1',
                      backgroundColor: selectedFunction === 'IT' ? '#EFF6FF' : '#FFFFFF',
                      color: selectedFunction === 'IT' ? '#000099' : '#475569',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    <Cpu size={14} />
                    <span>IT</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onFunctionChange('FinOps')}
                    style={{
                      flex: 1,
                      height: '36px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: selectedFunction === 'FinOps' ? '1.5px solid #000099' : '1px solid #CBD5E1',
                      backgroundColor: selectedFunction === 'FinOps' ? '#EFF6FF' : '#FFFFFF',
                      color: selectedFunction === 'FinOps' ? '#000099' : '#475569',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    <Layers size={14} />
                    <span>FinOps</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2: Original Issue (Rich Text) */}
            <div>
              <SharedRichTextInput
                label="Original Issue"
                value={originalIssue}
                onChange={onOriginalIssueChange}
                placeholder="Enter observation notes, sampled exceptions, or discovered variance..."
                required
                error={originalIssueError}
                minHeight={120}
              />
            </div>

            {/* Collapsible Additional Fields Drawer */}
            <div
              style={{
                border: '1px solid #EAEAEA',
                borderRadius: '6px',
                backgroundColor: '#FAFAFA',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                onClick={onToggleAdditional}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#334155',
                }}
              >
                <span>Additional Fields</span>
                {isAdditionalOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {isAdditionalOpen && (
                <div style={{ padding: '14px', borderTop: '1px solid #EAEAEA' }}>
                  <IssueAdditionalFieldsSection state={additionalFieldsState} isNested={true} />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------------------- */}
        {/* RIGHT COLUMN: AI GENERATED FIELDS RECTANGULAR CONTAINER            */}
        {/* ------------------------------------------------------------------- */}
        <div
          style={{
            flex: '0 0 50%',
            width: '50%',
            height: '100%',
            minHeight: 0,
            overflow: 'hidden',
            backgroundColor: '#FFFFFF',
            padding: '20px 24px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              backgroundColor: '#F8F9FA',
              border: '1px solid #E2E8F0',
              borderRadius: '8px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              minHeight: 0,
              overflow: 'hidden',
            }}
          >
            {/* Scrollable Container for AI fields */}
            <div
              className="slim-light-scrollbar"
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {/* Always-Visible Regeneration Container */}
              <AiRegenerationBanner
                isRegenerateActive={isRegenerateActive}
                inactiveHint={regenerateInactiveHint}
                isAiLoading={isAiLoading}
                aiError={aiError}
                onDismissAiError={onDismissAiError}
                onDismiss={onDismissRegenerateBanner}
                onRegenerate={onRegenerateAi}
              />

              {/* 5 Core AI Fields + References with Rich Text formatting and AI features */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Field 1: Issue/Finding Title */}
                <SharedAiRichTextInput
                  label="Issue/Finding Title"
                  value={aiData.updatedIssueHeader}
                  onChange={(v) => onAiFieldChange('updatedIssueHeader', v)}
                  remark={fieldRemarks.updatedIssueHeader}
                  onRemarkChange={(r) => onFieldRemarkChange('updatedIssueHeader', r)}
                  aiOptions={aiFormattingOptions}
                  onAiRewrite={
                    onAiRewriteField
                      ? (action, selectedText, option) =>
                          onAiRewriteField(
                            'Issue Title',
                            action,
                            selectedText || aiData.updatedIssueHeader,
                            option
                          )
                      : undefined
                  }
                  onAcceptAiProposal={() => onAiFormattedField?.('updatedIssueHeader')}
                  required
                  isAiLoading={isAiLoading}
                  placeholder="AI generated finding title..."
                  minHeight={70}
                />

                {/* Field 2: Issue/Finding (Combined AI Rich Text + Integrated References) */}
                <SharedAiRichTextWithReferenceInput
                  label="Issue/Finding"
                  value={aiData.description}
                  onChange={(v) => onAiFieldChange('description', v)}
                  referenceLabel="References"
                  referenceValue={aiData.nonComplianceReferences}
                  onReferenceChange={(v) => onAiFieldChange('nonComplianceReferences', v)}
                  remark={fieldRemarks.description}
                  onRemarkChange={(r) => onFieldRemarkChange('description', r)}
                  aiOptions={aiFormattingOptions}
                  onAiRewrite={
                    onAiRewriteField
                      ? (action, selectedText, option) =>
                          onAiRewriteField(
                            'Description',
                            action,
                            selectedText || aiData.description,
                            option
                          )
                      : undefined
                  }
                  onAcceptAiProposal={() => onAiFormattedField?.('description')}
                  required
                  isAiLoading={isAiLoading}
                  placeholder="Synthesized condition narrative and standard citations..."
                  minHeight={140}
                />

                {/* Field 3: Root Cause */}
                <SharedAiRichTextInput
                  label="Root Cause"
                  value={aiData.rootCause}
                  onChange={(v) => onAiFieldChange('rootCause', v)}
                  remark={fieldRemarks.rootCause}
                  onRemarkChange={(r) => onFieldRemarkChange('rootCause', r)}
                  aiOptions={aiFormattingOptions}
                  onAiRewrite={
                    onAiRewriteField
                      ? (action, selectedText, option) =>
                          onAiRewriteField(
                            'Root Cause',
                            action,
                            selectedText || aiData.rootCause,
                            option
                          )
                      : undefined
                  }
                  onAcceptAiProposal={() => onAiFormattedField?.('rootCause')}
                  required
                  isAiLoading={isAiLoading}
                  placeholder="Underlying operational or technical root cause gap..."
                  minHeight={100}
                />

                {/* Field 4: Impact */}
                <SharedAiRichTextInput
                  label="Impact"
                  value={aiData.impact}
                  onChange={(v) => onAiFieldChange('impact', v)}
                  remark={fieldRemarks.impact}
                  onRemarkChange={(r) => onFieldRemarkChange('impact', r)}
                  aiOptions={aiFormattingOptions}
                  onAiRewrite={
                    onAiRewriteField
                      ? (action, selectedText, option) =>
                          onAiRewriteField(
                            'Impact',
                            action,
                            selectedText || aiData.impact,
                            option
                          )
                      : undefined
                  }
                  onAcceptAiProposal={() => onAiFormattedField?.('impact')}
                  required
                  isAiLoading={isAiLoading}
                  placeholder="Compliance, financial, or data integrity impact..."
                  minHeight={100}
                />

                {/* Field 5: Recommendation */}
                <SharedAiRichTextInput
                  label="Recommendation"
                  value={aiData.recommendation}
                  onChange={(v) => onAiFieldChange('recommendation', v)}
                  remark={fieldRemarks.recommendation}
                  onRemarkChange={(r) => onFieldRemarkChange('recommendation', r)}
                  aiOptions={aiFormattingOptions}
                  onAiRewrite={
                    onAiRewriteField
                      ? (action, selectedText, option) =>
                          onAiRewriteField(
                            'Recommendations',
                            action,
                            selectedText || aiData.recommendation,
                            option
                          )
                      : undefined
                  }
                  onAcceptAiProposal={() => onAiFormattedField?.('recommendation')}
                  required
                  isAiLoading={isAiLoading}
                  placeholder="Corrective action recommendations..."
                  minHeight={100}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Studio Footer: Full-Width Fixed Bottom Bar */}
      <div
        style={{
          height: '56px',
          minHeight: '56px',
          backgroundColor: '#FFFFFF',
          borderTop: '1px solid #D8D8D8',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          padding: '0 24px',
          gap: '12px',
          boxShadow: '0 -2px 6px rgba(0,0,0,0.04)',
          flexShrink: 0,
        }}
      >
        <SharedButton variant="outline" onClick={onCancel} disabled={isSaveBusy}>
          Cancel
        </SharedButton>

        <SharedTooltip title="View field-by-field drafting guidelines, PEF compliance, and acronym definitions" placement="top">
          <span>
            <SharedButton
              variant="outline"
              startIcon={<BookOpen size={14} />}
              onClick={onOpenGuidelines}
              disabled={isSaveBusy}
            >
              AI POV
            </SharedButton>
          </span>
        </SharedTooltip>

        {!isSubmitHidden && (creatorBaseRole !== 'manager' || hasBizResponse) && (
          <SharedTooltip
            title={
              isCrossFunction
                ? crossFunctionTooltip
                : submitDisabledReason ||
                  (creatorBaseRole === 'manager'
                    ? 'Mark finding review as Manager Completed'
                    : 'Advance finding to next review tier')
            }
            placement="top"
          >
            <span>
              <SharedButton
                variant={
                  savePhase === 'submitted' &&
                  (creatorBaseRole !== 'manager' || activeSubmitIntent === 'managerCompleted')
                    ? 'success'
                    : 'outline'
                }
                loading={
                  savePhase === 'submitting' &&
                  (creatorBaseRole !== 'manager' || activeSubmitIntent === 'managerCompleted')
                }
                startIcon={
                  savePhase === 'submitted' &&
                  (creatorBaseRole !== 'manager' || activeSubmitIntent === 'managerCompleted') ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <Send size={14} />
                  )
                }
                onClick={() =>
                  onSubmitFinding(creatorBaseRole === 'manager' ? 'managerCompleted' : undefined)
                }
                disabled={isPrimarySubmitDisabled}
              >
                {savePhase === 'submitting' &&
                (creatorBaseRole !== 'manager' || activeSubmitIntent === 'managerCompleted')
                  ? 'Submitting...'
                  : savePhase === 'submitted' &&
                      (creatorBaseRole !== 'manager' || activeSubmitIntent === 'managerCompleted')
                    ? 'Submitted'
                    : submitLabel}
              </SharedButton>
            </span>
          </SharedTooltip>
        )}

        {!isSubmitHidden && creatorBaseRole === 'manager' && (
          <SharedTooltip
            title={
              isCrossFunction
                ? crossFunctionTooltip
                : submitToBusinessDisabledReason ||
                  'Route finding to Business Manager for Management Response'
            }
            placement="top"
          >
            <span>
              <SharedButton
                variant={
                  savePhase === 'submitted' && activeSubmitIntent === 'submitToBusiness'
                    ? 'success'
                    : 'outline'
                }
                loading={savePhase === 'submitting' && activeSubmitIntent === 'submitToBusiness'}
                startIcon={
                  savePhase === 'submitted' && activeSubmitIntent === 'submitToBusiness' ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <Send size={14} />
                  )
                }
                onClick={() => onSubmitFinding('submitToBusiness')}
                disabled={isSubmitToBizDisabled}
              >
                {savePhase === 'submitting' && activeSubmitIntent === 'submitToBusiness'
                  ? 'Submitting...'
                  : savePhase === 'submitted' && activeSubmitIntent === 'submitToBusiness'
                    ? 'Submitted'
                    : 'Submit to Business'}
              </SharedButton>
            </span>
          </SharedTooltip>
        )}

        <SharedTooltip title="Add finding directly into your current review tier queue" placement="top">
          <span>
            <SharedButton
              variant={savePhase === 'saved' ? 'success' : 'primary'}
              loading={savePhase === 'saving'}
              startIcon={savePhase === 'saved' ? <CheckCircle2 size={14} /> : <Save size={14} />}
              onClick={onSaveDraft}
              disabled={isAiLoading || isSaveBusy}
            >
              {savePhase === 'saving'
                ? 'Adding...'
                : savePhase === 'saved'
                  ? 'Added'
                  : 'Add Issue'}
            </SharedButton>
          </span>
        </SharedTooltip>
      </div>
    </div>
  );
};

export default CreateIssueStudioView;

