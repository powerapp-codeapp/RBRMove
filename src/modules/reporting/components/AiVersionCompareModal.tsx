import React from 'react';
import Dialog from '@mui/material/Dialog';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import { GitCompare, Check, X } from 'lucide-react';
import {
  SharedButton,
  SharedRichTextInput,
  ReferenceComponent,
} from '../../../components/shared';

export interface AiFields {
  updatedIssueHeader: string;
  description: string;
  rootCause: string;
  impact: string;
  recommendation: string;
  nonComplianceReferences: string;
}

export interface AiVersionCompareModalProps {
  open: boolean;
  currentVersionNumber: number;
  previousAiData: AiFields | null;
  candidateAiData: AiFields | null;
  selectedComparisonVersions: Record<keyof AiFields, 'candidate' | 'previous'>;
  onSelectVersion: (field: keyof AiFields, version: 'candidate' | 'previous') => void;
  onEditPreviousField: (field: keyof AiFields, value: string) => void;
  onEditCandidateField: (field: keyof AiFields, value: string) => void;
  onKeepPrevious: () => void;
  onKeepSelected: () => void;
  onDiscard: () => void;
}

const COMPARISON_FIELD_CONFIG: Array<{
  key: keyof AiFields;
  label: string;
  minHeight: number;
  isReference?: boolean;
}> = [
  { key: 'updatedIssueHeader', label: 'Issue/Finding Title', minHeight: 72 },
  { key: 'description', label: 'Issue/Finding', minHeight: 130 },
  { key: 'rootCause', label: 'Root Cause', minHeight: 100 },
  { key: 'impact', label: 'Impact', minHeight: 100 },
  { key: 'recommendation', label: 'Recommendation', minHeight: 100 },
  { key: 'nonComplianceReferences', label: 'References', minHeight: 100, isReference: true },
];

export const AiVersionCompareModal: React.FC<AiVersionCompareModalProps> = ({
  open,
  currentVersionNumber,
  previousAiData,
  candidateAiData,
  selectedComparisonVersions,
  onSelectVersion,
  onEditPreviousField,
  onEditCandidateField,
  onKeepPrevious,
  onKeepSelected,
  onDiscard,
}) => {
  return (
    <Dialog
      open={open}
      onClose={onDiscard}
      maxWidth="lg"
      fullWidth
      sx={{
        '& .MuiDialog-paper': {
          width: 'clamp(740px, 88vw, 1180px)',
          maxWidth: '95vw',
          maxHeight: '88vh',
          borderRadius: '8px',
          backgroundColor: '#FFFFFF',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        },
      }}
    >
      <DialogTitle
        sx={{
          p: '14px 24px',
          borderBottom: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '6px',
              backgroundColor: '#F0FDF4',
              border: '1px solid #BBF7D0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#15803D',
            }}
          >
            <GitCompare size={17} />
          </div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: 0 }}>
              Compare &amp; Edit AI Versions (v{currentVersionNumber} vs Candidate v{currentVersionNumber + 1})
            </h2>
            <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
              Select a version or edit content directly with rich text formatting before keeping your selection.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <SharedButton type="button" variant="outline" size="small" onClick={onKeepPrevious}>
            Keep Previous
          </SharedButton>

          <SharedButton
            type="button"
            variant="success"
            size="small"
            startIcon={<Check size={14} />}
            onClick={onKeepSelected}
          >
            Keep Selected
          </SharedButton>

          <SharedButton
            type="button"
            variant="outline"
            size="small"
            startIcon={<X size={13} />}
            onClick={onDiscard}
          >
            Discard
          </SharedButton>
        </div>
      </DialogTitle>

      <DialogContent
        className="slim-light-scrollbar"
        sx={{
          p: '0 !important',
          overflowY: 'auto',
          backgroundColor: '#F8FAFC',
        }}
      >
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {previousAiData && candidateAiData && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Column Headers (Shown once above all rows) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', padding: '0 2px' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>
                  Previous Version (v{currentVersionNumber})
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#15803D' }}>
                  Regenerated Candidate (v{currentVersionNumber + 1})
                </div>
              </div>

              {COMPARISON_FIELD_CONFIG.map(({ key, label, minHeight, isReference }) => {
                const prevText = previousAiData[key] || '';
                const candidateText = candidateAiData[key] || '';
                const choice = selectedComparisonVersions[key];

                const renderVersionBox = (
                  versionType: 'previous' | 'candidate',
                  value: string,
                  onEdit: (val: string) => void
                ) => {
                  const isSelected = choice === versionType;
                  return (
                    <div
                      onClick={() => onSelectVersion(key, versionType)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        backgroundColor: '#FFFFFF',
                        border: isSelected ? '2px solid #16A34A' : '1px solid #D8D8D8',
                        borderRadius: '8px',
                        padding: '10px',
                        boxShadow: isSelected
                          ? '0 0 0 1px #16A34A, 0 2px 6px rgba(22, 163, 74, 0.12)'
                          : '0 1px 2px rgba(15, 23, 42, 0.03)',
                        transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                        minWidth: 0,
                      }}
                    >
                      {/* Card Selection Indicator Header */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: '8px',
                          paddingBottom: '6px',
                          borderBottom: '1px solid #F1F5F9',
                          cursor: 'pointer',
                        }}
                      >
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: versionType === 'candidate' ? '#15803D' : '#334155',
                          }}
                        >
                          {versionType === 'previous'
                            ? `Previous (v${currentVersionNumber})`
                            : `Regenerated (v${currentVersionNumber + 1})`}
                        </span>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '4px',
                            backgroundColor: isSelected ? '#DCFCE7' : '#F1F5F9',
                            color: isSelected ? '#15803D' : '#64748B',
                            border: isSelected ? '1px solid #86EFAC' : '1px solid #E2E8F0',
                          }}
                        >
                          {isSelected && <Check size={11} strokeWidth={2.5} />}
                          {isSelected ? 'Selected' : 'Select'}
                        </span>
                      </div>

                      {isReference ? (
                        <ReferenceComponent
                          label=""
                          value={value}
                          onChange={(val) => {
                            onSelectVersion(key, versionType);
                            onEdit(val);
                          }}
                        />
                      ) : (
                        <SharedRichTextInput
                          value={value}
                          onChange={(val) => onEdit(val)}
                          onFocus={() => onSelectVersion(key, versionType)}
                          minHeight={minHeight}
                          placeholder={
                            versionType === 'previous'
                              ? 'Previous version...'
                              : 'Regenerated candidate...'
                          }
                          resizable
                        />
                      )}
                    </div>
                  );
                };

                return (
                  <div
                    key={key}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '13px', fontWeight: 800, color: '#1E293B' }}>{label}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                          Keeping:
                        </span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: choice === 'candidate' ? '#15803D' : '#000099',
                            backgroundColor: choice === 'candidate' ? '#F0FDF4' : '#EFF6FF',
                            border: choice === 'candidate' ? '1px solid #BBF7D0' : '1px solid #BFDBFE',
                            padding: '2px 8px',
                            borderRadius: '4px',
                          }}
                        >
                          {choice === 'candidate' ? 'Regenerated' : 'Previous'}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', alignItems: 'stretch' }}>
                      {renderVersionBox('previous', prevText, (val) => onEditPreviousField(key, val))}
                      {renderVersionBox('candidate', candidateText, (val) => onEditCandidateField(key, val))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AiVersionCompareModal;
