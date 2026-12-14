import React, { useId, useMemo, useRef } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import type {
  AutocompleteProps,
  AutocompleteRenderInputParams,
} from '@mui/material/Autocomplete';
import CircularProgress from '@mui/material/CircularProgress';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import CloseIcon from '@mui/icons-material/Close';
import { SharedFieldLabel } from '../common/SharedFieldLabel';
import { SharedFieldError } from '../common/SharedFieldError';
import { sortOptionsAscending } from '../../../utils/sortUtils';
import {
  PaginatedListbox,
  PaginatedListboxContext,
  AUTOCOMPLETE_PAPER_SLOT_PROPS,
  AUTOCOMPLETE_POPPER_SLOT_PROPS,
} from './PaginatedListbox';

export interface SharedAutocompleteProps<T> {
  label?: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: readonly T[];
  placeholder?: string;
  inputValue?: string;
  onInputChange?: (inputValue: string, reason?: string) => void;
  getOptionLabel?: (option: T) => string;
  isOptionEqualToValue?: (option: T, value: T) => boolean;
  renderOption?: AutocompleteProps<T, false, boolean, false>['renderOption'];
  filterOptions?: AutocompleteProps<T, false, boolean, false>['filterOptions'];
  required?: boolean;
  error?: boolean;
  errorMessage?: string;
  helperText?: string;
  disabled?: boolean;
  readOnly?: boolean;
  loading?: boolean;
  clearable?: boolean;
  fullWidth?: boolean;
  size?: 'small' | 'medium';
  name?: string;
  id?: string;
  className?: string;
  accentArrow?: boolean;
  noOptionsText?: React.ReactNode;
  loadingText?: React.ReactNode;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  slotProps?: {
    autocomplete?: Partial<AutocompleteProps<T, false, boolean, false>>;
  };
  extraHeaderActions?: React.ReactNode;
}

/**
 * Reusable generic Autocomplete component for enterprise forms.
 * Supports dual controlled state (selected value + text inputValue) with Tailwind styling.
 */
