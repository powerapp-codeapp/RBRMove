import React from 'react';
import { RotateCcw, AlertTriangle, BookOpen } from 'lucide-react';
import {
  AI_REGEN_ACTIVE_MESSAGE,
  AI_REGEN_BUTTON_LABEL,
  AI_REGEN_IDLE_MESSAGE,
} from '../AiRegenerationBanner';
import { AiGenerationProgressBar, AiInlineErrorAlert } from '../AiGenerationFeedback';
import type { Issue } from '../../../../types/dataverse.types';
import { SharedAiRichTextWithReferenceInput } from '../../../../components/shared';
import { SharedButton } from '../../../../components/shared/buttons/SharedButton';
import {
  SharedAiRichTextInput,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from '../../../../components/shared/inputs/SharedAiRichTextInput';

export interface FieldRemarksState {
  title: string;
  issueNarrative: string;
  rootCause: string;
  impact: string;
  recommendation: string;
}

interface WorkpaperAiFieldsTabProps {
  issue: Issue;
  isFieldDisabled: boolean;
  isRegenerateActive: boolean;
  regenerateInactiveHint?: string;
  isAiLoadingLocal: boolean;
  aiRegenError?: string | null;
  onDismissAiRegenError?: () => void;
  fieldRemarks: FieldRemarksState;
  onFieldChange: (field: keyof Issue, value: any) => void;
  onFieldRemarkChange: (field: keyof FieldRemarksState, remark: string) => void;
  onRegenerateAi: () => void;
  onDismissRegenerateBanner: () => void;
  onOpenGuidelinesDrawer: () => void;
  aiFormattingOptions?: AiFormattingMenuOption[];
  onAiRewriteField: (
    fieldKey: string,
    action: AiRewriteAction,
    selectedText?: string,
    option?: AiFormattingMenuOption
  ) => Promise<string>;
  renderCommentTrigger: (fieldKey: string, fieldLabel: string) => React.ReactNode;
}

export const WorkpaperAiFieldsTab: React.FC<WorkpaperAiFieldsTabProps> = ({
  issue,
  isFieldDisabled,
  isRegenerateActive,
  regenerateInactiveHint,
  isAiLoadingLocal,
  aiRegenError,
  onDismissAiRegenError,
  fieldRemarks,
  onFieldChange,
  onFieldRemarkChange,
  onRegenerateAi,
  onDismissRegenerateBanner,
  onOpenGuidelinesDrawer,
  aiFormattingOptions,
  onAiRewriteField,
  renderCommentTrigger,
}) => {
  return (
    <div
      style={{
        backgroundColor: '#FAFAFA',
        borderRadius: '8px',
        boxShadow: '0 1px 4px rgba(0, 0, 0, 0.06), 0 2px 8px rgba(0, 0, 0, 0.03)',
        overflow: 'visible',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        padding: '20px',
        gap: '16px',
      }}
    >
      {/* Top Row: Regenerate Container + AI POV Button */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        {/* Always-Visible Regeneration Container */}
        <div
          style={{
            flex: 1,
            minWidth: '240px',
            backgroundColor: isRegenerateActive ? '#EFF6FF' : '#F8FAFC',
            border: isRegenerateActive ? '1px solid #BFDBFE' : '1px solid #E2E8F0',
            borderRadius: '8px',
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            boxShadow: isRegenerateActive ? '0 1px 3px rgba(0, 0, 153, 0.08)' : 'none',
            transition: 'all 0.2s ease',
          }}
        >
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flex: 1 }}>
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                backgroundColor: isRegenerateActive ? '#DBEAFE' : '#F1F5F9',
                border: isRegenerateActive ? '1px solid #93C5FD' : '1px solid #CBD5E1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isRegenerateActive ? '#000099' : '#94A3B8',
                flexShrink: 0,
              }}
            >
              {isRegenerateActive ? <AlertTriangle size={14} /> : <RotateCcw size={13} />}
            </div>
            <div>
              <div
                style={{
                  fontSize: '12.5px',
                  color: isRegenerateActive ? '#1E3A8A' : '#64748B',
                  lineHeight: 1.4,
                  fontWeight: isRegenerateActive ? 600 : 400,
                }}
              >
                {isRegenerateActive
                  ? AI_REGEN_ACTIVE_MESSAGE
                  : (regenerateInactiveHint || AI_REGEN_IDLE_MESSAGE)}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {isRegenerateActive && (
              <SharedButton
                variant="outline"
                size="small"
                onClick={onDismissRegenerateBanner}
                style={{ minHeight: '1.75rem', fontSize: '11.5px', padding: '0 12px' }}
              >
                Cancel
              </SharedButton>
            )}

            <SharedButton
              variant={isRegenerateActive ? 'primary' : 'outline'}
              size="small"
              startIcon={<RotateCcw size={12} />}
              onClick={onRegenerateAi}
              disabled={!isRegenerateActive || isAiLoadingLocal || isFieldDisabled}
              loading={isAiLoadingLocal}
              style={
                !isRegenerateActive
                  ? {
                      opacity: 0.6,
                      borderColor: '#CBD5E1',
                      color: '#94A3B8',
                      cursor: 'not-allowed',
                      backgroundColor: '#F8FAFC',
                    }
                  : undefined
              }
            >
              {isAiLoadingLocal ? 'Regenerating...' : AI_REGEN_BUTTON_LABEL}
            </SharedButton>
          </div>
        </div>

        <SharedButton
          variant="outline"
          size="small"
          startIcon={<BookOpen size={13} />}
          onClick={onOpenGuidelinesDrawer}
          style={{
            borderColor: '#000099',
            color: '#000099',
            fontWeight: 600,
            backgroundColor: '#FFFFFF',
            minHeight: '42px',
            fontSize: '11.5px',
            padding: '0 14px',
            flexShrink: 0,
          }}
        >
          AI POV
        </SharedButton>
      </div>

      {isAiLoadingLocal && (
        <div
          style={{
            padding: '10px 14px',
            backgroundColor: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '6px',
          }}
        >
          <AiGenerationProgressBar
            isLoading={isAiLoadingLocal}
            label="Regenerating Audit Finding with AI..."
            maxWidth="100%"
            compact
          />
        </div>
      )}

      <AiInlineErrorAlert message={aiRegenError} onDismiss={onDismissAiRegenError} />

      {/* Standard 5 AI Fields + References with Rich Text formatting and AI features */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* 1. Issue/Finding Title */}
        <SharedAiRichTextInput
          label="Issue/Finding Title"
          value={issue.title}
          onChange={(val) => onFieldChange('title', val)}
          remark={fieldRemarks.title}
          onRemarkChange={(r) => onFieldRemarkChange('title', r)}
          aiOptions={aiFormattingOptions}
          onAiRewrite={(action, selectedText, option) =>
            onAiRewriteField('Issue Title', action, selectedText || issue.title, option)
          }
          required
          disabled={isFieldDisabled}
          isAiLoading={isAiLoadingLocal}
          placeholder="AI generated finding title..."
          minHeight={70}
          extraHeaderActions={renderCommentTrigger('title', 'Issue Title')}
        />

        {/* 2. Issue/Finding (Combined AI Rich Text + Integrated References) */}
        <SharedAiRichTextWithReferenceInput
          label="Issue/Finding"
          value={issue.issueNarrative ?? issue.description ?? issue.issue ?? ''}
          onChange={(val) => onFieldChange('issueNarrative', val)}
          referenceLabel="References"
          referenceValue={issue.nonComplianceReferences || ''}
          onReferenceChange={(val) => onFieldChange('nonComplianceReferences', val)}
          referenceExtraHeaderActions={renderCommentTrigger('nonComplianceReferences', 'References')}
          remark={fieldRemarks.issueNarrative}
          onRemarkChange={(r) => onFieldRemarkChange('issueNarrative', r)}
          aiOptions={aiFormattingOptions}
          onAiRewrite={(action, selectedText, option) =>
            onAiRewriteField(
              'Description',
              action,
              selectedText || issue.issueNarrative || issue.description || issue.issue || '',
              option
            )
          }
          required
          disabled={isFieldDisabled}
          isAiLoading={isAiLoadingLocal}
          placeholder="AI synthesized condition narrative & standard citations..."
          minHeight={140}
          extraHeaderActions={renderCommentTrigger('issueNarrative', 'Issue/Finding')}
        />

        {/* 3. Root Cause */}
        <SharedAiRichTextInput
          label="Root Cause"
          value={issue.rootCause || ''}
          onChange={(val) => onFieldChange('rootCause', val)}
          remark={fieldRemarks.rootCause}
          onRemarkChange={(r) => onFieldRemarkChange('rootCause', r)}
          aiOptions={aiFormattingOptions}
          onAiRewrite={(action, selectedText, option) =>
            onAiRewriteField('Root Cause', action, selectedText || issue.rootCause || '', option)
          }
          required
          disabled={isFieldDisabled}
          isAiLoading={isAiLoadingLocal}
          placeholder="Underlying operational or technical root cause gap..."
          minHeight={100}
          extraHeaderActions={renderCommentTrigger('rootCause', 'Root Cause')}
        />

        {/* 4. Impact */}
        <SharedAiRichTextInput
          label="Impact"
          value={issue.impact || ''}
          onChange={(val) => onFieldChange('impact', val)}
          remark={fieldRemarks.impact}
          onRemarkChange={(r) => onFieldRemarkChange('impact', r)}
          aiOptions={aiFormattingOptions}
          onAiRewrite={(action, selectedText, option) =>
            onAiRewriteField('Impact', action, selectedText || issue.impact || '', option)
          }
          required
          disabled={isFieldDisabled}
          isAiLoading={isAiLoadingLocal}
          placeholder="Compliance, financial, or data integrity impact..."
          minHeight={100}
          extraHeaderActions={renderCommentTrigger('impact', 'Impact')}
        />

        {/* 5. Recommendation */}
        <SharedAiRichTextInput
          label="Recommendation"
          value={issue.recommendation || ''}
          onChange={(val) => onFieldChange('recommendation', val)}
          remark={fieldRemarks.recommendation}
          onRemarkChange={(r) => onFieldRemarkChange('recommendation', r)}
          aiOptions={aiFormattingOptions}
          onAiRewrite={(action, selectedText, option) =>
            onAiRewriteField('Recommendations', action, selectedText || issue.recommendation || '', option)
          }
          required
          disabled={isFieldDisabled}
          isAiLoading={isAiLoadingLocal}
          placeholder="Corrective actions and recommendations..."
          minHeight={100}
          extraHeaderActions={renderCommentTrigger('recommendation', 'Recommendation')}
        />
      </div>
    </div>
  );
};

