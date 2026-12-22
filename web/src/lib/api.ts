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

export function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function parseBrlInputToCents(raw: string): number {
  const cleaned = raw.replace(/R\$/gi, '').trim();
  // "1.500" é mil e quinhentos; "50.00" continua sendo cinquenta reais.
  const dotIsThousandsSeparator =
    (cleaned.includes(',') && cleaned.includes('.')) ||
    /^[1-9]\d{0,2}(\.\d{3})+$/.test(cleaned);
  const normalized = dotIsThousandsSeparator
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned.replace(',', '.');
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.round(num * 100);
}

export function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTimeBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  return d.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short'
  });
}

export function translateEventStatus(status: 'draft' | 'published' | 'cancelled'): string {
  if (status === 'draft') return 'Rascunho';
  if (status === 'published') return 'Publicado';
  return 'Cancelado';
}
