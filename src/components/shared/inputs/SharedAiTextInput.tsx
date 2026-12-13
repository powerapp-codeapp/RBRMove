import React, { useId, useState } from 'react';
import InputBase from '@mui/material/InputBase';
import { Sparkles, Loader2, Check, X, AlertCircle } from 'lucide-react';
import { SharedFieldLabel } from '../common/SharedFieldLabel';
import { SharedFieldError } from '../common/SharedFieldError';
import { SharedTooltip } from '../feedback/SharedTooltip';
import { SharedPopover, SharedPopoverItem } from '../common/SharedPopover';
import {
  DEFAULT_AI_REWRITE_OPTIONS,
  normalizeAiRewriteAction,
  resolveAiOptionIcon,
  type AiFormattingMenuOption,
  type AiRewriteAction,
} from './SharedAiRichTextInput';
import { stripHtmlToText } from '../../../utils/richTextUtils';

export interface SharedAiTextInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  readOnly?: boolean;
  maxLength?: number;
  aiOptions?: AiFormattingMenuOption[];
  onAiRewrite?: (
    action: AiRewriteAction,
    currentText?: string,
    option?: AiFormattingMenuOption
  ) => void | string | Promise<void | string>;
  onAcceptAiProposal?: (acceptedValue: string) => void;
  isAiLoading?: boolean;
  extraHeaderActions?: React.ReactNode;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Reusable single-line controlled text input with dynamic AI formatting menu & inline Accept/Discard diff bar.
 * When `label` is omitted, places the AI formatting wand unobtrusively inside the input box end adornment.
 */
