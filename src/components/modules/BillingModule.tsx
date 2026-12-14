import { CreditCard, Plus, Printer, Search, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import type {
  Doctor,
  Invoice,
  InvoiceLineItem,
  Patient,
  PaymentMethod,
  PaymentStatus,
} from '../../types';
import { ApiError, apiRequest, formatCurrency, formatDate } from '../../lib/api';
import { Modal } from '../ui/Modal';
import { PaymentStatusText } from '../ui/StatusText';

interface BillingModuleProps {
  openCreateSignal?: number;
  onDataChanged?: () => void;
}

interface BillingSummary {
  totalBilled: number;
  totalCollected: number;
  outstanding: number;
  overdueCount: number;
}

type DraftItem = Omit<InvoiceLineItem, 'total'>;

const EMPTY_ITEM: DraftItem = {
  description: '',
  category: 'Consultation',
  quantity: 1,
  unitPrice: 500,
};

export function BillingModule({ openCreateSignal, onDataChanged }: BillingModuleProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<BillingSummary>({
    totalBilled: 0,
    totalCollected: 0,
    outstanding: 0,
    overdueCount: 0,
  });
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create invoice modal
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    patientId: '',
    doctorId: '',
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    taxRate: 0,
    discount: 0,
    amountPaid: 0,
    paymentMethod: 'UPI' as PaymentMethod,
    notes: '',
    items: [{ ...EMPTY_ITEM }] as DraftItem[],
  });

  // Payment capture modal
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');

  // Printable preview modal
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const [invRes, patRes, docRes] = await Promise.all([
        apiRequest<{ invoices: Invoice[]; summary: BillingSummary }>(`/invoices?${params.toString()}`),
        apiRequest<{ patients: Patient[] }>('/patients'),
        apiRequest<{ doctors: Doctor[] }>('/doctors'),
      ]);
      setInvoices(invRes.invoices);
      setSummary(invRes.summary);
      setPatients(patRes.patients);
      setDoctors(docRes.doctors);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => void loadData(), 120);
    return () => clearTimeout(t);
  }, [loadData]);

  function openCreateInvoice() {
    setForm({
      patientId: patients[0]?.id || '',
      doctorId: doctors[0]?.id || '',
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
      taxRate: 0,
      discount: 0,
      amountPaid: 0,
      paymentMethod: 'UPI',
      notes: '',
      items: [
        {
          description: 'OPD Clinical Consultation',
          category: 'Consultation',
          quantity: 1,
          unitPrice: doctors[0]?.consultationFee || 500,
        },
      ],
    });
    setFormError(null);
    setCreateOpen(true);
  }

  useEffect(() => {
    if (openCreateSignal) {
      openCreateInvoice();
    }
  }, [openCreateSignal]);

  const draftSubtotal = form.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const draftTax = (draftSubtotal * form.taxRate) / 100;
  const draftTotal = Math.max(0, draftSubtotal + draftTax - form.discount);

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest('/invoices', {
        method: 'POST',
        body: {
          patientId: form.patientId,
          doctorId: form.doctorId || undefined,
          dueDate: form.dueDate,
          items: form.items,
          taxRate: Number(form.taxRate),
          discount: Number(form.discount),
          amountPaid: Number(form.amountPaid),
          paymentMethod: form.paymentMethod,
          notes: form.notes.trim() || undefined,
        },
      });
      setCreateOpen(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to generate invoice.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    setSaving(true);
    try {
      await apiRequest(`/invoices/${payInvoice.id}/payment`, {
        method: 'PATCH',
        body: {
          amountPaid: Number(payAmount),
          paymentMethod: payMethod,
        },
      });
      setPayInvoice(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteInvoice(invoiceId: string) {
    try {
      await apiRequest(`/invoices/${invoiceId}`, { method: 'DELETE' });
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete invoice.');
    }
  }

  return (
    <div className="space-y-5">
      {/* Financial KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Billed</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums truncate">
            {formatCurrency(summary.totalBilled)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Total Collected</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-emerald-700 tabular-nums truncate">
            {formatCurrency(summary.totalCollected)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Outstanding</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-amber-700 tabular-nums truncate">
            {formatCurrency(summary.outstanding)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Overdue Invoices</p>
          <p className="mt-1.5 sm:mt-2 font-mono text-lg sm:text-2xl font-semibold text-rose-700 tabular-nums">
            {summary.overdueCount}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative flex-1 sm:min-w-[220px] sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, patient name, or UHID..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2.5 sm:py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full rounded-lg bg-slate-100 p-1">
            {(['all', 'paid', 'pending', 'partial', 'overdue'] as const).map((tab) => (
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
          onClick={openCreateInvoice}
          className="inline-flex min-h-[42px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Generate Invoice</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Invoices List (Mobile Cards + Desktop Table) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-4 sm:p-6 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : invoices.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            No invoices match the selected filter.
          </div>
        ) : (
          <>
            {/* Mobile Invoice Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {invoices.map((inv) => (
                <div key={inv.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-indigo-700">{inv.invoiceNumber}</p>
                      <p className="mt-0.5 font-medium text-slate-900 truncate">{inv.patientName}</p>
                      <p className="font-mono text-[11px] text-slate-500 truncate">
                        {inv.patientMrn} · {inv.doctorName}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <PaymentStatusText status={inv.paymentStatus} />
                      {inv.paymentMethod && (
                        <p className="mt-0.5 text-[11px] text-slate-400">{inv.paymentMethod}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2.5">
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      <span>{formatDate(inv.issuedDate)}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>Due {formatDate(inv.dueDate)}</span>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <span className="text-sm font-semibold text-slate-900">{formatCurrency(inv.totalAmount)}</span>
                      <span className="ml-1.5 text-[11px] text-emerald-700">
                        (Paid {formatCurrency(inv.amountPaid)})
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {inv.paymentStatus !== 'paid' && inv.paymentStatus !== 'void' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayInvoice(inv);
                          setPayAmount(inv.totalAmount);
                          setPayMethod(inv.paymentMethod || 'UPI');
                        }}
                        className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Record Payment</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewInvoice(inv)}
                      className="flex-1 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Invoice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteInvoice(inv.id)}
                      aria-label={`Delete ${inv.invoiceNumber}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-6 py-3">Invoice #</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Issued / Due</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3.5 font-mono text-xs font-semibold text-indigo-700 whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{inv.patientName}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {inv.patientMrn} · {inv.doctorName}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        <p>{formatDate(inv.issuedDate)}</p>
                        <p className="text-slate-400">Due {formatDate(inv.dueDate)}</p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(inv.totalAmount)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatCurrency(inv.amountPaid)}
                      </td>
                      <td className="px-4 py-3.5">
                        <PaymentStatusText status={inv.paymentStatus} />
                        {inv.paymentMethod && (
                          <p className="text-[11px] text-slate-400">{inv.paymentMethod}</p>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {inv.paymentStatus !== 'paid' && inv.paymentStatus !== 'void' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayAmount(inv.totalAmount);
                                setPayMethod(inv.paymentMethod || 'UPI');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              <span>Record Payment</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Invoice</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteInvoice(inv.id)}
                            aria-label={`Delete ${inv.invoiceNumber}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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

      {/* Generate Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate Patient Invoice"
        subtitle="Itemize consultations, diagnostics, and procedures with automatic totals."
        maxWidthClass="max-w-3xl"
      >
        {formError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            {formError}
          </div>
        )}
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
            <div>
              <label className="block text-xs font-medium text-slate-700">Consulting Doctor</label>
              <select
                value={form.doctorId}
                onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Clinic General</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (₹{d.consultationFee})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Due Date</label>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Line Items */}
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Billing Line Items</p>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, items: [...prev.items, { ...EMPTY_ITEM }] }))}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
              >
                + Add Line Item
              </button>
            </div>

            <div className="mt-2 space-y-2.5">
              {form.items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-medium text-slate-600">Service Description</label>
                    <input
                      required
                      value={item.description}
                      onChange={(e) => {
                        const next = [...form.items];
                        next[idx] = { ...item, description: e.target.value };
                        setForm({ ...form, items: next });
                      }}
                      placeholder="Cardiology Consultation"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600">Category</label>
                    <select
                      value={item.category}
                      onChange={(e) => {
                        const next = [...form.items];
                        next[idx] = { ...item, category: e.target.value as DraftItem['category'] };
                        setForm({ ...form, items: next });
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-indigo-600 focus:outline-none"
                    >
                      <option value="Consultation">Consultation</option>
                      <option value="Diagnostics">Diagnostics</option>
                      <option value="Procedure">Procedure</option>
                      <option value="Medication">Medication</option>
                      <option value="Facility">Facility</option>
                    </select>
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600">Qty</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={item.quantity}
                      onChange={(e) => {
                        const next = [...form.items];
                        next[idx] = { ...item, quantity: Number(e.target.value) };
                        setForm({ ...form, items: next });
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">Unit (₹)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={item.unitPrice}
                      onChange={(e) => {
                        const next = [...form.items];
                        next[idx] = { ...item, unitPrice: Number(e.target.value) };
                        setForm({ ...form, items: next });
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }))
                        }
                        aria-label="Remove line item"
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Totals & Payment */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 border-t border-slate-200 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">GST (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Discount (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.discount}
                onChange={(e) => setForm({ ...form, discount: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Initial Paid (₹)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.amountPaid}
                onChange={(e) => setForm({ ...form, amountPaid: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Payment Mode</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="UPI">UPI (GPay / PhonePe)</option>
                <option value="Cash">Cash</option>
                <option value="Card">Debit / Credit Card</option>
                <option value="Insurance">Insurance / CMCHIS</option>
                <option value="Bank Transfer">NEFT / IMPS</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <span className="font-medium text-slate-700">Calculated Invoice Total</span>
            <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatCurrency(draftTotal)}
            </span>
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
              {saving ? 'Generating...' : 'Create Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={payInvoice ? `Record Payment · ${payInvoice.invoiceNumber}` : 'Record Payment'}
        subtitle={
          payInvoice
            ? `Total due: ${formatCurrency(payInvoice.totalAmount)} · Paid so far: ${formatCurrency(payInvoice.amountPaid)}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {payInvoice && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Total Amount Paid (₹)</label>
              <input
                type="number"
                min={0}
                max={payInvoice.totalAmount}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Payment Mode</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
              >
                <option value="UPI">UPI (GPay / PhonePe)</option>
                <option value="Cash">Cash</option>
                <option value="Card">Debit / Credit Card</option>
                <option value="Insurance">Insurance / CMCHIS</option>
                <option value="Bank Transfer">NEFT / IMPS</option>
              </select>
            </div>
            <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Updating...' : 'Save Payment'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Invoice Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={previewInvoice ? `Invoice ${previewInvoice.invoiceNumber}` : 'Invoice'}
        maxWidthClass="max-w-2xl"
      >
        {previewInvoice && (
          <div className="space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">ClinicCore Polyclinic & Medical Centre</h3>
                <p className="text-xs text-slate-500">No. 42, Anna Salai, Teynampet, Chennai, Tamil Nadu 600018 · Billing Receipt</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-mono font-semibold text-indigo-700">{previewInvoice.invoiceNumber}</p>
                <p className="font-mono text-slate-500">Issued {formatDate(previewInvoice.issuedDate)}</p>
                <p className="font-mono text-slate-500">Due {formatDate(previewInvoice.dueDate)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Billed To</p>
                <p className="mt-0.5 font-semibold text-slate-900">{previewInvoice.patientName}</p>
                <p className="font-mono text-slate-500">{previewInvoice.patientMrn}</p>
              </div>
              <div className="text-right">
                <p className="text-slate-500">Payment Status</p>
                <div className="mt-0.5">
                  <PaymentStatusText status={previewInvoice.paymentStatus} />
                </div>
                {previewInvoice.paymentMethod && (
                  <p className="text-slate-500">Method: {previewInvoice.paymentMethod}</p>
                )}
              </div>
            </div>

            <table className="w-full text-left text-xs border-t border-b border-slate-200">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5">Description</th>
                  <th className="py-2.5 text-right">Qty</th>
                  <th className="py-2.5 text-right">Unit Price</th>
                  <th className="py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewInvoice.items.map((item, i) => (
                  <tr key={i}>
                    <td className="py-2.5">
                      <p className="font-medium text-slate-900">{item.description}</p>
                      <p className="text-slate-500">{item.category}</p>
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      {formatCurrency(item.unitPrice)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatCurrency(item.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="ml-auto max-w-xs space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(previewInvoice.subtotal)}</span>
              </div>
              {previewInvoice.taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>GST ({previewInvoice.taxRate}%)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(previewInvoice.taxAmount)}</span>
                </div>
              )}
              {previewInvoice.discount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatCurrency(previewInvoice.discount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold text-slate-900">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatCurrency(previewInvoice.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Amount Paid</span>
                <span className="font-mono tabular-nums">{formatCurrency(previewInvoice.amountPaid)}</span>
              </div>
              <div className="flex justify-between font-medium text-slate-900">
                <span>Balance Due</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(Math.max(0, previewInvoice.totalAmount - previewInvoice.amountPaid))}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4 no-print">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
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
                <span>Print Statement</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
