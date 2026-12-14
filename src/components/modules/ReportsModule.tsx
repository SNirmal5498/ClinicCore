import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ActivityLog } from '../../types';
import {
  ApiError,
  apiRequest,
  exportRowsToCsv,
  formatCurrency,
  formatDate,
  getRoleLabel,
} from '../../lib/api';

interface ReportsOverviewPayload {
  totals: {
    patients: number;
    doctors: number;
    appointments: number;
    prescriptions: number;
    totalCollected: number;
    totalOutstanding: number;
  };
  doctorPerformance: Array<{
    doctorId: string;
    name: string;
    specialization: string;
    department: string;
    totalAppointments: number;
    completedAppointments: number;
    prescriptionsIssued: number;
    collectedRevenue: number;
  }>;
  statusDistribution: Array<{
    status: string;
    count: number;
  }>;
  paymentMethodBreakdown: Array<{
    method: string;
    amount: number;
    count: number;
  }>;
  activities: ActivityLog[];
}

export function ReportsModule() {
  const [data, setData] = useState<ReportsOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<ReportsOverviewPayload>('/reports/overview');
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err instanceof ApiError ? err.message : 'Unable to load reports.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function handleExportPerformanceCsv() {
    if (!data) return;
    exportRowsToCsv(
      'cliniccore-physician-report.csv',
      ['Doctor', 'Specialization', 'Department', 'Total Appointments', 'Completed', 'Prescriptions', 'Collected Revenue (INR)'],
      data.doctorPerformance.map((d) => [
        d.name,
        d.specialization,
        d.department,
        d.totalAppointments,
        d.completedAppointments,
        d.prescriptionsIssued,
        d.collectedRevenue.toFixed(2),
      ])
    );
  }

  function handleExportAuditCsv() {
    if (!data) return;
    exportRowsToCsv(
      'cliniccore-activity-audit.csv',
      ['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'Summary'],
      data.activities.map((a) => [
        a.createdAt,
        a.actorName,
        a.actorRole,
        a.action,
        a.entityType,
        a.summary,
      ])
    );
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {error || 'Report data unavailable.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Export Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Clinic Financial & Operational Analytics
          </h1>
          <p className="text-xs text-slate-500">
            Live database metrics aggregated across consultations, prescriptions, and revenue collections
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
          <button
            type="button"
            onClick={handleExportPerformanceCsv}
            className="inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Physician CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportAuditCsv}
            className="inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Activity CSV</span>
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Collected Revenue</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums truncate">
            {formatCurrency(data.totals.totalCollected)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Receivables</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-amber-700 tabular-nums truncate">
            {formatCurrency(data.totals.totalOutstanding)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Appointments</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {data.totals.appointments}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Prescriptions</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-indigo-700 tabular-nums">
            {data.totals.prescriptions}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Revenue by Payment Method
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Distribution of settled collections across insurance and direct payment channels
          </p>
          <div className="mt-5 h-56 sm:h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.paymentMethodBreakdown} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="method" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                  width={68}
                />
                <Tooltip
                  formatter={(value) => [formatCurrency(Number(value ?? 0)), 'Collected']}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                />
                <Bar dataKey="amount" fill="#4f46e5" radius={[4, 4, 0, 0]} maxBarSize={54} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Appointment Outcome Breakdown
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Current lifecycle distribution across all recorded bookings
          </p>
          <div className="mt-5 divide-y divide-slate-100">
            {data.statusDistribution.map((row) => {
              const pct =
                data.totals.appointments > 0
                  ? Math.round((row.count / data.totals.appointments) * 100)
                  : 0;
              return (
                <div key={row.status} className="py-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="capitalize font-medium text-slate-700">
                      {row.status.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-600"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Physician Performance Summary */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-4 sm:px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Physician Clinical & Revenue Summary
          </h2>
        </div>

        {/* Mobile Physician Performance Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {data.doctorPerformance.map((doc) => (
            <div key={doc.doctorId} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 truncate">{doc.name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {doc.specialization} · {doc.department}
                  </p>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                  {formatCurrency(doc.collectedRevenue)}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2 text-xs">
                <div>
                  <span className="text-slate-500">Bookings</span>
                  <p className="font-mono font-medium text-slate-800 tabular-nums">{doc.totalAppointments}</p>
                </div>
                <div>
                  <span className="text-slate-500">Completed</span>
                  <p className="font-mono font-medium text-emerald-700 tabular-nums">{doc.completedAppointments}</p>
                </div>
                <div>
                  <span className="text-slate-500">Rx Issued</span>
                  <p className="font-mono font-medium text-slate-800 tabular-nums">{doc.prescriptionsIssued}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-6 py-3">Physician</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3 text-right">Appointments</th>
                <th className="px-4 py-3 text-right">Completed</th>
                <th className="px-4 py-3 text-right">Prescriptions</th>
                <th className="px-6 py-3 text-right">Collected Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.doctorPerformance.map((doc) => (
                <tr key={doc.doctorId} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3.5">
                    <p className="font-medium text-slate-900">{doc.name}</p>
                    <p className="text-xs text-slate-500">{doc.specialization}</p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600">{doc.department}</td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-800 tabular-nums">
                    {doc.totalAppointments}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-emerald-700 tabular-nums">
                    {doc.completedAppointments}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-800 tabular-nums">
                    {doc.prescriptionsIssued}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(doc.collectedRevenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Clinic Activity Audit Log */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-4 sm:px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Clinic Activity Audit Log
          </h2>
        </div>

        {/* Mobile Audit Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {data.activities.map((act) => (
            <div key={act.id} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-indigo-700">{act.action}</span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatDate(act.createdAt)}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{act.summary}</p>
              <p className="text-[11px] text-slate-500">
                {act.actorName} · {getRoleLabel(act.actorRole)}
              </p>
            </div>
          ))}
        </div>

        {/* Desktop Audit Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-6 py-3">Date</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-6 py-3">Activity Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.activities.map((act) => (
                <tr key={act.id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDate(act.createdAt)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <p className="text-xs font-medium text-slate-900">{act.actorName}</p>
                    <p className="text-[11px] text-slate-500">{getRoleLabel(act.actorRole)}</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-indigo-700 whitespace-nowrap">
                    {act.action}
                  </td>
                  <td className="px-6 py-3 text-xs text-slate-600">{act.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
