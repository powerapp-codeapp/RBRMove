import React from 'react';
import CircularProgress from '@mui/material/CircularProgress';

export interface PaginatedListboxContextValue {
  hasMore?: boolean;
  isLoadingMore?: boolean;
}

export const PaginatedListboxContext = React.createContext<PaginatedListboxContextValue>({});

export const AUTOCOMPLETE_POPPER_SLOT_PROPS = {
  placement: 'bottom-start' as const,
  sx: { zIndex: 1500 },
  modifiers: [
    {
      name: 'preventOverflow',
      options: {
        altAxis: false,
      },
    },
  ],
};

export const AUTOCOMPLETE_PAPER_SLOT_PROPS = {
  className: 'mt-1 rounded-md border border-slate-200 shadow-lg overflow-hidden py-1 max-h-60',
  sx: {
    mt: '4px',
    maxHeight: '260px',
    overflow: 'hidden',
    borderRadius: '6px',
    border: '1px solid #E2E8F0',
    boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.12), 0 4px 6px -2px rgba(15, 23, 42, 0.05)',
  },
};

/**
 * Stable custom Listbox component for MUI Autocomplete / MultiSelect that preserves scroll position
 * across paginated fetches and shows an inline loading / scroll-for-more footer row.
 */
export const PaginatedListbox = React.forwardRef<
  HTMLUListElement,
  React.HTMLAttributes<HTMLUListElement>
>(function PaginatedListbox({ children, className, style, ...other }, ref) {
  const { hasMore, isLoadingMore } = React.useContext(PaginatedListboxContext);

  return (
    <ul
      ref={ref}
      {...other}
      className={`${className || ''} slim-light-scrollbar`.trim()}
      style={{
        maxHeight: '240px',
        overflowY: 'auto',
        overflowX: 'hidden',
        overscrollBehavior: 'contain',
        listStyle: 'none',
        margin: 0,
        padding: '4px 0',
        WebkitOverflowScrolling: 'touch',
        ...style,
      }}
    >
      {children}
      {(isLoadingMore || hasMore) && (
        <li
          aria-disabled="true"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '7px 12px',
            fontSize: '11.5px',
            color: '#64748B',
            borderTop: '1px solid #F1F5F9',
            backgroundColor: '#FAFAFA',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        >
          {isLoadingMore ? (
            <>
              <CircularProgress size={12} style={{ color: '#000099' }} />
              <span>Loading more contacts...</span>
            </>
          ) : (
            <span>Scroll down to load more contacts...</span>
          )}
        </li>
      )}
    </ul>
  );
});
