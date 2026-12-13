import React, { useState, useRef, useEffect } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, FontSize } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import {
  Sparkles,
  X,
  Check,
  Loader2,
  FileText,
  ShieldCheck,
  Minimize2,
  Plus,
  AlertCircle,
} from 'lucide-react';
import { SharedFieldLabel } from '../common/SharedFieldLabel';
import { SharedTooltip } from '../feedback/SharedTooltip';
import { SharedPopover, SharedPopoverItem } from '../common/SharedPopover';
import {
  RichTextToolbar,
  DEFAULT_FONT_SIZES,
  normalizeToRichHtml,
  type RichTextToolbarOptions,
  type FontSizeOption,
} from './SharedRichTextInput';

export type AiRewriteAction = 'rewrite' | 'tone' | 'detailed' | 'shorter';

export interface AiFormattingMenuOption {
  id?: string;
  formattingId?: string;
  action: AiRewriteAction | string;
  label: string;
  instruction?: string;
}

export const DEFAULT_AI_REWRITE_OPTIONS: AiFormattingMenuOption[] = [
  { action: 'rewrite', label: 'Auto-rewrite with AI' },
  { action: 'tone', label: 'Adjust tone professionally' },
  { action: 'detailed', label: 'Make it more detailed' },
  { action: 'shorter', label: 'Make it concise / shorter' },
];

export function resolveAiOptionIcon(action: string) {
  if (action === 'tone') return ShieldCheck;
  if (action === 'detailed') return FileText;
  if (action === 'shorter') return Minimize2;
  return Sparkles;
}

export function normalizeAiRewriteAction(action: string): AiRewriteAction {
  if (action === 'tone' || action === 'detailed' || action === 'shorter' || action === 'rewrite') {
    return action;
  }
  const lower = (action || '').toLowerCase();
  if (lower.includes('concise') || lower.includes('short') || lower.includes('summar')) return 'shorter';
  if (lower.includes('detail') || lower.includes('expand')) return 'detailed';
  if (lower.includes('tone') || lower.includes('profess') || lower.includes('formal')) return 'tone';
  return 'rewrite';
}

export function formatInlineSelectionResult(text: string): string {
  const trimmed = (text || '').trim();
  const singleParaMatch = trimmed.match(/^<p>([\s\S]*)<\/p>$/i);
  if (singleParaMatch && !/<p[\s>]/i.test(singleParaMatch[1])) {
    return singleParaMatch[1].trim();
  }
  return trimmed;
}

export interface SharedAiRichTextInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  rows?: number;
  minHeight?: number | string;
  maxHeight?: number | string;
  remark?: string;
  onRemarkChange?: (remark: string) => void;
  showFeedback?: boolean;
  onFocus?: () => void;
  aiOptions?: AiFormattingMenuOption[];
  onAiRewrite?: (
    action: AiRewriteAction,
    selectedText?: string,
    option?: AiFormattingMenuOption
  ) => void | string | Promise<void | string>;
  onAcceptAiProposal?: (acceptedValue: string, isSelection: boolean) => void;
  isAiLoading?: boolean;
  helperText?: string;
  error?: string;
  disabled?: boolean;
  readOnly?: boolean;
  versionBadge?: string;
  className?: string;
  style?: React.CSSProperties;
  extraHeaderActions?: React.ReactNode;
  toolbarOptions?: RichTextToolbarOptions;
  fontSizes?: FontSizeOption[];
  toolbarPosition?: 'top' | 'bottom';
  resizable?: boolean;
}

interface PendingRichProposal {
  html: string;
  isSelection: boolean;
  from?: number;
  to?: number;
  originalSelectionText?: string;
}

