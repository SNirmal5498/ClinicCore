import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import mongoose from 'mongoose';
import path from 'path';
import type {
  ActivityLog,
  Appointment,
  AuthUser,
  Doctor,
  Invoice,
  MedicalRecord,
  Patient,
  Prescription,
} from '../../src/types.ts';
import {
  ActivityLogModel,
  AppointmentModel,
  DoctorModel,
  InvoiceModel,
  MedicalRecordModel,
  PatientModel,
  PrescriptionModel,
  type StoredUser,
  UserModel,
} from './models.ts';
import { buildInitialSeed, type SeedBundle } from './seedData.ts';

interface LocalDatabaseFile extends SeedBundle {
  initialized: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'cliniccore.json');

export class ClinicDatabase {
  private engine: 'mongodb' | 'local' = 'local';
  private localData: LocalDatabaseFile = {
    initialized: false,
    users: [],
    doctors: [],
    patients: [],
    appointments: [],
    medicalRecords: [],
    prescriptions: [],
    invoices: [],
    activities: [],
  };

  async init(): Promise<void> {
    const mongoUri = process.env.MONGODB_URI?.trim();
    const isValidMongoUri =
      Boolean(mongoUri) &&
      (mongoUri!.startsWith('mongodb://') || mongoUri!.startsWith('mongodb+srv://'));

    if (isValidMongoUri) {
      try {
        await mongoose.connect(mongoUri!, {
          serverSelectionTimeoutMS: 2500,
          connectTimeoutMS: 2500,
        });
        this.engine = 'mongodb';
        console.log('[ClinicCore DB] Connected to MongoDB.');
      } catch {
        await mongoose.disconnect().catch(() => undefined);
        this.engine = 'local';
        console.log('[ClinicCore DB] MongoDB host unreachable; using local persistent store.');
      }
    } else {
      this.engine = 'local';
    }

    if (this.engine === 'local') {
      this.loadLocalFile();
    }

    // If ADMIN_PASSWORD (or legacy ADMIN_INITIAL_PASSWORD) is set in process.env and workspace is not initialized yet, auto-initialize securely.
    const envAdminPassword = (process.env.ADMIN_PASSWORD || process.env.ADMIN_INITIAL_PASSWORD)?.trim();
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'admin@cliniccore.in';
    const initialized = await this.isInitialized();

    if (envAdminPassword && envAdminPassword.length >= 8 && !initialized) {
      await this.bootstrapWorkspace({
        adminName: 'Meenakshi Sundaram',
        adminEmail: envAdminEmail,
        password: envAdminPassword,
      });
    } else if (initialized) {
      await this.syncEnvPredefinedAccounts();
    }
  }

  private async syncEnvPredefinedAccounts(): Promise<void> {
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const envDoctorEmail = process.env.DOCTOR_EMAIL?.trim().toLowerCase();
    const envReceptionistEmail = process.env.RECEPTIONIST_EMAIL?.trim().toLowerCase();

    if (envAdminEmail) {
      const adminUser = await this.findUserById('usr-admin-1');
      if (adminUser && adminUser.email.toLowerCase() !== envAdminEmail) {
        const collision = await this.findUserByEmail(envAdminEmail);
        if (!collision) {
          await this.updateUser('usr-admin-1', { email: envAdminEmail });
        }
      }
    }
    if (envDoctorEmail) {
      const docUser = await this.findUserById('usr-doc-101');
      if (docUser && docUser.email.toLowerCase() !== envDoctorEmail) {
        const collision = await this.findUserByEmail(envDoctorEmail);
        if (!collision) {
          await this.updateUser('usr-doc-101', { email: envDoctorEmail });
          await this.updateDoctor('doc-101', { email: envDoctorEmail });
        }
      }
    }
    if (envReceptionistEmail) {
      const recUser = await this.findUserById('usr-rec-1');
      if (recUser && recUser.email.toLowerCase() !== envReceptionistEmail) {
        const collision = await this.findUserByEmail(envReceptionistEmail);
        if (!collision) {
          await this.updateUser('usr-rec-1', { email: envReceptionistEmail });
        }
      }
    }
  }

