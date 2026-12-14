import { Edit3, Eye, Plus, Search, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import type {
  Appointment,
  AuthUser,
  Doctor,
  Invoice,
  MedicalRecord,
  Patient,
  Prescription,
} from '../../types';
import {
  ApiError,
  apiRequest,
  calculateAge,
  formatCurrency,
  formatDate,
  formatTime12h,
} from '../../lib/api';
import { Modal, SlideDrawer } from '../ui/Modal';
import { AppointmentStatusText, PaymentStatusText } from '../ui/StatusText';

interface PatientsModuleProps {
  user: AuthUser;
  openCreateSignal?: number;
  inspectPatientId?: string | null;
  onClearInspect?: () => void;
  onDataChanged?: () => void;
}

interface PatientDetailPayload {
  patient: Patient;
  appointments: Appointment[];
  medicalRecords: MedicalRecord[];
  prescriptions: Prescription[];
  invoices: Invoice[];
}

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  gender: 'Female' as Patient['gender'],
  bloodGroup: 'O+' as Patient['bloodGroup'],
  email: '',
  phone: '',
  address: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  insuranceProvider: '',
  insurancePolicyNumber: '',
  allergiesText: '',
  chronicConditionsText: '',
  primaryDoctorId: '',
  status: 'active' as Patient['status'],
};

