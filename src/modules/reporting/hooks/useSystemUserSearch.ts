import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  fetchSystemUsersPage,
  type SystemUserOption,
} from '../../../services/dataverseReportingService';

export interface UseSystemUserSearchOptions {
  enabled?: boolean;
  seedUsers?: Array<{ value: string; label: string; email?: string; networkId?: string }>;
  selectedIds?: string[];
  debounceMs?: number;
}

function appendUniqueUsers(prev: SystemUserOption[], incoming: SystemUserOption[]): SystemUserOption[] {
  if (incoming.length === 0) return prev;
  const seen = new Set(prev.map((u) => u.value.toLowerCase()));
  const additions = incoming.filter((u) => !seen.has(u.value.toLowerCase()));
  return additions.length > 0 ? [...prev, ...additions] : prev;
}

/**
 * Provides fast initial systemusers loading (50-row cursor page) with scroll-to-load-more
 * pagination and debounced server-side search by name, email (`internalemailaddress`), or
 * network ID (`domainname`). Preserves selected contact options across searches.
 */
export function useSystemUserSearch({
  enabled = true,
  seedUsers = [],
  selectedIds = [],
  debounceMs = 250,
}: UseSystemUserSearchOptions = {}) {
  const [initialUsers, setInitialUsers] = useState<SystemUserOption[]>([]);
  const [initialSkipToken, setInitialSkipToken] = useState<string | null>(null);
  const [initialHasMore, setInitialHasMore] = useState(false);

  const [activeResults, setActiveResults] = useState<SystemUserOption[] | null>(null);
  const [searchSkipToken, setSearchSkipToken] = useState<string | null>(null);
  const [searchHasMore, setSearchHasMore] = useState(false);

  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [isLoadingMoreUsers, setIsLoadingMoreUsers] = useState(false);

  const knownUsersRef = useRef<Map<string, SystemUserOption>>(new Map());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchGenRef = useRef(0);
  const activeQueryRef = useRef('');
  const isLoadingMoreRef = useRef(false);

  const rememberUsers = useCallback(
    (list: Array<{ value: string; label: string; email?: string; networkId?: string }>) => {
      for (const item of list) {
        const cleanVal = String(item?.value || '').trim();
        const cleanLabel = String(item?.label || '').trim();
        if (!cleanVal || !cleanLabel) continue;
        const key = cleanVal.toLowerCase();
        const existing = knownUsersRef.current.get(key);
        const resolvedEmail = item.email || existing?.email || '';
        const resolvedNetworkId = item.networkId || existing?.networkId || '';
        if (
          existing &&
          existing.value === cleanVal &&
          existing.label === cleanLabel &&
          (existing.email || '') === resolvedEmail &&
          (existing.networkId || '') === resolvedNetworkId
        ) {
          continue;
        }
        knownUsersRef.current.set(key, {
          value: cleanVal,
          label: cleanLabel,
          email: resolvedEmail,
          networkId: resolvedNetworkId,
        });
      }
    },
    []
  );

  // Remember seed options (e.g., saved Primary/Supporting contacts & engagement roster)
  useEffect(() => {
    if (seedUsers.length > 0) {
      rememberUsers(seedUsers);
    }
  }, [seedUsers, rememberUsers]);

  // Load bounded initial page immediately when enabled
  useEffect(() => {
    if (!enabled) return;
    let isSubscribed = true;
    setIsInitialLoading(true);

    fetchSystemUsersPage({ pageSize: 50 })
      .then((page) => {
        if (!isSubscribed) return;
        rememberUsers(page.options);
        setInitialUsers((prev) => (prev.length > page.options.length ? prev : page.options));
        setInitialSkipToken(page.nextSkipToken);
        setInitialHasMore(page.hasMore);
      })
      .catch(() => {
        if (isSubscribed) {
          setInitialUsers([]);
          setInitialSkipToken(null);
          setInitialHasMore(false);
        }
      })
      .finally(() => {
        if (isSubscribed) setIsInitialLoading(false);
      });

    return () => {
      isSubscribed = false;
    };
  }, [enabled, rememberUsers]);

  // Cleanup pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const handleSearchUsers = useCallback(
    (query: string, reason?: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      // When an option is selected ('reset'), restore browse list without extra network call
      if (reason === 'reset') {
        searchGenRef.current += 1;
        activeQueryRef.current = '';
        setActiveResults(null);
        setSearchSkipToken(null);
        setSearchHasMore(false);
        setIsSearchingUsers(false);
        return;
      }

      const trimmed = (query || '').trim();
      if (!trimmed) {
        searchGenRef.current += 1;
        activeQueryRef.current = '';
        setActiveResults(null);
        setSearchSkipToken(null);
        setSearchHasMore(false);
        setIsSearchingUsers(false);
        return;
      }

      const reqGen = ++searchGenRef.current;
      activeQueryRef.current = trimmed;
      setIsSearchingUsers(true);

      debounceTimerRef.current = setTimeout(async () => {
        try {
          const page = await fetchSystemUsersPage({ query: trimmed, pageSize: 50 });
          if (reqGen !== searchGenRef.current) return;
          rememberUsers(page.options);
          setActiveResults(page.options);
          setSearchSkipToken(page.nextSkipToken);
          setSearchHasMore(page.hasMore);
        } catch {
          if (reqGen === searchGenRef.current) {
            setActiveResults([]);
            setSearchSkipToken(null);
            setSearchHasMore(false);
          }
        } finally {
          if (reqGen === searchGenRef.current) {
            setIsSearchingUsers(false);
          }
        }
      }, debounceMs);
    },
    [debounceMs, rememberUsers]
  );

  const isSearchMode = activeResults !== null;
  const hasMoreUsers = isSearchMode ? searchHasMore : initialHasMore;

  const handleLoadMoreUsers = useCallback(async () => {
    if (isLoadingMoreRef.current || isInitialLoading || isSearchingUsers) return;
    const token = isSearchMode ? searchSkipToken : initialSkipToken;
    const querySnapshot = isSearchMode ? activeQueryRef.current : '';
    const genSnapshot = searchGenRef.current;
    if (!token) return;

    isLoadingMoreRef.current = true;
    setIsLoadingMoreUsers(true);

    try {
      const page = await fetchSystemUsersPage({
        query: querySnapshot || undefined,
        pageSize: 50,
        skipToken: token,
      });

      if (genSnapshot !== searchGenRef.current) return;

      rememberUsers(page.options);
      if (isSearchMode) {
        setActiveResults((prev) => appendUniqueUsers(prev || [], page.options));
        setSearchSkipToken(page.nextSkipToken);
        setSearchHasMore(page.hasMore);
      } else {
        setInitialUsers((prev) => appendUniqueUsers(prev, page.options));
        setInitialSkipToken(page.nextSkipToken);
        setInitialHasMore(page.hasMore);
      }
    } catch {
      if (genSnapshot === searchGenRef.current) {
        if (isSearchMode) setSearchHasMore(false);
        else setInitialHasMore(false);
      }
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMoreUsers(false);
    }
  }, [
    isInitialLoading,
    isSearchingUsers,
    isSearchMode,
    searchSkipToken,
    initialSkipToken,
    rememberUsers,
  ]);

  // Merge selected/seed records + active list (or initial list) without duplicates
  const systemUsers = useMemo<SystemUserOption[]>(() => {
    const baseList =
      activeResults !== null
        ? activeResults
        : initialUsers.length > 0
          ? initialUsers
          : seedUsers.map((u) => ({
              value: u.value,
              label: u.label,
              email: u.email || '',
            }));

    const mergedMap = new Map<string, SystemUserOption>();

    for (const sid of selectedIds) {
      const cleanSid = String(sid || '').trim();
      if (!cleanSid) continue;
      const known = knownUsersRef.current.get(cleanSid.toLowerCase());
      if (known) {
        mergedMap.set(known.value.toLowerCase(), known);
      }
    }
    for (const s of seedUsers) {
      if (!s?.value || !s?.label) continue;
      const key = s.value.toLowerCase();
      if (!mergedMap.has(key)) {
        mergedMap.set(key, {
          value: s.value,
          label: s.label,
          email: s.email || '',
          networkId: s.networkId || '',
        });
      }
    }
    for (const item of baseList) {
      if (!item?.value || !item?.label) continue;
      const key = item.value.toLowerCase();
      if (!mergedMap.has(key)) {
        mergedMap.set(key, item);
      }
    }

    return Array.from(mergedMap.values());
  }, [activeResults, initialUsers, seedUsers, selectedIds]);

  return {
    systemUsers,
    isUsersLoading: isInitialLoading || isSearchingUsers,
    isLoadingMoreUsers,
    hasMoreUsers,
    handleSearchUsers,
    handleLoadMoreUsers,
  };
}

