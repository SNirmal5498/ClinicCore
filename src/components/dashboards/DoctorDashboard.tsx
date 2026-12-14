import { ArrowRight, CheckCircle2, ClipboardPlus, Pill, Play } from 'lucide-react';
import { useState } from 'react';
import type { Appointment, AppointmentStatus, DoctorDashboardStats } from '../../types';
import { ApiError, apiRequest, formatDate, formatTime12h } from '../../lib/api';
import type { NavSection } from '../Layout';
import { AppointmentStatusText, PersonAvatar } from '../ui/StatusText';

interface DoctorDashboardProps {
  stats: DoctorDashboardStats;
  onRefresh: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onOpenClinicalNote: (appointment: Appointment) => void;
  onOpenPrescription: (appointment: Appointment) => void;
  onInspectPatient: (patientId: string) => void;
}

export function DoctorDashboard({
  stats,
  onRefresh,
  onNavigate,
  onOpenClinicalNote,
  onOpenPrescription,
  onInspectPatient,
}: DoctorDashboardProps) {
  const { doctor, kpis, todayAppointments, upcomingAppointments, recentRecords } = stats;
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function updateConsultationStatus(aptId: string, status: AppointmentStatus) {
    setUpdatingId(aptId);
    setActionError(null);
    try {
      await apiRequest(`/appointments/${aptId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to update consultation status.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Physician Context Header */}
      {doctor && (
        <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <PersonAvatar name={doctor.name} avatarUrl={doctor.avatarUrl} size="lg" />
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-900">{doctor.name}</h1>
              <p className="mt-0.5 text-xs text-slate-500">
                {doctor.specialization} · {doctor.department} · {doctor.roomNumber} · TNMC Reg.{' '}
                <span className="font-mono">{doctor.licenseNumber}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('medical-records')}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Medical Records
            </button>
            <button
              type="button"
              onClick={() => onNavigate('prescriptions')}
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              Manage Prescriptions
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError}
        </div>
      )}

      {/* Clinical KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Visits</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.todayTotal}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {kpis.completedToday} completed
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Waiting Queue</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-amber-700 tabular-nums">
            {kpis.waitingCheckIn}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            {kpis.inConsultation} in cabin now
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">My Patients</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.assignedPatients}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            Authorized panel
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Active Rx</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-xl sm:text-2xl font-semibold text-indigo-700 tabular-nums">
            {kpis.activePrescriptions}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500">
            Medication orders
          </p>
        </div>
      </div>

      {/* Main Clinical Workspace */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-8 rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Today&apos;s Consultation Queue
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Update visit status, inspect authorized patient history, add notes, or prescribe
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
            >
              <span>Full Schedule</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {todayAppointments.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              You have no consultations scheduled for today.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {todayAppointments.map((apt) => {
                const isBusy = updatingId === apt.id;
                return (
                  <div
                    key={apt.id}
                    className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatTime12h(apt.timeSlot)}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{apt.type}</span>
                        <span className="text-slate-300">·</span>
                        <AppointmentStatusText status={apt.status} />
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectPatient(apt.patientId)}
                        className="mt-1.5 text-left font-display text-sm font-semibold text-slate-900 hover:text-indigo-700"
                      >
                        {apt.patientName}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">
                          ({apt.patientMrn})
                        </span>
                      </button>
                      <p className="mt-0.5 text-xs text-slate-600">{apt.reason}</p>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                      {(apt.status === 'checked_in' || apt.status === 'confirmed' || apt.status === 'scheduled') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => updateConsultationStatus(apt.id, 'in_consultation')}
                          className="col-span-2 sm:col-span-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Start</span>
                        </button>
                      )}
                      {apt.status === 'in_consultation' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => updateConsultationStatus(apt.id, 'completed')}
                          className="col-span-2 sm:col-span-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Complete</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenClinicalNote(apt)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <ClipboardPlus className="h-3.5 w-3.5 text-slate-500" />
                        <span>Add Note</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrescription(apt)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Pill className="h-3.5 w-3.5 text-slate-500" />
                        <span>Prescribe</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Upcoming Appointments
              </h2>
            </div>
            {upcomingAppointments.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-slate-500">
                No upcoming visits scheduled.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingAppointments.map((apt) => (
                  <div key={apt.id} className="px-5 py-3.5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        {formatDate(apt.date)} · {formatTime12h(apt.timeSlot)}
                      </span>
                      <span className="text-slate-600">{apt.type}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectPatient(apt.patientId)}
                      className="mt-1 text-left text-sm font-medium text-slate-900 hover:text-indigo-700"
                    >
                      {apt.patientName}
                    </button>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">{apt.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Recent Consultation Notes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('medical-records')}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {recentRecords.slice(0, 4).map((rec) => (
                <div key={rec.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-900">{rec.patientName}</span>
                    <span className="font-mono text-slate-500 tabular-nums">{formatDate(rec.visitDate)}</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-indigo-700">
                    <span className="font-mono">{rec.diagnosisCode}</span> · {rec.diagnosis}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 line-clamp-2">{rec.consultationNotes}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
