'use client';

import { useEffect, useRef, useState } from 'react';
import type { DiscoveryInput, DiscoveryResponse } from './discovery';

export function useDiscovery(input: DiscoveryInput) {
  const [data, setData] = useState<DiscoveryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const requestId = useRef(0);
  const key = JSON.stringify(input);
  useEffect(() => {
    const controller = new AbortController();
    const id = ++requestId.current;
    setLoading(true); setError(null);
    fetch('/api/discover', { method: 'POST', headers: { 'content-type': 'application/json' }, body: key, signal: controller.signal })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error ?? 'Could not load recipes'); return body as DiscoveryResponse; })
      .then(response => { if (id === requestId.current) setData(response); })
      .catch(reason => { if (reason.name !== 'AbortError' && id === requestId.current) setError(reason.message); })
      .finally(() => { if (id === requestId.current) setLoading(false); });
    return () => controller.abort();
  }, [key]);
  return { data, error, loading };
}
