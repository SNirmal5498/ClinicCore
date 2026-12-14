import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPlus,
  Edit3,
  List,
  Pill,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  AuthUser,
  Doctor,
  Patient,
} from '../../types';
import { ApiError, apiRequest, formatDate, formatTime12h } from '../../lib/api';
import { Modal } from '../ui/Modal';
import { AppointmentStatusText } from '../ui/StatusText';

interface AppointmentsModuleProps {
  user: AuthUser;
  openCreateSignal?: number;
  onDataChanged?: () => void;
  onOpenClinicalNote?: (apt: Appointment) => void;
  onOpenPrescription?: (apt: Appointment) => void;
}

const TIME_SLOTS = [
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
];

const VISIT_TYPES: AppointmentType[] = [
  'OPD Consultation',
  'Follow-up Review',
  'Master Health Checkup',
  'Lab / Scan Review',
  'Urgent OPD',
  'Vaccination',
];

export function AppointmentsModule({
  user,
  openCreateSignal,
  onDataChanged,
  onOpenClinicalNote,
  onOpenPrescription,
}: AppointmentsModuleProps) {
  const canSchedule = user.role === 'admin' || user.role === 'receptionist';

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [doctorFilter, setDoctorFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Calendar state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayIso);

  // Create / Reschedule modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingApt, setEditingApt] = useState<Appointment | null>(null);
  const [form, setForm] = useState({
    patientId: '',
    doctorId: '',
    date: todayIso,
    timeSlot: '10:00',
    durationMinutes: 30,
    type: 'OPD Consultation' as AppointmentType,
    reason: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (doctorFilter !== 'all') params.set('doctorId', doctorFilter);
      if (search.trim()) params.set('search', search.trim());

      const [aptRes, patRes, docRes] = await Promise.all([
        apiRequest<{ appointments: Appointment[] }>(`/appointments?${params.toString()}`),
        apiRequest<{ patients: Patient[] }>('/patients'),
        apiRequest<{ doctors: Doctor[] }>('/doctors'),
      ]);
      setAppointments(aptRes.appointments);
      setPatients(patRes.patients);
      setDoctors(docRes.doctors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load appointments.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, doctorFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => void loadData(), 120);
    return () => clearTimeout(t);
  }, [loadData]);

  useEffect(() => {
    if (openCreateSignal && canSchedule) {
      openBookModal();
    }
  }, [openCreateSignal, canSchedule]);

  function openBookModal(prefillDate?: string) {
    setEditingApt(null);
    setForm({
      patientId: patients[0]?.id || '',
      doctorId: doctors[0]?.id || '',
      date: prefillDate || todayIso,
      timeSlot: '10:00',
      durationMinutes: 30,
      type: 'OPD Consultation',
      reason: '',
      notes: '',
    });
    setFormError(null);
    setModalOpen(true);
  }

  function openRescheduleModal(apt: Appointment) {
    setEditingApt(apt);
    setForm({
      patientId: apt.patientId,
      doctorId: apt.doctorId,
      date: apt.date,
      timeSlot: apt.timeSlot,
      durationMinutes: apt.durationMinutes,
      type: apt.type,
      reason: apt.reason,
      notes: apt.notes || '',
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSaveAppointment(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingApt) {
        await apiRequest(`/appointments/${editingApt.id}`, {
          method: 'PUT',
          body: {
            doctorId: form.doctorId,
            date: form.date,
            timeSlot: form.timeSlot,
            durationMinutes: Number(form.durationMinutes),
            type: form.type,
            reason: form.reason.trim(),
            notes: form.notes.trim(),
          },
        });
      } else {
        await apiRequest('/appointments', {
          method: 'POST',
          body: {
            ...form,
            durationMinutes: Number(form.durationMinutes),
          },
        });
      }
      setModalOpen(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save appointment.');
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(aptId: string, status: AppointmentStatus) {
    setError(null);
    try {
      await apiRequest(`/appointments/${aptId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status.');
    }
  }

  async function handleDeleteAppointment(aptId: string) {
    setError(null);
    try {
      await apiRequest(`/appointments/${aptId}`, { method: 'DELETE' });
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete appointment.');
    }
  }

  // Build month calendar grid
  const calendarDays = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ iso: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [calMonth]);

  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const apt of appointments) {
      const arr = map.get(apt.date) || [];
      arr.push(apt);
      map.set(apt.date, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
    }
    return map;
  }, [appointments]);

  const selectedDayAppointments = appointmentsByDate.get(selectedCalDate) || [];

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Schedule List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Calendar</span>
            </button>
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, or OP #..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by appointment status"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="confirmed">Confirmed</option>
            <option value="checked_in">Checked In</option>
            <option value="in_consultation">In Consultation</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {user.role !== 'doctor' && (
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              aria-label="Filter by physician"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
            >
              <option value="all">All Physicians</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {canSchedule && (
          <button
            type="button"
            onClick={() => openBookModal(viewMode === 'calendar' ? selectedCalDate : todayIso)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Book Appointment</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Monthly Calendar Grid */}
          <section className="xl:col-span-7 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900">
                {calMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedCalDate(todayIso);
                  }}
                  className="min-h-[36px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 sm:mt-5 grid grid-cols-7 gap-1 text-center text-[11px] sm:text-xs font-medium text-slate-500">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1.5">
                  <span className="sm:hidden">{d.slice(0, 1)}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((cell, i) => {
                if (!cell.iso) {
                  return <div key={`empty-${i}`} className="h-12 sm:h-16 rounded-lg bg-slate-50/40" />;
                }
                const dayCount = (appointmentsByDate.get(cell.iso) || []).length;
                const isSelected = cell.iso === selectedCalDate;
                const isToday = cell.iso === todayIso;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedCalDate(cell.iso!)}
                    className={`flex h-12 sm:h-16 flex-col items-start justify-between rounded-lg border p-1.5 sm:p-2 text-left transition-colors ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70'
                        : 'border-slate-100 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isToday ? 'font-bold text-indigo-700' : 'text-slate-700'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayCount > 0 && (
                      <span className="font-mono text-[10px] sm:text-[11px] font-medium text-indigo-700 tabular-nums">
                        <span className="sm:hidden">{dayCount}</span>
                        <span className="hidden sm:inline">
                          {dayCount} visit{dayCount > 1 ? 's' : ''}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Day Schedule */}
          <section className="xl:col-span-5 rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {formatDate(selectedCalDate)}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {selectedDayAppointments.length} scheduled appointment
                  {selectedDayAppointments.length === 1 ? '' : 's'}
                </p>
              </div>
              {canSchedule && (
                <button
                  type="button"
                  onClick={() => openBookModal(selectedCalDate)}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                >
                  + Add slot
                </button>
              )}
            </div>

            {selectedDayAppointments.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-slate-500">
                No appointments scheduled on this date.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {selectedDayAppointments.map((apt) => (
                  <div key={apt.id} className="px-6 py-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatTime12h(apt.timeSlot)} · {apt.durationMinutes}m
                      </span>
                      <AppointmentStatusText status={apt.status} />
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">
                      {apt.patientName}{' '}
                      <span className="font-mono text-xs text-slate-500">({apt.patientMrn})</span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {apt.doctorName} · {apt.roomNumber} · {apt.type}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{apt.reason}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canSchedule && (apt.status === 'scheduled' || apt.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(apt.id, 'checked_in')}
                          className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          Check In
                        </button>
                      )}
                      {canSchedule && apt.status !== 'completed' && apt.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => openRescheduleModal(apt)}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Reschedule
                        </button>
                      )}
                      {user.role === 'doctor' && apt.status === 'checked_in' && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(apt.id, 'in_consultation')}
                          className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          Start Consultation
                        </button>
                      )}
                      {user.role === 'doctor' && apt.status === 'in_consultation' && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(apt.id, 'completed')}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          Complete Visit
                        </button>
                      )}
                      {canSchedule && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAppointment(apt.id)}
                          aria-label="Delete appointment"
                          className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-10 animate-pulse rounded bg-slate-100" />
              ))}
            </div>
          ) : appointments.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No appointments match the current filter.
            </div>
          ) : (
            <>
              {/* Mobile Appointment Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {appointments.map((apt) => (
                  <div key={apt.id} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatDate(apt.date)} · {formatTime12h(apt.timeSlot)}
                      </span>
                      <AppointmentStatusText status={apt.status} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {apt.patientName}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">({apt.patientMrn})</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {apt.doctorName} · {apt.roomNumber} · {apt.type}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">{apt.reason}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canSchedule && (apt.status === 'scheduled' || apt.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => void updateStatus(apt.id, 'checked_in')}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Check In</span>
                        </button>
                      )}
                      {canSchedule && apt.status !== 'completed' && apt.status !== 'cancelled' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openRescheduleModal(apt)}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Reschedule</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateStatus(apt.id, 'cancelled')}
                            aria-label="Cancel appointment"
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      {canSchedule && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAppointment(apt.id)}
                          aria-label="Delete appointment"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                      {user.role === 'doctor' && (
                        <>
                          {(apt.status === 'checked_in' || apt.status === 'confirmed') && (
                            <button
                              type="button"
                              onClick={() => void updateStatus(apt.id, 'in_consultation')}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                            >
                              Start
                            </button>
                          )}
                          {apt.status === 'in_consultation' && (
                            <button
                              type="button"
                              onClick={() => void updateStatus(apt.id, 'completed')}
                              className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              Complete
                            </button>
                          )}
                          {onOpenClinicalNote && (
                            <button
                              type="button"
                              onClick={() => onOpenClinicalNote(apt)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <ClipboardPlus className="h-3.5 w-3.5" />
                              <span>Note</span>
                            </button>
                          )}
                          {onOpenPrescription && (
                            <button
                              type="button"
                              onClick={() => onOpenPrescription(apt)}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pill className="h-3.5 w-3.5" />
                              <span>Rx</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-6 py-3">Date & Time</th>
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Doctor</th>
                      <th className="px-4 py-3">Visit Details</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {appointments.map((apt) => (
                      <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-3.5 whitespace-nowrap">
                          <p className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                            {formatDate(apt.date)}
                          </p>
                          <p className="font-mono text-xs text-slate-500 tabular-nums">
                            {formatTime12h(apt.timeSlot)} · {apt.appointmentNumber}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-slate-900">{apt.patientName}</p>
                          <p className="font-mono text-xs text-slate-500">{apt.patientMrn}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="text-slate-800">{apt.doctorName}</p>
                          <p className="text-xs text-slate-500">{apt.roomNumber}</p>
                        </td>
                        <td className="px-4 py-3.5 max-w-xs">
                          <p className="text-xs font-medium text-slate-800">{apt.type}</p>
                          <p className="truncate text-xs text-slate-500">{apt.reason}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <AppointmentStatusText status={apt.status} />
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canSchedule && (apt.status === 'scheduled' || apt.status === 'confirmed') && (
                              <button
                                type="button"
                                onClick={() => void updateStatus(apt.id, 'checked_in')}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Check In</span>
                              </button>
                            )}
                            {canSchedule && apt.status !== 'completed' && apt.status !== 'cancelled' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openRescheduleModal(apt)}
                                  aria-label="Reschedule appointment"
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void updateStatus(apt.id, 'cancelled')}
                                  aria-label="Cancel appointment"
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            {canSchedule && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteAppointment(apt.id)}
                                aria-label="Delete appointment"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {user.role === 'doctor' && (
                              <>
                                {(apt.status === 'checked_in' || apt.status === 'confirmed') && (
                                  <button
                                    type="button"
                                    onClick={() => void updateStatus(apt.id, 'in_consultation')}
                                    className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                                  >
                                    Start
                                  </button>
                                )}
                                {apt.status === 'in_consultation' && (
                                  <button
                                    type="button"
                                    onClick={() => void updateStatus(apt.id, 'completed')}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                                  >
                                    Complete
                                  </button>
                                )}
                                {onOpenClinicalNote && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenClinicalNote(apt)}
                                    aria-label="Add consultation note"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                  >
                                    <ClipboardPlus className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {onOpenPrescription && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPrescription(apt)}
                                    aria-label="Write prescription"
                                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                  >
                                    <Pill className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Book / Reschedule Appointment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingApt ? `Reschedule · ${editingApt.appointmentNumber}` : 'Book Appointment'}
        subtitle="Select patient, physician, date, and open consultation time slot."
        maxWidthClass="max-w-xl"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleSaveAppointment} className="space-y-4">
          {!editingApt && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Patient</label>
              <select
                required
                value={form.patientId}
                onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Select patient...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.firstName} {p.lastName} ({p.mrn})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">Physician</label>
            <select
              required
              value={form.doctorId}
              onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            >
              <option value="">Select physician...</option>
              {doctors
                .filter((d) => d.status === 'active')
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} — {d.specialization} ({d.roomNumber})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Date</label>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Time Slot</label>
              <select
                value={form.timeSlot}
                onChange={(e) => setForm({ ...form, timeSlot: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono focus:border-indigo-600 focus:outline-none"
              >
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {formatTime12h(slot)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Duration</label>
              <select
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Visit Type</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as AppointmentType })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            >
              {VISIT_TYPES.map((vt) => (
                <option key={vt} value={vt}>
                  {vt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Reason for Visit</label>
            <textarea
              required
              rows={2}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Briefly describe symptoms or visit objective"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingApt ? 'Confirm Reschedule' : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
