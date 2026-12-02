import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useEditor, EditorContent, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, FontSize } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  Undo2,
  Redo2,
  ChevronDown,
  Check,
} from 'lucide-react';
import { SharedFieldLabel } from '../common/SharedFieldLabel';

export interface RichTextToolbarOptions {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSize?: boolean;
  bulletList?: boolean;
  orderedList?: boolean;
  indent?: boolean;
  clearFormat?: boolean;
  undoRedo?: boolean;
}

export interface FontSizeOption {
  label: string;
  value: string;
}

export interface SharedRichTextInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  rows?: number;
  minHeight?: number | string;
  maxHeight?: number | string;
  disabled?: boolean;
  readOnly?: boolean;
  helperText?: string;
  error?: string;
  className?: string;
  style?: React.CSSProperties;
  extraHeaderActions?: React.ReactNode;
  /** Customize which formatting controls appear in the toolbar */
  toolbarOptions?: RichTextToolbarOptions;
  /** Customize available font sizes (defaults to 12px, 14px, 16px, 18px) */
  fontSizes?: FontSizeOption[];
  /** Position of the formatting toolbar */
  toolbarPosition?: 'top' | 'bottom';
  /** Hide toolbar completely (e.g. compact preview) */
  hideToolbar?: boolean;
  /** Allow vertical resizing of the editor box */
  resizable?: boolean;
  /** Optional callbacks */
  onFocus?: () => void;
  onBlur?: () => void;
  onSelectionChange?: (
    selectedText: string,
    range: { from: number; to: number } | null,
    editor: Editor
  ) => void;
}

export const DEFAULT_FONT_SIZES: FontSizeOption[] = [
  { label: '12px', value: '12px' },
  { label: '14px', value: '14px' },
  { label: '16px', value: '16px' },
  { label: '18px', value: '18px' },
];

export const DEFAULT_TOOLBAR_OPTIONS: Required<RichTextToolbarOptions> = {
  bold: true,
  italic: true,
  underline: true,
  fontSize: true,
  bulletList: true,
  orderedList: true,
  indent: true,
  clearFormat: true,
  undoRedo: true,
};

/**
 * Normalizes incoming external strings (plain text with newlines OR standard HTML)
 * into clean HTML for Tiptap without losing line breaks from legacy Dataverse records.
 */
export function normalizeToRichHtml(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '<br>' || trimmed === '<p></p>' || trimmed === '<p><br></p>') {
    return '';
  }
  // Already contains HTML tags
  if (/<[a-z][\s\S]*>/i.test(raw)) {
    return raw;
  }
  // Plain text: preserve line breaks cleanly as paragraphs
  const escaped = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\r?\n/)
    .map((line) => (line.length > 0 ? `<p>${line}</p>` : '<p></p>'))
    .join('');
}

export interface RichTextToolbarProps {
  editor: Editor | null;
  options?: RichTextToolbarOptions;
  fontSizes?: FontSizeOption[];
  position?: 'top' | 'bottom';
  disabled?: boolean;
  rightSlot?: React.ReactNode;
}

