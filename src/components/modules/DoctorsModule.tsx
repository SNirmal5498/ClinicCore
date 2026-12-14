import { Edit3, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import type { AuthUser, DayAvailability, Doctor, UserRole } from '../../types';
import { ApiError, apiRequest, formatCurrency, getRoleLabel } from '../../lib/api';
import { Modal } from '../ui/Modal';
import { PersonAvatar } from '../ui/StatusText';

interface DoctorsModuleProps {
  currentUser: AuthUser;
  openCreateSignal?: number;
  onDataChanged?: () => void;
}

const DEFAULT_AVAILABILITY: DayAvailability[] = [
  { day: 'Mon', startTime: '09:00', endTime: '17:00', enabled: true },
  { day: 'Tue', startTime: '09:00', endTime: '17:00', enabled: true },
  { day: 'Wed', startTime: '09:00', endTime: '17:00', enabled: true },
  { day: 'Thu', startTime: '09:00', endTime: '17:00', enabled: true },
  { day: 'Fri', startTime: '09:00', endTime: '16:00', enabled: true },
  { day: 'Sat', startTime: '09:00', endTime: '13:00', enabled: false },
];

export function DoctorsModule({ currentUser, openCreateSignal, onDataChanged }: DoctorsModuleProps) {
  const [activeTab, setActiveTab] = useState<'doctors' | 'staff'>('doctors');
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [staff, setStaff] = useState<AuthUser[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Doctor Modal state
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [docForm, setDocForm] = useState({
    name: '',
    email: '',
    phone: '',
    specialization: '',
    department: '',
    licenseNumber: '',
    consultationFee: 500,
    roomNumber: '',
    bio: '',
    status: 'active' as Doctor['status'],
    password: '',
    availability: DEFAULT_AVAILABILITY,
  });

  // Staff Modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'receptionist' as UserRole,
    department: 'OPD Front Desk & Billing',
    phone: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docRes, staffRes] = await Promise.all([
        apiRequest<{ doctors: Doctor[] }>(`/doctors?search=${encodeURIComponent(search.trim())}`),
        apiRequest<{ users: AuthUser[] }>('/users'),
      ]);
      setDoctors(docRes.doctors);
      setStaff(staffRes.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load staff directory.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => void loadDirectory(), 120);
    return () => clearTimeout(t);
  }, [loadDirectory]);

  useEffect(() => {
    if (openCreateSignal) {
      openAddDoctor();
    }
  }, [openCreateSignal]);

  function openAddDoctor() {
    setEditingDoctor(null);
    setDocForm({
      name: '',
      email: '',
      phone: '',
      specialization: '',
      department: '',
      licenseNumber: '',
      consultationFee: 500,
      roomNumber: '',
      bio: '',
      status: 'active',
      password: '',
      availability: DEFAULT_AVAILABILITY.map((a) => ({ ...a })),
    });
    setFormError(null);
    setDocModalOpen(true);
  }

  function openEditDoctor(doc: Doctor) {
    setEditingDoctor(doc);
    setDocForm({
      name: doc.name,
      email: doc.email,
      phone: doc.phone,
      specialization: doc.specialization,
      department: doc.department,
      licenseNumber: doc.licenseNumber,
      consultationFee: doc.consultationFee,
      roomNumber: doc.roomNumber,
      bio: doc.bio,
      status: doc.status,
      password: '',
      availability: doc.availability.length
        ? doc.availability.map((a) => ({ ...a }))
        : DEFAULT_AVAILABILITY.map((a) => ({ ...a })),
    });
    setFormError(null);
    setDocModalOpen(true);
  }

  async function handleSaveDoctor(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        ...docForm,
        consultationFee: Number(docForm.consultationFee),
        password: docForm.password.trim() || undefined,
      };
      if (editingDoctor) {
        await apiRequest(`/doctors/${editingDoctor.id}`, { method: 'PUT', body: payload });
      } else {
        await apiRequest('/doctors', { method: 'POST', body: payload });
      }
      setDocModalOpen(false);
      await loadDirectory();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save physician.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDoctor(doc: Doctor) {
    try {
      await apiRequest(`/doctors/${doc.id}`, { method: 'DELETE' });
      await loadDirectory();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove physician.');
    }
  }

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest('/users', { method: 'POST', body: staffForm });
      setStaffModalOpen(false);
      setStaffForm({
        name: '',
        email: '',
        password: '',
        role: 'receptionist',
        department: 'OPD Front Desk & Billing',
        phone: '',
      });
      await loadDirectory();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to create staff account.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStaffActive(member: AuthUser) {
    try {
      await apiRequest(`/users/${member.id}`, {
        method: 'PATCH',
        body: { active: !member.active },
      });
      await loadDirectory();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update staff status.');
    }
  }

  async function changeStaffRole(member: AuthUser, nextRole: UserRole) {
    if (member.role === nextRole) return;
    try {
      await apiRequest(`/users/${member.id}`, {
        method: 'PATCH',
        body: { role: nextRole },
      });
      await loadDirectory();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update staff role.');
    }
  }

  async function handleDeleteStaff(member: AuthUser) {
    try {
      await apiRequest(`/users/${member.id}`, { method: 'DELETE' });
      await loadDirectory();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete staff account.');
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar & Segmented Switch */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('doctors')}
              className={`flex-1 sm:flex-none rounded-md px-3.5 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'doctors'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Physicians ({doctors.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('staff')}
              className={`flex-1 sm:flex-none rounded-md px-3.5 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'staff'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Staff Accounts ({staff.length})
            </button>
          </div>

          {activeTab === 'doctors' && (
            <div className="relative sm:min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search doctors or specialty..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2.5 sm:py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {activeTab === 'doctors' ? (
            <button
              type="button"
              onClick={openAddDoctor}
              className="w-full sm:w-auto inline-flex min-h-[42px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Add Physician</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setStaffModalOpen(true);
              }}
              className="w-full sm:w-auto inline-flex min-h-[42px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Staff Account</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {activeTab === 'doctors' ? (
        loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white p-5 sm:p-6" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {doctors.map((doc) => {
              const activeDays = doc.availability.filter((a) => a.enabled);
              return (
                <article key={doc.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                      <PersonAvatar name={doc.name} avatarUrl={doc.avatarUrl} size="lg" />
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                          {doc.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {doc.specialization} · {doc.department}
                        </p>
                        <p className="mt-1 font-mono text-xs text-slate-500">
                          {doc.roomNumber} · {doc.licenseNumber} ·{' '}
                          <span
                            className={
                              doc.status === 'active'
                                ? 'text-emerald-700 font-medium'
                                : doc.status === 'on_leave'
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-400'
                            }
                          >
                            {doc.status === 'active'
                              ? 'Active'
                              : doc.status === 'on_leave'
                              ? 'On Leave'
                              : 'Inactive'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditDoctor(doc)}
                        aria-label={`Edit ${doc.name}`}
                        className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Edit3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDoctor(doc)}
                        aria-label={`Remove ${doc.name}`}
                        className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </button>
                    </div>
                  </div>

                  {doc.bio && <p className="mt-3 text-xs leading-relaxed text-slate-600">{doc.bio}</p>}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-t border-slate-100 pt-3.5 text-xs">
                    <div className="text-slate-600">
                      <span className="font-medium text-slate-800">Availability:</span>{' '}
                      {activeDays.length > 0
                        ? `${activeDays.map((d) => d.day).join(', ')} (${activeDays[0].startTime}–${activeDays[0].endTime})`
                        : 'No active shifts'}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(doc.consultationFee)} / visit
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* Mobile Staff Account Cards */}
          <div className="divide-y divide-slate-100 md:hidden">
            {staff.map((member) => (
              <div key={member.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <PersonAvatar name={member.name} avatarUrl={member.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{member.name}</p>
                      <p className="font-mono text-xs text-slate-500 truncate">{member.email}</p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      member.active ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {member.active ? 'Active' : 'Suspended'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                  <div>
                    <span className="font-medium text-indigo-700">{getRoleLabel(member.role)}</span>
                    {member.department && <span> · {member.department}</span>}
                  </div>
                  {member.phone && <span className="font-mono text-[11px]">{member.phone}</span>}
                </div>

                <div>
                  {member.id === currentUser.id ? (
                    <span className="text-xs text-slate-400">Current session</span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Change role for ${member.name}`}
                        value={member.role}
                        onChange={(e) => void changeStaffRole(member, e.target.value as UserRole)}
                        className="min-h-[40px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
                      >
                        <option value="admin">Administrator</option>
                        <option value="doctor">Physician</option>
                        <option value="receptionist">Receptionist</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void toggleStaffActive(member)}
                        className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {member.active ? 'Suspend' : 'Reactivate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStaff(member)}
                        aria-label={`Delete ${member.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Staff Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Staff Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Account Status</th>
                  <th className="px-6 py-3 text-right">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <PersonAvatar name={member.name} avatarUrl={member.avatarUrl} size="sm" />
                        <div>
                          <p className="font-medium text-slate-900">{member.name}</p>
                          <p className="font-mono text-xs text-slate-500">{member.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-indigo-700">
                      {member.id === currentUser.id ? (
                        <span>{getRoleLabel(member.role)}</span>
                      ) : (
                        <select
                          aria-label={`Change role for ${member.name}`}
                          value={member.role}
                          onChange={(e) => void changeStaffRole(member, e.target.value as UserRole)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-indigo-700 focus:border-indigo-600 focus:outline-none"
                        >
                          <option value="admin">Administrator</option>
                          <option value="doctor">Physician</option>
                          <option value="receptionist">Receptionist</option>
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">{member.department || '—'}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600">{member.phone || '—'}</td>
                    <td className="px-4 py-3.5 text-xs font-medium">
                      <span className={member.active ? 'text-emerald-700' : 'text-slate-400'}>
                        {member.active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right whitespace-nowrap">
                      {member.id === currentUser.id ? (
                        <span className="text-xs text-slate-400">Current session</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void toggleStaffActive(member)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            {member.active ? 'Suspend' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStaff(member)}
                            aria-label={`Delete ${member.name}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Doctor Modal */}
      <Modal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title={editingDoctor ? `Edit Physician · ${editingDoctor.name}` : 'Add Physician'}
        subtitle="Configure clinical specialization, room assignment, fee, and weekly availability."
        maxWidthClass="max-w-3xl"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleSaveDoctor} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Full Name</label>
              <input
                required
                value={docForm.name}
                onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
                placeholder="Dr. Senthil Kumar"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Work Email</label>
              <input
                type="email"
                required
                value={docForm.email}
                onChange={(e) => setDocForm({ ...docForm, email: e.target.value })}
                placeholder="dr.senthil@cliniccore.in"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Specialization</label>
              <input
                required
                value={docForm.specialization}
                onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })}
                placeholder="Diabetology / Dermatology"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Department</label>
              <input
                required
                value={docForm.department}
                onChange={(e) => setDocForm({ ...docForm, department: e.target.value })}
                placeholder="General Medicine & Diabetology"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">TNMC Registration #</label>
              <input
                required
                value={docForm.licenseNumber}
                onChange={(e) => setDocForm({ ...docForm, licenseNumber: e.target.value })}
                placeholder="TNMC-95120"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mobile Number</label>
              <input
                required
                value={docForm.phone}
                onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })}
                placeholder="+91 98401 23456"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">OPD Room / Cabin</label>
              <input
                required
                value={docForm.roomNumber}
                onChange={(e) => setDocForm({ ...docForm, roomNumber: e.target.value })}
                placeholder="OPD Room 210"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">OPD Fee (₹)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={docForm.consultationFee}
                  onChange={(e) => setDocForm({ ...docForm, consultationFee: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Status</label>
                <select
                  value={docForm.status}
                  onChange={(e) => setDocForm({ ...docForm, status: e.target.value as Doctor['status'] })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                >
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          {!editingDoctor && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Optional Portal Password (min 8 chars to create Doctor login account)
              </label>
              <input
                type="password"
                minLength={8}
                value={docForm.password}
                onChange={(e) => setDocForm({ ...docForm, password: e.target.value })}
                placeholder="Leave blank to add directory profile only"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">Clinical Bio</label>
            <textarea
              rows={2}
              value={docForm.bio}
              onChange={(e) => setDocForm({ ...docForm, bio: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          {/* Weekly Availability Editor */}
          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Weekly Availability</p>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {docForm.availability.map((slot, idx) => (
                <div key={slot.day} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 text-xs">
                  <label className="flex items-center gap-2 font-medium text-slate-800 w-20">
                    <input
                      type="checkbox"
                      checked={slot.enabled}
                      onChange={(e) => {
                        const next = [...docForm.availability];
                        next[idx] = { ...slot, enabled: e.target.checked };
                        setDocForm({ ...docForm, availability: next });
                      }}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                    />
                    <span>{slot.day}</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      disabled={!slot.enabled}
                      value={slot.startTime}
                      onChange={(e) => {
                        const next = [...docForm.availability];
                        next[idx] = { ...slot, startTime: e.target.value };
                        setDocForm({ ...docForm, availability: next });
                      }}
                      className="rounded border border-slate-200 px-2 py-1 font-mono text-xs disabled:opacity-40"
                    />
                    <span className="text-slate-400">to</span>
                    <input
                      type="time"
                      disabled={!slot.enabled}
                      value={slot.endTime}
                      onChange={(e) => {
                        const next = [...docForm.availability];
                        next[idx] = { ...slot, endTime: e.target.value };
                        setDocForm({ ...docForm, availability: next });
                      }}
                      className="rounded border border-slate-200 px-2 py-1 font-mono text-xs disabled:opacity-40"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setDocModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingDoctor ? 'Update Physician' : 'Add Physician'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Staff User Modal */}
      <Modal
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title="Provision Staff Account"
        subtitle="Create an authenticated staff login with role-scoped permissions."
        maxWidthClass="max-w-lg"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Full Name</label>
            <input
              required
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Email</label>
            <input
              type="email"
              required
              value={staffForm.email}
              onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Role</label>
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as UserRole })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="receptionist">Receptionist</option>
                <option value="admin">Administrator</option>
                <option value="doctor">Physician</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Department</label>
              <input
                value={staffForm.department}
                onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Initial Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={staffForm.password}
              onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
