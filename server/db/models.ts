import mongoose, { Schema, type Model } from 'mongoose';
import type {
  ActivityLog,
  Appointment,
  Doctor,
  Invoice,
  MedicalRecord,
  Patient,
  Prescription,
  UserRole,
} from '../../src/types.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  doctorId?: string;
  department?: string;
  phone?: string;
  avatarUrl?: string;
  active: boolean;
  createdAt: string;
}

const UserSchema = new Schema<StoredUser>(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'doctor', 'receptionist'], required: true },
    doctorId: { type: String },
    department: { type: String },
    phone: { type: String },
    avatarUrl: { type: String },
    active: { type: Boolean, default: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const DayAvailabilitySchema = new Schema(
  {
    day: { type: String, enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    enabled: { type: Boolean, default: true },
  },
  { _id: false }
);

const DoctorSchema = new Schema<Doctor>(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    specialization: { type: String, required: true },
    department: { type: String, required: true },
    licenseNumber: { type: String, required: true },
    consultationFee: { type: Number, required: true, min: 0 },
    roomNumber: { type: String, required: true },
    bio: { type: String, default: '' },
    avatarUrl: { type: String },
    availability: { type: [DayAvailabilitySchema], default: [] },
    status: { type: String, enum: ['active', 'on_leave', 'inactive'], default: 'active' },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const PatientSchema = new Schema<Patient>(
  {
    id: { type: String, required: true, unique: true, index: true },
    mrn: { type: String, required: true, unique: true, index: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    dateOfBirth: { type: String, required: true },
    gender: { type: String, enum: ['Female', 'Male', 'Non-binary', 'Other'], required: true },
    bloodGroup: {
      type: String,
      enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'],
      default: 'Unknown',
    },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true },
    address: { type: String, default: '' },
    emergencyContactName: { type: String, default: '' },
    emergencyContactPhone: { type: String, default: '' },
    insuranceProvider: { type: String, default: 'Self-Pay' },
    insurancePolicyNumber: { type: String, default: '' },
    allergies: { type: [String], default: [] },
    chronicConditions: { type: [String], default: [] },
    primaryDoctorId: { type: String },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const AppointmentSchema = new Schema<Appointment>(
  {
    id: { type: String, required: true, unique: true, index: true },
    appointmentNumber: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    timeSlot: { type: String, required: true },
    durationMinutes: { type: Number, default: 30 },
    type: { type: String, required: true },
    reason: { type: String, required: true },
    status: {
      type: String,
      enum: ['scheduled', 'confirmed', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'no_show'],
      default: 'scheduled',
    },
    roomNumber: { type: String },
    checkedInAt: { type: String },
    notes: { type: String },
    createdBy: { type: String, required: true },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const MedicalRecordSchema = new Schema<MedicalRecord>(
  {
    id: { type: String, required: true, unique: true, index: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true, index: true },
    appointmentId: { type: String },
    visitDate: { type: String, required: true },
    chiefComplaint: { type: String, required: true },
    diagnosisCode: { type: String, required: true },
    diagnosis: { type: String, required: true },
    consultationNotes: { type: String, required: true },
    treatmentPlan: { type: String, required: true },
    vitals: {
      bloodPressure: String,
      heartRate: Number,
      temperatureC: Number,
      respiratoryRate: Number,
      oxygenSaturation: Number,
      weightKg: Number,
    },
    followUpDate: { type: String },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false }
);

const MedicationItemSchema = new Schema(
  {
    name: { type: String, required: true },
    dosage: { type: String, required: true },
    frequency: { type: String, required: true },
    duration: { type: String, required: true },
    instructions: { type: String, default: '' },
  },
  { _id: false }
);

const PrescriptionSchema = new Schema<Prescription>(
  {
    id: { type: String, required: true, unique: true, index: true },
    rxNumber: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String, required: true, index: true },
    medicalRecordId: { type: String },
    issuedDate: { type: String, required: true },
    medications: { type: [MedicationItemSchema], required: true },
    notes: { type: String },
    status: { type: String, enum: ['active', 'dispensed', 'cancelled'], default: 'active' },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const InvoiceItemSchema = new Schema(
  {
    description: { type: String, required: true },
    category: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    total: { type: Number, required: true },
  },
  { _id: false }
);

const InvoiceSchema = new Schema<Invoice>(
  {
    id: { type: String, required: true, unique: true, index: true },
    invoiceNumber: { type: String, required: true, unique: true },
    patientId: { type: String, required: true, index: true },
    doctorId: { type: String },
    appointmentId: { type: String },
    issuedDate: { type: String, required: true },
    dueDate: { type: String, required: true },
    items: { type: [InvoiceItemSchema], required: true },
    subtotal: { type: Number, required: true },
    taxRate: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    amountPaid: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: ['paid', 'pending', 'partial', 'overdue', 'void'],
      default: 'pending',
    },
    paymentMethod: { type: String },
    paidAt: { type: String },
    notes: { type: String },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const ActivityLogSchema = new Schema<ActivityLog>(
  {
    id: { type: String, required: true, unique: true, index: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ['admin', 'doctor', 'receptionist'], required: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    summary: { type: String, required: true },
    createdAt: { type: String, required: true, index: true },
  },
  { versionKey: false }
);

export const UserModel: Model<StoredUser> =
  mongoose.models.User || mongoose.model<StoredUser>('User', UserSchema);
export const DoctorModel: Model<Doctor> =
  mongoose.models.Doctor || mongoose.model<Doctor>('Doctor', DoctorSchema);
export const PatientModel: Model<Patient> =
  mongoose.models.Patient || mongoose.model<Patient>('Patient', PatientSchema);
export const AppointmentModel: Model<Appointment> =
  mongoose.models.Appointment || mongoose.model<Appointment>('Appointment', AppointmentSchema);
export const MedicalRecordModel: Model<MedicalRecord> =
  mongoose.models.MedicalRecord || mongoose.model<MedicalRecord>('MedicalRecord', MedicalRecordSchema);
export const PrescriptionModel: Model<Prescription> =
  mongoose.models.Prescription || mongoose.model<Prescription>('Prescription', PrescriptionSchema);
export const InvoiceModel: Model<Invoice> =
  mongoose.models.Invoice || mongoose.model<Invoice>('Invoice', InvoiceSchema);
export const ActivityLogModel: Model<ActivityLog> =
  mongoose.models.ActivityLog || mongoose.model<ActivityLog>('ActivityLog', ActivityLogSchema);