export const RichTextToolbar: React.FC<RichTextToolbarProps> = ({
  editor,
  options,
  fontSizes = DEFAULT_FONT_SIZES,
  position = 'top',
  disabled = false,
  rightSlot,
}) => {
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);
  const sizeDropdownRef = useRef<HTMLDivElement>(null);

  const mergedOptions = useMemo(
    () => ({ ...DEFAULT_TOOLBAR_OPTIONS, ...options }),
    [options]
  );

  // Close font size dropdown on outside click
  useEffect(() => {
    if (!sizeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (sizeDropdownRef.current && !sizeDropdownRef.current.contains(e.target as Node)) {
        setSizeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [sizeMenuOpen]);

  const editorState = useEditorState({
    editor,
    selector: (ctx) => {
      const ed = ctx.editor;
      if (!ed) {
        return {
          isBold: false,
          isItalic: false,
          isUnderline: false,
          isBulletList: false,
          isOrderedList: false,
          canSinkList: false,
          canLiftList: false,
          canUndo: false,
          canRedo: false,
          fontSize: '14px',
        };
      }
      const rawSize = ed.getAttributes('textStyle')?.fontSize as string | undefined;
      return {
        isBold: ed.isActive('bold'),
        isItalic: ed.isActive('italic'),
        isUnderline: ed.isActive('underline'),
        isBulletList: ed.isActive('bulletList'),
        isOrderedList: ed.isActive('orderedList'),
        canSinkList: ed.can().sinkListItem('listItem'),
        canLiftList: ed.can().liftListItem('listItem'),
        canUndo: ed.can().undo(),
        canRedo: ed.can().redo(),
        fontSize: rawSize || '14px',
      };
    },
  });

  if (!editor || disabled) return null;

  const state = editorState || {
    isBold: false,
    isItalic: false,
    isUnderline: false,
    isBulletList: false,
    isOrderedList: false,
    canSinkList: false,
    canLiftList: false,
    canUndo: false,
    canRedo: false,
    fontSize: '14px',
  };

  const renderBtn = (
    title: string,
    isActive: boolean,
    onAction: () => void,
    icon: React.ReactNode,
    isDisabled = false
  ) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={isActive}
      disabled={isDisabled}
      onMouseDown={(e) => {
        // Prevent focus loss so highlighted text selection is preserved
        e.preventDefault();
        if (!isDisabled) {
          onAction();
        }
      }}
      className={`iar-rt-toolbar-btn ${isActive ? 'is-active' : ''}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '26px',
        height: '26px',
        borderRadius: '4px',
        border: isActive ? '1px solid #CBD5E1' : '1px solid transparent',
        backgroundColor: isActive ? '#E2E8F0' : 'transparent',
        color: isDisabled ? '#CBD5E1' : isActive ? '#0F172A' : '#475569',
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        transition: 'background-color 0.12s ease, color 0.12s ease',
        padding: 0,
        outline: 'none',
      }}
    >
      {icon}
    </button>
  );

  const showTextGroup = mergedOptions.bold || mergedOptions.italic || mergedOptions.underline;
  const showListGroup = mergedOptions.bulletList || mergedOptions.orderedList || mergedOptions.indent;
  const showUtilityGroup = mergedOptions.clearFormat || mergedOptions.undoRedo;

  return (
    <div
      className="iar-rt-toolbar"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '4px',
        padding: '4px 8px',
        backgroundColor: '#F8FAFC',
        borderBottom: position === 'top' ? '1px solid #E2E8F0' : 'none',
        borderTop: position === 'bottom' ? '1px solid #E2E8F0' : 'none',
        borderTopLeftRadius: position === 'top' ? '5px' : 0,
        borderTopRightRadius: position === 'top' ? '5px' : 0,
        borderBottomLeftRadius: position === 'bottom' ? '5px' : 0,
        borderBottomRightRadius: position === 'bottom' ? '5px' : 0,
        userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px' }}>
        {/* Primary Text Marks */}
        {mergedOptions.bold &&
          renderBtn(
            'Bold (Ctrl+B)',
            state.isBold,
            () => editor.chain().focus().toggleBold().run(),
            <Bold size={13.5} strokeWidth={2.4} />
          )}
        {mergedOptions.italic &&
          renderBtn(
            'Italic (Ctrl+I)',
            state.isItalic,
            () => editor.chain().focus().toggleItalic().run(),
            <Italic size={13.5} strokeWidth={2.4} />
          )}
        {mergedOptions.underline &&
          renderBtn(
            'Underline (Ctrl+U)',
            state.isUnderline,
            () => editor.chain().focus().toggleUnderline().run(),
            <Underline size={13.5} strokeWidth={2.4} />
          )}

        {/* Font Size Selector (Custom non-blurring popover so text selection is never lost) */}
        {mergedOptions.fontSize && (
          <>
            {showTextGroup && (
              <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 4px' }} />
            )}
            <div ref={sizeDropdownRef} style={{ position: 'relative', display: 'inline-flex' }}>
              <button
                type="button"
                title="Font Size"
                aria-label="Font Size"
                aria-expanded={sizeMenuOpen}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setSizeMenuOpen((prev) => !prev);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '4px',
                  height: '26px',
                  minWidth: '58px',
                  padding: '0 7px',
                  borderRadius: '4px',
                  border: '1px solid #CBD5E1',
                  backgroundColor: '#FFFFFF',
                  color: '#334155',
                  fontSize: '11.5px',
                  fontWeight: 500,
                  cursor: 'pointer',
                  outline: 'none',
                  fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                }}
              >
                <span>{state.fontSize}</span>
                <ChevronDown size={11} color="#64748B" />
              </button>

              {sizeMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: position === 'bottom' ? 'auto' : 'calc(100% + 4px)',
                    bottom: position === 'bottom' ? 'calc(100% + 4px)' : 'auto',
                    left: 0,
                    zIndex: 50,
                    minWidth: '96px',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                    boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)',
                    padding: '4px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  {fontSizes.map((sz) => {
                    const isSelected = state.fontSize === sz.value;
                    return (
                      <button
                        key={sz.value}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          if (sz.value === '14px') {
                            // Apply explicit 14px or reset to default cleanly
                            editor.chain().focus().setFontSize(sz.value).run();
                          } else {
                            editor.chain().focus().setFontSize(sz.value).run();
                          }
                          setSizeMenuOpen(false);
                        }}
                        className="iar-rt-size-option"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          width: '100%',
                          padding: '5px 8px',
                          borderRadius: '4px',
                          border: 'none',
                          backgroundColor: isSelected ? '#F1F5F9' : 'transparent',
                          color: isSelected ? '#0F172A' : '#334155',
                          fontSize: sz.value,
                          fontWeight: isSelected ? 600 : 400,
                          cursor: 'pointer',
                          textAlign: 'left',
                          outline: 'none',
                          lineHeight: 1.25,
                          fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
                        }}
                      >
                        <span>{sz.label}</span>
                        {isSelected && <Check size={12} color="#334155" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* Lists & Nesting */}
        {showListGroup && (
          <>
            {(showTextGroup || mergedOptions.fontSize) && (
              <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 4px' }} />
            )}
            {mergedOptions.bulletList &&
              renderBtn(
                'Bulleted List (Ctrl+Shift+8)',
                state.isBulletList,
                () => editor.chain().focus().toggleBulletList().run(),
                <List size={14} strokeWidth={2.2} />
              )}
            {mergedOptions.orderedList &&
              renderBtn(
                'Numbered List (Ctrl+Shift+7)',
                state.isOrderedList,
                () => editor.chain().focus().toggleOrderedList().run(),
                <ListOrdered size={14} strokeWidth={2.2} />
              )}
            {mergedOptions.indent && (state.isBulletList || state.isOrderedList) && (
              <>
                {renderBtn(
                  'Increase Indent (Tab)',
                  false,
                  () => editor.chain().focus().sinkListItem('listItem').run(),
                  <IndentIncrease size={13.5} strokeWidth={2.2} />,
                  !state.canSinkList
                )}
                {renderBtn(
                  'Decrease Indent (Shift+Tab)',
                  false,
                  () => editor.chain().focus().liftListItem('listItem').run(),
                  <IndentDecrease size={13.5} strokeWidth={2.2} />,
                  !state.canLiftList
                )}
              </>
            )}
          </>
        )}

        {/* Clear Formatting & Undo/Redo */}
        {showUtilityGroup && (
          <>
            <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 4px' }} />
            {mergedOptions.clearFormat &&
              renderBtn(
                'Clear Formatting',
                false,
                () => editor.chain().focus().unsetAllMarks().clearNodes().run(),
                <RemoveFormatting size={13.5} strokeWidth={2.2} />
              )}
            {mergedOptions.undoRedo && (
              <>
                {renderBtn(
                  'Undo (Ctrl+Z)',
                  false,
                  () => editor.chain().focus().undo().run(),
                  <Undo2 size={13.5} strokeWidth={2.2} />,
                  !state.canUndo
                )}
                {renderBtn(
                  'Redo (Ctrl+Y)',
                  false,
                  () => editor.chain().focus().redo().run(),
                  <Redo2 size={13.5} strokeWidth={2.2} />,
                  !state.canRedo
                )}
              </>
            )}
          </>
        )}
      </div>

      {rightSlot && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          {rightSlot}
        </div>
      )}
    </div>
  );
};

export const SharedRichTextInput: React.FC<SharedRichTextInputProps> = ({
  label,
  value,
  onChange,
  required = false,
  placeholder = 'Enter text...',
  rows = 3,
  minHeight,
  maxHeight,
  disabled = false,
  readOnly = false,
  helperText,
  error,
  className = '',
  style,
  extraHeaderActions,
  toolbarOptions,
  fontSizes = DEFAULT_FONT_SIZES,
  toolbarPosition = 'top',
  hideToolbar = false,
  resizable = false,
  onFocus,
  onBlur,
  onSelectionChange,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const lastEmittedRef = useRef<string>(value || '');
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  const onBlurRef = useRef(onBlur);
  const onSelectionChangeRef = useRef(onSelectionChange);

  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;
  onBlurRef.current = onBlur;
  onSelectionChangeRef.current = onSelectionChange;

  const isEditable = !disabled && !readOnly;
  const computedMinHeight =
    minHeight !== undefined
      ? typeof minHeight === 'number'
        ? `${minHeight}px`
        : minHeight
      : `${Math.max(72, rows * 24 + 18)}px`;

  const computedMaxHeight =
    maxHeight !== undefined
      ? typeof maxHeight === 'number'
        ? `${maxHeight}px`
        : maxHeight
      : undefined;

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
    editable: isEditable,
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
        // Strip bloated background/font-family inline overrides from Word/Outlook/Teams pastes
        return html
          .replace(/background(-color)?\s*:[^;"']*;?/gi, '')
          .replace(/font-family\s*:[^;"']*;?/gi, '')
          .replace(/color\s*:[^;"']*;?/gi, '');
      },
    },
    onUpdate: ({ editor: ed }) => {
      const nextHtml = ed.isEmpty ? '' : ed.getHTML();
      lastEmittedRef.current = nextHtml;
      onChangeRef.current(nextHtml);
    },
    onFocus: () => {
      onFocusRef.current?.();
    },
    onBlur: () => {
      onBlurRef.current?.();
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (!onSelectionChangeRef.current) return;
      const { from, to, empty } = ed.state.selection;
      if (empty) {
        onSelectionChangeRef.current('', null, ed);
      } else {
        const text = ed.state.doc.textBetween(from, to, ' ');
        onSelectionChangeRef.current(text, { from, to }, ed);
      }
    },
  });

  editorRef.current = editor;

  // Sync editable state dynamically
  useEffect(() => {
    if (editor && editor.isEditable !== isEditable) {
      editor.setEditable(isEditable);
    }
  }, [editor, isEditable]);

  // Sync external value changes (without disturbing cursor while typing)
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

  // Neutral border without blue focus ring
  const borderColor = error
    ? '#EF4444'
    : !isEditable
    ? '#E2E8F0'
    : isHovered
    ? '#94A3B8'
    : '#CBD5E1';

  return (
    <div
      className={`shared-rich-text-input-container ${className}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        ...style,
      }}
    >
      {/* Field Label Header */}
      {label && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '4px',
          }}
        >
          <SharedFieldLabel
            label={label}
            required={required}
            error={Boolean(error)}
            disabled={disabled}
            style={{ marginBottom: 0 }}
          />
          {extraHeaderActions && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              {extraHeaderActions}
            </div>
          )}
        </div>
      )}

      {/* Editor Container — Clean Neutral Border (No Blue Focus Border/Ring) */}
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          border: `1px solid ${borderColor}`,
          borderRadius: '6px',
          backgroundColor: !isEditable ? '#FAFAFA' : '#FFFFFF',
          transition: 'border-color 0.15s ease',
          boxShadow: 'none',
          outline: 'none',
          opacity: disabled ? 0.85 : 1,
          overflow: 'visible',
        }}
      >
        {!hideToolbar && toolbarPosition === 'top' && (
          <RichTextToolbar
            editor={editor}
            options={toolbarOptions}
            fontSizes={fontSizes}
            position="top"
            disabled={!isEditable}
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
        </div>

        {!hideToolbar && toolbarPosition === 'bottom' && (
          <RichTextToolbar
            editor={editor}
            options={toolbarOptions}
            fontSizes={fontSizes}
            position="bottom"
            disabled={!isEditable}
          />
        )}
      </div>

      {/* Helper text / error */}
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

export default SharedRichTextInput;
