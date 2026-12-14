import { useId, useMemo, useRef } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import type { AutocompleteProps, AutocompleteRenderInputParams } from '@mui/material/Autocomplete';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import CloseIcon from '@mui/icons-material/Close';
import { SharedFieldLabel } from '../common/SharedFieldLabel';
import { SharedFieldError } from '../common/SharedFieldError';
import type { SelectOption } from './SharedSelect';
import { sortOptionsAscending } from '../../../utils/sortUtils';
import {
  PaginatedListbox,
  PaginatedListboxContext,
  AUTOCOMPLETE_PAPER_SLOT_PROPS,
  AUTOCOMPLETE_POPPER_SLOT_PROPS,
} from './PaginatedListbox';

export interface SharedMultiSelectProps<T = string> {
  label?: string;
  value: T[];
  onChange: (value: T[]) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  required?: boolean;
  error?: boolean;
  errorMessage?: string;
  helperText?: string;
  disabled?: boolean;
  readOnly?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  size?: 'small' | 'medium';
  name?: string;
  id?: string;
  className?: string;
  limitTags?: number;
  showCheckbox?: boolean;
  accentArrow?: boolean;
  noOptionsText?: React.ReactNode;
  loadingText?: React.ReactNode;
  inputValue?: string;
  onInputChange?: (inputValue: string, reason?: string) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  filterOptions?: AutocompleteProps<SelectOption<T>, true, false, false>['filterOptions'];
  slotProps?: {
    autocomplete?: Partial<
      AutocompleteProps<SelectOption<T>, true, false, false>
    >;
  };
  extraHeaderActions?: React.ReactNode;
}

/**
 * Reusable controlled MultiSelect component for enterprise forms.
 * Built on MUI Autocomplete (multiple) for searchable, accessible multi-selection
 * with compact enterprise Tailwind styling.
 */
