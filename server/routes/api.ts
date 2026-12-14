import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import express, { type Response } from 'express';
import { z } from 'zod';
import type {
  AdminDashboardStats,
  Appointment,
  AppointmentStatus,
  AuthStatusResponse,
  Doctor,
  DoctorDashboardStats,
  Invoice,
  MedicalRecord,
  Patient,
  PaymentStatus,
  Prescription,
  ReceptionistDashboardStats,
} from '../../src/types.ts';
import { db } from '../db/store.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requireRole,
  signAuthToken,
} from '../middleware/auth.ts';

export const apiRouter = express.Router();

// ---------- Helpers ----------

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function sendValidationError(res: Response, err: z.ZodError): void {
  const first = err.issues[0];
  res.status(400).json({
    error: first ? `${first.path.join('.') || 'Input'}: ${first.message}` : 'Invalid request payload.',
    details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  });
}

function safeComparePassword(plain: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(plain).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function getAuthorizedPatientIdsForDoctor(doctorId: string): Promise<Set<string>> {
  const [patients, appointments] = await Promise.all([db.listPatients(), db.listAppointments()]);
  const ids = new Set<string>();
  for (const p of patients) {
    if (p.primaryDoctorId === doctorId) ids.add(p.id);
  }
  for (const a of appointments) {
    if (a.doctorId === doctorId) ids.add(a.patientId);
  }
  return ids;
}

function enrichAppointments(
  appointments: Appointment[],
  patients: Patient[],
  doctors: Doctor[]
): Appointment[] {
  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const doctorMap = new Map(doctors.map((d) => [d.id, d]));
  return appointments.map((a) => {
    const p = patientMap.get(a.patientId);
    const d = doctorMap.get(a.doctorId);
    return {
      ...a,
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Unknown Patient',
      patientMrn: p?.mrn ?? '—',
      doctorName: d?.name ?? 'Unassigned',
      doctorSpecialization: d?.specialization ?? '',
      roomNumber: a.roomNumber || d?.roomNumber || '',
    };
  });
}

function enrichMedicalRecords(
  records: MedicalRecord[],
  patients: Patient[],
  doctors: Doctor[]
): MedicalRecord[] {
  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const doctorMap = new Map(doctors.map((d) => [d.id, d]));
  return records.map((r) => {
    const p = patientMap.get(r.patientId);
    const d = doctorMap.get(r.doctorId);
    return {
      ...r,
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Unknown Patient',
      patientMrn: p?.mrn ?? '—',
      doctorName: d?.name ?? 'Unknown Physician',
      doctorSpecialization: d?.specialization ?? '',
    };
  });
}

function enrichPrescriptions(
  prescriptions: Prescription[],
  patients: Patient[],
  doctors: Doctor[]
): Prescription[] {
  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const doctorMap = new Map(doctors.map((d) => [d.id, d]));
  return prescriptions.map((rx) => {
    const p = patientMap.get(rx.patientId);
    const d = doctorMap.get(rx.doctorId);
    return {
      ...rx,
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Unknown Patient',
      patientMrn: p?.mrn ?? '—',
      doctorName: d?.name ?? 'Unknown Physician',
      doctorLicense: d?.licenseNumber ?? '',
    };
  });
}

function enrichInvoices(
  invoices: Invoice[],
  patients: Patient[],
  doctors: Doctor[]
): Invoice[] {
  const patientMap = new Map(patients.map((p) => [p.id, p]));
  const doctorMap = new Map(doctors.map((d) => [d.id, d]));
  return invoices.map((inv) => {
    const p = patientMap.get(inv.patientId);
    const d = inv.doctorId ? doctorMap.get(inv.doctorId) : undefined;
    return {
      ...inv,
      patientName: p ? `${p.firstName} ${p.lastName}` : 'Unknown Patient',
      patientMrn: p?.mrn ?? '—',
      doctorName: d?.name ?? 'Clinic Billing',
    };
  });
}

// ---------- Validation Schemas ----------

const BootstrapSchema = z.object({
  adminName: z.string().trim().min(2, 'Administrator name must be at least 2 characters').max(80),
  adminEmail: z.string().trim().email('Valid email address is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

const LoginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required').max(100),
});

const SignupSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(['admin', 'doctor', 'receptionist']).optional().default('receptionist'),
  adminAccessCode: z.string().max(120).optional(),
  specialization: z.string().trim().max(80).optional(),
  department: z.string().trim().max(80).optional(),
  licenseNumber: z.string().trim().max(40).optional(),
  consultationFee: z.coerce.number().min(0).max(50000).optional(),
});

const AvailabilitySchema = z.object({
  day: z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  enabled: z.boolean(),
});

const DoctorCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().min(5).max(30),
  specialization: z.string().trim().min(2).max(80),
  department: z.string().trim().min(2).max(80),
  licenseNumber: z.string().trim().min(3).max(40),
  consultationFee: z.coerce.number().min(0).max(10000),
  roomNumber: z.string().trim().min(1).max(30),
  bio: z.string().trim().max(500).optional().default(''),
  status: z.enum(['active', 'on_leave', 'inactive']).optional().default('active'),
  availability: z.array(AvailabilitySchema).optional(),
  password: z.string().min(8).max(100).optional(),
});

const StaffCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  role: z.enum(['admin', 'doctor', 'receptionist']),
  department: z.string().trim().max(80).optional().default('Operations'),
  phone: z.string().trim().max(30).optional().default(''),
  doctorId: z.string().trim().optional(),
});

const PatientSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  gender: z.enum(['Female', 'Male', 'Non-binary', 'Other']),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).default('Unknown'),
  email: z.string().trim().email('Valid email address is required'),
  phone: z.string().trim().min(5, 'Phone number is required').max(30),
  address: z.string().trim().max(200).optional().default(''),
  emergencyContactName: z.string().trim().max(100).optional().default(''),
  emergencyContactPhone: z.string().trim().max(30).optional().default(''),
  insuranceProvider: z.string().trim().max(100).optional().default('Self-Pay'),
  insurancePolicyNumber: z.string().trim().max(60).optional().default(''),
  allergies: z.array(z.string().trim().max(80)).optional().default([]),
  chronicConditions: z.array(z.string().trim().max(100)).optional().default([]),
  primaryDoctorId: z.string().trim().optional(),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

const AppointmentCreateSchema = z.object({
  patientId: z.string().trim().min(1),
  doctorId: z.string().trim().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.coerce.number().int().min(15).max(180).default(30),
  type: z.enum([
    'OPD Consultation',
    'Follow-up Review',
    'Master Health Checkup',
    'Lab / Scan Review',
    'Urgent OPD',
    'Vaccination',
  ]),
  reason: z.string().trim().min(3, 'Visit reason is required').max(300),
  notes: z.string().trim().max(500).optional(),
  status: z
    .enum(['scheduled', 'confirmed', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'no_show'])
    .optional(),
});