export interface ContactDropdownSearchBundle {
  systemUsers: SystemUserOption[];
  isUsersLoading: boolean;
  isLoadingMoreUsers: boolean;
  hasMoreUsers: boolean;
  handleSearchUsers: (query: string, reason?: string) => void;
  handleLoadMoreUsers: () => Promise<void>;
}

/**
 * Provides four fully isolated `useSystemUserSearch` instances (Accountable Contact,
 * Supporting Contacts, Compliance Observer, and Issue/Finding Owners) so typing/selecting
 * in one dropdown never filters or replaces options in the other dropdowns.
 */
export function useSplitContactSearches(params: {
  enabled?: boolean;
  accountableSeedUsers?: UseSystemUserSearchOptions['seedUsers'];
  accountableSelectedIds?: string[];
  supportingSeedUsers?: UseSystemUserSearchOptions['seedUsers'];
  supportingSelectedIds?: string[];
  observerSeedUsers?: UseSystemUserSearchOptions['seedUsers'];
  observerSelectedIds?: string[];
  findingOwnerSeedUsers?: UseSystemUserSearchOptions['seedUsers'];
  findingOwnerSelectedIds?: string[];
}): {
  accountableSearch: ContactDropdownSearchBundle;
  supportingSearch: ContactDropdownSearchBundle;
  observerSearch: ContactDropdownSearchBundle;
  findingOwnerSearch: ContactDropdownSearchBundle;
} {
  const accountableSearch = useSystemUserSearch({
    enabled: params.enabled,
    seedUsers: params.accountableSeedUsers,
    selectedIds: params.accountableSelectedIds,
  });
  const supportingSearch = useSystemUserSearch({
    enabled: params.enabled,
    seedUsers: params.supportingSeedUsers,
    selectedIds: params.supportingSelectedIds,
  });
  const observerSearch = useSystemUserSearch({
    enabled: params.enabled,
    seedUsers: params.observerSeedUsers,
    selectedIds: params.observerSelectedIds,
  });
  const findingOwnerSearch = useSystemUserSearch({
    enabled: params.enabled,
    seedUsers: params.findingOwnerSeedUsers,
    selectedIds: params.findingOwnerSelectedIds,
  });

  return {
    accountableSearch,
    supportingSearch,
    observerSearch,
    findingOwnerSearch,
  };
}
