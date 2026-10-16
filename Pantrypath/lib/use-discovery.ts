'use client';

import { useEffect, useRef, useState } from 'react';
import type { DiscoveryInput, DiscoveryResponse } from './discovery';

export function useDiscovery(input: DiscoveryInput) {
  const [data, setData] = useState<DiscoveryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const requestId = useRef(0);
  const key = JSON.stringify(input);
  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    // Network state is synchronized from the serialized discovery input.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError(null);
    // A short delay coalesces rapid chip and mood changes without making answers feel sluggish.
    const timeout = window.setTimeout(() => fetch('/api/discover', { method: 'POST', headers: { 'content-type': 'application/json' }, body: key, signal: controller.signal })
      .then(async response => {
        const body = await response.json().catch(() => null) as { error?: string } | DiscoveryResponse | null;
        if (!response.ok) throw new Error(body && 'error' in body ? body.error : 'Recipes could not be refreshed.');
        return body as DiscoveryResponse;
      })
      .then(response => { if (id === requestId.current) setData(response); })
      .catch((reason: unknown) => {
        if (reason instanceof Error && reason.name === 'AbortError') return;
        if (id === requestId.current) setError(reason instanceof Error ? reason.message : 'Recipes could not be refreshed.');
      })
      .finally(() => {
        if (id === requestId.current) {
          setSettledKey(key);
          setLoading(false);
        }
      }), 120);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [key, retryCount]);
  return { data, error, loading, retry: () => setRetryCount(value => value + 1), requestKey: key, settledKey };
}