const AppointmentStatusSchema = z.object({
  status: z.enum([
    'scheduled',
    'confirmed',
    'checked_in',
    'in_consultation',
    'completed',
    'cancelled',
    'no_show',
  ]),
  notes: z.string().trim().max(500).optional(),
});

const MedicalRecordSchema = z.object({
  patientId: z.string().trim().min(1),
  doctorId: z.string().trim().optional(),
  appointmentId: z.string().trim().optional(),
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  chiefComplaint: z.string().trim().min(3).max(400),
  diagnosisCode: z.string().trim().min(1).max(20),
  diagnosis: z.string().trim().min(2).max(250),
  consultationNotes: z.string().trim().min(5).max(3000),
  treatmentPlan: z.string().trim().min(3).max(2000),
  vitals: z
    .object({
      bloodPressure: z.string().trim().max(20).optional(),
      heartRate: z.coerce.number().min(20).max(250).optional(),
      temperatureC: z.coerce.number().min(30).max(45).optional(),
      respiratoryRate: z.coerce.number().min(5).max(60).optional(),
      oxygenSaturation: z.coerce.number().min(50).max(100).optional(),
      weightKg: z.coerce.number().min(1).max(350).optional(),
    })
    .optional()
    .default({}),
  followUpDate: z.string().trim().optional(),
});

const PrescriptionSchema = z.object({
  patientId: z.string().trim().min(1),
  doctorId: z.string().trim().optional(),
  medicalRecordId: z.string().trim().optional(),
  issuedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  medications: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        dosage: z.string().trim().min(1).max(60),
        frequency: z.string().trim().min(1).max(80),
        duration: z.string().trim().min(1).max(60),
        instructions: z.string().trim().max(250).optional().default(''),
      })
    )
    .min(1, 'At least one medication is required'),
  notes: z.string().trim().max(500).optional(),
  status: z.enum(['active', 'dispensed', 'cancelled']).optional().default('active'),
});

const InvoiceCreateSchema = z.object({
  patientId: z.string().trim().min(1),
  doctorId: z.string().trim().optional(),
  appointmentId: z.string().trim().optional(),
  issuedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(2).max(160),
        category: z.enum(['Consultation', 'Procedure', 'Diagnostics', 'Medication', 'Facility']),
        quantity: z.coerce.number().min(1).max(100),
        unitPrice: z.coerce.number().min(0).max(100000),
      })
    )
    .min(1, 'At least one billing line item is required'),
  taxRate: z.coerce.number().min(0).max(30).default(0),
  discount: z.coerce.number().min(0).max(500000).default(0),
  paymentMethod: z.enum(['UPI', 'Cash', 'Card', 'Insurance', 'Bank Transfer']).optional(),
  amountPaid: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(500).optional(),
});

const PaymentRecordSchema = z.object({
  amountPaid: z.coerce.number().min(0),
  paymentMethod: z.enum(['UPI', 'Cash', 'Card', 'Insurance', 'Bank Transfer']),
  paymentStatus: z.enum(['paid', 'pending', 'partial', 'overdue', 'void']).optional(),
});

// ---------- Public Health & Auth Routes ----------

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', database: db.getEngine() });
});

apiRouter.get('/auth/status', async (_req, res) => {
  const initialized = await db.isInitialized();

  const payload: AuthStatusResponse = {
    initialized,
    dbEngine: db.getEngine(),
    hasEnvAdminOverride: Boolean((process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD)?.trim()),
  };
  res.json(payload);
});

apiRouter.post('/auth/bootstrap', async (req, res) => {
  if ((process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD)?.trim()) {
    res.status(403).json({ error: 'Workspace administrator password is managed via environment configuration.' });
    return;
  }

  const parsed = BootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  try {
    const adminUser = await db.bootstrapWorkspace(parsed.data);
    const token = signAuthToken(adminUser);
    res.status(201).json({ token, user: adminUser });
  } catch (err) {
    if ((err as Error).message === 'ALREADY_INITIALIZED') {
      res.status(409).json({ error: 'ClinicCore workspace is already initialized. Please sign in.' });
      return;
    }
    res.status(500).json({ error: 'Failed to initialize workspace.' });
  }
});

