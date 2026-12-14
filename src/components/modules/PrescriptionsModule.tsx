import { Plus, Printer, Search, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import type {
  Appointment,
  AuthUser,
  Doctor,
  MedicationItem,
  Patient,
  Prescription,
} from '../../types';
import { ApiError, apiRequest, formatDate } from '../../lib/api';
import { Modal } from '../ui/Modal';

interface PrescriptionsModuleProps {
  user: AuthUser;
  prefillAppointment?: Appointment | null;
  onClearPrefill?: () => void;
  openCreateSignal?: number;
  onDataChanged?: () => void;
}

const EMPTY_MED: MedicationItem = {
  name: '',
  dosage: '',
  frequency: '1-0-1 (After Food)',
  duration: '5 days',
  instructions: '',
};

export function PrescriptionsModule({
  user,
  prefillAppointment,
  onClearPrefill,
  openCreateSignal,
  onDataChanged,
}: PrescriptionsModuleProps) {
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'dispensed' | 'cancelled'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [previewRx, setPreviewRx] = useState<Prescription | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    patientId: '',
    doctorId: user.doctorId || '',
    issuedDate: new Date().toISOString().slice(0, 10),
    notes: '',
    medications: [{ ...EMPTY_MED }] as MedicationItem[],
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const [rxRes, patRes, docRes] = await Promise.all([
        apiRequest<{ prescriptions: Prescription[] }>(`/prescriptions?${params.toString()}`),
        apiRequest<{ patients: Patient[] }>('/patients'),
        apiRequest<{ doctors: Doctor[] }>('/doctors'),
      ]);
      setPrescriptions(rxRes.prescriptions);
      setPatients(patRes.patients);
      setDoctors(docRes.doctors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load prescriptions.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => void loadData(), 120);
    return () => clearTimeout(t);
  }, [loadData]);

  function openCreateModal(apt?: Appointment | null) {
    setForm({
      patientId: apt?.patientId || patients[0]?.id || '',
      doctorId: user.doctorId || apt?.doctorId || doctors[0]?.id || '',
      issuedDate: new Date().toISOString().slice(0, 10),
      notes: '',
      medications: [{ ...EMPTY_MED }],
    });
    setFormError(null);
    setCreateOpen(true);
  }

  useEffect(() => {
    if (prefillAppointment) {
      openCreateModal(prefillAppointment);
      onClearPrefill?.();
    }
  }, [prefillAppointment, onClearPrefill]);

  useEffect(() => {
    if (openCreateSignal) {
      openCreateModal(null);
    }
  }, [openCreateSignal]);

  function updateMed(index: number, patch: Partial<MedicationItem>) {
    setForm((prev) => {
      const next = [...prev.medications];
      next[index] = { ...next[index], ...patch };
      return { ...prev, medications: next };
    });
  }

  async function handleSaveRx(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest('/prescriptions', {
        method: 'POST',
        body: {
          patientId: form.patientId,
          doctorId: user.role === 'doctor' ? user.doctorId : form.doctorId,
          issuedDate: form.issuedDate,
          notes: form.notes.trim() || undefined,
          medications: form.medications.map((m) => ({
            name: m.name.trim(),
            dosage: m.dosage.trim(),
            frequency: m.frequency.trim(),
            duration: m.duration.trim(),
            instructions: m.instructions.trim(),
          })),
        },
      });
      setCreateOpen(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to create prescription.');
    } finally {
      setSaving(false);
    }
  }

  async function updateRxStatus(rxId: string, status: Prescription['status']) {
    try {
      await apiRequest(`/prescriptions/${rxId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update prescription status.');
    }
  }

  async function handleDeleteRx(rxId: string) {
    try {
      await apiRequest(`/prescriptions/${rxId}`, { method: 'DELETE' });
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete prescription.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative flex-1 sm:min-w-[220px] sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Rx #, patient, or medication..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2.5 sm:py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full rounded-lg bg-slate-100 p-1">
            {(['all', 'active', 'dispensed', 'cancelled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal(null)}
          className="inline-flex min-h-[42px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Prescription</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-4 sm:p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : prescriptions.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No prescriptions match your filter.
          </div>
        ) : (
          <>
            {/* Mobile Prescription Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {prescriptions.map((rx) => (
                <div key={rx.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-indigo-700">{rx.rxNumber}</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatDate(rx.issuedDate)}
                        </span>
                      </div>
                      <p className="mt-0.5 font-medium text-slate-900 truncate">{rx.patientName}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {rx.patientMrn} · {rx.doctorName}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium capitalize shrink-0 ${
                        rx.status === 'active'
                          ? 'text-indigo-700'
                          : rx.status === 'dispensed'
                          ? 'text-emerald-700'
                          : 'text-slate-400 line-through'
                      }`}
                    >
                      {rx.status}
                    </span>
                  </div>

                  <ul className="space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-700">
                    {rx.medications.map((m, idx) => (
                      <li key={idx}>
                        <span className="font-medium text-slate-900">{m.name}</span> {m.dosage} ·{' '}
                        {m.frequency} ({m.duration})
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewRx(rx)}
                      className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Slip</span>
                    </button>
                    {rx.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void updateRxStatus(rx.id, 'dispensed')}
                        className="flex-1 inline-flex min-h-[40px] items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                      >
                        Mark Dispensed
                      </button>
                    )}
                    {(user.role === 'admin' || rx.doctorId === user.doctorId) && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRx(rx.id)}
                        aria-label={`Delete ${rx.rxNumber}`}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
                    <th className="px-6 py-3">Rx Number</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Prescriber</th>
                    <th className="px-4 py-3">Medications</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prescriptions.map((rx) => (
                    <tr key={rx.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-indigo-700">{rx.rxNumber}</p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatDate(rx.issuedDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{rx.patientName}</p>
                        <p className="font-mono text-xs text-slate-500">{rx.patientMrn}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        <p>{rx.doctorName}</p>
                        <p className="font-mono text-[11px] text-slate-500">{rx.doctorLicense}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <ul className="space-y-0.5 text-xs text-slate-700">
                          {rx.medications.map((m, idx) => (
                            <li key={idx}>
                              <span className="font-medium text-slate-900">{m.name}</span> {m.dosage} ·{' '}
                              {m.frequency} ({m.duration})
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium capitalize">
                        <span
                          className={
                            rx.status === 'active'
                              ? 'text-indigo-700'
                              : rx.status === 'dispensed'
                              ? 'text-emerald-700'
                              : 'text-slate-400 line-through'
                          }
                        >
                          {rx.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewRx(rx)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Slip</span>
                          </button>
                          {rx.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => void updateRxStatus(rx.id, 'dispensed')}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                            >
                              Mark Dispensed
                            </button>
                          )}
                          {(user.role === 'admin' || rx.doctorId === user.doctorId) && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRx(rx.id)}
                              aria-label={`Delete ${rx.rxNumber}`}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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

      {/* Create Prescription Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Prescription"
        subtitle="Add one or more medications with dosage, frequency, duration, and pharmacy notes."
        maxWidthClass="max-w-3xl"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleSaveRx} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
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
            <div>
              <label className="block text-xs font-medium text-slate-700">Issue Date</label>
              <input
                type="date"
                required
                value={form.issuedDate}
                onChange={(e) => setForm({ ...form, issuedDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          {user.role === 'admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Prescribing Physician</label>
              <select
                required
                value={form.doctorId}
                onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Select physician...</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.licenseNumber})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Medications Builder */}
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Medications</p>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({ ...prev, medications: [...prev.medications, { ...EMPTY_MED }] }))
                }
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
              >
                + Add Medication
              </button>
            </div>

            <div className="mt-2 space-y-3">
              {form.medications.map((med, idx) => (
                <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600">Medication Name</label>
                      <input
                        required
                        value={med.name}
                        onChange={(e) => updateMed(idx, { name: e.target.value })}
                        placeholder="Tab. Paracetamol 650 mg (Dolo 650)"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">Dosage</label>
                      <input
                        required
                        value={med.dosage}
                        onChange={(e) => updateMed(idx, { dosage: e.target.value })}
                        placeholder="650 mg"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600">Duration</label>
                      <input
                        required
                        value={med.duration}
                        onChange={(e) => updateMed(idx, { duration: e.target.value })}
                        placeholder="5 days"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="sm:w-1/3">
                      <label className="block text-[11px] font-medium text-slate-600">Dosing Schedule</label>
                      <input
                        required
                        value={med.frequency}
                        onChange={(e) => updateMed(idx, { frequency: e.target.value })}
                        placeholder="1-0-1 (After Food)"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="block text-[11px] font-medium text-slate-600">Patient Instructions</label>
                      <input
                        value={med.instructions}
                        onChange={(e) => updateMed(idx, { instructions: e.target.value })}
                        placeholder="Take after meals with water"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    {form.medications.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            medications: prev.medications.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label="Remove medication"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Pharmacy / Clinical Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Issuing...' : 'Issue Prescription'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Prescription Slip Modal */}
      <Modal
        open={Boolean(previewRx)}
        onClose={() => setPreviewRx(null)}
        title={previewRx ? `Prescription Slip · ${previewRx.rxNumber}` : 'Prescription'}
        maxWidthClass="max-w-2xl"
      >
        {previewRx && (
          <div className="space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">ClinicCore Polyclinic & Medical Centre</h3>
                <p className="text-xs text-slate-500">Anna Salai, Chennai, Tamil Nadu · Outpatient Prescription (Rx)</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-mono font-semibold text-indigo-700">{previewRx.rxNumber}</p>
                <p className="font-mono text-slate-500">Issued {formatDate(previewRx.issuedDate)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Patient (UHID)</p>
                <p className="mt-0.5 font-semibold text-slate-900">{previewRx.patientName}</p>
                <p className="font-mono text-slate-500">{previewRx.patientMrn}</p>
              </div>
              <div>
                <p className="text-slate-500">Prescribing Doctor</p>
                <p className="mt-0.5 font-semibold text-slate-900">{previewRx.doctorName}</p>
                <p className="font-mono text-slate-500">TNMC Reg. {previewRx.doctorLicense}</p>
              </div>
            </div>

            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {previewRx.medications.map((m, idx) => (
                <div key={idx} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between font-medium text-slate-900">
                    <span>
                      {idx + 1}. {m.name} — {m.dosage}
                    </span>
                    <span className="font-mono text-slate-600">{m.duration}</span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    Sig: {m.frequency}
                    {m.instructions ? ` · ${m.instructions}` : ''}
                  </p>
                </div>
              ))}
            </div>

            {previewRx.notes && (
              <p className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Notes:</span> {previewRx.notes}
              </p>
            )}

            <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4 no-print">
              <button
                type="button"
                onClick={() => setPreviewRx(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Prescription</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
