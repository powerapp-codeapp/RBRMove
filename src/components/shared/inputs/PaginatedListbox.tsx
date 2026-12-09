import React from 'react';
import CircularProgress from '@mui/material/CircularProgress';

export interface PaginatedListboxContextValue {
  hasMore?: boolean;
  isLoadingMore?: boolean;
}

export const PaginatedListboxContext = React.createContext<PaginatedListboxContextValue>({});

/**
 * Stable custom Listbox component for MUI Autocomplete / MultiSelect that preserves scroll position
 * across paginated fetches and shows an inline loading / scroll-for-more footer row.
 */
export const PaginatedListbox = React.forwardRef<
  HTMLUListElement,
  React.HTMLAttributes<HTMLUListElement>
>(function PaginatedListbox({ children, ...other }, ref) {
  const { hasMore, isLoadingMore } = React.useContext(PaginatedListboxContext);

  return (
    <ul ref={ref} {...other}>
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
