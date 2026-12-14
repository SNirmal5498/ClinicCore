import { useState } from 'react';
import type { AppointmentStatus, PaymentStatus } from '../../types';
import { getAppointmentStatusMeta, getPaymentStatusMeta } from '../../lib/api';

export function AppointmentStatusText({ status }: { status: AppointmentStatus }) {
  const meta = getAppointmentStatusMeta(status);
  return <span className={`text-xs font-medium whitespace-nowrap ${meta.colorClass}`}>{meta.label}</span>;
}

export function PaymentStatusText({ status }: { status: PaymentStatus }) {
  const meta = getPaymentStatusMeta(status);
  return <span className={`text-xs font-medium whitespace-nowrap ${meta.colorClass}`}>{meta.label}</span>;
}

export function PersonAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .replace(/^Dr\.\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
      ? 'h-12 w-12 text-sm'
      : 'h-9 w-9 text-xs';

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} shrink-0 rounded-lg border border-slate-200 object-cover object-top bg-slate-100`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 font-display font-semibold text-indigo-700`}
    >
      {initials || 'CC'}
    </div>
  );
}
