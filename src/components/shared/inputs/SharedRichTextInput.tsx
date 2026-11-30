import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered
} from 'lucide-react';
import { SharedFieldLabel } from '../common/SharedFieldLabel';

export interface SharedRichTextInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  rows?: number;
  minHeight?: number | string;
  disabled?: boolean;
  helperText?: string;
  error?: string;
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

export const SharedRichTextInput: React.FC<SharedRichTextInputProps> = ({
  label,
  value,
  onChange,
  required = false,
  placeholder = 'Enter text...',
  rows = 3,
  minHeight,
  disabled = false,
  helperText,
  error,
  className = '',
  style,
  extraHeaderActions,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    bulletList: false,
    orderedList: false,
  });
  const [currentFontSize, setCurrentFontSize] = useState('14px');

  // Compute minimum height based on rows
  const computedMinHeight = minHeight || `${Math.max(60, rows * 22 + 20)}px`;

  // Sync value from outside if changed externally (avoid resetting if user is typing)
  useEffect(() => {
    if (editorRef.current) {
      const currentHtml = editorRef.current.innerHTML;
      if (value !== currentHtml && (value || '') !== (currentHtml === '<br>' ? '' : currentHtml)) {
        editorRef.current.innerHTML = value || '';
      }
    }
  }, [value]);

  // Update active formatting states from document selection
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
      // Safe ignore in non-standard browsers
    }
  }, []);

  // Format execution handler
  const executeCommand = (command: string, val: string | null = null) => {
    if (disabled || !editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, val || undefined);
    updateActiveStates();
    handleInput();
  };

  // Font size apply
  const handleFontSizeChange = (size: string) => {
    if (disabled || !editorRef.current) return;
    editorRef.current.focus();
    setCurrentFontSize(size);

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      // If no text selected, apply fontSize via execCommand or font element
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

  // Handle content change
  const handleInput = () => {
    if (!editorRef.current) return;
    let html = editorRef.current.innerHTML;
    // Normalize empty content
    if (html === '<br>' || html === '<div><br></div>' || html === '<p><br></p>') {
      html = '';
    }
    onChange(html);
  };

  const isBlank = !value || value === '<br>' || value.trim() === '';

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
          <SharedFieldLabel label={label} required={required} />
          {extraHeaderActions && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              {extraHeaderActions}
            </div>
          )}
        </div>
      )}

      {/* Editor Box */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          border: `1px solid ${error ? '#DC2626' : isFocused ? '#000099' : '#D8D8D8'}`,
          borderRadius: '6px',
          backgroundColor: disabled ? '#F8FAFC' : '#FFFFFF',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          boxShadow: isFocused ? '0 0 0 1px #000099' : 'none',
          opacity: disabled ? 0.7 : 1,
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
            {/* Bold Button */}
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

            {/* Italic Button */}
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

            {/* Underline Button */}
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

            {/* Divider */}
            <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 3px' }} />

            {/* Font Size Selector */}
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

            {/* Divider */}
            <div style={{ width: '1px', height: '16px', backgroundColor: '#CBD5E1', margin: '0 3px' }} />

            {/* Bullets List Button */}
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

            {/* Numbered List Button */}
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

          {/* Placeholder Overlay */}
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
        </div>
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
