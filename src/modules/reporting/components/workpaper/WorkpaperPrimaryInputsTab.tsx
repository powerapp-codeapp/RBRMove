import React from 'react';
import type { Issue } from '../../../../types/dataverse.types';
import { SharedSelect } from '../../../../components/shared/inputs/SharedSelect';
import { SharedRichTextInput } from '../../../../components/shared/inputs/SharedRichTextInput';

interface WorkpaperPrimaryInputsTabProps {
  issue: Issue;
  originalIssueValue?: string;
  originalIssueError?: string;
  testProcedureError?: string;
  isFieldDisabled: boolean;
  testProcedureOptions: { value: string; label: string; id?: string; code?: string; name?: string }[];
  onFieldChange: (field: keyof Issue, value: any) => void;
  renderCommentTrigger: (fieldKey: string, fieldLabel: string) => React.ReactNode;
}

export const WorkpaperPrimaryInputsTab: React.FC<WorkpaperPrimaryInputsTabProps> = ({
  issue,
  originalIssueValue,
  originalIssueError,
  testProcedureError,
  isFieldDisabled,
  testProcedureOptions,
  onFieldChange,
  renderCommentTrigger,
}) => {
  const currentProcValue = (issue.testProcedureCode || '').trim();
  const hasMatchInOptions =
    Boolean(currentProcValue) &&
    testProcedureOptions.some((o) => o.value === currentProcValue);
  const resolvedProcOptions =
    testProcedureOptions.length > 0
      ? (currentProcValue && !hasMatchInOptions
          ? [
              {
                value: currentProcValue,
                label:
                  issue.testProcedureTitle &&
                  issue.testProcedureTitle.toLowerCase() !== currentProcValue.toLowerCase()
                    ? `${currentProcValue}: ${issue.testProcedureTitle}`
                    : currentProcValue,
              },
              ...testProcedureOptions,
            ]
          : testProcedureOptions)
      : currentProcValue
        ? [
            {
              value: currentProcValue,
              label:
                issue.testProcedureTitle &&
                issue.testProcedureTitle.toLowerCase() !== currentProcValue.toLowerCase()
                  ? `${currentProcValue}: ${issue.testProcedureTitle}`
                  : currentProcValue,
            },
          ]
        : [];

  const currentFunction = (issue.function || (issue.tech === 'FinOps' ? 'FinOps' : 'IT')) === 'FinOps'
    ? 'FinOps (Finance & Operations)'
    : 'IT (Information Technology)';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        flexShrink: 0,
      }}
    >
      {/* Row 1: Test Procedure & Function */}
      <div
        className="two-col-field-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          columnGap: '24px',
          rowGap: '16px',
        }}
      >
        <SharedSelect
          label="Test Procedure"
          value={currentProcValue}
          onChange={(val) => onFieldChange('testProcedureCode', val)}
          options={resolvedProcOptions}
          placeholder="Select Test Procedure..."
          required
          error={Boolean(testProcedureError)}
          errorMessage={testProcedureError}
          disabled={isFieldDisabled}
          extraHeaderActions={renderCommentTrigger('testProcedureCode', 'Test Procedure')}
        />

        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '4px',
            }}
          >
            <span
              style={{
                fontSize: 'var(--type-table-header-size, 12px)',
                fontWeight: 700,
                color: '#212121',
              }}
            >
              Function <span style={{ color: '#eb1700' }}>*</span>
            </span>
            {renderCommentTrigger('function', 'Function')}
          </div>

          <div
            style={{
              minHeight: '38px',
              padding: '0 12px',
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#F8FAFC',
              border: '1px solid #D8D8D8',
              borderRadius: '4px',
              fontSize: '13px',
              color: '#212121',
              cursor: 'default',
            }}
          >
            <span style={{ fontWeight: 600 }}>{currentFunction}</span>
          </div>
        </div>
      </div>

      {/* Row 2: Original Issue (Rich Text) */}
      <div>
        <SharedRichTextInput
          label="Original Issue"
          value={
            originalIssueValue !== undefined
              ? originalIssueValue
              : (issue.originalIssue || '')
          }
          onChange={(val) => onFieldChange('originalIssue', val)}
          placeholder="Detail initial audit observations, test sample exceptions, and discovered control gaps..."
          required
          error={originalIssueError}
          disabled={isFieldDisabled}
          minHeight={120}
          extraHeaderActions={renderCommentTrigger('originalIssue', 'Original Issue')}
        />
      </div>
    </div>
  );
};