export function PatientsModule({
  user,
  openCreateSignal,
  inspectPatientId,
  onClearInspect,
  onDataChanged,
}: PatientsModuleProps) {
  const canCreateOrEdit = user.role === 'admin' || user.role === 'receptionist';
  const canDelete = user.role === 'admin';

  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailData, setDetailData] = useState<PatientDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const [patRes, docRes] = await Promise.all([
        apiRequest<{ patients: Patient[] }>(`/patients?${params.toString()}`),
        apiRequest<{ doctors: Doctor[] }>('/doctors'),
      ]);
      setPatients(patRes.patients);
      setDoctors(docRes.doctors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load patients.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPatients();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadPatients]);

  useEffect(() => {
    if (openCreateSignal && canCreateOrEdit) {
      openCreateModal();
    }
  }, [openCreateSignal, canCreateOrEdit]);

  const inspectPatient = useCallback(async (patientId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<PatientDetailPayload>(`/patients/${patientId}`);
      setDetailData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open patient chart.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (inspectPatientId) {
      void inspectPatient(inspectPatientId);
      onClearInspect?.();
    }
  }, [inspectPatientId, inspectPatient, onClearInspect]);

  function openCreateModal() {
    setEditingPatient(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(p: Patient) {
    setEditingPatient(p);
    setForm({
      firstName: p.firstName,
      lastName: p.lastName,
      dateOfBirth: p.dateOfBirth,
      gender: p.gender,
      bloodGroup: p.bloodGroup,
      email: p.email,
      phone: p.phone,
      address: p.address,
      emergencyContactName: p.emergencyContactName,
      emergencyContactPhone: p.emergencyContactPhone,
      insuranceProvider: p.insuranceProvider,
      insurancePolicyNumber: p.insurancePolicyNumber,
      allergiesText: p.allergies.join(', '),
      chronicConditionsText: p.chronicConditions.join(', '),
      primaryDoctorId: p.primaryDoctorId || '',
      status: p.status,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSavePatient(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    const payload = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      dateOfBirth: form.dateOfBirth,
      gender: form.gender,
      bloodGroup: form.bloodGroup,
      email: form.email.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      emergencyContactName: form.emergencyContactName.trim(),
      emergencyContactPhone: form.emergencyContactPhone.trim(),
      insuranceProvider: form.insuranceProvider.trim() || 'Self-Pay',
      insurancePolicyNumber: form.insurancePolicyNumber.trim(),
      allergies: form.allergiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      chronicConditions: form.chronicConditionsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      primaryDoctorId: form.primaryDoctorId || undefined,
      status: form.status,
    };

    try {
      if (editingPatient) {
        await apiRequest(`/patients/${editingPatient.id}`, { method: 'PUT', body: payload });
      } else {
        await apiRequest('/patients', { method: 'POST', body: payload });
      }
      setFormOpen(false);
      await loadPatients();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save patient record.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePatient(p: Patient) {
    try {
      await apiRequest(`/patients/${p.id}`, { method: 'DELETE' });
      await loadPatients();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete patient.');
    }
  }

  const doctorMap = new Map(doctors.map((d) => [d.id, d.name]));

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, UHID, mobile, email, or CMCHIS/insurer..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['all', 'active', 'inactive'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {canCreateOrEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Register Patient</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Patients Data List (Mobile Cards + Desktop Table) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100 p-5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-12 animate-pulse py-3">
                <div className="h-4 w-2/3 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : patients.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">No matching patients found</p>
            <p className="mt-1 text-xs text-slate-500">
              {user.role === 'doctor'
                ? 'Patients assigned to your panel or scheduled with you will appear here.'
                : 'Adjust your search query or register a new patient record.'}
            </p>
            {canCreateOrEdit && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 min-h-[42px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Register First Patient
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Patient Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {patients.map((p) => (
                <div key={p.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void inspectPatient(p.id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="font-mono text-xs font-medium text-indigo-700">{p.mrn}</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {p.firstName} {p.lastName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className="font-mono tabular-nums">{calculateAge(p.dateOfBirth)}y</span> · {p.gender} ·{' '}
                        <span className="font-mono">{p.bloodGroup}</span>
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void inspectPatient(p.id)}
                        aria-label={`View ${p.firstName} ${p.lastName}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      {canCreateOrEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit ${p.firstName} ${p.lastName}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePatient(p)}
                          aria-label={`Delete ${p.firstName} ${p.lastName}`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="font-mono">{p.phone}</span>
                    <span>·</span>
                    <span>{p.insuranceProvider || 'Self-Pay'}</span>
                  </div>
                  {p.allergies.length > 0 && (
                    <p className="text-xs text-rose-700">Allergy: {p.allergies.join(', ')}</p>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">UHID</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Age / Sex / Blood</th>
                    <th className="px-4 py-3">Consulting Doctor</th>
                    <th className="px-4 py-3">Scheme / Insurance</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {patients.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3.5 font-mono text-xs font-medium text-indigo-700 whitespace-nowrap">
                        {p.mrn}
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => void inspectPatient(p.id)}
                          className="text-left font-medium text-slate-900 hover:text-indigo-700"
                        >
                          {p.firstName} {p.lastName}
                        </button>
                        {p.allergies.length > 0 && (
                          <p className="mt-0.5 text-xs text-rose-700">
                            Allergy: {p.allergies.join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        <span className="font-mono tabular-nums">{calculateAge(p.dateOfBirth)}y</span> · {p.gender} ·{' '}
                        <span className="font-mono">{p.bloodGroup}</span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        {p.primaryDoctorId ? doctorMap.get(p.primaryDoctorId) || 'Assigned' : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <p className="text-slate-800">{p.insuranceProvider || 'Self-Pay'}</p>
                        {p.insurancePolicyNumber && (
                          <p className="font-mono text-[11px] text-slate-500">{p.insurancePolicyNumber}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <p className="font-mono">{p.phone}</p>
                        <p className="truncate max-w-[180px] text-slate-500">{p.email}</p>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void inspectPatient(p.id)}
                            aria-label={`View ${p.firstName} ${p.lastName}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canCreateOrEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              aria-label={`Edit ${p.firstName} ${p.lastName}`}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePatient(p)}
                              aria-label={`Delete ${p.firstName} ${p.lastName}`}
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

      {/* Patient Registration / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPatient ? `Edit Patient · ${editingPatient.mrn}` : 'Register New Patient'}
        subtitle="Enter patient demographics, emergency contact, and insurance details."
        maxWidthClass="max-w-3xl"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleSavePatient} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">First Name</label>
              <input
                required
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Last Name</label>
              <input
                required
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Date of Birth</label>
              <input
                type="date"
                required
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value as Patient['gender'] })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                >
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Blood Group</label>
                <select
                  value={form.bloodGroup}
                  onChange={(e) => setForm({ ...form, bloodGroup: e.target.value as Patient['bloodGroup'] })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                >
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mobile Number</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98401 23456"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Residential Address (Street, Area, District, PIN)</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="No. 14, Anna Nagar, Chennai, TN 600040"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Consulting Doctor</label>
              <select
                value={form.primaryDoctorId}
                onChange={(e) => setForm({ ...form, primaryDoctorId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Unassigned</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.specialization})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Patient['status'] })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Health Scheme / Insurance</label>
              <input
                value={form.insuranceProvider}
                onChange={(e) => setForm({ ...form, insuranceProvider: e.target.value })}
                placeholder="CMCHIS (Tamil Nadu), Star Health, or Self-Pay"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Policy / CMCHIS Card No.</label>
              <input
                value={form.insurancePolicyNumber}
                onChange={(e) => setForm({ ...form, insurancePolicyNumber: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Emergency Contact Name</label>
              <input
                value={form.emergencyContactName}
                onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Emergency Contact Phone</label>
              <input
                value={form.emergencyContactPhone}
                onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Allergies (comma separated)</label>
              <input
                value={form.allergiesText}
                onChange={(e) => setForm({ ...form, allergiesText: e.target.value })}
                placeholder="Penicillin, Peanuts"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Chronic Conditions (comma separated)</label>
              <input
                value={form.chronicConditionsText}
                onChange={(e) => setForm({ ...form, chronicConditionsText: e.target.value })}
                placeholder="Hypertension, Asthma"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingPatient ? 'Save Changes' : 'Register Patient'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Patient Profile & Clinical History Drawer */}
      <SlideDrawer
        open={Boolean(detailData) || detailLoading}
        onClose={() => setDetailData(null)}
        title={
          detailData
            ? `${detailData.patient.firstName} ${detailData.patient.lastName}`
            : 'Loading Patient Record'
        }
        subtitle={
          detailData
            ? `${detailData.patient.mrn} · ${calculateAge(detailData.patient.dateOfBirth)} yrs · ${detailData.patient.gender} · Blood Group ${detailData.patient.bloodGroup}`
            : undefined
        }
      >
        {detailLoading || !detailData ? (
          <div className="space-y-4">
            <div className="h-20 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Demographics Summary */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-b border-slate-200 pb-5 text-xs">
              <div>
                <p className="text-slate-500">Contact</p>
                <p className="mt-1 font-mono text-slate-900">{detailData.patient.phone}</p>
                <p className="text-slate-600">{detailData.patient.email}</p>
                <p className="mt-1 text-slate-500">{detailData.patient.address || 'No address on file'}</p>
              </div>
              <div>
                <p className="text-slate-500">Insurance & Emergency</p>
                <p className="mt-1 font-medium text-slate-900">
                  {detailData.patient.insuranceProvider}
                  {detailData.patient.insurancePolicyNumber
                    ? ` · ${detailData.patient.insurancePolicyNumber}`
                    : ''}
                </p>
                <p className="mt-1 text-slate-600">
                  Emergency: {detailData.patient.emergencyContactName || '—'}{' '}
                  <span className="font-mono">{detailData.patient.emergencyContactPhone}</span>
                </p>
              </div>
              <div>
                <p className="text-slate-500">Known Allergies</p>
                <p className={`mt-1 font-medium ${detailData.patient.allergies.length > 0 ? 'text-rose-700' : 'text-slate-700'}`}>
                  {detailData.patient.allergies.length > 0
                    ? detailData.patient.allergies.join(', ')
                    : 'No known drug or food allergies'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Chronic Conditions</p>
                <p className="mt-1 text-slate-800">
                  {detailData.patient.chronicConditions.length > 0
                    ? detailData.patient.chronicConditions.join(', ')
                    : 'None documented'}
                </p>
              </div>
            </section>

            {/* Appointments */}
            <section>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Appointments ({detailData.appointments.length})
              </h3>
              {detailData.appointments.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No appointment history yet.</p>
              ) : (
                <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detailData.appointments.map((apt) => (
                    <div key={apt.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div>
                        <p className="font-medium text-slate-900">
                          {apt.type} · {apt.doctorName}
                        </p>
                        <p className="mt-0.5 text-slate-500">{apt.reason}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-slate-700 tabular-nums">
                          {formatDate(apt.date)} · {formatTime12h(apt.timeSlot)}
                        </p>
                        <AppointmentStatusText status={apt.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Clinical History (Doctor + Admin Only) */}
            {(user.role === 'doctor' || user.role === 'admin') && (
              <>
                <section>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Authorized Medical History ({detailData.medicalRecords.length})
                  </h3>
                  {detailData.medicalRecords.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">No consultation records documented yet.</p>
                  ) : (
                    <div className="mt-2 space-y-3">
                      {detailData.medicalRecords.map((rec) => (
                        <div key={rec.id} className="rounded-lg border border-slate-200 p-4 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              <span className="font-mono text-indigo-700">{rec.diagnosisCode}</span> · {rec.diagnosis}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {formatDate(rec.visitDate)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-500">Attending: {rec.doctorName}</p>
                          <p className="mt-2 text-slate-700 leading-relaxed">{rec.consultationNotes}</p>
                          <p className="mt-2 text-slate-700">
                            <span className="font-medium text-slate-900">Plan:</span> {rec.treatmentPlan}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Prescriptions ({detailData.prescriptions.length})
                  </h3>
                  {detailData.prescriptions.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">No prescriptions issued.</p>
                  ) : (
                    <div className="mt-2 space-y-2.5">
                      {detailData.prescriptions.map((rx) => (
                        <div key={rx.id} className="rounded-lg border border-slate-200 p-4 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-indigo-700">{rx.rxNumber}</span>
                            <span className="font-mono text-slate-500">{formatDate(rx.issuedDate)}</span>
                          </div>
                          <ul className="mt-2 space-y-1 text-slate-700">
                            {rx.medications.map((m, i) => (
                              <li key={i}>
                                <span className="font-medium text-slate-900">{m.name}</span> ({m.dosage}) —{' '}
                                {m.frequency} for {m.duration}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* Billing Summary (Admin + Receptionist) */}
            {(user.role === 'admin' || user.role === 'receptionist') && (
              <section>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Billing History ({detailData.invoices.length})
                </h3>
                {detailData.invoices.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No invoices billed to this patient.</p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {detailData.invoices.map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between px-4 py-3 text-xs">
                        <div>
                          <p className="font-mono font-medium text-slate-900">{inv.invoiceNumber}</p>
                          <p className="text-slate-500">{formatDate(inv.issuedDate)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(inv.totalAmount)}
                          </p>
                          <PaymentStatusText status={inv.paymentStatus} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
