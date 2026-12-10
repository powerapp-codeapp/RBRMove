import React, { useState, useEffect, useRef } from 'react';
import { Send, CheckCircle2 } from 'lucide-react';
import CircularProgress from '@mui/material/CircularProgress';
import { SharedTooltip } from '../../../components/shared/feedback/SharedTooltip';

export interface WorkflowSubmitButtonProps {
  label: string;
  onClickDirect: () => Promise<boolean | void> | boolean | void;
  onOpenRemarks: () => void;
  directOnly?: boolean;
  variant?: 'primary' | 'success' | 'secondary' | 'outline';
  size?: 'small' | 'medium';
  disabled?: boolean;
  loading?: boolean;
  startIcon?: React.ReactNode;
  title?: string;
  style?: React.CSSProperties;
}

export const WorkflowSubmitButton: React.FC<WorkflowSubmitButtonProps> = ({
  label,
  onClickDirect,
  onOpenRemarks,
  directOnly = false,
  variant = 'primary',
  size = 'small',
  disabled = false,
  loading = false,
  startIcon,
  title,
  style,
}) => {
  const [actionPhase, setActionPhase] = useState<'idle' | 'in_progress' | 'done'>('idle');
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (doneTimerRef.current) {
        clearTimeout(doneTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setActionPhase('idle');
  }, [label]);

  const isBusy = loading || actionPhase === 'in_progress';
  const isDone = actionPhase === 'done';

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (disabled || isBusy || isDone) return;

    if (!directOnly) {
      onOpenRemarks();
      return;
    }

    if (doneTimerRef.current) {
      clearTimeout(doneTimerRef.current);
      doneTimerRef.current = null;
    }

    setActionPhase('in_progress');
    try {
      const result = await onClickDirect();
      if (!isMountedRef.current) return;
      if (result === false) {
        setActionPhase('idle');
        return;
      }
      setActionPhase('done');
      doneTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setActionPhase('idle');
        }
      }, 800);
    } catch {
      if (isMountedRef.current) {
        setActionPhase('idle');
      }
    }
  };

  // Color schemes
  const isSuccess = variant === 'success' || isDone;
  const isSecondary = !isDone && (variant === 'secondary' || variant === 'outline');

  const lowerLabel = (label || '').toLowerCase();
  const inProgressLabel = lowerLabel.includes('sign off')
    ? 'Signing Off...'
    : lowerLabel.includes('save')
      ? 'Saving...'
      : 'Submitting...';
  const doneLabel = lowerLabel.includes('sign off')
    ? 'Signed Off'
    : lowerLabel.includes('save')
      ? 'Saved'
      : 'Submitted';

  const displayLabel = isBusy ? inProgressLabel : isDone ? doneLabel : label;

  const bgColor = disabled
    ? '#94A3B8'
    : isSuccess
      ? '#059669'
      : isSecondary
        ? '#475569'
        : '#000099';

  const hoverBgColor = disabled
    ? '#94A3B8'
    : isSuccess
      ? '#047857'
      : isSecondary
        ? '#334155'
        : '#1E2BC4';

  const borderColor = disabled
    ? '#94A3B8'
    : isSuccess
      ? '#059669'
      : isSecondary
        ? '#475569'
        : '#000099';

  const defaultIcon = isSuccess ? <CheckCircle2 size={12} /> : <Send size={12} />;
  const effectiveIcon = startIcon !== undefined ? startIcon : defaultIcon;

  const minHeight = size === 'small' ? '28px' : '34px';
  const fontSize = size === 'small' ? '12px' : '13px';

  return (
    <SharedTooltip title={title || ''} placement="top" arrow>
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'stretch',
          borderRadius: '4px',
          boxShadow: disabled ? 'none' : '0 1px 2px rgba(0,0,0,0.06)',
          opacity: disabled ? 0.65 : 1,
          cursor: disabled ? 'not-allowed' : 'pointer',
          ...style,
        }}
      >
        <button
          type="button"
          disabled={disabled || isBusy}
          onClick={handleClick}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            minHeight,
            padding: '0 12px',
            backgroundColor: bgColor,
            borderColor,
            borderStyle: 'solid',
            borderWidth: '1px',
            borderRadius: '4px',
            color: '#FFFFFF',
            fontSize,
            fontWeight: 600,
            fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
            cursor: disabled || isBusy ? 'not-allowed' : 'pointer',
            whiteSpace: 'nowrap',
            transition: 'background-color 150ms ease-in-out, border-color 150ms ease-in-out, box-shadow 150ms ease-in-out',
          }}
          onMouseEnter={(e) => {
            if (!disabled && !isBusy && !isDone) {
              e.currentTarget.style.backgroundColor = hoverBgColor;
              e.currentTarget.style.borderColor = hoverBgColor;
              e.currentTarget.style.boxShadow = '0 2px 6px rgba(0, 0, 153, 0.24)';
            }
          }}
          onMouseLeave={(e) => {
            if (!disabled && !isBusy && !isDone) {
              e.currentTarget.style.backgroundColor = bgColor;
              e.currentTarget.style.borderColor = borderColor;
              e.currentTarget.style.boxShadow = 'none';
            }
          }}
        >
          {isBusy ? (
            <CircularProgress size={12} style={{ color: '#FFFFFF' }} />
          ) : isDone ? (
            <CheckCircle2 size={12} />
          ) : (
            effectiveIcon
          )}
          <span>{displayLabel}</span>
        </button>
      </div>
    </SharedTooltip>
  );
};