apiRouter.post('/auth/signup', async (req, res) => {
  const parsed = SignupSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const initialized = await db.isInitialized();
  if (!initialized) {
    res.status(409).json({ error: 'Workspace has not been initialized yet.' });
    return;
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const existing = await db.findUserByEmail(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const requestedRole = parsed.data.role;

  // Verify authorization before creating an Administrator account via signup
  if (requestedRole === 'admin') {
    const providedCode = parsed.data.adminAccessCode?.trim() || '';
    if (!providedCode) {
      res.status(403).json({
        error: 'Clinic Admin Access Code is required to create an Administrator account.',
      });
      return;
    }

    const envInviteCode = process.env.ADMIN_INVITE_CODE?.trim();
    const envAdminPass = (process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD)?.trim();
    let authorizedAdminSignup = false;

    if (envInviteCode) {
      authorizedAdminSignup = safeComparePassword(providedCode, envInviteCode);
    } else if (envAdminPass) {
      authorizedAdminSignup = safeComparePassword(providedCode, envAdminPass);
    } else {
      const primaryAdmin = await db.findUserById('usr-admin-1');
      if (primaryAdmin?.passwordHash) {
        authorizedAdminSignup = await bcrypt.compare(providedCode, primaryAdmin.passwordHash);
      }
    }

    if (!authorizedAdminSignup) {
      res.status(403).json({
        error: 'Invalid Clinic Admin Access Code. Check ADMIN_INVITE_CODE or ADMIN_PASSWORD in your environment.',
      });
      return;
    }
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const userId = db.generateId('usr');
  let doctorId: string | undefined;

  if (requestedRole === 'doctor') {
    const existingDoctors = await db.listDoctors();
    const newDoctor: Doctor = {
      id: db.generateId('doc'),
      userId,
      name: parsed.data.name,
      email: normalizedEmail,
      phone: parsed.data.phone || '+91 98400 00000',
      specialization: parsed.data.specialization || 'General Medicine',
      department: parsed.data.department || 'General Medicine & OPD',
      licenseNumber:
        parsed.data.licenseNumber || `TNMC-${String(92000 + existingDoctors.length + 1)}`,
      consultationFee: parsed.data.consultationFee ?? 500,
      roomNumber: `OPD Room ${106 + existingDoctors.length}`,
      bio: '',
      availability: [
        { day: 'Mon', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Tue', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Wed', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Thu', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Fri', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Sat', startTime: '09:00', endTime: '14:00', enabled: true },
      ],
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    await db.createDoctor(newDoctor);
    doctorId = newDoctor.id;
  }

  const defaultDepartment =
    requestedRole === 'admin'
      ? 'Clinic Administration'
      : requestedRole === 'doctor'
      ? parsed.data.department || 'General Medicine & OPD'
      : 'OPD Front Desk & Billing';

  const newUser = await db.createUser({
    id: userId,
    name: parsed.data.name,
    email: normalizedEmail,
    passwordHash,
    role: requestedRole,
    doctorId,
    department: defaultDepartment,
    phone: parsed.data.phone || undefined,
    active: true,
    createdAt: new Date().toISOString(),
  });

  await db.logActivity({
    actorName: newUser.name,
    actorRole: newUser.role,
    action: 'User registered',
    entityType: 'staff',
    summary: `${newUser.name} (${newUser.email}) signed up as ${newUser.role}`,
  });

  const token = signAuthToken(newUser);
  res.status(201).json({ token, user: newUser });
});

apiRouter.post('/auth/login', async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const initialized = await db.isInitialized();
  if (!initialized) {
    res.status(409).json({ error: 'Workspace has not been initialized yet.' });
    return;
  }

  const stored = await db.findUserByEmail(parsed.data.email);
  if (!stored || !stored.active) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const envAdminPass = (process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD)?.trim();
  const envDoctorPass = process.env.DOCTOR_PASSWORD?.trim();
  const envReceptionistPass = process.env.RECEPTIONIST_PASSWORD?.trim();
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envDoctorEmail = process.env.DOCTOR_EMAIL?.trim().toLowerCase();
  const envReceptionistEmail = process.env.RECEPTIONIST_EMAIL?.trim().toLowerCase();

  let validPassword = false;
  if ((stored.id === 'usr-admin-1' || (envAdminEmail && stored.email.toLowerCase() === envAdminEmail)) && envAdminPass) {
    validPassword = safeComparePassword(parsed.data.password, envAdminPass);
  } else if (
    (stored.id === 'usr-doc-101' || (envDoctorEmail && stored.email.toLowerCase() === envDoctorEmail)) &&
    envDoctorPass
  ) {
    validPassword = safeComparePassword(parsed.data.password, envDoctorPass);
  } else if (
    (stored.id === 'usr-rec-1' || (envReceptionistEmail && stored.email.toLowerCase() === envReceptionistEmail)) &&
    envReceptionistPass
  ) {
    validPassword = safeComparePassword(parsed.data.password, envReceptionistPass);
  } else {
    validPassword = await bcrypt.compare(parsed.data.password, stored.passwordHash);
  }

  if (!validPassword) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = db.sanitizeUser(stored);
  const token = signAuthToken(user);
  res.json({ token, user });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

// ---------- Dashboard Statistics (Role-Aware Real DB Aggregation) ----------

apiRouter.get('/dashboard/stats', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const today = todayStr();
  const currentMonth = today.slice(0, 7);

  const [patients, doctors, appointments, medicalRecords, prescriptions, invoices, activities] =
    await Promise.all([
      db.listPatients(),
      db.listDoctors(),
      db.listAppointments(),
      db.listMedicalRecords(),
      db.listPrescriptions(),
      db.listInvoices(),
      db.listActivities(20),
    ]);

  const enrichedAppointments = enrichAppointments(appointments, patients, doctors);

  if (user.role === 'admin') {
    const todayApts = enrichedAppointments
      .filter((a) => a.date === today)
      .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));

    const monthlyApts = enrichedAppointments.filter((a) => a.date.startsWith(currentMonth));
    const finishedCount = appointments.filter((a) => a.status === 'completed').length;
    const eligibleCount = appointments.filter((a) => a.status !== 'cancelled').length;
    const completionRate = eligibleCount > 0 ? Math.round((finishedCount / eligibleCount) * 100) : 0;

    const monthlyRevenue = invoices
      .filter((i) => i.issuedDate.startsWith(currentMonth) && i.paymentStatus !== 'void')
      .reduce((sum, i) => sum + i.amountPaid, 0);

    const outstandingBalance = invoices
      .filter((i) => i.paymentStatus !== 'paid' && i.paymentStatus !== 'void')
      .reduce((sum, i) => sum + Math.max(0, i.totalAmount - i.amountPaid), 0);

    // Last 7 days daily appointment chart
    const dailyAppointments: AdminDashboardStats['dailyAppointments'] = [];
    for (let offset = -6; offset <= 0; offset++) {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      const iso = d.toISOString().slice(0, 10);
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' });
      const dayItems = appointments.filter((a) => a.date === iso);
      dailyAppointments.push({
        date: iso,
        label: dayLabel,
        total: dayItems.length,
        completed: dayItems.filter((a) => a.status === 'completed').length,
        cancelled: dayItems.filter((a) => a.status === 'cancelled' || a.status === 'no_show').length,
      });
    }

    // Last 6 months revenue & volume trend
    const monthlyRevenueTrend: AdminDashboardStats['monthlyRevenueTrend'] = [];
    for (let mOffset = -5; mOffset <= 0; mOffset++) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() + mOffset);
      const ym = d.toISOString().slice(0, 7);
      const monthLabel = d.toLocaleDateString('en-US', { month: 'short' });
      const rev = invoices
        .filter((inv) => inv.issuedDate.startsWith(ym) && inv.paymentStatus !== 'void')
        .reduce((sum, inv) => sum + inv.amountPaid, 0);
      const aptCount = appointments.filter((a) => a.date.startsWith(ym)).length;
      monthlyRevenueTrend.push({ month: monthLabel, revenue: rev, appointments: aptCount });
    }

    // Department breakdown
    const docDeptMap = new Map(doctors.map((d) => [d.id, d.department]));
    const deptStats = new Map<string, { appointments: number; revenue: number }>();
    for (const d of doctors) {
      if (!deptStats.has(d.department)) {
        deptStats.set(d.department, { appointments: 0, revenue: 0 });
      }
    }
    for (const a of appointments) {
      const dept = docDeptMap.get(a.doctorId) || 'General';
      const entry = deptStats.get(dept) || { appointments: 0, revenue: 0 };
      entry.appointments += 1;
      deptStats.set(dept, entry);
    }
    for (const inv of invoices) {
      if (inv.paymentStatus === 'void') continue;
      const dept = (inv.doctorId && docDeptMap.get(inv.doctorId)) || 'General';
      const entry = deptStats.get(dept) || { appointments: 0, revenue: 0 };
      entry.revenue += inv.amountPaid;
      deptStats.set(dept, entry);
    }

    const stats: AdminDashboardStats = {
      role: 'admin',
      kpis: {
        totalPatients: patients.length,
        activeDoctors: doctors.filter((d) => d.status === 'active').length,
        todayAppointments: todayApts.length,
        monthlyAppointments: monthlyApts.length,
        monthlyRevenue,
        outstandingBalance,
        completionRate,
        checkedInNow: todayApts.filter((a) => a.status === 'checked_in' || a.status === 'in_consultation').length,
      },
      dailyAppointments,
      monthlyRevenueTrend,
      departmentBreakdown: Array.from(deptStats.entries()).map(([department, val]) => ({
        department,
        ...val,
      })),
      recentActivities: activities.slice(0, 8),
      todaySchedule: todayApts,
    };
    res.json(stats);
    return;
  }

  if (user.role === 'doctor') {
    const doctorId = user.doctorId || '';
    const doctor = doctors.find((d) => d.id === doctorId) ?? null;
    const myAppointments = enrichedAppointments.filter((a) => a.doctorId === doctorId);
    const todayApts = myAppointments
      .filter((a) => a.date === today)
      .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
    const upcomingApts = myAppointments
      .filter((a) => a.date > today && a.status !== 'cancelled')
      .sort((a, b) => `${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`))
      .slice(0, 6);

    const authorizedPatientIds = await getAuthorizedPatientIdsForDoctor(doctorId);
    const myRecords = enrichMedicalRecords(
      medicalRecords.filter((r) => r.doctorId === doctorId || authorizedPatientIds.has(r.patientId)),
      patients,
      doctors
    ).slice(0, 6);
    const activeRxCount = prescriptions.filter(
      (rx) => rx.doctorId === doctorId && rx.status === 'active'
    ).length;

    const stats: DoctorDashboardStats = {
      role: 'doctor',
      doctor,
      kpis: {
        todayTotal: todayApts.length,
        waitingCheckIn: todayApts.filter((a) => a.status === 'checked_in').length,
        inConsultation: todayApts.filter((a) => a.status === 'in_consultation').length,
        completedToday: todayApts.filter((a) => a.status === 'completed').length,
        assignedPatients: authorizedPatientIds.size,
        activePrescriptions: activeRxCount,
      },
      todayAppointments: todayApts,
      upcomingAppointments: upcomingApts,
      recentRecords: myRecords,
    };
    res.json(stats);
    return;
  }

  // Receptionist Dashboard
  const todayApts = enrichedAppointments
    .filter((a) => a.date === today)
    .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));

  const pendingInvoices = invoices.filter(
    (i) => i.paymentStatus === 'pending' || i.paymentStatus === 'partial' || i.paymentStatus === 'overdue'
  ).length;

  const stats: ReceptionistDashboardStats = {
    role: 'receptionist',
    kpis: {
      todayAppointments: todayApts.length,
      checkedInCount: todayApts.filter((a) => a.status === 'checked_in' || a.status === 'in_consultation').length,
      pendingArrival: todayApts.filter((a) => a.status === 'scheduled' || a.status === 'confirmed').length,
      completedToday: todayApts.filter((a) => a.status === 'completed').length,
      totalPatients: patients.length,
      pendingInvoices,
    },
    todaySchedule: todayApts,
    recentPatients: patients.slice(0, 6),
    doctorsOnDuty: doctors.map((d) => ({
      id: d.id,
      name: d.name,
      specialization: d.specialization,
      roomNumber: d.roomNumber,
      status: d.status,
      todayCount: todayApts.filter((a) => a.doctorId === d.id && a.status !== 'cancelled').length,
      avatarUrl: d.avatarUrl,
    })),
  };
  res.json(stats);
});

