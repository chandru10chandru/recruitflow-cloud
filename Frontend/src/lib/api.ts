import type { PaginationMeta } from '@recruit/shared';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

let activeOrgIdMemory: string | null = null;

export function setActiveOrganizationId(orgId: string | null): void {
  activeOrgIdMemory = orgId;
}

export function getActiveOrganizationId(): string | null {
  return activeOrgIdMemory;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    getToken?: () => Promise<string | null>;
    isFormData?: boolean;
  } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {};

  if (options.getToken) {
    const token = await options.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  if (activeOrgIdMemory) {
    headers['x-organization-id'] = activeOrgIdMemory;
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    if (options.isFormData && options.body instanceof FormData) {
      body = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
    credentials: 'include',
  });

  const payload = (await res.json().catch(() => ({}))) as ApiResponse<T>;
  if (!res.ok || payload.success === false) {
    throw new ApiClientError(
      res.status,
      payload.error?.code ?? 'REQUEST_FAILED',
      payload.error?.message ?? `Request failed (${res.status})`,
      payload.error?.details
    );
  }

  return payload;
}

export async function downloadAuthorizedFile(
  path: string,
  filename: string,
  getToken: () => Promise<string | null>
): Promise<void> {
  const token = await getToken();
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (activeOrgIdMemory) headers['x-organization-id'] = activeOrgIdMemory;

  const res = await fetch(`${API_BASE}${path}`, { headers, credentials: 'include' });
  if (!res.ok) {
    throw new ApiClientError(res.status, 'DOWNLOAD_FAILED', 'Unable to download resume file');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
