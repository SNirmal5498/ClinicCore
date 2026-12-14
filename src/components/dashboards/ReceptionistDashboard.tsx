import { ArrowRight, CalendarPlus, Check, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import type { AppointmentStatus, ReceptionistDashboardStats } from '../../types';
import { ApiError, apiRequest, formatDate, formatTime12h } from '../../lib/api';
import type { NavSection } from '../Layout';
import { AppointmentStatusText, PersonAvatar } from '../ui/StatusText';

interface ReceptionistDashboardProps {
  stats: ReceptionistDashboardStats;
  onRefresh: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onQuickRegisterPatient: () => void;
  onQuickBookAppointment: () => void;
}

export function ReceptionistDashboard({
  stats,
  onRefresh,
  onNavigate,
  onQuickRegisterPatient,
  onQuickBookAppointment,
}: ReceptionistDashboardProps) {
  const { kpis, todaySchedule, recentPatients, doctorsOnDuty } = stats;
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStatusUpdate(aptId: string, status: AppointmentStatus) {
    setUpdatingId(aptId);
    setError(null);
    try {
      await apiRequest(`/appointments/${aptId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update check-in status.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Front-Desk Quick Action Strip */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Front Desk & Patient Intake
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage daily arrivals, check-ins, appointment scheduling, and patient registrations
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onQuickRegisterPatient}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4 text-slate-500" />
            <span>Register Patient</span>
          </button>
          <button
            type="button"
            onClick={onQuickBookAppointment}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>Book Appointment</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Intake KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Today&apos;s OPD</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.todayAppointments}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">{kpis.completedToday} completed</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Awaiting Arrival</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-indigo-700 tabular-nums">
            {kpis.pendingArrival}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">Scheduled & confirmed</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Checked In</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-amber-700 tabular-nums">
            {kpis.checkedInCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">Waiting or in OPD</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Open Bills</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.pendingInvoices}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">{kpis.totalPatients} patients</p>
        </div>
      </div>

      {/* Live Check-in Board & Doctors on Duty */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Today&apos;s Check-In Desk
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Confirm arrivals, check patients into exam suites, or cancel no-shows
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
            >
              <span>Full Calendar</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {todaySchedule.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No appointments booked for today.
            </div>
          ) : (
            <>
              {/* Mobile Check-In Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {todaySchedule.map((apt) => {
                  const busy = updatingId === apt.id;
                  return (
                    <div key={apt.id} className="px-4 py-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatTime12h(apt.timeSlot)} · {apt.roomNumber}
                        </span>
                        <AppointmentStatusText status={apt.status} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{apt.patientName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{apt.patientMrn}</span> · {apt.doctorName}
                        </p>
                      </div>
                      {(apt.status === 'scheduled' || apt.status === 'confirmed') && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatusUpdate(apt.id, 'checked_in')}
                            className="flex-1 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                            <span>Check In</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatusUpdate(apt.id, 'cancelled')}
                            aria-label="Cancel appointment"
                            className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Time</th>
                      <th className="px-4 py-3">Patient (UHID)</th>
                      <th className="px-4 py-3">Doctor & OPD Room</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3 text-right">OPD Desk Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {todaySchedule.map((apt) => {
                      const busy = updatingId === apt.id;
                      return (
                        <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-6 py-3.5 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                            {formatTime12h(apt.timeSlot)}
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-medium text-slate-900">{apt.patientName}</p>
                            <p className="font-mono text-xs text-slate-500">
                              {apt.patientMrn} · {apt.type}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-slate-800">{apt.doctorName}</p>
                            <p className="text-xs text-slate-500">{apt.roomNumber}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <AppointmentStatusText status={apt.status} />
                          </td>
                          <td className="px-6 py-3.5 text-right whitespace-nowrap">
                            {(apt.status === 'scheduled' || apt.status === 'confirmed') ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleStatusUpdate(apt.id, 'checked_in')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Check In</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleStatusUpdate(apt.id, 'cancelled')}
                                  aria-label="Cancel appointment"
                                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                {apt.checkedInAt ? 'Checked in' : '—'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Physicians On Duty
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {doctorsOnDuty.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <PersonAvatar name={doc.name} avatarUrl={doc.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{doc.name}</p>
                      <p className="truncate text-xs text-slate-500">
                        {doc.specialization} · {doc.roomNumber}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-medium text-slate-600 tabular-nums">
                    {doc.todayCount} visits
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Recent Patient Registrations
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('patients')}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
              >
                Directory
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {recentPatients.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {p.firstName} {p.lastName}
                    </p>
                    <p className="font-mono text-xs text-slate-500">{p.mrn} · {p.phone}</p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums">
                    {formatDate(p.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