// ---------- Staff / Users Management (Admin Only) ----------

apiRouter.get('/users', requireAuth, requireRole('admin'), async (_req, res) => {
  const users = await db.listUsers();
  res.json({ users });
});

apiRouter.post('/users', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const parsed = StaffCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const existing = await db.findUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const newUser = await db.createUser({
    id: db.generateId('usr'),
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    passwordHash,
    role: parsed.data.role,
    department: parsed.data.department,
    phone: parsed.data.phone,
    doctorId: parsed.data.doctorId,
    active: true,
    createdAt: new Date().toISOString(),
  });

  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Created staff account',
    entityType: 'staff',
    summary: `Added ${newUser.name} (${newUser.role}) to ${newUser.department || 'ClinicCore'}`,
  });

  res.status(201).json({ user: newUser });
});

apiRouter.patch('/users/:id', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const schema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    department: z.string().trim().max(80).optional(),
    phone: z.string().trim().max(30).optional(),
    active: z.boolean().optional(),
    role: z.enum(['admin', 'doctor', 'receptionist']).optional(),
    password: z.string().min(8).max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const existingUser = await db.findUserById(id);
  if (!existingUser) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  const patch: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.password) {
    patch.passwordHash = await bcrypt.hash(parsed.data.password, 10);
    delete patch.password;
  }

  // If promoting an existing staff account to Doctor without a doctor profile, provision one automatically
  if (parsed.data.role === 'doctor' && !existingUser.doctorId) {
    const existingDoctors = await db.listDoctors();
    const newDoctor: Doctor = {
      id: db.generateId('doc'),
      userId: existingUser.id,
      name: existingUser.name,
      email: existingUser.email,
      phone: existingUser.phone || '+91 98400 00000',
      specialization: 'General Medicine',
      department: existingUser.department || 'General Medicine & OPD',
      licenseNumber: `TNMC-${String(92000 + existingDoctors.length + 1)}`,
      consultationFee: 500,
      roomNumber: `OPD Room ${106 + existingDoctors.length}`,
      bio: '',
      availability: [
        { day: 'Mon', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Tue', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Wed', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Thu', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Fri', startTime: '09:00', endTime: '18:00', enabled: true },
        { day: 'Sat', startTime: '09:00', endTime: '14:00', enabled: true },
      ],
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    await db.createDoctor(newDoctor);
    patch.doctorId = newDoctor.id;
  }

  const updated = await db.updateUser(id, patch);
  if (!updated) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Updated staff account',
    entityType: 'staff',
    summary: `Updated ${updated.name} (role: ${updated.role}, status: ${updated.active ? 'active' : 'suspended'})`,
  });

  res.json({ user: updated });
});

apiRouter.delete('/users/:id', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
    return;
  }
  const deleted = await db.deleteUser(id);
  if (!deleted) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }
  res.json({ deleted: true });
});

// ---------- Doctors Management ----------

apiRouter.get('/doctors', requireAuth, async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase().trim() : '';
  const specialization = typeof req.query.specialization === 'string' ? req.query.specialization.trim() : '';
  let doctors = await db.listDoctors();

  if (search) {
    doctors = doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(search) ||
        d.specialization.toLowerCase().includes(search) ||
        d.department.toLowerCase().includes(search) ||
        d.licenseNumber.toLowerCase().includes(search)
    );
  }
  if (specialization && specialization !== 'all') {
    doctors = doctors.filter((d) => d.specialization === specialization);
  }
  res.json({ doctors });
});

