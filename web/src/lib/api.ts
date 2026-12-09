export interface ApiErrorPayload {
  error?: string;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include'
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const code = (data as ApiErrorPayload | null)?.error || `http_${res.status}`;
    throw new ApiError(res.status, code);
  }

  return data as T;
}

export function formatBrl(cents: number): string {
  const value = (cents / 100).toFixed(2).replace('.', ',');
  return `R$ ${value}`;
}
