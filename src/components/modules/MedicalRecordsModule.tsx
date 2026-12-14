import { ArrowLeft, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import type { Appointment, AuthUser, Doctor, MedicalRecord, Patient } from '../../types';
import { ApiError, apiRequest, formatDate } from '../../lib/api';
import { Modal } from '../ui/Modal';

interface MedicalRecordsModuleProps {
  user: AuthUser;
  prefillAppointment?: Appointment | null;
  onClearPrefill?: () => void;
  openCreateSignal?: number;
  onDataChanged?: () => void;
}

export function MedicalRecordsModule({
  user,
  prefillAppointment,
  onClearPrefill,
  openCreateSignal,
  onDataChanged,
}: MedicalRecordsModuleProps) {
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [selectedRecord, setSelectedRecord] = useState<MedicalRecord | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MedicalRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    patientId: '',
    doctorId: user.doctorId || '',
    appointmentId: '',
    visitDate: new Date().toISOString().slice(0, 10),
    chiefComplaint: '',
    diagnosisCode: '',
    diagnosis: '',
    consultationNotes: '',
    treatmentPlan: '',
    bloodPressure: '',
    heartRate: '',
    temperatureC: '',
    oxygenSaturation: '',
    weightKg: '',
    followUpDate: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [recRes, patRes, docRes] = await Promise.all([
        apiRequest<{ medicalRecords: MedicalRecord[] }>(
          `/medical-records?search=${encodeURIComponent(search.trim())}`
        ),
        apiRequest<{ patients: Patient[] }>('/patients'),
        apiRequest<{ doctors: Doctor[] }>('/doctors'),
      ]);
      setRecords(recRes.medicalRecords);
      setPatients(patRes.patients);
      setDoctors(docRes.doctors);
      setSelectedRecord((prev) => prev || recRes.medicalRecords[0] || null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load medical records.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => void loadData(), 120);
    return () => clearTimeout(t);
  }, [loadData]);

  function openNewNoteModal(apt?: Appointment | null) {
    setEditingRecord(null);
    setForm({
      patientId: apt?.patientId || patients[0]?.id || '',
      doctorId: user.doctorId || apt?.doctorId || doctors[0]?.id || '',
      appointmentId: apt?.id || '',
      visitDate: apt?.date || new Date().toISOString().slice(0, 10),
      chiefComplaint: apt?.reason || '',
      diagnosisCode: '',
      diagnosis: '',
      consultationNotes: '',
      treatmentPlan: '',
      bloodPressure: '120/78',
      heartRate: '72',
      temperatureC: '36.7',
      oxygenSaturation: '99',
      weightKg: '',
      followUpDate: '',
    });
    setFormError(null);
    setModalOpen(true);
  }

  function openEditNoteModal(rec: MedicalRecord) {
    setEditingRecord(rec);
    setForm({
      patientId: rec.patientId,
      doctorId: rec.doctorId,
      appointmentId: rec.appointmentId || '',
      visitDate: rec.visitDate,
      chiefComplaint: rec.chiefComplaint,
      diagnosisCode: rec.diagnosisCode,
      diagnosis: rec.diagnosis,
      consultationNotes: rec.consultationNotes,
      treatmentPlan: rec.treatmentPlan,
      bloodPressure: rec.vitals?.bloodPressure || '',
      heartRate: rec.vitals?.heartRate ? String(rec.vitals.heartRate) : '',
      temperatureC: rec.vitals?.temperatureC ? String(rec.vitals.temperatureC) : '',
      oxygenSaturation: rec.vitals?.oxygenSaturation ? String(rec.vitals.oxygenSaturation) : '',
      weightKg: rec.vitals?.weightKg ? String(rec.vitals.weightKg) : '',
      followUpDate: rec.followUpDate || '',
    });
    setFormError(null);
    setModalOpen(true);
  }

  useEffect(() => {
    if (prefillAppointment) {
      openNewNoteModal(prefillAppointment);
      onClearPrefill?.();
    }
  }, [prefillAppointment, onClearPrefill]);

  useEffect(() => {
    if (openCreateSignal) {
      openNewNoteModal(null);
    }
  }, [openCreateSignal]);

  async function handleSaveRecord(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        patientId: form.patientId,
        doctorId: user.role === 'doctor' ? user.doctorId : form.doctorId,
        appointmentId: form.appointmentId || undefined,
        visitDate: form.visitDate,
        chiefComplaint: form.chiefComplaint.trim(),
        diagnosisCode: form.diagnosisCode.trim().toUpperCase(),
        diagnosis: form.diagnosis.trim(),
        consultationNotes: form.consultationNotes.trim(),
        treatmentPlan: form.treatmentPlan.trim(),
        vitals: {
          bloodPressure: form.bloodPressure.trim() || undefined,
          heartRate: form.heartRate ? Number(form.heartRate) : undefined,
          temperatureC: form.temperatureC ? Number(form.temperatureC) : undefined,
          oxygenSaturation: form.oxygenSaturation ? Number(form.oxygenSaturation) : undefined,
          weightKg: form.weightKg ? Number(form.weightKg) : undefined,
        },
        followUpDate: form.followUpDate || undefined,
      };
      if (editingRecord) {
        await apiRequest(`/medical-records/${editingRecord.id}`, {
          method: 'PUT',
          body: payload,
        });
      } else {
        await apiRequest('/medical-records', {
          method: 'POST',
          body: payload,
        });
      }
      setModalOpen(false);
      setEditingRecord(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save consultation record.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRecord(rec: MedicalRecord) {
    try {
      await apiRequest(`/medical-records/${rec.id}`, { method: 'DELETE' });
      setSelectedRecord(null);
      setMobileShowDetail(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete consultation record.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by patient, diagnosis, ICD-10 code, or complaint..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 sm:py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => openNewNoteModal(null)}
          className="inline-flex min-h-[42px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Add Consultation Note</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Records Index */}
        <section
          className={`${
            mobileShowDetail ? 'hidden xl:block' : 'block'
          } xl:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden`}
        >
          <div className="border-b border-slate-200 px-4 sm:px-5 py-3.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Authorized Clinical Records ({records.length})
            </h2>
          </div>
          {loading ? (
            <div className="p-4 sm:p-5 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-slate-500">
              No clinical records found.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
              {records.map((rec) => {
                const isActive = selectedRecord?.id === rec.id;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => {
                      setSelectedRecord(rec);
                      setMobileShowDetail(true);
                    }}
                    className={`block w-full px-4 sm:px-5 py-4 text-left transition-colors ${
                      isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{rec.patientName}</span>
                      <span className="font-mono text-slate-500 tabular-nums">{formatDate(rec.visitDate)}</span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-indigo-700">
                      <span className="font-mono">{rec.diagnosisCode}</span> · {rec.diagnosis}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">{rec.chiefComplaint}</p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Record Reader */}
        <section
          className={`${
            mobileShowDetail ? 'block' : 'hidden xl:block'
          } xl:col-span-7 rounded-xl border border-slate-200 bg-white p-4 sm:p-6`}
        >
          <button
            type="button"
            onClick={() => setMobileShowDetail(false)}
            className="mb-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 xl:hidden"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Records</span>
          </button>

          {!selectedRecord ? (
            <div className="flex h-full min-h-[320px] items-center justify-center text-sm text-slate-500">
              Select a clinical record to inspect full consultation notes and vitals.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="font-mono text-xs text-indigo-700">
                    ICD-10 {selectedRecord.diagnosisCode} · {selectedRecord.patientMrn}
                  </p>
                  <h3 className="mt-1 font-display text-lg sm:text-xl font-semibold text-slate-900">
                    {selectedRecord.diagnosis}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Patient: <span className="font-medium text-slate-800">{selectedRecord.patientName}</span> ·
                    Attending: <span className="font-medium text-slate-800">{selectedRecord.doctorName}</span>
                  </p>
                </div>
                <div className="flex flex-col items-start sm:items-end gap-2 text-xs">
                  <div className="sm:text-right">
                    <p className="text-slate-500">Visit Date</p>
                    <p className="font-mono font-medium text-slate-900 tabular-nums">
                      {formatDate(selectedRecord.visitDate)}
                    </p>
                  </div>
                  {(user.role === 'admin' || selectedRecord.doctorId === user.doctorId) && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditNoteModal(selectedRecord)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRecord(selectedRecord)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Vitals Strip */}
              <div>
                <h4 className="text-xs font-semibold text-slate-500">Recorded Vitals</h4>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-lg border border-slate-200 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">Blood Pressure</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {selectedRecord.vitals?.bloodPressure || '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">Heart Rate</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {selectedRecord.vitals?.heartRate ? `${selectedRecord.vitals.heartRate} bpm` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">Temp</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {selectedRecord.vitals?.temperatureC ? `${selectedRecord.vitals.temperatureC} °C` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">SpO2</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {selectedRecord.vitals?.oxygenSaturation ? `${selectedRecord.vitals.oxygenSaturation}%` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 px-3 py-2.5">
                    <p className="text-[11px] text-slate-500">Weight</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {selectedRecord.vitals?.weightKg ? `${selectedRecord.vitals.weightKg} kg` : '—'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-4 text-sm">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Chief Complaint</h4>
                  <p className="mt-1 text-slate-800 leading-relaxed">{selectedRecord.chiefComplaint}</p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Consultation Notes & Clinical Findings</h4>
                  <p className="mt-1 text-slate-800 leading-relaxed whitespace-pre-line">
                    {selectedRecord.consultationNotes}
                  </p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Treatment Plan</h4>
                  <p className="mt-1 text-slate-800 leading-relaxed whitespace-pre-line">
                    {selectedRecord.treatmentPlan}
                  </p>
                </div>
                {selectedRecord.followUpDate && (
                  <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
                    Recommended Follow-Up:{' '}
                    <span className="font-mono font-medium text-slate-900">
                      {formatDate(selectedRecord.followUpDate)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Consultation Record Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRecord ? 'Edit Consultation Record' : 'Add Consultation Record'}
        subtitle="Document patient vitals, ICD-10 diagnosis, clinical findings, and treatment plan."
        maxWidthClass="max-w-3xl"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleSaveRecord} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Patient</label>
              <select
                required
                value={form.patientId}
                onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Select authorized patient...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.firstName} {p.lastName} ({p.mrn})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Visit Date</label>
              <input
                type="date"
                required
                value={form.visitDate}
                onChange={(e) => setForm({ ...form, visitDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          {user.role === 'admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Attending Physician</label>
              <select
                required
                value={form.doctorId}
                onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Select physician...</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.specialization})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">ICD-10 Code</label>
              <input
                required
                value={form.diagnosisCode}
                onChange={(e) => setForm({ ...form, diagnosisCode: e.target.value })}
                placeholder="I10"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700">Primary Diagnosis</label>
              <input
                required
                value={form.diagnosis}
                onChange={(e) => setForm({ ...form, diagnosis: e.target.value })}
                placeholder="Essential hypertension, controlled"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Chief Complaint</label>
            <input
              required
              value={form.chiefComplaint}
              onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          {/* Vitals */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="block text-xs font-medium text-slate-700">BP (mmHg)</label>
              <input
                value={form.bloodPressure}
                onChange={(e) => setForm({ ...form, bloodPressure: e.target.value })}
                placeholder="120/80"
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">HR (bpm)</label>
              <input
                type="number"
                value={form.heartRate}
                onChange={(e) => setForm({ ...form, heartRate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Temp (°C)</label>
              <input
                type="number"
                step="0.1"
                value={form.temperatureC}
                onChange={(e) => setForm({ ...form, temperatureC: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">SpO2 (%)</label>
              <input
                type="number"
                value={form.oxygenSaturation}
                onChange={(e) => setForm({ ...form, oxygenSaturation: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Weight (kg)</label>
              <input
                type="number"
                step="0.1"
                value={form.weightKg}
                onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Consultation Notes & Examination</label>
            <textarea
              required
              rows={3}
              value={form.consultationNotes}
              onChange={(e) => setForm({ ...form, consultationNotes: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Treatment Plan</label>
              <textarea
                required
                rows={2}
                value={form.treatmentPlan}
                onChange={(e) => setForm({ ...form, treatmentPlan: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Follow-Up Date</label>
              <input
                type="date"
                value={form.followUpDate}
                onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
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
              {saving ? 'Saving...' : 'Save Clinical Record'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