export const SharedAiRichTextInput: React.FC<SharedAiRichTextInputProps> = ({
  label,
  value,
  onChange,
  required = false,
  placeholder = 'AI synthesized content will appear here...',
  rows = 3,
  minHeight,
  maxHeight,
  remark = '',
  onRemarkChange,
  showFeedback = true,
  onFocus,
  aiOptions,
  onAiRewrite,
  onAcceptAiProposal,
  isAiLoading = false,
  helperText,
  error,
  disabled = false,
  readOnly = false,
  versionBadge,
  className = '',
  style,
  extraHeaderActions,
  toolbarOptions,
  fontSizes = DEFAULT_FONT_SIZES,
  toolbarPosition = 'top',
  resizable = false,
}) => {
  const editorRef = useRef<Editor | null>(null);
  const lastEmittedRef = useRef<string>(value || '');
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  useEffect(() => {
    onChangeRef.current = onChange;
    onFocusRef.current = onFocus;
  }, [onChange, onFocus]);

  const [wandAnchorEl, setWandAnchorEl] = useState<HTMLElement | null>(null);
  const [selectionAnchorEl, setSelectionAnchorEl] = useState<HTMLElement | null>(null);
  const [selectedRange, setSelectedRange] = useState<{ from: number; to: number; text: string } | null>(null);

  const [isRemarkOpen, setIsRemarkOpen] = useState(false);
  const [localRemark, setLocalRemark] = useState(remark);
  const [pendingProposal, setPendingProposal] = useState<PendingRichProposal | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isFieldLoading, setIsFieldLoading] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const resolvedAiOptions = aiOptions && aiOptions.length > 0 ? aiOptions : DEFAULT_AI_REWRITE_OPTIONS;

  const isEditable = !disabled && !readOnly;
  const effectiveLoading = isAiLoading || isFieldLoading;
  const isAiDisabled = !isEditable || effectiveLoading || pendingProposal !== null;

  const computedMinHeight =
    minHeight !== undefined
      ? typeof minHeight === 'number'
        ? `${minHeight}px`
        : minHeight
      : `${Math.max(76, rows * 24 + 18)}px`;

  const computedMaxHeight =
    maxHeight !== undefined
      ? typeof maxHeight === 'number'
        ? `${maxHeight}px`
        : maxHeight
      : undefined;

  // Sync external remark
  useEffect(() => {
    setLocalRemark(remark || '');
  }, [remark]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: false,
        strike: false,
      }),
      TextStyle,
      FontSize,
      Placeholder.configure({
        placeholder,
        showOnlyWhenEditable: true,
      }),
    ],
    content: normalizeToRichHtml(value),
    editable: isEditable && !effectiveLoading,
    editorProps: {
      attributes: {
        class: 'iar-rich-text-editor',
        spellcheck: 'true',
      },
      handleKeyDown: (_view, event) => {
        const currentEditor = editorRef.current;
        if (event.key === 'Tab' && currentEditor) {
          if (currentEditor.isActive('bulletList') || currentEditor.isActive('orderedList')) {
            event.preventDefault();
            if (event.shiftKey) {
              currentEditor.chain().focus().liftListItem('listItem').run();
            } else {
              currentEditor.chain().focus().sinkListItem('listItem').run();
            }
            return true;
          }
        }
        return false;
      },
      transformPastedHTML(html) {
        return html
          .replace(/background(-color)?\s*:[^;"']*;?/gi, '')
          .replace(/font-family\s*:[^;"']*;?/gi, '')
          .replace(/color\s*:[^;"']*;?/gi, '');
      },
    },
    onFocus: () => {
      onFocusRef.current?.();
    },
    onUpdate: ({ editor: ed }) => {
      const nextHtml = ed.isEmpty ? '' : ed.getHTML();
      lastEmittedRef.current = nextHtml;
      onChangeRef.current(nextHtml);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const { from, to, empty } = ed.state.selection;
      if (empty) {
        setSelectedRange(null);
      } else {
        const text = ed.state.doc.textBetween(from, to, ' ').trim();
        if (text.length > 0) {
          setSelectedRange({ from, to, text });
        } else {
          setSelectedRange(null);
        }
      }
    },
  });

  editorRef.current = editor;

  // Sync editable state dynamically
  useEffect(() => {
    const canEdit = isEditable && !effectiveLoading;
    if (editor && editor.isEditable !== canEdit) {
      editor.setEditable(canEdit);
    }
  }, [editor, isEditable, effectiveLoading]);

  // Sync external HTML value changes without resetting cursor while typing
  useEffect(() => {
    if (!editor) return;
    const incoming = value || '';
    if (incoming === lastEmittedRef.current) return;

    const currentHtml = editor.isEmpty ? '' : editor.getHTML();
    const normalizedIncoming = normalizeToRichHtml(incoming);
    if (normalizedIncoming !== currentHtml) {
      lastEmittedRef.current = incoming;
      editor.commands.setContent(normalizedIncoming, { emitUpdate: false });
    }
  }, [editor, value]);

  // Full-field AI Rewrite trigger
  const handleTriggerAction = async (option: AiFormattingMenuOption) => {
    const action = normalizeAiRewriteAction(option.action);
    setWandAnchorEl(null);
    setAiError(null);
    setIsFieldLoading(true);

    try {
      if (onAiRewrite) {
        const rewritten = await onAiRewrite(action, undefined, option);
        if (rewritten && typeof rewritten === 'string') {
          setPendingProposal({
            html: normalizeToRichHtml(rewritten),
            isSelection: false,
          });
        } else {
          setAiError('AI formatting returned no content.');
        }
      } else {
        await new Promise((res) => setTimeout(res, 500));
        const clean = value.replace(/<[^>]*>/g, '').trim();
        let result = value;
        if (action === 'rewrite') {
          result = clean
            ? `<p>${clean} (Optimized &amp; Verified by GxP AI)</p>`
            : '<p>Verified compliance narrative adhering to mandatory operational controls.</p>';
        } else if (action === 'tone') {
          result = `<p><strong>Corporate Audit Finding:</strong> ${clean}</p>`;
        } else if (action === 'detailed') {
          result = `${normalizeToRichHtml(value)}<p><em>Detailed Evidence: Operational sampling across 72 hours confirmed deviation from approved SLA standards.</em></p>`;
        } else if (action === 'shorter') {
          const firstSentence = clean.split('.')[0];
          result = `<p>${firstSentence ? firstSentence.trim() + '.' : clean}</p>`;
        }
        setPendingProposal({
          html: result,
          isSelection: false,
        });
      }
    } catch (err: any) {
      setAiError(err?.message || 'AI text formatting failed. Please verify the flow and try again.');
    } finally {
      setIsFieldLoading(false);
    }
  };

  // Selection-based AI Rewrite trigger
  const handleTriggerSelectionAction = async (option: AiFormattingMenuOption) => {
    if (!selectedRange) return;
    const action = normalizeAiRewriteAction(option.action);
    const targetSelection = { ...selectedRange };
    setSelectionAnchorEl(null);
    setAiError(null);
    setIsFieldLoading(true);

    try {
      if (onAiRewrite) {
        const rewritten = await onAiRewrite(action, targetSelection.text, option);
        if (rewritten && typeof rewritten === 'string') {
          setPendingProposal({
            html: formatInlineSelectionResult(rewritten),
            isSelection: true,
            from: targetSelection.from,
            to: targetSelection.to,
            originalSelectionText: targetSelection.text,
          });
        } else {
          setAiError('AI formatting returned no content for the selected text.');
        }
      } else {
        await new Promise((res) => setTimeout(res, 450));
        const snippet = targetSelection.text;
        let result = snippet;
        if (action === 'rewrite') result = `${snippet} (Refined for audit clarity)`;
        else if (action === 'tone') result = `Formal assessment indicates ${snippet.toLowerCase()}`;
        else if (action === 'detailed') result = `${snippet}, substantiated through controlled testing evidence`;
        else if (action === 'shorter') result = snippet.split(',')[0].trim();

        setPendingProposal({
          html: result,
          isSelection: true,
          from: targetSelection.from,
          to: targetSelection.to,
          originalSelectionText: targetSelection.text,
        });
      }
    } catch (err: any) {
      setAiError(err?.message || 'AI text formatting failed. Please verify the flow and try again.');
    } finally {
      setIsFieldLoading(false);
    }
  };

  const handleAcceptProposal = () => {
    if (!pendingProposal || !editor) return;

    if (
      pendingProposal.isSelection &&
      pendingProposal.from !== undefined &&
      pendingProposal.to !== undefined
    ) {
      editor
        .chain()
        .focus()
        .insertContentAt(
          { from: pendingProposal.from, to: pendingProposal.to },
          pendingProposal.html
        )
        .run();
      const updated = editor.isEmpty ? '' : editor.getHTML();
      lastEmittedRef.current = updated;
      onChange(updated);
      onAcceptAiProposal?.(updated, true);
    } else {
      const normalized = normalizeToRichHtml(pendingProposal.html);
      lastEmittedRef.current = normalized;
      editor.commands.setContent(normalized, { emitUpdate: false });
      onChange(normalized);
      onAcceptAiProposal?.(normalized, false);
    }

    setAiError(null);
    setPendingProposal(null);
    setSelectedRange(null);
  };

  const handleDiscardProposal = () => {
    setPendingProposal(null);
  };

  const handleSaveRemark = () => {
    if (onRemarkChange) {
      onRemarkChange(localRemark.trim());
    }
    setIsRemarkOpen(false);
  };

  const handleClearRemark = () => {
    setLocalRemark('');
    if (onRemarkChange) {
      onRemarkChange('');
    }
    setIsRemarkOpen(false);
  };

  // Neutral border without blue focus border/ring
  const borderColor = error
    ? '#EF4444'
    : !isEditable
    ? '#E2E8F0'
    : isHovered
    ? '#94A3B8'
    : '#CBD5E1';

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
      {/* Header: Shown when label, extraHeaderActions, versionBadge, or Feedback is enabled */}
      {(label || extraHeaderActions || versionBadge || showFeedback) && (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '5px',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {/* Left: AI Magic Wand BEFORE Label */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          {isEditable && (
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <SharedTooltip
                title={
                  pendingProposal !== null
                    ? 'Accept or discard current AI generation to rewrite again'
                    : 'AI Writing & Rewrite Options'
                }
                placement="top"
              >
                <button
                  type="button"
                  onClick={(e) => !isAiDisabled && setWandAnchorEl(wandAnchorEl ? null : e.currentTarget)}
                  disabled={isAiDisabled}
                  style={{
                    background: Boolean(wandAnchorEl) ? '#EFF6FF' : 'transparent',
                    border: 'none',
                    padding: '0 2px',
                    height: '18px',
                    borderRadius: '3px',
                    cursor: isAiDisabled ? 'not-allowed' : 'pointer',
                    opacity: isAiDisabled ? 0.45 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#000099',
                    transition: 'all 0.15s ease',
                    lineHeight: 1,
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
          )}

          {label && (
            <SharedFieldLabel
              label={label}
              required={required}
              error={Boolean(error)}
              disabled={disabled}
              style={{ marginBottom: 0 }}
            />
          )}

          {versionBadge && (
            <span
              style={{
                fontSize: '10px',
                fontWeight: 700,
                color: '#000099',
                backgroundColor: '#EFF6FF',
                border: '1px solid #BFDBFE',
                borderRadius: '4px',
                padding: '1px 6px',
              }}
            >
              {versionBadge}
            </span>
          )}
        </div>

        {/* Right: Extra Header Actions + Feedback Option */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          {extraHeaderActions}

          {showFeedback && localRemark ? (
            <SharedTooltip
              title={`Feedback: "${localRemark}"${!isEditable ? '' : ' (Click to edit)'}`}
              placement="top"
            >
              <button
                type="button"
                onClick={() => isEditable && setIsRemarkOpen((prev) => !prev)}
                disabled={!isEditable}
                style={{
                  background: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '10px',
                  padding: '0 7px',
                  height: '18px',
                  lineHeight: '16px',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#1D4ED8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  cursor: !isEditable ? 'default' : 'pointer',
                  fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                }}
              >
                <Plus size={11} style={{ color: '#1D4ED8' }} />
                <span>Feedback Added</span>
              </button>
            </SharedTooltip>
          ) : showFeedback && isEditable ? (
            <SharedTooltip
              title={isRemarkOpen ? 'Hide feedback' : 'Add feedback for AI'}
              placement="top"
            >
              <button
                type="button"
                onClick={() => setIsRemarkOpen((prev) => !prev)}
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
                  lineHeight: '16px',
                  borderRadius: '3px',
                  fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                }}
              >
                <Plus size={11} style={{ color: isRemarkOpen ? '#000099' : '#64748B' }} />
                <span>{isRemarkOpen ? 'Hide Feedback' : 'Add Feedback'}</span>
              </button>
            </SharedTooltip>
          ) : null}
        </div>
      </div>
      )}

      {/* Editor Container — Clean Neutral Border (No Blue Focus Border/Ring) */}
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          border: `1px solid ${borderColor}`,
          borderRadius: '6px',
          backgroundColor: !isEditable ? '#FAFAFA' : '#FFFFFF',
          transition: 'border-color 0.15s ease',
          boxShadow: 'none',
          outline: 'none',
          overflow: 'visible',
        }}
      >
        {/* Top Formatting Toolbar with Contextual Selection AI Button */}
        {toolbarPosition === 'top' && (
          <RichTextToolbar
            editor={editor}
            options={toolbarOptions}
            fontSizes={fontSizes}
            position="top"
            disabled={!isEditable}
            rightSlot={
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                {!(label || extraHeaderActions || versionBadge || showFeedback) && isEditable && (
                  <div style={{ position: 'relative', display: 'inline-flex' }}>
                    <SharedTooltip title="AI Formatting Options" placement="top">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isAiDisabled) setWandAnchorEl(wandAnchorEl ? null : e.currentTarget);
                        }}
                        disabled={isAiDisabled}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                          padding: '2px 7px',
                          height: '24px',
                          borderRadius: '4px',
                          backgroundColor: Boolean(wandAnchorEl) ? '#EFF6FF' : '#FFFFFF',
                          border: '1px solid #CBD5E1',
                          color: '#000099',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: isAiDisabled ? 'not-allowed' : 'pointer',
                          opacity: isAiDisabled ? 0.45 : 1,
                        }}
                      >
                        {effectiveLoading ? (
                          <Loader2 size={11.5} className="animate-spin" style={{ color: '#000099' }} />
                        ) : (
                          <Sparkles size={11.5} style={{ color: '#000099' }} />
                        )}
                        <span>AI Format</span>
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
                )}

                {selectedRange && !isAiDisabled && (
                <div style={{ position: 'relative', display: 'inline-flex' }}>
                  <SharedTooltip title="AI options for selected text" placement="top">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectionAnchorEl(selectionAnchorEl ? null : e.currentTarget);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '2px 8px',
                        height: '24px',
                        borderRadius: '4px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #BFDBFE',
                        color: '#000099',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Sparkles size={11.5} style={{ color: '#000099' }} />
                      <span>Refine Selection</span>
                    </button>
                  </SharedTooltip>

                  <SharedPopover
                    open={Boolean(selectionAnchorEl)}
                    anchorEl={selectionAnchorEl}
                    onClose={() => setSelectionAnchorEl(null)}
                    menuWidth={220}
                  >
                    {resolvedAiOptions.map((item) => (
                      <SharedPopoverItem
                        key={item.id || item.formattingId || `${item.action}-${item.label}`}
                        icon={resolveAiOptionIcon(item.action)}
                        label={item.label}
                        onClick={() => handleTriggerSelectionAction(item)}
                      />
                    ))}
                  </SharedPopover>
                </div>
                )}
              </div>
            }
          />
        )}

        {/* Editable Canvas */}
        <div
          onClick={() => {
            if (isEditable && editor && !editor.isFocused) {
              editor.commands.focus();
            }
          }}
          style={{
            position: 'relative',
            width: '100%',
            minHeight: computedMinHeight,
            maxHeight: computedMaxHeight,
            overflowY: computedMaxHeight || resizable ? 'auto' : 'visible',
            resize: resizable && isEditable ? 'vertical' : 'none',
            cursor: isEditable ? 'text' : 'default',
          }}
        >
          <EditorContent editor={editor} />

          {/* Loading Overlay */}
          {effectiveLoading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: 'rgba(255, 255, 255, 0.78)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#000099',
                zIndex: 5,
                borderRadius: '0 0 5px 5px',
              }}
            >
              <Loader2 size={16} className="animate-spin" color="#000099" />
              <span>Synthesizing with AI...</span>
            </div>
          )}
        </div>

        {/* Bottom Formatting Toolbar (if configured) */}
        {toolbarPosition === 'bottom' && (
          <RichTextToolbar
            editor={editor}
            options={toolbarOptions}
            fontSizes={fontSizes}
            position="bottom"
            disabled={!isEditable}
          />
        )}

        {/* Inline AI Formatting Error Banner */}
        {aiError && (
          <div
            style={{
              padding: '8px 12px',
              backgroundColor: '#FEF2F2',
              borderTop: '1px solid #FECACA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              fontSize: '12px',
              color: '#991B1B',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertCircle size={14} color="#DC2626" style={{ flexShrink: 0 }} />
              <span>{aiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiError(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#991B1B',
                cursor: 'pointer',
                padding: '2px',
                display: 'inline-flex',
              }}
              aria-label="Dismiss AI formatting error"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Pending AI Proposal Box Rendered Inside Component with Accept / Discard */}
        {pendingProposal !== null && (
          <div
            style={{
              padding: '10px 12px',
              backgroundColor: '#F8FAFC',
              borderTop: '1px solid #CBD5E1',
              borderBottomLeftRadius: '5px',
              borderBottomRightRadius: '5px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 700,
                  color: '#000099',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Sparkles size={12} color="#000099" />
                {pendingProposal.isSelection
                  ? 'Proposed AI Selection Refinement'
                  : 'Proposed AI Refinement'}
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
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
                  <X size={11.5} />
                  <span>Discard</span>
                </button>
                <button
                  type="button"
                  onClick={handleAcceptProposal}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 10px',
                    fontSize: '11px',
                    fontWeight: 700,
                    backgroundColor: '#000099',
                    color: '#FFFFFF',
                    borderRadius: '4px',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <Check size={11.5} />
                  <span>Accept</span>
                </button>
              </div>
            </div>
            <div
              className="iar-rich-text-content"
              dangerouslySetInnerHTML={{ __html: pendingProposal.html }}
              style={{
                fontSize: '13px',
                color: '#1E293B',
                lineHeight: 1.5,
                backgroundColor: '#FFFFFF',
                padding: '8px 10px',
                borderRadius: '4px',
                border: '1px solid #BFDBFE',
              }}
            />
          </div>
        )}
      </div>

      {/* Collapsible Feedback Panel (Bottom of Input Box, Light Blue Theme) */}
      {isRemarkOpen && (
        <div
          style={{
            marginTop: '6px',
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: '#EFF6FF',
            border: '1px solid #BFDBFE',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            animation: 'fadeIn 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#1E40AF' }}>
              Feedback to AI
            </span>
            <button
              type="button"
              onClick={() => setIsRemarkOpen(false)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1D4ED8', padding: '1px' }}
              aria-label="Close feedback"
            >
              <X size={13} />
            </button>
          </div>
          <input
            type="text"
            value={localRemark}
            onChange={(e) => setLocalRemark(e.target.value)}
            placeholder="Enter feedback or fine-tuning instructions for AI..."
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSaveRemark();
              }
            }}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '6px 10px',
              fontSize: '12px',
              border: '1px solid #93C5FD',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              color: '#1E293B',
              outline: 'none',
              fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            {remark && (
              <button
                type="button"
                onClick={handleClearRemark}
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

      {(error || helperText) && (
        <span
          style={{
            marginTop: '4px',
            fontSize: '11px',
            color: error ? '#DC2626' : '#64748B',
            fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          }}
        >
          {error || helperText}
        </span>
      )}
    </div>
  );
};

export default SharedAiRichTextInput;
