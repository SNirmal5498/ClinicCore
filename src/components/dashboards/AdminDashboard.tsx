import { ArrowRight } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AdminDashboardStats } from '../../types';
import { formatCurrency, formatDate, formatTime12h, getRoleLabel } from '../../lib/api';
import type { NavSection } from '../Layout';
import { AppointmentStatusText } from '../ui/StatusText';

interface AdminDashboardProps {
  stats: AdminDashboardStats;
  onNavigate: (section: NavSection) => void;
}

export function AdminDashboard({ stats, onNavigate }: AdminDashboardProps) {
  const { kpis, dailyAppointments, monthlyRevenueTrend, departmentBreakdown, recentActivities, todaySchedule } = stats;

  return (
    <div className="space-y-6">
      {/* KPI Overview Grid */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Patients</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.totalPatients}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {kpis.activeDoctors} active doctors
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Visits</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.todayAppointments}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {kpis.checkedInNow} active · {kpis.monthlyAppointments} this mo
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Monthly Revenue</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums truncate">
            {formatCurrency(kpis.monthlyRevenue)}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            {formatCurrency(kpis.outstandingBalance)} due
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Completion Rate</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.completionRate}%
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            Completed vs scheduled
          </p>
        </div>
      </div>

      {/* Charts Row: Revenue Trend + Daily Appointments */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Revenue Overview (6 Months)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Collected clinic billing totals by calendar month
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
            >
              <span>Billing Ledger</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyRevenueTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="clinicRevenueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                  width={74}
                />
                <Tooltip
                  formatter={(value) => [formatCurrency(Number(value ?? 0)), 'Collected']}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  fill="url(#clinicRevenueFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Daily Appointments (7 Days)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Total scheduled visits vs completed consultations
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
            >
              <span>Schedule</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyAppointments} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="total" name="Scheduled" fill="#c7d2fe" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom Operations Row: Today's Schedule + Department & Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Today&apos;s Clinic Schedule
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Live appointment queue across all departments
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
            >
              View all
            </button>
          </div>

          {todaySchedule.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No appointments scheduled for today.
            </div>
          ) : (
            <>
              {/* Mobile List Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {todaySchedule.slice(0, 7).map((apt) => (
                  <div key={apt.id} className="px-4 py-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatTime12h(apt.timeSlot)} · {apt.roomNumber}
                      </span>
                      <AppointmentStatusText status={apt.status} />
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">
                      {apt.patientName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">({apt.patientMrn})</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {apt.doctorName} · {apt.type}
                    </p>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Time</th>
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Doctor</th>
                      <th className="px-4 py-3">Visit Type</th>
                      <th className="px-6 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {todaySchedule.slice(0, 7).map((apt) => (
                      <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {formatTime12h(apt.timeSlot)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{apt.patientName}</p>
                          <p className="font-mono text-xs text-slate-500">{apt.patientMrn}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-800">{apt.doctorName}</p>
                          <p className="text-xs text-slate-500">{apt.roomNumber}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{apt.type}</td>
                        <td className="px-6 py-3 text-right">
                          <AppointmentStatusText status={apt.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <div className="xl:col-span-5 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Department Performance
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
              >
                Full report
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {departmentBreakdown.map((dept) => (
                <div key={dept.department} className="flex items-center justify-between gap-4 px-6 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{dept.department}</p>
                    <p className="text-xs text-slate-500 tabular-nums">{dept.appointments} total appointments</p>
                  </div>
                  <p className="shrink-0 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(dept.revenue)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Recent Clinic Activity
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="px-6 py-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-800">
                      {act.actorName} · {getRoleLabel(act.actorRole)}
                    </span>
                    <span className="font-mono tabular-nums">{formatDate(act.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{act.summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
