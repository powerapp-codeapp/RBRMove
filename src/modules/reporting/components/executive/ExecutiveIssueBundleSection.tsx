import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  SharedAiRichTextInput,
  SharedAiTextInput,
  SharedTooltip,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from '../../../../components/shared';
import type { ExecutiveIssueBundleItem } from '../../../../types/dataverse.types';

export interface ExecutiveIssueBundleSectionProps {
  sectionTitle: string;
  severityTone: 'critical' | 'major';
  items: ExecutiveIssueBundleItem[];
  onChange: (nextItems: ExecutiveIssueBundleItem[]) => void;
  aiOptions?: AiFormattingMenuOption[];
  onAiFormatField?: (
    boxKind: 'header' | 'description',
    action: AiRewriteAction,
    text: string,
    option?: AiFormattingMenuOption
  ) => void | string | Promise<void | string>;
  remark?: string;
  onRemarkChange?: (nextRemark: string) => void;
  headerCommentTrigger?: React.ReactNode;
  onFocusField?: () => void;
  disabled?: boolean;
  readOnly?: boolean;
}

/**
 * Renders one of the 4 Executive Summary issue bundle sections (`h`–`k`):
 * - Hidden completely when 0 issues exist in that track/severity bucket (Q3).
 * - Exposes section-level Comment and AI Feedback triggers (no per-issue comment icons per Q5).
 * - Groups each issue in a unified card with unlabeled Header Text Box + unlabeled Rich Text Description Box.
 */