export function SharedAutocomplete<T>({
  label,
  value,
  onChange,
  options,
  placeholder,
  inputValue,
  onInputChange,
  getOptionLabel = (option: T) => (typeof option === 'string' ? option : String(option ?? '')),
  isOptionEqualToValue,
  renderOption,
  filterOptions,
  required = false,
  error = false,
  errorMessage,
  helperText,
  disabled = false,
  readOnly = false,
  loading = false,
  clearable = true,
  fullWidth = true,
  size = 'small',
  name,
  id: externalId,
  className = '',
  accentArrow = true, // Red arrow indicator matching reference screenshot
  noOptionsText = 'No options found',
  loadingText = 'Loading options...',
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  slotProps,
  extraHeaderActions,
}: SharedAutocompleteProps<T>) {
  const generatedId = useId();
  const inputId = externalId || `autocomplete-${generatedId}`;
  const helperId = `${inputId}-helper`;
  const inputDomRef = useRef<HTMLInputElement | null>(null);
  const sortedOptions = useMemo(
    () => sortOptionsAscending(options, getOptionLabel),
    [options, getOptionLabel]
  );

  const heightClass = size === 'small' ? 'h-9 text-sm' : 'h-10 text-base';

  const borderClass = error
    ? 'border-red-500 focus-within:border-red-600 focus-within:ring-2 focus-within:ring-red-100'
    : disabled
    ? 'border-slate-200 bg-[#FAFAFA] text-slate-800'
    : readOnly
    ? 'border-slate-200 bg-[#FAFAFA] text-slate-700'
    : 'border-slate-300 bg-white hover:border-slate-400 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100';

  return (
    <div className={`${fullWidth ? 'w-full' : 'inline-block'} ${className}`}>
      {label && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
          <SharedFieldLabel
            htmlFor={inputId}
            label={label}
            required={required}
            error={error}
            disabled={disabled}
            style={{ marginBottom: 0 }}
          />
          {extraHeaderActions}
        </div>
      )}

      <div
        className={`relative flex items-center rounded border transition-all duration-150 ${heightClass} ${borderClass}`}
        style={{
          minHeight: size === 'small' ? 'var(--control-min-height-sm, 2.25rem)' : 'var(--control-min-height-md, 2.5rem)',
          backgroundColor: disabled ? '#FAFAFA' : readOnly ? '#FAFAFA' : '#FFFFFF',
          borderColor: error ? '#ef4444' : '#CBD5E1',
        }}
      >
        <PaginatedListboxContext.Provider value={{ hasMore, isLoadingMore }}>
        <Autocomplete<T, false, boolean, false>
          id={inputId}
          options={sortedOptions}
          value={value}
          onChange={(_event, newValue) => {
            onChange(newValue);
          }}
          inputValue={inputValue}
          onInputChange={(_event, newInputValue, reason) => {
            if (onInputChange) {
              onInputChange(newInputValue, reason);
            }
          }}
          getOptionLabel={getOptionLabel}
          isOptionEqualToValue={isOptionEqualToValue}
          disabled={disabled}
          readOnly={readOnly}
          openOnFocus={!disabled && !readOnly}
          loading={loading}
          disableClearable={!clearable}
          filterOptions={
            filterOptions ||
            ((opts, state) => {
              const q = (state.inputValue || '').trim().toLowerCase();
              const selectedLabel = value ? getOptionLabel(value).trim().toLowerCase() : '';
              if (!q || (selectedLabel && q === selectedLabel)) {
                return opts as T[];
              }
              return (opts as T[]).filter((option) => {
                const label = getOptionLabel(option).toLowerCase();
                const email = String((option as any)?.email || '').toLowerCase();
                const networkId = String((option as any)?.networkId || '').toLowerCase();
                return label.includes(q) || email.includes(q) || networkId.includes(q);
              });
            })
          }
          noOptionsText={noOptionsText}
          loadingText={loadingText}
          popupIcon={
            <KeyboardArrowDownIcon
              className={`!w-4 !h-4 transition-colors ${
                accentArrow ? 'text-red-500 hover:text-red-600' : 'text-slate-500 hover:text-slate-700'
              }`}
            />
          }
          clearIcon={<CloseIcon className="!w-3.5 !h-3.5 text-slate-400 hover:text-slate-600" />}
          renderOption={
            renderOption ||
            ((props, option, { selected }) => {
              const { key, ...liProps } = props;
              const email = String((option as any)?.email || '').trim();
              return (
                <li
                  key={key}
                  {...liProps}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    liProps.onMouseDown?.(e);
                  }}
                  className={`px-3 py-2 text-sm cursor-pointer transition-colors ${
                    selected ? 'bg-blue-50 text-blue-700 font-medium' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                  style={{
                    padding: '6px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '1px',
                  }}
                >
                  <span style={{ fontSize: '13px', lineHeight: 1.3 }}>{getOptionLabel(option)}</span>
                  {email && (
                    <span style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.2 }}>{email}</span>
                  )}
                </li>
              );
            })
          }
          renderInput={(params: AutocompleteRenderInputParams) => {
            const { ref, startAdornment, endAdornment } = params.slotProps.input;
            const htmlInputProps = params.slotProps.htmlInput as React.InputHTMLAttributes<HTMLInputElement> & {
              ref?: React.Ref<HTMLInputElement>;
            };

            return (
              <div
                ref={ref}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('button, .MuiAutocomplete-endAdornment')) return;
                  if (!disabled && !readOnly && document.activeElement !== inputDomRef.current) {
                    inputDomRef.current?.focus();
                  }
                }}
                className="w-full flex items-center px-3 h-full"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  height: '100%',
                  padding: '0 10px',
                  cursor: disabled ? 'not-allowed' : 'text',
                }}
              >
                {startAdornment}
                <input
                  {...htmlInputProps}
                  ref={(node) => {
                    inputDomRef.current = node;
                    const extRef = htmlInputProps?.ref;
                    if (typeof extRef === 'function') extRef(node);
                    else if (extRef && typeof extRef === 'object') (extRef as any).current = node;
                  }}
                  name={name}
                  placeholder={placeholder}
                  className="grow bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none font-normal w-full"
                  style={{
                    border: 'none',
                    outline: 'none',
                    boxShadow: 'none',
                    background: 'transparent',
                    backgroundColor: 'transparent',
                    fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
                    fontSize: '13px',
                    color: '#1E293B',
                    flexGrow: 1,
                    width: '100%',
                    padding: '4px 0',
                    margin: 0,
                    lineHeight: '1.5',
                  }}
                  aria-invalid={error}
                  aria-describedby={errorMessage || helperText ? helperId : undefined}
                  aria-required={required}
                />
                {loading && (
                  <CircularProgress
                    size={14}
                    style={{ color: '#000099', flexShrink: 0, marginRight: '4px' }}
                  />
                )}
                {endAdornment}
              </div>
            );
          }}
          className="w-full h-full"
          sx={{
            height: '100%',
            '& .MuiAutocomplete-endAdornment': {
              position: 'relative',
              right: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '2px',
              paddingRight: '4px',
            },
            '& input': {
              border: 'none !important',
              outline: 'none !important',
              boxShadow: 'none !important',
              background: 'transparent !important',
            },
          }}
          slots={{
            listbox: PaginatedListbox,
            ...(slotProps?.autocomplete as any)?.slots,
          }}
          slotProps={{
            popper: AUTOCOMPLETE_POPPER_SLOT_PROPS,
            paper: AUTOCOMPLETE_PAPER_SLOT_PROPS,
            listbox: {
              onScroll: (event: React.UIEvent<HTMLUListElement>) => {
                const el = event.currentTarget;
                if (
                  hasMore &&
                  !isLoadingMore &&
                  !loading &&
                  onLoadMore &&
                  el.scrollTop + el.clientHeight >= el.scrollHeight - 40
                ) {
                  onLoadMore();
                }
              },
            },
          }}
          {...slotProps?.autocomplete}
        />
        </PaginatedListboxContext.Provider>
      </div>

      <SharedFieldError
        id={helperId}
        error={error}
        errorMessage={errorMessage}
        helperText={helperText}
      />
    </div>
  );
}

export default SharedAutocomplete;
