import type { AppointmentStatus, PaymentStatus, UserRole } from '../types';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '/api';

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      response.ok
        ? 'Backend API returned an unexpected non-JSON response. Ensure the Express server is running or /api/* is proxied.'
        : `Request failed (${response.status})`,
      response.status || 502
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.error || `Request failed (${response.status})`, response.status);
  }
  return data as T;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const normalized = dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime12h(time24: string): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr || '00'} ${suffix}`;
}

export function calculateAge(dob: string): number {
  const birth = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Administrator';
    case 'doctor':
      return 'Physician';
    case 'receptionist':
      return 'Receptionist';
  }
}

export function getAppointmentStatusMeta(status: AppointmentStatus): {
  label: string;
  colorClass: string;
} {
  switch (status) {
    case 'scheduled':
      return { label: 'Scheduled', colorClass: 'text-slate-600' };
    case 'confirmed':
      return { label: 'Confirmed', colorClass: 'text-indigo-700' };
    case 'checked_in':
      return { label: 'Checked In', colorClass: 'text-amber-700' };
    case 'in_consultation':
      return { label: 'In Consultation', colorClass: 'text-indigo-700 font-semibold' };
    case 'completed':
      return { label: 'Completed', colorClass: 'text-emerald-700' };
    case 'cancelled':
      return { label: 'Cancelled', colorClass: 'text-slate-400 line-through' };
    case 'no_show':
      return { label: 'No Show', colorClass: 'text-rose-700' };
  }
}

export function getPaymentStatusMeta(status: PaymentStatus): {
  label: string;
  colorClass: string;
} {
  switch (status) {
    case 'paid':
      return { label: 'Paid', colorClass: 'text-emerald-700' };
    case 'pending':
      return { label: 'Pending', colorClass: 'text-amber-700' };
    case 'partial':
      return { label: 'Partially Paid', colorClass: 'text-indigo-700' };
    case 'overdue':
      return { label: 'Overdue', colorClass: 'text-rose-700 font-semibold' };
    case 'void':
      return { label: 'Void', colorClass: 'text-slate-400' };
  }
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
