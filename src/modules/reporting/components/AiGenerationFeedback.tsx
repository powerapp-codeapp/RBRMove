import React from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  AI_GENERATION_TIMEOUT_MS,
  useAiGenerationProgress,
} from '../utils/aiGenerationTimeout';

export interface AiGenerationProgressBarProps {
  isLoading: boolean;
  label?: string;
  maxWidth?: string;
  compact?: boolean;
}

export const AiGenerationProgressBar: React.FC<AiGenerationProgressBarProps> = ({
  isLoading,
  label = 'Synthesizing with AI...',
  maxWidth = '380px',
  compact = false,
}) => {
  const { progress } = useAiGenerationProgress(isLoading, AI_GENERATION_TIMEOUT_MS);

  if (!isLoading) return null;

  return (
    <div
      style={{
        width: '100%',
        maxWidth,
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? '5px' : '6px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: compact ? '11px' : '11.5px',
          fontWeight: 600,
          color: '#334155',
        }}
      >
        <span>{label}</span>
        <span style={{ color: '#000099', fontVariantNumeric: 'tabular-nums' }}>
          {progress}%
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        style={{
          width: '100%',
          height: compact ? '6px' : '8px',
          backgroundColor: '#E2E8F0',
          borderRadius: '999px',
          overflow: 'hidden',
          boxShadow: 'inset 0 1px 2px rgba(15, 23, 42, 0.08)',
        }}
      >
        <div
          style={{
            width: `${progress}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #000099 0%, #2563EB 100%)',
            borderRadius: '999px',
            transition: 'width 0.35s ease',
          }}
        />
      </div>
    </div>
  );
};

export interface AiInlineErrorAlertProps {
  message?: string | null;
  onDismiss?: () => void;
}

export const AiInlineErrorAlert: React.FC<AiInlineErrorAlertProps> = ({
  message,
  onDismiss,
}) => {
  if (!message) return null;

  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '10px',
        padding: '10px 14px',
        backgroundColor: '#FEF2F2',
        border: '1px solid #FECACA',
        borderRadius: '6px',
        color: '#991B1B',
        fontSize: '12.5px',
        fontWeight: 600,
        lineHeight: 1.45,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', flex: 1 }}>
        <AlertCircle size={16} color="#DC2626" style={{ flexShrink: 0, marginTop: '1px' }} />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss AI error"
          style={{
            border: 'none',
            background: 'transparent',
            color: '#991B1B',
            cursor: 'pointer',
            padding: '2px',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
};
