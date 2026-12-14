export type UserRole = 'admin' | 'doctor' | 'receptionist';

export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'checked_in'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type AppointmentType =
  | 'OPD Consultation'
  | 'Follow-up Review'
  | 'Master Health Checkup'
  | 'Lab / Scan Review'
  | 'Urgent OPD'
  | 'Vaccination';

export type PaymentStatus = 'paid' | 'pending' | 'partial' | 'overdue' | 'void';

export type PaymentMethod = 'UPI' | 'Cash' | 'Card' | 'Insurance' | 'Bank Transfer';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  doctorId?: string;
  department?: string;
  phone?: string;
  avatarUrl?: string;
  active: boolean;
  createdAt: string;
}

export interface DayAvailability {
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
  startTime: string; // e.g. "09:00"
  endTime: string;   // e.g. "17:00"
  enabled: boolean;
}

export interface Doctor {
  id: string;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  specialization: string;
  department: string;
  licenseNumber: string;
  consultationFee: number;
  roomNumber: string;
  bio: string;
  avatarUrl?: string;
  availability: DayAvailability[];
  status: 'active' | 'on_leave' | 'inactive';
  createdAt: string;
}

export interface Patient {
  id: string;
  mrn: string; // Medical Record Number e.g. CC-10421
  firstName: string;
  lastName: string;
  dateOfBirth: string; // YYYY-MM-DD
  gender: 'Female' | 'Male' | 'Non-binary' | 'Other';
  bloodGroup: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'Unknown';
  email: string;
  phone: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  insuranceProvider: string;
  insurancePolicyNumber: string;
  allergies: string[];
  chronicConditions: string[];
  primaryDoctorId?: string;
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface Appointment {
  id: string;
  appointmentNumber: string; // e.g. APT-2041
  patientId: string;
  doctorId: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:mm (24h)
  durationMinutes: number;
  type: AppointmentType;
  reason: string;
  status: AppointmentStatus;
  roomNumber?: string;
  checkedInAt?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  // Populated display helpers from API
  patientName?: string;
  patientMrn?: string;
  doctorName?: string;
  doctorSpecialization?: string;
}

export interface Vitals {
  bloodPressure?: string;
  heartRate?: number;
  temperatureC?: number;
  respiratoryRate?: number;
  oxygenSaturation?: number;
  weightKg?: number;
}

export interface MedicalRecord {
  id: string;
  patientId: string;
  doctorId: string;
  appointmentId?: string;
  visitDate: string; // YYYY-MM-DD
  chiefComplaint: string;
  diagnosisCode: string; // ICD-10 e.g. I10
  diagnosis: string;
  consultationNotes: string;
  treatmentPlan: string;
  vitals: Vitals;
  followUpDate?: string;
  createdAt: string;
  updatedAt: string;
  // Populated display helpers
  patientName?: string;
  patientMrn?: string;
  doctorName?: string;
  doctorSpecialization?: string;
}

export interface MedicationItem {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface Prescription {
  id: string;
  rxNumber: string; // e.g. RX-8821
  patientId: string;
  doctorId: string;
  medicalRecordId?: string;
  issuedDate: string; // YYYY-MM-DD
  medications: MedicationItem[];
  notes?: string;
  status: 'active' | 'dispensed' | 'cancelled';
  createdAt: string;
  // Populated display helpers
  patientName?: string;
  patientMrn?: string;
  doctorName?: string;
  doctorLicense?: string;
}

export interface InvoiceLineItem {
  description: string;
  category: 'Consultation' | 'Procedure' | 'Diagnostics' | 'Medication' | 'Facility';
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string; // e.g. INV-2026-0412
  patientId: string;
  doctorId?: string;
  appointmentId?: string;
  issuedDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  items: InvoiceLineItem[];
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discount: number;
  totalAmount: number;
  amountPaid: number;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  notes?: string;
  createdAt: string;
  // Populated display helpers
  patientName?: string;
  patientMrn?: string;
  doctorName?: string;
}

export interface ActivityLog {
  id: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: 'patient' | 'doctor' | 'appointment' | 'medical_record' | 'prescription' | 'invoice' | 'staff';
  summary: string;
  createdAt: string;
}

export interface AuthStatusResponse {
  initialized: boolean;
  dbEngine: 'mongodb' | 'local';
  hasEnvAdminOverride: boolean;
}

export interface AdminDashboardStats {
  role: 'admin';
  kpis: {
    totalPatients: number;
    activeDoctors: number;
    todayAppointments: number;
    monthlyAppointments: number;
    monthlyRevenue: number;
    outstandingBalance: number;
    completionRate: number;
    checkedInNow: number;
  };
  dailyAppointments: Array<{
    date: string;
    label: string;
    total: number;
    completed: number;
    cancelled: number;
  }>;
  monthlyRevenueTrend: Array<{
    month: string;
    revenue: number;
    appointments: number;
  }>;
  departmentBreakdown: Array<{
    department: string;
    appointments: number;
    revenue: number;
  }>;
  recentActivities: ActivityLog[];
  todaySchedule: Appointment[];
}

export interface DoctorDashboardStats {
  role: 'doctor';
  doctor: Doctor | null;
  kpis: {
    todayTotal: number;
    waitingCheckIn: number;
    inConsultation: number;
    completedToday: number;
    assignedPatients: number;
    activePrescriptions: number;
  };
  todayAppointments: Appointment[];
  upcomingAppointments: Appointment[];
  recentRecords: MedicalRecord[];
}

export interface ReceptionistDashboardStats {
  role: 'receptionist';
  kpis: {
    todayAppointments: number;
    checkedInCount: number;
    pendingArrival: number;
    completedToday: number;
    totalPatients: number;
    pendingInvoices: number;
  };
  todaySchedule: Appointment[];
  recentPatients: Patient[];
  doctorsOnDuty: Array<{
    id: string;
    name: string;
    specialization: string;
    roomNumber: string;
    status: string;
    todayCount: number;
    avatarUrl?: string;
  }>;
}

export type DashboardStats =
  | AdminDashboardStats
  | DoctorDashboardStats
  | ReceptionistDashboardStats;