  getEngine(): 'mongodb' | 'local' {
    return this.engine;
  }

  private loadLocalFile(): void {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LocalDatabaseFile>;
        this.localData = {
          initialized: Boolean(parsed.initialized && (parsed.users?.length ?? 0) > 0),
          users: parsed.users ?? [],
          doctors: parsed.doctors ?? [],
          patients: parsed.patients ?? [],
          appointments: parsed.appointments ?? [],
          medicalRecords: parsed.medicalRecords ?? [],
          prescriptions: parsed.prescriptions ?? [],
          invoices: parsed.invoices ?? [],
          activities: parsed.activities ?? [],
        };

        // One-time seamless migration if workspace was previously initialized with legacy US sample records
        const hasLegacyUsSeed = this.localData.doctors.some((d) =>
          d.licenseNumber?.startsWith('MD-CA-')
        );
        if (this.localData.initialized && hasLegacyUsSeed) {
          const existingAdmin =
            this.localData.users.find((u) => u.role === 'admin') ?? this.localData.users[0];
          if (existingAdmin?.passwordHash) {
            const migrated = buildInitialSeed(
              existingAdmin.passwordHash,
              existingAdmin.email,
              existingAdmin.name
            );
            this.localData = {
              initialized: true,
              ...migrated,
            };
            this.persistLocal();
          }
        }
      }
    } catch (err) {
      console.warn('[ClinicCore DB] Could not read local database file, starting fresh:', (err as Error).message);
    }
  }

  private persistLocal(): void {
    if (this.engine !== 'local') return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(this.localData, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  async isInitialized(): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const count = await UserModel.countDocuments();
      return count > 0;
    }
    return this.localData.initialized && this.localData.users.length > 0;
  }

  async bootstrapWorkspace(params: {
    adminName: string;
    adminEmail: string;
    password: string;
  }): Promise<AuthUser> {
    const alreadyInit = await this.isInitialized();
    if (alreadyInit) {
      throw new Error('ALREADY_INITIALIZED');
    }

    const passwordHash = await bcrypt.hash(params.password, 10);
    const envDoctorPass = process.env.DOCTOR_PASSWORD?.trim();
    const envReceptionistPass = process.env.RECEPTIONIST_PASSWORD?.trim();
    const doctorPasswordHash =
      envDoctorPass && envDoctorPass.length >= 8 ? await bcrypt.hash(envDoctorPass, 10) : passwordHash;
    const receptionistPasswordHash =
      envReceptionistPass && envReceptionistPass.length >= 8
        ? await bcrypt.hash(envReceptionistPass, 10)
        : passwordHash;

    const seed = buildInitialSeed(passwordHash, params.adminEmail.toLowerCase(), params.adminName.trim(), {
      doctorEmail: process.env.DOCTOR_EMAIL?.trim() || undefined,
      doctorPasswordHash,
      receptionistEmail: process.env.RECEPTIONIST_EMAIL?.trim() || undefined,
      receptionistPasswordHash,
    });

    if (this.engine === 'mongodb') {
      await Promise.all([
        UserModel.insertMany(seed.users),
        DoctorModel.insertMany(seed.doctors),
        PatientModel.insertMany(seed.patients),
        AppointmentModel.insertMany(seed.appointments),
        MedicalRecordModel.insertMany(seed.medicalRecords),
        PrescriptionModel.insertMany(seed.prescriptions),
        InvoiceModel.insertMany(seed.invoices),
        ActivityLogModel.insertMany(seed.activities),
      ]);
    } else {
      this.localData = {
        initialized: true,
        ...seed,
      };
      this.persistLocal();
    }

    return this.sanitizeUser(seed.users[0]);
  }

  sanitizeUser(user: StoredUser): AuthUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      doctorId: user.doctorId,
      department: user.department,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      active: user.active,
      createdAt: user.createdAt,
    };
  }

  generateId(prefix: string): string {
    return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
  }

  // ---- USERS ----
  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.toLowerCase().trim();
    if (this.engine === 'mongodb') {
      return UserModel.findOne({ email: normalized }).lean<StoredUser | null>();
    }
    return this.localData.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    if (this.engine === 'mongodb') {
      return UserModel.findOne({ id }).lean<StoredUser | null>();
    }
    return this.localData.users.find((u) => u.id === id) ?? null;
  }

  async listUsers(): Promise<AuthUser[]> {
    if (this.engine === 'mongodb') {
      const docs = await UserModel.find().sort({ createdAt: -1 }).lean<StoredUser[]>();
      return docs.map((u) => this.sanitizeUser(u));
    }
    return [...this.localData.users]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((u) => this.sanitizeUser(u));
  }

  async createUser(user: StoredUser): Promise<AuthUser> {
    if (this.engine === 'mongodb') {
      await UserModel.create(user);
      return this.sanitizeUser(user);
    }
    this.localData.users.unshift(user);
    this.persistLocal();
    return this.sanitizeUser(user);
  }

  async updateUser(id: string, patch: Partial<StoredUser>): Promise<AuthUser | null> {
    if (this.engine === 'mongodb') {
      const updated = await UserModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<StoredUser | null>();
      return updated ? this.sanitizeUser(updated) : null;
    }
    const idx = this.localData.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    this.localData.users[idx] = { ...this.localData.users[idx], ...patch };
    this.persistLocal();
    return this.sanitizeUser(this.localData.users[idx]);
  }

  async deleteUser(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await UserModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.users.length;
    this.localData.users = this.localData.users.filter((u) => u.id !== id);
    if (this.localData.users.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- DOCTORS ----
  async listDoctors(): Promise<Doctor[]> {
    if (this.engine === 'mongodb') {
      return DoctorModel.find().sort({ name: 1 }).lean<Doctor[]>();
    }
    return [...this.localData.doctors].sort((a, b) => a.name.localeCompare(b.name));
  }

  async findDoctorById(id: string): Promise<Doctor | null> {
    if (this.engine === 'mongodb') {
      return DoctorModel.findOne({ id }).lean<Doctor | null>();
    }
    return this.localData.doctors.find((d) => d.id === id) ?? null;
  }

  async createDoctor(doc: Doctor): Promise<Doctor> {
    if (this.engine === 'mongodb') {
      await DoctorModel.create(doc);
      return doc;
    }
    this.localData.doctors.push(doc);
    this.persistLocal();
    return doc;
  }

  async updateDoctor(id: string, patch: Partial<Doctor>): Promise<Doctor | null> {
    if (this.engine === 'mongodb') {
      return DoctorModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<Doctor | null>();
    }
    const idx = this.localData.doctors.findIndex((d) => d.id === id);
    if (idx === -1) return null;
    this.localData.doctors[idx] = { ...this.localData.doctors[idx], ...patch };
    this.persistLocal();
    return this.localData.doctors[idx];
  }

  async deleteDoctor(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await DoctorModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.doctors.length;
    this.localData.doctors = this.localData.doctors.filter((d) => d.id !== id);
    if (this.localData.doctors.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- PATIENTS ----
  async listPatients(): Promise<Patient[]> {
    if (this.engine === 'mongodb') {
      return PatientModel.find().sort({ createdAt: -1 }).lean<Patient[]>();
    }
    return [...this.localData.patients].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async findPatientById(id: string): Promise<Patient | null> {
    if (this.engine === 'mongodb') {
      return PatientModel.findOne({ id }).lean<Patient | null>();
    }
    return this.localData.patients.find((p) => p.id === id) ?? null;
  }

  async createPatient(patient: Patient): Promise<Patient> {
    if (this.engine === 'mongodb') {
      await PatientModel.create(patient);
      return patient;
    }
    this.localData.patients.unshift(patient);
    this.persistLocal();
    return patient;
  }

  async updatePatient(id: string, patch: Partial<Patient>): Promise<Patient | null> {
    if (this.engine === 'mongodb') {
      return PatientModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<Patient | null>();
    }
    const idx = this.localData.patients.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    this.localData.patients[idx] = { ...this.localData.patients[idx], ...patch };
    this.persistLocal();
    return this.localData.patients[idx];
  }

  async deletePatient(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await PatientModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.patients.length;
    this.localData.patients = this.localData.patients.filter((p) => p.id !== id);
    if (this.localData.patients.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- APPOINTMENTS ----
  async listAppointments(): Promise<Appointment[]> {
    if (this.engine === 'mongodb') {
      return AppointmentModel.find().sort({ date: -1, timeSlot: 1 }).lean<Appointment[]>();
    }
    return [...this.localData.appointments].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      return dateCmp !== 0 ? dateCmp : a.timeSlot.localeCompare(b.timeSlot);
    });
  }

  async findAppointmentById(id: string): Promise<Appointment | null> {
    if (this.engine === 'mongodb') {
      return AppointmentModel.findOne({ id }).lean<Appointment | null>();
    }
    return this.localData.appointments.find((a) => a.id === id) ?? null;
  }

  async createAppointment(apt: Appointment): Promise<Appointment> {
    if (this.engine === 'mongodb') {
      await AppointmentModel.create(apt);
      return apt;
    }
    this.localData.appointments.unshift(apt);
    this.persistLocal();
    return apt;
  }

  async updateAppointment(id: string, patch: Partial<Appointment>): Promise<Appointment | null> {
    if (this.engine === 'mongodb') {
      return AppointmentModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<Appointment | null>();
    }
    const idx = this.localData.appointments.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    this.localData.appointments[idx] = { ...this.localData.appointments[idx], ...patch };
    this.persistLocal();
    return this.localData.appointments[idx];
  }

  async deleteAppointment(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await AppointmentModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.appointments.length;
    this.localData.appointments = this.localData.appointments.filter((a) => a.id !== id);
    if (this.localData.appointments.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- MEDICAL RECORDS ----
  async listMedicalRecords(): Promise<MedicalRecord[]> {
    if (this.engine === 'mongodb') {
      return MedicalRecordModel.find().sort({ visitDate: -1, createdAt: -1 }).lean<MedicalRecord[]>();
    }
    return [...this.localData.medicalRecords].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async findMedicalRecordById(id: string): Promise<MedicalRecord | null> {
    if (this.engine === 'mongodb') {
      return MedicalRecordModel.findOne({ id }).lean<MedicalRecord | null>();
    }
    return this.localData.medicalRecords.find((r) => r.id === id) ?? null;
  }

  async createMedicalRecord(rec: MedicalRecord): Promise<MedicalRecord> {
    if (this.engine === 'mongodb') {
      await MedicalRecordModel.create(rec);
      return rec;
    }
    this.localData.medicalRecords.unshift(rec);
    this.persistLocal();
    return rec;
  }

  async updateMedicalRecord(id: string, patch: Partial<MedicalRecord>): Promise<MedicalRecord | null> {
    if (this.engine === 'mongodb') {
      return MedicalRecordModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<MedicalRecord | null>();
    }
    const idx = this.localData.medicalRecords.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    this.localData.medicalRecords[idx] = { ...this.localData.medicalRecords[idx], ...patch };
    this.persistLocal();
    return this.localData.medicalRecords[idx];
  }

  async deleteMedicalRecord(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await MedicalRecordModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.medicalRecords.length;
    this.localData.medicalRecords = this.localData.medicalRecords.filter((r) => r.id !== id);
    if (this.localData.medicalRecords.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- PRESCRIPTIONS ----
  async listPrescriptions(): Promise<Prescription[]> {
    if (this.engine === 'mongodb') {
      return PrescriptionModel.find().sort({ issuedDate: -1, createdAt: -1 }).lean<Prescription[]>();
    }
    return [...this.localData.prescriptions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async findPrescriptionById(id: string): Promise<Prescription | null> {
    if (this.engine === 'mongodb') {
      return PrescriptionModel.findOne({ id }).lean<Prescription | null>();
    }
    return this.localData.prescriptions.find((r) => r.id === id) ?? null;
  }

  async createPrescription(rx: Prescription): Promise<Prescription> {
    if (this.engine === 'mongodb') {
      await PrescriptionModel.create(rx);
      return rx;
    }
    this.localData.prescriptions.unshift(rx);
    this.persistLocal();
    return rx;
  }

  async updatePrescription(id: string, patch: Partial<Prescription>): Promise<Prescription | null> {
    if (this.engine === 'mongodb') {
      return PrescriptionModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<Prescription | null>();
    }
    const idx = this.localData.prescriptions.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    this.localData.prescriptions[idx] = { ...this.localData.prescriptions[idx], ...patch };
    this.persistLocal();
    return this.localData.prescriptions[idx];
  }

  async deletePrescription(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await PrescriptionModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.prescriptions.length;
    this.localData.prescriptions = this.localData.prescriptions.filter((r) => r.id !== id);
    if (this.localData.prescriptions.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- INVOICES ----
  async listInvoices(): Promise<Invoice[]> {
    if (this.engine === 'mongodb') {
      return InvoiceModel.find().sort({ issuedDate: -1, createdAt: -1 }).lean<Invoice[]>();
    }
    return [...this.localData.invoices].sort((a, b) => b.issuedDate.localeCompare(a.issuedDate));
  }

  async findInvoiceById(id: string): Promise<Invoice | null> {
    if (this.engine === 'mongodb') {
      return InvoiceModel.findOne({ id }).lean<Invoice | null>();
    }
    return this.localData.invoices.find((i) => i.id === id) ?? null;
  }

  async createInvoice(inv: Invoice): Promise<Invoice> {
    if (this.engine === 'mongodb') {
      await InvoiceModel.create(inv);
      return inv;
    }
    this.localData.invoices.unshift(inv);
    this.persistLocal();
    return inv;
  }

  async updateInvoice(id: string, patch: Partial<Invoice>): Promise<Invoice | null> {
    if (this.engine === 'mongodb') {
      return InvoiceModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean<Invoice | null>();
    }
    const idx = this.localData.invoices.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    this.localData.invoices[idx] = { ...this.localData.invoices[idx], ...patch };
    this.persistLocal();
    return this.localData.invoices[idx];
  }

  async deleteInvoice(id: string): Promise<boolean> {
    if (this.engine === 'mongodb') {
      const res = await InvoiceModel.deleteOne({ id });
      return res.deletedCount > 0;
    }
    const before = this.localData.invoices.length;
    this.localData.invoices = this.localData.invoices.filter((i) => i.id !== id);
    if (this.localData.invoices.length !== before) {
      this.persistLocal();
      return true;
    }
    return false;
  }

  // ---- ACTIVITY LOGS ----
  async listActivities(limit = 50): Promise<ActivityLog[]> {
    if (this.engine === 'mongodb') {
      return ActivityLogModel.find().sort({ createdAt: -1 }).limit(limit).lean<ActivityLog[]>();
    }
    return [...this.localData.activities]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async logActivity(entry: Omit<ActivityLog, 'id' | 'createdAt'>): Promise<ActivityLog> {
    const activity: ActivityLog = {
      id: this.generateId('act'),
      createdAt: new Date().toISOString(),
      ...entry,
    };
    if (this.engine === 'mongodb') {
      await ActivityLogModel.create(activity);
    } else {
      this.localData.activities.unshift(activity);
      if (this.localData.activities.length > 200) {
        this.localData.activities = this.localData.activities.slice(0, 200);
      }
      this.persistLocal();
    }
    return activity;
  }
}

export const db = new ClinicDatabase();
