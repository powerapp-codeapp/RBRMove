import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  fetchInitialSystemUsers,
  searchActiveSystemUsers,
  type SystemUserOption,
} from '../../../services/dataverseReportingService';

export interface UseSystemUserSearchOptions {
  enabled?: boolean;
  seedUsers?: Array<{ value: string; label: string; email?: string; networkId?: string }>;
  selectedIds?: string[];
  debounceMs?: number;
}

/**
 * Provides fast initial systemusers loading (cached single page) plus debounced
 * server-side search by name, email (`internalemailaddress`), or network ID (`domainname`).
 * Preserves selected contact options across searches so chips/values never vanish.
 */
export function useSystemUserSearch({
  enabled = true,
  seedUsers = [],
  selectedIds = [],
  debounceMs = 250,
}: UseSystemUserSearchOptions = {}) {
  const [initialUsers, setInitialUsers] = useState<SystemUserOption[]>([]);
  const [activeResults, setActiveResults] = useState<SystemUserOption[] | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  const knownUsersRef = useRef<Map<string, SystemUserOption>>(new Map());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchGenRef = useRef(0);

  const rememberUsers = useCallback(
    (list: Array<{ value: string; label: string; email?: string; networkId?: string }>) => {
      for (const item of list) {
        const cleanVal = String(item?.value || '').trim();
        const cleanLabel = String(item?.label || '').trim();
        if (!cleanVal || !cleanLabel) continue;
        const key = cleanVal.toLowerCase();
        const existing = knownUsersRef.current.get(key);
        knownUsersRef.current.set(key, {
          value: cleanVal,
          label: cleanLabel,
          email: item.email || existing?.email || '',
          networkId: item.networkId || existing?.networkId || '',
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

  // Load bounded initial batch immediately when enabled
  useEffect(() => {
    if (!enabled) return;
    let isSubscribed = true;
    setIsInitialLoading(true);

    fetchInitialSystemUsers(50)
      .then((opts) => {
        if (!isSubscribed) return;
        rememberUsers(opts);
        setInitialUsers(opts);
      })
      .catch(() => {
        if (isSubscribed) setInitialUsers([]);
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

      // When an option is selected ('reset'), restore initial options cleanly without extra network call
      if (reason === 'reset') {
        searchGenRef.current += 1;
        setActiveResults(null);
        setIsSearchingUsers(false);
        return;
      }

      const trimmed = (query || '').trim();
      if (!trimmed) {
        searchGenRef.current += 1;
        setActiveResults(null);
        setIsSearchingUsers(false);
        return;
      }

      const reqGen = ++searchGenRef.current;
      setIsSearchingUsers(true);

      debounceTimerRef.current = setTimeout(async () => {
        try {
          const found = await searchActiveSystemUsers(trimmed, 50);
          if (reqGen !== searchGenRef.current) return;
          rememberUsers(found);
          setActiveResults(found);
        } catch {
          if (reqGen === searchGenRef.current) {
            setActiveResults([]);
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

    // Ensure currently selected contacts & seed contacts stay resolvable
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
    handleSearchUsers,
  };
}