export const ExecutiveIssueBundleSection: React.FC<ExecutiveIssueBundleSectionProps> = ({
  sectionTitle,
  severityTone,
  items,
  onChange,
  aiOptions,
  onAiFormatField,
  remark = '',
  onRemarkChange,
  headerCommentTrigger,
  onFocusField,
  disabled = false,
  readOnly = false,
}) => {
  const isEditable = !disabled && !readOnly;
  const [isRemarkOpen, setIsRemarkOpen] = useState(false);
  const [localRemark, setLocalRemark] = useState(remark);

  const toggleRemarkPanel = () => {
    setIsRemarkOpen((prev) => {
      if (!prev) setLocalRemark(remark || '');
      return !prev;
    });
  };

  // Q3: If section has zero issues, omit section completely
  if (!items || items.length === 0) {
    return null;
  }

  const badgeBg = severityTone === 'critical' ? '#FEF2F2' : '#FFFBEB';
  const badgeColor = severityTone === 'critical' ? '#DC2626' : '#B45309';
  const badgeBorder = severityTone === 'critical' ? '#FECACA' : '#FDE68A';

  const handleUpdateItem = (idx: number, patch: Partial<ExecutiveIssueBundleItem>) => {
    const next = items.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    onChange(next);
  };

  const handleSaveRemark = () => {
    onRemarkChange?.(localRemark.trim());
    setIsRemarkOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
      {/* Section Header: Title + Issue Count + Single Section Comment + Section AI Feedback */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          paddingBottom: '4px',
          borderBottom: '1px solid #E2E8F0',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              fontSize: '13px',
              fontWeight: 800,
              color: '#0F172A',
              fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
            }}
          >
            {sectionTitle}
          </span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '1px 7px',
              borderRadius: '10px',
              backgroundColor: badgeBg,
              color: badgeColor,
              border: `1px solid ${badgeBorder}`,
            }}
          >
            {items.length}
          </span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          {headerCommentTrigger}

          {remark ? (
            <SharedTooltip
              title={`Feedback: "${remark}"${!isEditable ? '' : ' (Click to edit)'}`}
              placement="top"
            >
              <button
                type="button"
                onClick={() => isEditable && toggleRemarkPanel()}
                disabled={!isEditable}
                style={{
                  background: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '10px',
                  padding: '0 7px',
                  height: '18px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#1D4ED8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: isEditable ? 'pointer' : 'default',
                }}
              >
                <Plus size={11} style={{ color: '#1D4ED8' }} />
                <span>Feedback Added</span>
              </button>
            </SharedTooltip>
          ) : isEditable ? (
            <SharedTooltip title={isRemarkOpen ? 'Hide feedback' : 'Add feedback for AI'} placement="top">
              <button
                type="button"
                onClick={toggleRemarkPanel}
                style={{
                  background: isRemarkOpen ? '#EFF6FF' : 'transparent',
                  border: isRemarkOpen ? '1px solid #BFDBFE' : 'none',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: isRemarkOpen ? '#000099' : '#64748B',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '0 5px',
                  height: '18px',
                  borderRadius: '3px',
                }}
              >
                <Plus size={11} style={{ color: isRemarkOpen ? '#000099' : '#64748B' }} />
                <span>{isRemarkOpen ? 'Hide Feedback' : 'Add Feedback'}</span>
              </button>
            </SharedTooltip>
          ) : null}
        </div>
      </div>

      {/* Collapsible Section-Level AI Feedback Panel */}
      {isRemarkOpen && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: '#EFF6FF',
            border: '1px solid #BFDBFE',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#1E40AF' }}>
              Feedback to AI ({sectionTitle})
            </span>
            <button
              type="button"
              onClick={() => setIsRemarkOpen(false)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1D4ED8' }}
              aria-label="Close feedback"
            >
              <X size={13} />
            </button>
          </div>
          <input
            type="text"
            value={localRemark}
            onChange={(e) => setLocalRemark(e.target.value)}
            placeholder={`Enter AI feedback for ${sectionTitle}...`}
            style={{
              width: '100%',
              padding: '6px 10px',
              fontSize: '12px',
              border: '1px solid #93C5FD',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              color: '#1E293B',
              outline: 'none',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            {remark && (
              <button
                type="button"
                onClick={() => {
                  setLocalRemark('');
                  onRemarkChange?.('');
                  setIsRemarkOpen(false);
                }}
                style={{
                  padding: '3px 9px',
                  fontSize: '11px',
                  fontWeight: 600,
                  backgroundColor: '#FFFFFF',
                  color: '#475569',
                  borderRadius: '4px',
                  border: '1px solid #BFDBFE',
                  cursor: 'pointer',
                }}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveRemark}
              style={{
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 600,
                backgroundColor: '#1D4ED8',
                color: '#FFFFFF',
                borderRadius: '4px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Save Feedback
            </button>
          </div>
        </div>
      )}

      {/* Individual Issue Wrapper Cards: Unlabeled Header Text Box + Unlabeled Rich Text Description Box */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {items.map((item, idx) => (
          <div
            key={item.id || `${sectionTitle}-${idx}`}
            style={{
              padding: '12px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              backgroundColor: '#F8FAFC',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <SharedAiTextInput
              value={item.header}
              onChange={(val) => handleUpdateItem(idx, { header: val })}
              placeholder=""
              aiOptions={aiOptions}
              onAiRewrite={
                onAiFormatField
                  ? (action, text, option) =>
                      onAiFormatField('header', action, text || item.header, option)
                  : undefined
              }
              onFocus={() => onFocusField?.()}
              disabled={disabled}
              readOnly={readOnly}
            />

            <SharedAiRichTextInput
              value={item.description}
              onChange={(val) => handleUpdateItem(idx, { description: val })}
              placeholder=""
              aiOptions={aiOptions}
              onAiRewrite={
                onAiFormatField
                  ? (action, selectedText, option) =>
                      onAiFormatField('description', action, selectedText || item.description, option)
                  : undefined
              }
              onFocus={onFocusField}
              showFeedback={false}
              minHeight={95}
              disabled={disabled}
              readOnly={readOnly}
            />
          </div>
        ))}
      </div>
    </div>
  );
};

export default ExecutiveIssueBundleSection;