apiRouter.post('/doctors', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const parsed = DoctorCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const doctorId = db.generateId('doc');
  let userId: string | undefined;

  // Optionally create linked Doctor login account if password supplied
  if (parsed.data.password) {
    const existingUser = await db.findUserByEmail(parsed.data.email);
    if (existingUser) {
      res.status(409).json({ error: 'A user account with this doctor email already exists.' });
      return;
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    userId = db.generateId('usr');
    await db.createUser({
      id: userId,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      passwordHash,
      role: 'doctor',
      doctorId,
      department: parsed.data.department,
      phone: parsed.data.phone,
      active: true,
      createdAt: new Date().toISOString(),
    });
  }

  const defaultAvailability: Doctor['availability'] = [
    { day: 'Mon', startTime: '09:00', endTime: '17:00', enabled: true },
    { day: 'Tue', startTime: '09:00', endTime: '17:00', enabled: true },
    { day: 'Wed', startTime: '09:00', endTime: '17:00', enabled: true },
    { day: 'Thu', startTime: '09:00', endTime: '17:00', enabled: true },
    { day: 'Fri', startTime: '09:00', endTime: '16:00', enabled: true },
    { day: 'Sat', startTime: '09:00', endTime: '13:00', enabled: false },
  ];

  const doctor: Doctor = {
    id: doctorId,
    userId,
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    phone: parsed.data.phone,
    specialization: parsed.data.specialization,
    department: parsed.data.department,
    licenseNumber: parsed.data.licenseNumber,
    consultationFee: parsed.data.consultationFee,
    roomNumber: parsed.data.roomNumber,
    bio: parsed.data.bio,
    availability: parsed.data.availability?.length ? parsed.data.availability : defaultAvailability,
    status: parsed.data.status,
    createdAt: new Date().toISOString(),
  };

  await db.createDoctor(doctor);
  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Added physician',
    entityType: 'doctor',
    summary: `Onboarded ${doctor.name} (${doctor.specialization}, ${doctor.roomNumber})`,
  });

  res.status(201).json({ doctor });
});

apiRouter.put('/doctors/:id', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const parsed = DoctorCreateSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const { password: _unused, ...patch } = parsed.data;
  const updated = await db.updateDoctor(id, patch);
  if (!updated) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }

  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Updated physician profile',
    entityType: 'doctor',
    summary: `Updated schedule/details for ${updated.name}`,
  });

  res.json({ doctor: updated });
});

apiRouter.delete('/doctors/:id', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const doc = await db.findDoctorById(id);
  if (!doc) {
    res.status(404).json({ error: 'Doctor not found.' });
    return;
  }
  await db.deleteDoctor(id);
  if (doc.userId) {
    await db.updateUser(doc.userId, { active: false });
  }
  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Removed physician',
    entityType: 'doctor',
    summary: `Removed ${doc.name} (${doc.specialization}) from active directory`,
  });
  res.json({ deleted: true });
});

// ---------- Patients Management ----------

apiRouter.get('/patients', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase().trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  let patients = await db.listPatients();

  // Doctors only see patients assigned to them or scheduled with them
  if (user.role === 'doctor') {
    const allowedIds = await getAuthorizedPatientIdsForDoctor(user.doctorId || '');
    patients = patients.filter((p) => allowedIds.has(p.id));
  }

  if (search) {
    patients = patients.filter(
      (p) =>
        `${p.firstName} ${p.lastName}`.toLowerCase().includes(search) ||
        p.mrn.toLowerCase().includes(search) ||
        p.email.toLowerCase().includes(search) ||
        p.phone.toLowerCase().includes(search) ||
        p.insuranceProvider.toLowerCase().includes(search)
    );
  }
  if (status && status !== 'all') {
    patients = patients.filter((p) => p.status === status);
  }

  res.json({ patients });
});

apiRouter.get('/patients/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const user = req.user!;
  const patient = await db.findPatientById(id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  if (user.role === 'doctor') {
    const allowedIds = await getAuthorizedPatientIdsForDoctor(user.doctorId || '');
    if (!allowedIds.has(id)) {
      res.status(403).json({ error: 'You are not authorized to access this patient record.' });
      return;
    }
  }

  const [doctors, appointments, records, prescriptions, invoices] = await Promise.all([
    db.listDoctors(),
    db.listAppointments(),
    db.listMedicalRecords(),
    db.listPrescriptions(),
    db.listInvoices(),
  ]);

  const patientAppointments = enrichAppointments(
    appointments.filter((a) => a.patientId === id),
    [patient],
    doctors
  );

  // Receptionist cannot access confidential clinical notes or prescriptions
  const canViewClinical = user.role === 'doctor' || user.role === 'admin';
  const canViewBilling = user.role === 'admin' || user.role === 'receptionist';

  res.json({
    patient,
    appointments: patientAppointments,
    medicalRecords: canViewClinical
      ? enrichMedicalRecords(
          records.filter((r) => r.patientId === id),
          [patient],
          doctors
        )
      : [],
    prescriptions: canViewClinical
      ? enrichPrescriptions(
          prescriptions.filter((rx) => rx.patientId === id),
          [patient],
          doctors
        )
      : [],
    invoices: canViewBilling
      ? enrichInvoices(
          invoices.filter((inv) => inv.patientId === id),
          [patient],
          doctors
        )
      : [],
  });
});

apiRouter.post('/patients', requireAuth, requireRole('admin', 'receptionist'), async (req: AuthenticatedRequest, res) => {
  const parsed = PatientSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const allPatients = await db.listPatients();
  const nextMrnNum = 10401 + allPatients.length + Math.floor(Math.random() * 5);
  const patient: Patient = {
    id: db.generateId('pat'),
    mrn: `TN-${nextMrnNum}`,
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };

  await db.createPatient(patient);
  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Registered patient',
    entityType: 'patient',
    summary: `Registered ${patient.firstName} ${patient.lastName} (${patient.mrn})`,
  });

  res.status(201).json({ patient });
});

apiRouter.put('/patients/:id', requireAuth, requireRole('admin', 'receptionist'), async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const parsed = PatientSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const updated = await db.updatePatient(id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }

  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Updated patient record',
    entityType: 'patient',
    summary: `Updated profile for ${updated.firstName} ${updated.lastName} (${updated.mrn})`,
  });

  res.json({ patient: updated });
});

apiRouter.delete('/patients/:id', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const patient = await db.findPatientById(id);
  if (!patient) {
    res.status(404).json({ error: 'Patient not found.' });
    return;
  }
  await db.deletePatient(id);
  await db.logActivity({
    actorName: req.user!.name,
    actorRole: req.user!.role,
    action: 'Archived patient',
    entityType: 'patient',
    summary: `Removed ${patient.firstName} ${patient.lastName} (${patient.mrn})`,
  });
  res.json({ deleted: true });
});

// ---------- Appointments Management ----------

apiRouter.get('/appointments', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const doctorId = typeof req.query.doctorId === 'string' ? req.query.doctorId.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase().trim() : '';

  const [appointments, patients, doctors] = await Promise.all([
    db.listAppointments(),
    db.listPatients(),
    db.listDoctors(),
  ]);

  let list = enrichAppointments(appointments, patients, doctors);

  if (user.role === 'doctor') {
    list = list.filter((a) => a.doctorId === user.doctorId);
  } else if (doctorId && doctorId !== 'all') {
    list = list.filter((a) => a.doctorId === doctorId);
  }

  if (date) {
    list = list.filter((a) => a.date === date);
  }
  if (status && status !== 'all') {
    list = list.filter((a) => a.status === status);
  }
  if (search) {
    list = list.filter(
      (a) =>
        (a.patientName || '').toLowerCase().includes(search) ||
        (a.doctorName || '').toLowerCase().includes(search) ||
        a.appointmentNumber.toLowerCase().includes(search) ||
        a.reason.toLowerCase().includes(search)
    );
  }

  res.json({ appointments: list });
});