export const SharedAiTextInput: React.FC<SharedAiTextInputProps> = ({
  label,
  value,
  onChange,
  placeholder = '',
  required = false,
  error,
  helperText,
  disabled = false,
  readOnly = false,
  maxLength,
  aiOptions,
  onAiRewrite,
  onAcceptAiProposal,
  isAiLoading = false,
  extraHeaderActions,
  onFocus,
  onBlur,
  className = '',
  style,
}) => {
  const inputId = `ai-text-${useId()}`;
  const [wandAnchorEl, setWandAnchorEl] = useState<HTMLElement | null>(null);
  const [isFieldLoading, setIsFieldLoading] = useState(false);
  const [pendingProposal, setPendingProposal] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const isEditable = !disabled && !readOnly;
  const effectiveLoading = isAiLoading || isFieldLoading;
  const isAiDisabled = !isEditable || effectiveLoading || pendingProposal !== null || !value?.trim();
  const resolvedAiOptions = aiOptions && aiOptions.length > 0 ? aiOptions : DEFAULT_AI_REWRITE_OPTIONS;

  const handleTriggerAction = async (option: AiFormattingMenuOption) => {
    if (isAiDisabled || !onAiRewrite) return;
    const normalizedAction = normalizeAiRewriteAction(option.action);
    setAiError(null);
    setIsFieldLoading(true);
    try {
      const result = await onAiRewrite(normalizedAction, value, option);
      if (typeof result === 'string' && result.trim()) {
        setPendingProposal(stripHtmlToText(result).replace(/\s+/g, ' ').trim());
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI text formatting failed. Please try again.';
      setAiError(msg);
    } finally {
      setIsFieldLoading(false);
    }
  };

  const handleAcceptProposal = () => {
    if (pendingProposal === null) return;
    const nextVal = maxLength ? pendingProposal.slice(0, maxLength) : pendingProposal;
    onChange(nextVal);
    onAcceptAiProposal?.(nextVal);
    setPendingProposal(null);
  };

  const renderWandTrigger = (compact = false) => {
    if (!isEditable) return null;
    return (
      <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
        <SharedTooltip
          title={
            !value?.trim()
              ? 'Enter text to enable AI formatting'
              : pendingProposal !== null
              ? 'Accept or discard current AI suggestion first'
              : 'AI Writing & Formatting Options'
          }
          placement="top"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!isAiDisabled) setWandAnchorEl(wandAnchorEl ? null : e.currentTarget);
            }}
            disabled={isAiDisabled}
            aria-label="AI Formatting Options"
            style={{
              background: wandAnchorEl ? '#EFF6FF' : 'transparent',
              border: 'none',
              padding: compact ? '3px' : '0 2px',
              height: compact ? '22px' : '18px',
              borderRadius: '4px',
              cursor: isAiDisabled ? 'not-allowed' : 'pointer',
              opacity: isAiDisabled ? 0.4 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#000099',
              transition: 'all 0.15s ease',
            }}
          >
            {effectiveLoading ? (
              <Loader2 size={13} className="animate-spin" style={{ color: '#000099' }} />
            ) : (
              <Sparkles size={13} style={{ color: '#000099' }} />
            )}
          </button>
        </SharedTooltip>

        <SharedPopover
          open={Boolean(wandAnchorEl)}
          anchorEl={wandAnchorEl}
          onClose={() => setWandAnchorEl(null)}
          menuWidth={220}
        >
          {resolvedAiOptions.map((item) => (
            <SharedPopoverItem
              key={item.id || item.formattingId || `${item.action}-${item.label}`}
              icon={resolveAiOptionIcon(item.action)}
              label={item.label}
              onClick={() => {
                setWandAnchorEl(null);
                handleTriggerAction(item);
              }}
            />
          ))}
        </SharedPopover>
      </div>
    );
  };

  return (
    <div className={`w-full ${className}`} style={style}>
      {(label || extraHeaderActions) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '4px',
            gap: '8px',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {renderWandTrigger(false)}
            {label && (
              <SharedFieldLabel
                htmlFor={inputId}
                label={label}
                required={required}
                error={Boolean(error)}
                disabled={disabled}
                style={{ marginBottom: 0 }}
              />
            )}
          </div>
          {extraHeaderActions}
        </div>
      )}

      <div
        className={`flex items-center px-3 rounded border transition-all duration-150 min-h-[2.25rem] ${
          error
            ? 'border-red-500'
            : !isEditable
            ? 'border-slate-200 bg-[#FAFAFA]'
            : 'border-slate-300 bg-white hover:border-slate-400 focus-within:border-[#000099]'
        }`}
        style={{
          fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          fontSize: 'var(--type-input-text-size, 13px)',
          color: '#212121',
        }}
      >
        <InputBase
          id={inputId}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          onFocus={onFocus}
          onBlur={onBlur}
          inputProps={{ maxLength }}
          fullWidth
          sx={{
            fontSize: '13px',
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
            color: '#212121',
            '& .MuiInputBase-input': {
              padding: '5px 0',
              fontWeight: label ? 400 : 600,
            },
          }}
        />
        {!label && !extraHeaderActions && (
          <div style={{ marginLeft: '6px', display: 'inline-flex', alignItems: 'center' }}>
            {renderWandTrigger(true)}
          </div>
        )}
      </div>

      {aiError && (
        <div
          style={{
            marginTop: '4px',
            padding: '5px 8px',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '11.5px',
            color: '#991B1B',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <AlertCircle size={13} color="#DC2626" />
            {aiError}
          </span>
          <button
            type="button"
            onClick={() => setAiError(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991B1B' }}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {pendingProposal !== null && (
        <div
          style={{
            marginTop: '6px',
            padding: '8px 10px',
            backgroundColor: '#F8FAFC',
            border: '1px solid #BFDBFE',
            borderRadius: '6px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#000099', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Sparkles size={11.5} color="#000099" />
              Proposed AI Refinement
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() => setPendingProposal(null)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: '2px 7px',
                  fontSize: '11px',
                  fontWeight: 600,
                  backgroundColor: '#FFFFFF',
                  color: '#64748B',
                  borderRadius: '4px',
                  border: '1px solid #CBD5E1',
                  cursor: 'pointer',
                }}
              >
                <X size={11} />
                Discard
              </button>
              <button
                type="button"
                onClick={handleAcceptProposal}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  padding: '2px 7px',
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: '#000099',
                  color: '#FFFFFF',
                  borderRadius: '4px',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <Check size={11} />
                Accept
              </button>
            </div>
          </div>
          <div style={{ fontSize: '12.5px', color: '#1E293B', backgroundColor: '#FFFFFF', padding: '6px 8px', borderRadius: '4px', border: '1px solid #E2E8F0' }}>
            {pendingProposal}
          </div>
        </div>
      )}

      <SharedFieldError
        error={Boolean(error)}
        errorMessage={error}
        helperText={!error ? helperText : undefined}
      />
    </div>
  );
};

export default SharedAiTextInput;
