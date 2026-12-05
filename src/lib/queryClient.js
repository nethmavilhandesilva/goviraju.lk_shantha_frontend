import { useEffect } from 'react';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import api from '../api';

/**
 * One TanStack Query cache for the whole app.
 *
 * Master lists (customers, items, suppliers) are shared by every screen and kept in
 * localStorage, so after a reload the billing screen has them at once and refreshes them
 * in the background. Anything that saves, edits or deletes one of them through `api`
 * refreshes the cached list automatically (see the interceptor at the bottom).
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 60 * 1000,          // fresh for 1 minute: screens opened again reuse it
            gcTime: 24 * 60 * 60 * 1000,   // kept for a day (needed for the localStorage copy)
            refetchOnWindowFocus: false,   // the billing screen already polls what it needs
            retry: 1,
        },
    },
});

// Only master lists go to localStorage. Sales and bills are never stored on disk, so a
// reload can never show an old bill.
export const persistOptions = {
    persister: createSyncStoragePersister({ storage: window.localStorage, key: 'sms-query-cache' }),
    maxAge: 24 * 60 * 60 * 1000,
    buster: 'v1',
    dehydrateOptions: {
        shouldDehydrateQuery: (query) => query.queryKey[0] === 'master' && query.state.status === 'success',
    },
};

const MASTER_LISTS = ['customers', 'items', 'suppliers'];
export const masterKey = (name) => ['master', name];

// The API returns either a plain array or { data: [...] } / { customers: [...] } etc.
const toList = (data, name) => {
    if (Array.isArray(data)) return data;
    const list = data?.data ?? data?.[name];
    return Array.isArray(list) ? list : [];
};

const masterQuery = (name) => ({
    queryKey: masterKey(name),
    queryFn: async () => toList((await api.get(`/${name}`)).data, name),
});

/** Cached list: returns at once while fresh, otherwise waits for the server (use after a change). */
export const getMaster = (name) => queryClient.fetchQuery(masterQuery(name));

/** Subscribe to a cached list: cached data shows immediately and updates when it is refreshed. */
export const useMaster = (name) => useQuery(masterQuery(name));

/**
 * For screens that keep the list in their own state: calls `onData` with the cached list right
 * away and again whenever it is refreshed. `onData` must not change the array it is given.
 */
export const useMasterSync = (name, onData) => {
    const { data } = useMaster(name);
    useEffect(() => {
        if (data) onData(data);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data]);
};

/** Cached open sales list for the billing screen (memory only, never written to disk). */
export const salesKey = ['sales', 'open'];

// Saving, editing or deleting a customer, item or supplier anywhere refreshes that list.
// Matches /customers..., /items..., /suppliers... but not e.g. /customers-loans.
const MASTER_URL = new RegExp(`^/?(${MASTER_LISTS.join('|')})(?=/|\\?|$)`);
// Supplier bill / payment actions that do not change the supplier list itself
const NOT_A_LIST_CHANGE = /\/(mark-as-printed|resend-sms|advance|delete-loan-record)(?=\/|\?|$)/;
api.interceptors.response.use((response) => {
    const { method, url } = response.config || {};
    if (method && method.toLowerCase() !== 'get') {
        const base = api.defaults.baseURL || '';
        let path = String(url || '');
        if (base && path.startsWith(base)) path = path.slice(base.length);
        const match = path.match(MASTER_URL);
        if (match && !NOT_A_LIST_CHANGE.test(path)) queryClient.invalidateQueries({ queryKey: masterKey(match[1]) });
    }
    return response;
});

/** Drop all cached data (on logout). */
export const clearQueryCache = () => {
    queryClient.clear();
    try { window.localStorage.removeItem('sms-query-cache'); } catch { /* ignore */ }
};