export function SharedMultiSelect<T extends string | number>({
  label,
  value,
  onChange,
  options,
  placeholder = 'Select items',
  required = false,
  error = false,
  errorMessage,
  helperText,
  disabled = false,
  readOnly = false,
  loading = false,
  fullWidth = true,
  size = 'small',
  id: externalId,
  className = '',
  limitTags = 2,
  showCheckbox = true,
  accentArrow = false,
  noOptionsText = 'No options available',
  loadingText = 'Searching...',
  inputValue,
  onInputChange,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  filterOptions,
  slotProps,
  extraHeaderActions,
}: SharedMultiSelectProps<T>) {
  const generatedId = useId();
  const selectId = externalId || `multiselect-${generatedId}`;
  const helperId = `${selectId}-helper`;
  const inputDomRef = useRef<HTMLInputElement | null>(null);
  const prevSelectedRef = useRef<SelectOption<T>[]>([]);
  const sortedOptions = useMemo(
    () => sortOptionsAscending(options, (opt) => opt.label),
    [options]
  );

  // Stabilize selectedOptions array reference across loading/search re-renders so MUI Autocomplete
  // does not treat a new array reference as a value change and reset typed inputValue to ''.
  const selectedOptions = useMemo(() => {
    const next = sortedOptions.filter((opt) => value?.includes(opt.value));
    const prev = prevSelectedRef.current;
    if (
      prev.length === next.length &&
      prev.every(
        (p, i) =>
          p === next[i] ||
          (p.value === next[i].value && p.label === next[i].label)
      )
    ) {
      return prev;
    }
    prevSelectedRef.current = next;
    return next;
  }, [sortedOptions, value]);

  const borderClass = error
    ? 'border-red-500 focus-within:border-red-600 focus-within:ring-2 focus-within:ring-red-100'
    : disabled
    ? 'border-slate-200 bg-[#FAFAFA] text-slate-800'
    : readOnly
    ? 'border-slate-200 bg-[#FAFAFA] text-slate-700'
    : 'border-slate-300 bg-white hover:border-slate-400 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100';

  const minHeightClass = size === 'small' ? 'min-h-[36px]' : 'min-h-[40px]';

  return (
    <div className={`${fullWidth ? 'w-full' : 'inline-block'} ${className}`}>
      {label && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
          <SharedFieldLabel
            htmlFor={selectId}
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
        className={`relative flex items-center rounded border transition-all duration-150 ${minHeightClass} ${borderClass}`}
        style={{
          backgroundColor: disabled ? '#FAFAFA' : readOnly ? '#FAFAFA' : '#FFFFFF',
          borderColor: error ? '#ef4444' : '#CBD5E1',
          minHeight: size === 'small' ? 'var(--control-min-height-sm, 2.25rem)' : 'var(--control-min-height-md, 2.5rem)',
          fontFamily: 'var(--type-font-family, "jj-circular", Arial, Helvetica, sans-serif)',
          fontSize: 'var(--type-input-text-size, 13px)',
          borderRadius: '4px',
          boxSizing: 'border-box',
          width: '100%',
        }}
      >
        <PaginatedListboxContext.Provider value={{ hasMore, isLoadingMore }}>
        <Autocomplete<SelectOption<T>, true, false, false>
          multiple
          id={selectId}
          openOnFocus={!disabled && !readOnly}
          options={sortedOptions}
          value={selectedOptions}
          inputValue={inputValue}
          onInputChange={(_event, newInputValue, reason) => {
            onInputChange?.(newInputValue, reason);
          }}
          disabled={disabled}
          readOnly={readOnly}
          loading={loading}
          loadingText={loadingText}
          limitTags={limitTags}
          noOptionsText={noOptionsText}
          disableCloseOnSelect
          getOptionLabel={(option) => option?.label ?? ''}
          isOptionEqualToValue={(option, val) => option.value === val.value}
          getOptionDisabled={(option) => !!option.disabled}
          filterOptions={
            filterOptions ||
            ((opts, state) => {
              const q = (state.inputValue || '').trim().toLowerCase();
              if (!q) return opts as SelectOption<T>[];
              return (opts as SelectOption<T>[]).filter((opt) => {
                const label = String(opt?.label || '').toLowerCase();
                const email = String(opt?.email || '').toLowerCase();
                const networkId = String(opt?.networkId || '').toLowerCase();
                return label.includes(q) || email.includes(q) || networkId.includes(q);
              });
            })
          }
          onChange={(_event, newValue) => {
            onChange(newValue.map((item) => item.value));
            if (!disabled && !readOnly) {
              requestAnimationFrame(() => inputDomRef.current?.focus());
            }
          }}
          popupIcon={
            <KeyboardArrowDownIcon
              className={`!w-4 !h-4 transition-colors ${
                accentArrow ? 'text-red-500' : 'text-slate-500'
              }`}
            />
          }
          clearIcon={<CloseIcon className="!w-3.5 !h-3.5 text-slate-400 hover:text-slate-600" />}
          slotProps={{
            chip: {
              className: '!h-5 !text-[11px] !bg-slate-100 !text-slate-700 !font-medium !rounded !border !border-slate-200',
              size: 'small',
            },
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
          renderOption={(props, option, { selected }) => {
            const { key, ...optionProps } = props;
            return (
              <li
                key={key}
                {...optionProps}
                onMouseDown={(e) => {
                  // Prevent losing focus from the search input when selecting multiple contacts
                  e.preventDefault();
                  optionProps.onMouseDown?.(e);
                }}
                className="flex items-center px-3 py-1.5 hover:bg-slate-100 cursor-pointer text-sm text-slate-700 transition-colors"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px' }}
              >
                {showCheckbox && (
                  <Checkbox
                    checked={selected}
                    size="small"
                    tabIndex={-1}
                    disableRipple
                    className="!p-0 !mr-2.5 !text-slate-400 [&.Mui-checked]:!text-blue-600"
                    style={{ padding: 0, pointerEvents: 'none' }}
                  />
                )}
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <span
                    className={selected ? 'font-medium text-blue-700' : ''}
                    style={{ fontSize: '13px', lineHeight: 1.3 }}
                  >
                    {option.label}
                  </span>
                  {option.email && (
                    <span style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.2 }}>
                      {option.email}
                    </span>
                  )}
                </div>
              </li>
            );
          }}
          renderInput={(params: AutocompleteRenderInputParams) => {
            const { ref, startAdornment, endAdornment, onMouseDown: inputSlotMouseDown } =
              params.slotProps.input;
            const htmlInputProps = params.slotProps.htmlInput as React.InputHTMLAttributes<HTMLInputElement> & {
              ref?: React.Ref<HTMLInputElement>;
            };

            return (
              <div
                ref={ref}
                onMouseDown={inputSlotMouseDown}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('.MuiChip-deleteIcon, .MuiChip-root svg, .MuiAutocomplete-endAdornment, button')) return;
                  if (!disabled && !readOnly && document.activeElement !== inputDomRef.current) {
                    inputDomRef.current?.focus();
                  }
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'nowrap',
                  padding: '2px 8px',
                  boxSizing: 'border-box',
                  minHeight: size === 'small' ? '34px' : '38px',
                  cursor: disabled ? 'not-allowed' : 'text',
                }}
              >
                {/* Chip tags and search text input area */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '4px',
                    flex: '1 1 auto',
                    minWidth: 0,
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
                    placeholder={selectedOptions.length === 0 ? placeholder : ''}
                    className="grow bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none font-normal"
                    style={{
                      border: 'none',
                      outline: 'none',
                      boxShadow: 'none',
                      background: 'transparent',
                      backgroundColor: 'transparent',
                      fontFamily: '"jj-circular", Arial, Helvetica, sans-serif',
                      fontSize: '13px',
                      color: '#1E293B',
                      flex: '1 1 120px',
                      minWidth: '60px',
                      padding: '4px 0',
                      margin: 0,
                      lineHeight: '1.5',
                    }}
                    aria-invalid={error}
                    aria-describedby={errorMessage || helperText ? helperId : undefined}
                    aria-required={required}
                  />
                </div>

                {loading && (
                  <CircularProgress
                    size={14}
                    style={{ color: '#000099', flexShrink: 0, marginRight: '4px' }}
                  />
                )}

                {/* Arrow / End Adornment pinned to right on the same line */}
                <div
                  style={{
                    flexShrink: 0,
                    marginLeft: '4px',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {endAdornment}
                </div>
              </div>
            );
          }}
          className="w-full"
          sx={{
            width: '100%',
            '& .MuiChip-root': {
              height: '22px',
              fontSize: '11px',
              backgroundColor: '#F1F5F9',
              color: '#334155',
              fontWeight: 500,
              borderRadius: '4px',
              border: '1px solid #E2E8F0',
            },
            '& .MuiAutocomplete-endAdornment': {
              position: 'relative',
              right: 0,
              top: 'auto',
              transform: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '2px',
              paddingRight: 0,
            },
            '& .MuiAutocomplete-tag': {
              margin: '2px',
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

export default SharedMultiSelect;