apiRouter.post(
  '/appointments',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = AppointmentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const [patient, doctor, existing] = await Promise.all([
      db.findPatientById(parsed.data.patientId),
      db.findDoctorById(parsed.data.doctorId),
      db.listAppointments(),
    ]);

    if (!patient) {
      res.status(404).json({ error: 'Selected patient does not exist.' });
      return;
    }
    if (!doctor) {
      res.status(404).json({ error: 'Selected doctor does not exist.' });
      return;
    }

    const conflict = existing.find(
      (a) =>
        a.doctorId === parsed.data.doctorId &&
        a.date === parsed.data.date &&
        a.timeSlot === parsed.data.timeSlot &&
        a.status !== 'cancelled' &&
        a.status !== 'no_show'
    );
    if (conflict) {
      res.status(409).json({
        error: `${doctor.name} already has an appointment booked at ${parsed.data.timeSlot} on ${parsed.data.date}.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const apt: Appointment = {
      id: db.generateId('apt'),
      appointmentNumber: `OP-${2050 + existing.length + 1}`,
      patientId: parsed.data.patientId,
      doctorId: parsed.data.doctorId,
      date: parsed.data.date,
      timeSlot: parsed.data.timeSlot,
      durationMinutes: parsed.data.durationMinutes,
      type: parsed.data.type,
      reason: parsed.data.reason,
      notes: parsed.data.notes,
      status: parsed.data.status || 'scheduled',
      roomNumber: doctor.roomNumber,
      createdBy: req.user!.name,
      createdAt: now,
      updatedAt: now,
    };

    await db.createAppointment(apt);
    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Booked appointment',
      entityType: 'appointment',
      summary: `Scheduled ${patient.firstName} ${patient.lastName} with ${doctor.name} on ${apt.date} at ${apt.timeSlot}`,
    });

    res.status(201).json({
      appointment: {
        ...apt,
        patientName: `${patient.firstName} ${patient.lastName}`,
        patientMrn: patient.mrn,
        doctorName: doctor.name,
        doctorSpecialization: doctor.specialization,
      },
    });
  }
);

apiRouter.put(
  '/appointments/:id',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const parsed = AppointmentCreateSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const current = await db.findAppointmentById(id);
    if (!current) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    const targetDoctorId = parsed.data.doctorId || current.doctorId;
    const targetDate = parsed.data.date || current.date;
    const targetTime = parsed.data.timeSlot || current.timeSlot;

    const all = await db.listAppointments();
    const conflict = all.find(
      (a) =>
        a.id !== id &&
        a.doctorId === targetDoctorId &&
        a.date === targetDate &&
        a.timeSlot === targetTime &&
        a.status !== 'cancelled' &&
        a.status !== 'no_show'
    );
    if (conflict) {
      res.status(409).json({ error: 'Selected time slot conflicts with another active appointment.' });
      return;
    }

    const updated = await db.updateAppointment(id, {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    });

    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Rescheduled appointment',
      entityType: 'appointment',
      summary: `Updated ${current.appointmentNumber} to ${targetDate} at ${targetTime}`,
    });

    res.json({ appointment: updated });
  }
);

apiRouter.patch('/appointments/:id/status', requireAuth, async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const parsed = AppointmentStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    sendValidationError(res, parsed.error);
    return;
  }

  const current = await db.findAppointmentById(id);
  if (!current) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }

  const user = req.user!;
  if (user.role === 'doctor') {
    if (current.doctorId !== user.doctorId) {
      res.status(403).json({ error: 'Doctors may only update status for their own appointments.' });
      return;
    }
    const allowedDoctorStatuses: AppointmentStatus[] = ['in_consultation', 'completed', 'no_show'];
    if (!allowedDoctorStatuses.includes(parsed.data.status)) {
      res.status(403).json({ error: 'Doctors may only set consultation statuses (In Consultation, Completed, No Show).' });
      return;
    }
  }

  const patch: Partial<Appointment> = {
    status: parsed.data.status,
    updatedAt: new Date().toISOString(),
  };
  if (parsed.data.notes !== undefined) {
    patch.notes = parsed.data.notes;
  }
  if (parsed.data.status === 'checked_in' && !current.checkedInAt) {
    patch.checkedInAt = new Date().toISOString();
  }

  const updated = await db.updateAppointment(id, patch);
  await db.logActivity({
    actorName: user.name,
    actorRole: user.role,
    action: `Updated status to ${parsed.data.status.replace('_', ' ')}`,
    entityType: 'appointment',
    summary: `Appointment ${current.appointmentNumber} marked as ${parsed.data.status.replace('_', ' ')}`,
  });

  res.json({ appointment: updated });
});

apiRouter.delete(
  '/appointments/:id',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const apt = await db.findAppointmentById(id);
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    await db.deleteAppointment(id);
    res.json({ deleted: true });
  }
);

// ---------- Medical Records (Strict Authorization: Doctor + Admin Only) ----------

apiRouter.get(
  '/medical-records',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase().trim() : '';

    const [records, patients, doctors] = await Promise.all([
      db.listMedicalRecords(),
      db.listPatients(),
      db.listDoctors(),
    ]);

    let list = enrichMedicalRecords(records, patients, doctors);

    if (user.role === 'doctor') {
      const allowedPatientIds = await getAuthorizedPatientIdsForDoctor(user.doctorId || '');
      list = list.filter((r) => r.doctorId === user.doctorId || allowedPatientIds.has(r.patientId));
    }

    if (patientId) {
      list = list.filter((r) => r.patientId === patientId);
    }
    if (search) {
      list = list.filter(
        (r) =>
          (r.patientName || '').toLowerCase().includes(search) ||
          r.diagnosis.toLowerCase().includes(search) ||
          r.diagnosisCode.toLowerCase().includes(search) ||
          r.chiefComplaint.toLowerCase().includes(search)
      );
    }

    res.json({ medicalRecords: list });
  }
);

apiRouter.post(
  '/medical-records',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = MedicalRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const user = req.user!;
    const doctorId = user.role === 'doctor' ? user.doctorId || '' : parsed.data.doctorId || '';
    if (!doctorId) {
      res.status(400).json({ error: 'A valid physician must be associated with the clinical record.' });
      return;
    }

    const patient = await db.findPatientById(parsed.data.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    if (user.role === 'doctor') {
      const allowedIds = await getAuthorizedPatientIdsForDoctor(doctorId);
      if (!allowedIds.has(patient.id)) {
        res.status(403).json({ error: 'You are not authorized to record notes for this patient.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const record: MedicalRecord = {
      id: db.generateId('rec'),
      patientId: parsed.data.patientId,
      doctorId,
      appointmentId: parsed.data.appointmentId,
      visitDate: parsed.data.visitDate || todayStr(),
      chiefComplaint: parsed.data.chiefComplaint,
      diagnosisCode: parsed.data.diagnosisCode,
      diagnosis: parsed.data.diagnosis,
      consultationNotes: parsed.data.consultationNotes,
      treatmentPlan: parsed.data.treatmentPlan,
      vitals: parsed.data.vitals,
      followUpDate: parsed.data.followUpDate,
      createdAt: now,
      updatedAt: now,
    };

    await db.createMedicalRecord(record);
    await db.logActivity({
      actorName: user.name,
      actorRole: user.role,
      action: 'Added consultation record',
      entityType: 'medical_record',
      summary: `Logged diagnosis ${record.diagnosisCode} (${record.diagnosis}) for ${patient.firstName} ${patient.lastName}`,
    });

    res.status(201).json({ medicalRecord: record });
  }
);

apiRouter.put(
  '/medical-records/:id',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const current = await db.findMedicalRecordById(id);
    if (!current) {
      res.status(404).json({ error: 'Medical record not found.' });
      return;
    }

    if (req.user!.role === 'doctor' && current.doctorId !== req.user!.doctorId) {
      res.status(403).json({ error: 'Only the authoring physician or an admin can edit this record.' });
      return;
    }

    const parsed = MedicalRecordSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const updated = await db.updateMedicalRecord(id, {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    });

    res.json({ medicalRecord: updated });
  }
);

apiRouter.delete(
  '/medical-records/:id',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const current = await db.findMedicalRecordById(id);
    if (!current) {
      res.status(404).json({ error: 'Medical record not found.' });
      return;
    }

    if (req.user!.role === 'doctor' && current.doctorId !== req.user!.doctorId) {
      res.status(403).json({ error: 'Only the authoring physician or an admin can delete this record.' });
      return;
    }

    await db.deleteMedicalRecord(id);
    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Deleted consultation record',
      entityType: 'medical_record',
      summary: `Removed medical record (${current.diagnosisCode} · ${current.diagnosis})`,
    });
    res.json({ deleted: true });
  }
);

// ---------- Prescriptions Management (Doctor + Admin Only) ----------

apiRouter.get(
  '/prescriptions',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase().trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const [prescriptions, patients, doctors] = await Promise.all([
      db.listPrescriptions(),
      db.listPatients(),
      db.listDoctors(),
    ]);

    let list = enrichPrescriptions(prescriptions, patients, doctors);
    if (user.role === 'doctor') {
      const allowedIds = await getAuthorizedPatientIdsForDoctor(user.doctorId || '');
      list = list.filter((rx) => rx.doctorId === user.doctorId || allowedIds.has(rx.patientId));
    }

    if (status && status !== 'all') {
      list = list.filter((rx) => rx.status === status);
    }
    if (search) {
      list = list.filter(
        (rx) =>
          (rx.patientName || '').toLowerCase().includes(search) ||
          rx.rxNumber.toLowerCase().includes(search) ||
          rx.medications.some((m) => m.name.toLowerCase().includes(search))
      );
    }

    res.json({ prescriptions: list });
  }
);

apiRouter.post(
  '/prescriptions',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = PrescriptionSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const user = req.user!;
    const doctorId = user.role === 'doctor' ? user.doctorId || '' : parsed.data.doctorId || '';
    if (!doctorId) {
      res.status(400).json({ error: 'Prescribing physician is required.' });
      return;
    }

    const patient = await db.findPatientById(parsed.data.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    if (user.role === 'doctor') {
      const allowedIds = await getAuthorizedPatientIdsForDoctor(doctorId);
      if (!allowedIds.has(patient.id)) {
        res.status(403).json({ error: 'You are not authorized to prescribe for this patient.' });
        return;
      }
    }

    const existing = await db.listPrescriptions();
    const rx: Prescription = {
      id: db.generateId('rx'),
      rxNumber: `RX-${8845 + existing.length + 1}`,
      patientId: parsed.data.patientId,
      doctorId,
      medicalRecordId: parsed.data.medicalRecordId,
      issuedDate: parsed.data.issuedDate || todayStr(),
      medications: parsed.data.medications,
      notes: parsed.data.notes,
      status: parsed.data.status,
      createdAt: new Date().toISOString(),
    };

    await db.createPrescription(rx);
    await db.logActivity({
      actorName: user.name,
      actorRole: user.role,
      action: 'Issued prescription',
      entityType: 'prescription',
      summary: `Issued ${rx.rxNumber} (${rx.medications.length} medication${rx.medications.length > 1 ? 's' : ''}) for ${patient.firstName} ${patient.lastName}`,
    });

    res.status(201).json({ prescription: rx });
  }
);

apiRouter.patch(
  '/prescriptions/:id/status',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const schema = z.object({ status: z.enum(['active', 'dispensed', 'cancelled']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const current = await db.findPrescriptionById(id);
    if (!current) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }

    if (req.user!.role === 'doctor' && current.doctorId !== req.user!.doctorId) {
      res.status(403).json({ error: 'Only the prescribing physician or an admin can update this prescription.' });
      return;
    }

    const updated = await db.updatePrescription(id, { status: parsed.data.status });
    res.json({ prescription: updated });
  }
);

apiRouter.delete(
  '/prescriptions/:id',
  requireAuth,
  requireRole('doctor', 'admin'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const current = await db.findPrescriptionById(id);
    if (!current) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }

    if (req.user!.role === 'doctor' && current.doctorId !== req.user!.doctorId) {
      res.status(403).json({ error: 'Only the prescribing physician or an admin can delete this prescription.' });
      return;
    }

    await db.deletePrescription(id);
    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Deleted prescription',
      entityType: 'prescription',
      summary: `Removed prescription ${current.rxNumber}`,
    });
    res.json({ deleted: true });
  }
);

// ---------- Billing & Invoices (Admin + Receptionist Only) ----------

apiRouter.get(
  '/invoices',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.toLowerCase().trim() : '';

    const [invoices, patients, doctors] = await Promise.all([
      db.listInvoices(),
      db.listPatients(),
      db.listDoctors(),
    ]);

    let list = enrichInvoices(invoices, patients, doctors);
    if (status && status !== 'all') {
      list = list.filter((inv) => inv.paymentStatus === status);
    }
    if (search) {
      list = list.filter(
        (inv) =>
          inv.invoiceNumber.toLowerCase().includes(search) ||
          (inv.patientName || '').toLowerCase().includes(search) ||
          (inv.patientMrn || '').toLowerCase().includes(search)
      );
    }

    const summary = {
      totalBilled: list.filter((i) => i.paymentStatus !== 'void').reduce((s, i) => s + i.totalAmount, 0),
      totalCollected: list.filter((i) => i.paymentStatus !== 'void').reduce((s, i) => s + i.amountPaid, 0),
      outstanding: list
        .filter((i) => i.paymentStatus !== 'void' && i.paymentStatus !== 'paid')
        .reduce((s, i) => s + Math.max(0, i.totalAmount - i.amountPaid), 0),
      overdueCount: list.filter((i) => i.paymentStatus === 'overdue').length,
    };

    res.json({ invoices: list, summary });
  }
);

apiRouter.post(
  '/invoices',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res) => {
    const parsed = InvoiceCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const patient = await db.findPatientById(parsed.data.patientId);
    if (!patient) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    const items = parsed.data.items.map((item) => ({
      ...item,
      total: Number((item.quantity * item.unitPrice).toFixed(2)),
    }));
    const subtotal = Number(items.reduce((s, i) => s + i.total, 0).toFixed(2));
    const taxAmount = Number(((subtotal * parsed.data.taxRate) / 100).toFixed(2));
    const totalAmount = Math.max(0, Number((subtotal + taxAmount - parsed.data.discount).toFixed(2)));
    const amountPaid = Math.min(totalAmount, parsed.data.amountPaid);

    let paymentStatus: PaymentStatus = 'pending';
    if (amountPaid >= totalAmount && totalAmount > 0) {
      paymentStatus = 'paid';
    } else if (amountPaid > 0) {
      paymentStatus = 'partial';
    }

    const existing = await db.listInvoices();
    const invoice: Invoice = {
      id: db.generateId('inv'),
      invoiceNumber: `INV-TN-${String(415 + existing.length).padStart(4, '0')}`,
      patientId: parsed.data.patientId,
      doctorId: parsed.data.doctorId,
      appointmentId: parsed.data.appointmentId,
      issuedDate: parsed.data.issuedDate || todayStr(),
      dueDate: parsed.data.dueDate,
      items,
      subtotal,
      taxRate: parsed.data.taxRate,
      taxAmount,
      discount: parsed.data.discount,
      totalAmount,
      amountPaid,
      paymentStatus,
      paymentMethod: amountPaid > 0 ? parsed.data.paymentMethod || 'UPI' : parsed.data.paymentMethod,
      paidAt: paymentStatus === 'paid' ? new Date().toISOString() : undefined,
      notes: parsed.data.notes,
      createdAt: new Date().toISOString(),
    };

    await db.createInvoice(invoice);
    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Generated invoice',
      entityType: 'invoice',
      summary: `Created ${invoice.invoiceNumber} (₹${invoice.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) for ${patient.firstName} ${patient.lastName}`,
    });

    res.status(201).json({ invoice });
  }
);

apiRouter.patch(
  '/invoices/:id/payment',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const parsed = PaymentRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const current = await db.findInvoiceById(id);
    if (!current) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    const amountPaid = Math.min(current.totalAmount, parsed.data.amountPaid);
    let paymentStatus: PaymentStatus = parsed.data.paymentStatus || 'pending';
    if (paymentStatus !== 'void') {
      if (amountPaid >= current.totalAmount) paymentStatus = 'paid';
      else if (amountPaid > 0) paymentStatus = 'partial';
      else paymentStatus = 'pending';
    }

    const updated = await db.updateInvoice(id, {
      amountPaid,
      paymentMethod: parsed.data.paymentMethod,
      paymentStatus,
      paidAt: paymentStatus === 'paid' ? new Date().toISOString() : current.paidAt,
    });

    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Updated payment',
      entityType: 'invoice',
      summary: `Invoice ${current.invoiceNumber} updated to ${paymentStatus} (₹${amountPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })} via ${parsed.data.paymentMethod})`,
    });

    res.json({ invoice: updated });
  }
);

apiRouter.delete(
  '/invoices/:id',
  requireAuth,
  requireRole('admin', 'receptionist'),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const current = await db.findInvoiceById(id);
    if (!current) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    await db.deleteInvoice(id);
    await db.logActivity({
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'Deleted invoice',
      entityType: 'invoice',
      summary: `Removed invoice ${current.invoiceNumber}`,
    });
    res.json({ deleted: true });
  }
);

// ---------- Reports & Activity Audit Log (Admin Only) ----------

apiRouter.get('/reports/overview', requireAuth, requireRole('admin'), async (_req, res) => {
  const [patients, doctors, appointments, invoices, prescriptions, activities] = await Promise.all([
    db.listPatients(),
    db.listDoctors(),
    db.listAppointments(),
    db.listInvoices(),
    db.listPrescriptions(),
    db.listActivities(40),
  ]);

  const doctorPerformance = doctors.map((doc) => {
    const docApts = appointments.filter((a) => a.doctorId === doc.id);
    const completed = docApts.filter((a) => a.status === 'completed').length;
    const revenue = invoices
      .filter((inv) => inv.doctorId === doc.id && inv.paymentStatus !== 'void')
      .reduce((s, i) => s + i.amountPaid, 0);
    const rxCount = prescriptions.filter((rx) => rx.doctorId === doc.id).length;
    return {
      doctorId: doc.id,
      name: doc.name,
      specialization: doc.specialization,
      department: doc.department,
      totalAppointments: docApts.length,
      completedAppointments: completed,
      prescriptionsIssued: rxCount,
      collectedRevenue: revenue,
    };
  });

  const statusDistribution = [
    'scheduled',
    'confirmed',
    'checked_in',
    'in_consultation',
    'completed',
    'cancelled',
    'no_show',
  ].map((st) => ({
    status: st,
    count: appointments.filter((a) => a.status === st).length,
  }));

  const paymentMethodBreakdown = ['UPI', 'Cash', 'Card', 'Insurance', 'Bank Transfer'].map((method) => ({
    method,
    amount: invoices
      .filter((i) => i.paymentMethod === method && i.paymentStatus !== 'void')
      .reduce((s, i) => s + i.amountPaid, 0),
    count: invoices.filter((i) => i.paymentMethod === method && i.paymentStatus !== 'void').length,
  }));

  res.json({
    totals: {
      patients: patients.length,
      doctors: doctors.length,
      appointments: appointments.length,
      prescriptions: prescriptions.length,
      totalCollected: invoices
        .filter((i) => i.paymentStatus !== 'void')
        .reduce((s, i) => s + i.amountPaid, 0),
      totalOutstanding: invoices
        .filter((i) => i.paymentStatus !== 'void' && i.paymentStatus !== 'paid')
        .reduce((s, i) => s + Math.max(0, i.totalAmount - i.amountPaid), 0),
    },
    doctorPerformance,
    statusDistribution,
    paymentMethodBreakdown,
    activities,
  });
});

apiRouter.get('/activities', requireAuth, requireRole('admin'), async (_req, res) => {
  const activities = await db.listActivities(50);
  res.json({ activities });
});
