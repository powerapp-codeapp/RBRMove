import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  X,
  Check,
  Loader2,
  FileText,
  ShieldCheck,
  Minimize2
} from 'lucide-react';
import { SharedFieldLabel } from '../common/SharedFieldLabel';
import { SharedTooltip } from '../feedback/SharedTooltip';
import { SharedPopover, SharedPopoverItem } from '../common/SharedPopover';

export interface SharedAiRichTextInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  rows?: number;
  minHeight?: number | string;
  remark?: string;
  onRemarkChange?: (remark: string) => void;
  onAiRewrite?: (action: 'rewrite' | 'tone' | 'detailed' | 'shorter', selectedText?: string) => void | string | Promise<void | string>;
  isAiLoading?: boolean;
  helperText?: string;
  disabled?: boolean;
  versionBadge?: string;
  className?: string;
  style?: React.CSSProperties;
  extraHeaderActions?: React.ReactNode;
}

const FONT_SIZES = [
  { label: '12px', value: '12px' },
  { label: '14px', value: '14px' },
  { label: '16px', value: '16px' },
  { label: '18px', value: '18px' },
];

export const SharedAiRichTextInput: React.FC<SharedAiRichTextInputProps> = ({
  label,
  value,
  onChange,
  required = false,
  placeholder = 'AI synthesized content will appear here...',
  rows = 3,
  minHeight,
  remark = '',
  onRemarkChange,
  onAiRewrite,
  isAiLoading = false,
  helperText,
  disabled = false,
  versionBadge,
  className = '',
  style,
  extraHeaderActions,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [wandAnchorEl, setWandAnchorEl] = useState<HTMLElement | null>(null);
  const [isRemarkOpen, setIsRemarkOpen] = useState(false);
  const [localRemark, setLocalRemark] = useState(remark);
  const [pendingProposal, setPendingProposal] = useState<string | null>(null);
  const [isFieldLoading, setIsFieldLoading] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [currentFontSize, setCurrentFontSize] = useState('14px');
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    bulletList: false,
    orderedList: false,
  });

  const computedMinHeight = minHeight || `${Math.max(64, rows * 22 + 20)}px`;

  // Sync external remark
  useEffect(() => {
    setLocalRemark(remark || '');
  }, [remark]);

  // Sync HTML value from outside
  useEffect(() => {
    if (editorRef.current) {
      const currentHtml = editorRef.current.innerHTML;
      if (value !== currentHtml && (value || '') !== (currentHtml === '<br>' ? '' : currentHtml)) {
        editorRef.current.innerHTML = value || '';
      }
    }
  }, [value]);

  const updateActiveStates = useCallback(() => {
    if (typeof document === 'undefined') return;
    try {
      setActiveFormats({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        bulletList: document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
      });
    } catch {
      // Safe ignore
    }
  }, []);

  const executeCommand = (command: string, val: string | null = null) => {
    if (disabled || !editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, val || undefined);
    updateActiveStates();
    handleInput();
  };

  const handleFontSizeChange = (size: string) => {
    if (disabled || !editorRef.current) return;
    editorRef.current.focus();
    setCurrentFontSize(size);

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      document.execCommand('fontSize', false, '7');
      const fontElements = editorRef.current.getElementsByTagName('font');
      for (let i = 0; i < fontElements.length; i++) {
        const el = fontElements[i];
        if (el.getAttribute('size') === '7') {
          el.removeAttribute('size');
          el.style.fontSize = size;
        }
      }
    } else {
      const range = selection.getRangeAt(0);
      const span = document.createElement('span');
      span.style.fontSize = size;
      span.appendChild(range.extractContents());
      range.insertNode(span);
    }
    handleInput();
  };

  const handleInput = () => {
    if (!editorRef.current) return;
    let html = editorRef.current.innerHTML;
    if (html === '<br>' || html === '<div><br></div>' || html === '<p><br></p>') {
      html = '';
    }
    onChange(html);
  };

  // AI Rewrite trigger
  const handleTriggerAction = async (action: 'rewrite' | 'tone' | 'detailed' | 'shorter') => {
    setWandAnchorEl(null);
    setIsFieldLoading(true);

    try {
      if (onAiRewrite) {
        const rewritten = await onAiRewrite(action);
        if (rewritten && typeof rewritten === 'string') {
          setPendingProposal(rewritten);
        }
      } else {
        // Built-in synthetic fallback
        await new Promise((res) => setTimeout(res, 500));
        const clean = value.replace(/<[^>]*>/g, '').trim();
        let result = value;
        if (action === 'rewrite') {
          result = clean ? `<p>${clean} (Optimized & Verified by GxP AI)</p>` : '<p>Verified compliance narrative adhering to mandatory operational controls.</p>';
        } else if (action === 'tone') {
          result = `<p><strong>Corporate Audit Finding:</strong> ${clean}</p>`;
        } else if (action === 'detailed') {
          result = `${value}<p><em>Detailed Evidence: Operational sampling across 72 hours confirmed deviation from approved SLA standards.</em></p>`;
        } else if (action === 'shorter') {
          const firstSentence = clean.split('.')[0];
          result = `<p>${firstSentence ? firstSentence.trim() + '.' : clean}</p>`;
        }
        setPendingProposal(result);
      }
    } finally {
      setIsFieldLoading(false);
    }
  };

  const handleAcceptProposal = () => {
    if (pendingProposal !== null) {
      onChange(pendingProposal);
      if (editorRef.current) {
        editorRef.current.innerHTML = pendingProposal;
      }
      setPendingProposal(null);
    }
  };

  const handleDiscardProposal = () => {
    setPendingProposal(null);
  };

  const handleSaveRemark = () => {
    if (onRemarkChange) {
      onRemarkChange(localRemark);
    }
    setIsRemarkOpen(false);
  };

  const effectiveLoading = isAiLoading || isFieldLoading;
  const isBlank = !value || value === '<br>' || value.trim() === '';

  return (
    <div
      className={`shared-ai-rich-text-input-container ${className}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        ...style,
      }}
    >
      {/* Header: Label with Sparkles, Version Badge, and Action Buttons */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '4px',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {/* Left: Label with AI Sparkles */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <Sparkles size={14} color="#000099" style={{ flexShrink: 0 }} />
          <SharedFieldLabel label={label} required={required} />
          {versionBadge && (
            <span
              style={{
                fontSize: '10.5px',
                fontWeight: 600,
                color: '#000099',
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                borderRadius: '4px',
                padding: '1px 5px',
              }}
            >
              {versionBadge}
            </span>
          )}
        </div>

        {/* Right: AI Wand, Remark/Feedback, Extra Actions */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          {extraHeaderActions}

          {/* AI Rewrite / Adjust Button */}
          {!disabled && (
            <SharedTooltip title="Need adjustments? Ask AI to rewrite or refine text">
              <button
                type="button"
                onClick={(e) => setWandAnchorEl(e.currentTarget)}
                disabled={effectiveLoading}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 8px',
                  borderRadius: '4px',
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  color: '#000099',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: effectiveLoading ? 'not-allowed' : 'pointer',
                  opacity: effectiveLoading ? 0.6 : 1,
                  fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                }}
              >
                {effectiveLoading ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Sparkles size={12} color="#000099" />
                )}
                <span>Adjust with AI</span>
              </button>
            </SharedTooltip>
          )}

          {/* Remark / Feedback Button */}
          <SharedTooltip title={localRemark ? `Feedback remark: ${localRemark}` : 'Add feedback remark for AI training'}>
            <button
              type="button"
              onClick={() => setIsRemarkOpen((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                borderRadius: '4px',
                backgroundColor: localRemark ? '#FEF3C7' : '#F8FAFC',
                border: `1px solid ${localRemark ? '#FCD34D' : '#E2E8F0'}`,
                color: localRemark ? '#92400E' : '#475569',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
              }}
            >
              <FileText size={12} color={localRemark ? '#B45309' : '#64748B'} />
              <span>{localRemark ? 'Remark Added' : 'Remark'}</span>
            </button>
          </SharedTooltip>
        </div>
      </div>

      {/* AI Rewrite Popover Menu */}
      <SharedPopover
        open={Boolean(wandAnchorEl)}
        anchorEl={wandAnchorEl}
        onClose={() => setWandAnchorEl(null)}
        menuWidth={210}
      >
        {[
          { action: 'rewrite', label: 'Auto-rewrite with AI', icon: Sparkles },
          { action: 'tone', label: 'Adjust tone professionally', icon: ShieldCheck },
          { action: 'detailed', label: 'Make it more detailed', icon: FileText },
          { action: 'shorter', label: 'Make it concise / shorter', icon: Minimize2 },
        ].map((item) => (
          <SharedPopoverItem
            key={item.action}
            icon={item.icon}
            label={item.label}
            onClick={() => {
              setWandAnchorEl(null);
              handleTriggerAction(item.action as any);
            }}
          />
        ))}
      </SharedPopover>

      {/* Inline Feedback Drawer / Remark Input Popover */}
      {isRemarkOpen && (
        <div
          style={{
            marginBottom: '6px',
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: '#FFFBEB',
            border: '1px solid #FCD34D',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#92400E' }}>
              Feedback Remark for AI Field Log
            </span>
            <button
              type="button"
              onClick={() => setIsRemarkOpen(false)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#92400E' }}
            >
              <X size={13} />
            </button>
          </div>
          <input
            type="text"
            value={localRemark}
            onChange={(e) => setLocalRemark(e.target.value)}
            placeholder="e.g. Tone too informal; need explicit ISO 27001 citation..."
            style={{
              padding: '6px 10px',
              fontSize: '12px',
              border: '1px solid #FBBF24',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              outline: 'none',
              fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            <button
              type="button"
              onClick={handleSaveRemark}
              style={{
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 600,
                backgroundColor: '#B45309',
                color: '#FFFFFF',
                borderRadius: '4px',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Save Remark
            </button>
          </div>
        </div>
      )}

      {/* Editor Box */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          border: `1px solid ${isFocused ? '#000099' : '#D8D8D8'}`,
          borderRadius: '6px',
          backgroundColor: disabled ? '#F8FAFC' : '#FFFFFF',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          boxShadow: isFocused ? '0 0 0 1px #000099' : 'none',
          overflow: 'hidden',
        }}
      >
        {/* Formatting Toolbar */}
        {!disabled && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '4px',
              padding: '4px 8px',
              backgroundColor: '#F8FAFC',
              borderBottom: '1px solid #E2E8F0',
              userSelect: 'none',
            }}
          >
            <button
              type="button"
              title="Bold"
              aria-label="Bold"
              onMouseDown={(e) => {
                e.preventDefault();
                executeCommand('bold');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '26px',
                height: '26px',
                borderRadius: '4px',
                border: activeFormats.bold ? '1px solid #BFDBFE' : '1px solid transparent',
                backgroundColor: activeFormats.bold ? '#EFF6FF' : 'transparent',
                color: activeFormats.bold ? '#000099' : '#475569',
                cursor: 'pointer',
              }}
            >
              <Bold size={13} strokeWidth={2.5} />
            </button>

            <button
              type="button"
              title="Italic"
              aria-label="Italic"
              onMouseDown={(e) => {
                e.preventDefault();
                executeCommand('italic');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '26px',
                height: '26px',
                borderRadius: '4px',
                border: activeFormats.italic ? '1px solid #BFDBFE' : '1px solid transparent',
                backgroundColor: activeFormats.italic ? '#EFF6FF' : 'transparent',
                color: activeFormats.italic ? '#000099' : '#475569',
                cursor: 'pointer',
              }}
            >
              <Italic size={13} strokeWidth={2.5} />
            </button>

            <button
              type="button"
              title="Underline"
              aria-label="Underline"
              onMouseDown={(e) => {
                e.preventDefault();
                executeCommand('underline');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '26px',
                height: '26px',
                borderRadius: '4px',
                border: activeFormats.underline ? '1px solid #BFDBFE' : '1px solid transparent',
                backgroundColor: activeFormats.underline ? '#EFF6FF' : 'transparent',
                color: activeFormats.underline ? '#000099' : '#475569',
                cursor: 'pointer',
              }}
            >
              <Underline size={13} strokeWidth={2.5} />
            </button>

            <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 3px' }} />

            <select
              title="Font Size"
              aria-label="Font Size"
              value={currentFontSize}
              onChange={(e) => handleFontSizeChange(e.target.value)}
              style={{
                height: '24px',
                fontSize: '11px',
                color: '#334155',
                border: '1px solid #CBD5E1',
                borderRadius: '4px',
                backgroundColor: '#FFFFFF',
                padding: '0 4px',
                cursor: 'pointer',
                fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
              }}
            >
              {FONT_SIZES.map((sz) => (
                <option key={sz.value} value={sz.value}>
                  {sz.label}
                </option>
              ))}
            </select>

            <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 3px' }} />

            <button
              type="button"
              title="Bulleted List"
              aria-label="Bulleted List"
              onMouseDown={(e) => {
                e.preventDefault();
                executeCommand('insertUnorderedList');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '26px',
                height: '26px',
                borderRadius: '4px',
                border: activeFormats.bulletList ? '1px solid #BFDBFE' : '1px solid transparent',
                backgroundColor: activeFormats.bulletList ? '#EFF6FF' : 'transparent',
                color: activeFormats.bulletList ? '#000099' : '#475569',
                cursor: 'pointer',
              }}
            >
              <List size={13} strokeWidth={2.5} />
            </button>

            <button
              type="button"
              title="Numbered List"
              aria-label="Numbered List"
              onMouseDown={(e) => {
                e.preventDefault();
                executeCommand('insertOrderedList');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '26px',
                height: '26px',
                borderRadius: '4px',
                border: activeFormats.orderedList ? '1px solid #BFDBFE' : '1px solid transparent',
                backgroundColor: activeFormats.orderedList ? '#EFF6FF' : 'transparent',
                color: activeFormats.orderedList ? '#000099' : '#475569',
                cursor: 'pointer',
              }}
            >
              <ListOrdered size={13} strokeWidth={2.5} />
            </button>
          </div>
        )}

        {/* Contenteditable Canvas */}
        <div style={{ position: 'relative', width: '100%', flex: 1 }}>
          <div
            ref={editorRef}
            contentEditable={!disabled}
            onInput={handleInput}
            onFocus={() => {
              setIsFocused(true);
              updateActiveStates();
            }}
            onBlur={() => {
              setIsFocused(false);
              updateActiveStates();
            }}
            onKeyUp={updateActiveStates}
            onMouseUp={updateActiveStates}
            style={{
              minHeight: computedMinHeight,
              padding: '8px 12px',
              outline: 'none',
              fontSize: '13.5px',
              lineHeight: 1.5,
              color: '#212121',
              fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
              wordBreak: 'break-word',
              overflowY: 'auto',
            }}
          />

          {isBlank && !isFocused && (
            <div
              onClick={() => editorRef.current?.focus()}
              style={{
                position: 'absolute',
                top: '8px',
                left: '12px',
                right: '12px',
                color: '#94A3B8',
                fontSize: '13.5px',
                lineHeight: 1.5,
                pointerEvents: 'none',
                fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
              }}
            >
              {placeholder}
            </div>
          )}

          {/* Loading Overlay */}
          {effectiveLoading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: 'rgba(255, 255, 255, 0.75)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#000099',
                zIndex: 5,
              }}
            >
              <Loader2 size={16} className="animate-spin" color="#000099" />
              <span>Synthesizing with AI...</span>
            </div>
          )}
        </div>

        {/* Pending AI Proposal Box with Accept / Discard */}
        {pendingProposal !== null && (
          <div
            style={{
              padding: '10px 12px',
              backgroundColor: '#EFF6FF',
              borderTop: '1px solid #BFDBFE',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#1E40AF', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Sparkles size={12} color="#1E40AF" />
                Proposed AI Refinement:
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={handleAcceptProposal}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    backgroundColor: '#1E40AF',
                    color: '#FFFFFF',
                    borderRadius: '4px',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <Check size={12} />
                  <span>Accept</span>
                </button>
                <button
                  type="button"
                  onClick={handleDiscardProposal}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 8px',
                    fontSize: '11px',
                    fontWeight: 600,
                    backgroundColor: '#FFFFFF',
                    color: '#64748B',
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
                    cursor: 'pointer',
                  }}
                >
                  <X size={12} />
                  <span>Discard</span>
                </button>
              </div>
            </div>
            <div
              dangerouslySetInnerHTML={{ __html: pendingProposal }}
              style={{
                fontSize: '12.5px',
                color: '#1E3A8A',
                lineHeight: 1.45,
                backgroundColor: '#DBEAFE',
                padding: '6px 10px',
                borderRadius: '4px',
                border: '1px solid #BFDBFE',
              }}
            />
          </div>
        )}
      </div>

      {helperText && (
        <span
          style={{
            marginTop: '4px',
            fontSize: '11px',
            color: '#64748B',
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          }}
        >
          {helperText}
        </span>
      )}
    </div>
  );
};
