"use client";

import useSWR from "swr";
import type { DatasetInfo, Incident, IncidentDetail, Overview } from "@/lib/analytics/types";
import type { ResolvedFilters } from "@/lib/analytics/filters";
import type { ConversationSummary } from "@/lib/chat/repository";
import { useFilters } from "./useFilters";

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Error ${res.status}`);
  return body as T;
}

const swrOptions = { revalidateOnFocus: false, keepPreviousData: true } as const;

export function useMeta() {
  return useSWR<DatasetInfo>("/api/meta", fetchJson, { revalidateOnFocus: false });
}

export function useOverview() {
  const { query } = useFilters();
  return useSWR<Overview>(`/api/overview?${query}`, fetchJson, swrOptions);
}

export function useIncidents(sort: string, severity?: string) {
  const { query } = useFilters();
  const extra = new URLSearchParams({ sort, ...(severity ? { severity } : {}) });
  return useSWR<{ filters: ResolvedFilters; incidents: Incident[] }>(`/api/incidents?${query}&${extra}`, fetchJson, swrOptions);
}

export function useIncidentDetail(id: string | null) {
  const { query } = useFilters();
  return useSWR<IncidentDetail>(id ? `/api/incidents/${id}?${query}` : null, fetchJson, { revalidateOnFocus: false });
}

export function useConversations() {
  return useSWR<{ conversations: ConversationSummary[] }>("/api/conversations", fetchJson, { revalidateOnFocus: false });
}
