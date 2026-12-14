import { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { AdminDashboard } from './components/dashboards/AdminDashboard';
import { DoctorDashboard } from './components/dashboards/DoctorDashboard';
import { ReceptionistDashboard } from './components/dashboards/ReceptionistDashboard';
import { Layout, type NavSection } from './components/Layout';
import { AppointmentsModule } from './components/modules/AppointmentsModule';
import { BillingModule } from './components/modules/BillingModule';
import { DoctorsModule } from './components/modules/DoctorsModule';
import { MedicalRecordsModule } from './components/modules/MedicalRecordsModule';
import { PatientsModule } from './components/modules/PatientsModule';
import { PrescriptionsModule } from './components/modules/PrescriptionsModule';
import { ReportsModule } from './components/modules/ReportsModule';
import { ApiError, apiRequest, setAuthToken } from './lib/api';
import type { Appointment, AuthStatusResponse, AuthUser, DashboardStats } from './types';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Cross-module workflow signals (e.g. jump from dashboard directly into create modal)
  const [createSignal, setCreateSignal] = useState<{ section: NavSection; seq: number } | null>(null);
  const [prefillRecordApt, setPrefillRecordApt] = useState<Appointment | null>(null);
  const [prefillRxApt, setPrefillRxApt] = useState<Appointment | null>(null);
  const [inspectPatientId, setInspectPatientId] = useState<string | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    try {
      setStatusError(null);
      const status = await apiRequest<AuthStatusResponse>('/auth/status');
      setAuthStatus(status);
    } catch (err) {
      setStatusError(err instanceof ApiError ? err.message : 'Unable to reach ClinicCore backend.');
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  const fetchDashboardStats = useCallback(async () => {
    if (!user) return;
    setStatsLoading(true);
    try {
      const stats = await apiRequest<DashboardStats>('/dashboard/stats');
      setDashboardStats(stats);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
      }
    } finally {
      setStatsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void fetchDashboardStats();
    }
  }, [user, fetchDashboardStats]);

  function handleAuthenticated(authenticatedUser: AuthUser) {
    setUser(authenticatedUser);
    setActiveSection('overview');
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setDashboardStats(null);
    setCreateSignal(null);
    setActiveSection('overview');
  }

  function handleSelectSection(section: NavSection) {
    setCreateSignal(null);
    setActiveSection(section);
  }

  function triggerQuickAction(section: NavSection) {
    setActiveSection(section);
    setCreateSignal((prev) => ({ section, seq: (prev?.seq ?? 0) + 1 }));
  }

  function handleOpenClinicalNote(apt: Appointment) {
    setCreateSignal(null);
    setPrefillRecordApt(apt);
    setActiveSection('medical-records');
  }

  function handleOpenPrescription(apt: Appointment) {
    setCreateSignal(null);
    setPrefillRxApt(apt);
    setActiveSection('prescriptions');
  }

  function handleInspectPatient(patientId: string) {
    setCreateSignal(null);
    setInspectPatientId(patientId);
    setActiveSection('patients');
  }

  if (!authStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center">
          {statusError ? (
            <>
              <p className="font-display text-base font-semibold text-slate-900">
                Connection Unavailable
              </p>
              <p className="mt-2 text-xs text-slate-500">{statusError}</p>
              <button
                type="button"
                onClick={() => void fetchAuthStatus()}
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Retry Connection
              </button>
            </>
          ) : (
            <p className="text-sm text-slate-600">Loading ClinicCore...</p>
          )}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
        onRefreshStatus={fetchAuthStatus}
      />
    );
  }

  // Contextual top-bar primary CTA strictly tailored by role and current section
  let primaryAction: { label: string; onClick: () => void } | undefined;
  if (activeSection === 'overview') {
    if (user.role === 'admin' || user.role === 'receptionist') {
      primaryAction = {
        label: 'Book Appointment',
        onClick: () => triggerQuickAction('appointments'),
      };
    } else if (user.role === 'doctor') {
      primaryAction = {
        label: 'Add Consultation Note',
        onClick: () => triggerQuickAction('medical-records'),
      };
    }
  }

  return (
    <Layout
      user={user}
      activeSection={activeSection}
      onSelectSection={handleSelectSection}
      onSignOut={handleSignOut}
      primaryAction={primaryAction}
    >
      {activeSection === 'overview' && (
        <>
          {statsLoading || !dashboardStats ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
                ))}
              </div>
              <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : dashboardStats.role === 'admin' ? (
            <AdminDashboard stats={dashboardStats} onNavigate={handleSelectSection} />
          ) : dashboardStats.role === 'doctor' ? (
            <DoctorDashboard
              stats={dashboardStats}
              onRefresh={fetchDashboardStats}
              onNavigate={handleSelectSection}
              onOpenClinicalNote={handleOpenClinicalNote}
              onOpenPrescription={handleOpenPrescription}
              onInspectPatient={handleInspectPatient}
            />
          ) : (
            <ReceptionistDashboard
              stats={dashboardStats}
              onRefresh={fetchDashboardStats}
              onNavigate={handleSelectSection}
              onQuickRegisterPatient={() => triggerQuickAction('patients')}
              onQuickBookAppointment={() => triggerQuickAction('appointments')}
            />
          )}
        </>
      )}

      {activeSection === 'appointments' && (
        <AppointmentsModule
          user={user}
          openCreateSignal={createSignal?.section === 'appointments' ? createSignal.seq : undefined}
          onDataChanged={() => void fetchDashboardStats()}
          onOpenClinicalNote={user.role === 'doctor' ? handleOpenClinicalNote : undefined}
          onOpenPrescription={user.role === 'doctor' ? handleOpenPrescription : undefined}
        />
      )}

      {activeSection === 'patients' && (
        <PatientsModule
          user={user}
          openCreateSignal={createSignal?.section === 'patients' ? createSignal.seq : undefined}
          inspectPatientId={inspectPatientId}
          onClearInspect={() => setInspectPatientId(null)}
          onDataChanged={() => void fetchDashboardStats()}
        />
      )}

      {activeSection === 'doctors' && user.role === 'admin' && (
        <DoctorsModule
          currentUser={user}
          openCreateSignal={createSignal?.section === 'doctors' ? createSignal.seq : undefined}
          onDataChanged={() => void fetchDashboardStats()}
        />
      )}

      {activeSection === 'medical-records' && (user.role === 'admin' || user.role === 'doctor') && (
        <MedicalRecordsModule
          user={user}
          prefillAppointment={prefillRecordApt}
          onClearPrefill={() => setPrefillRecordApt(null)}
          openCreateSignal={createSignal?.section === 'medical-records' ? createSignal.seq : undefined}
          onDataChanged={() => void fetchDashboardStats()}
        />
      )}

      {activeSection === 'prescriptions' && (user.role === 'admin' || user.role === 'doctor') && (
        <PrescriptionsModule
          user={user}
          prefillAppointment={prefillRxApt}
          onClearPrefill={() => setPrefillRxApt(null)}
          openCreateSignal={createSignal?.section === 'prescriptions' ? createSignal.seq : undefined}
          onDataChanged={() => void fetchDashboardStats()}
        />
      )}

      {activeSection === 'billing' && (user.role === 'admin' || user.role === 'receptionist') && (
        <BillingModule
          openCreateSignal={createSignal?.section === 'billing' ? createSignal.seq : undefined}
          onDataChanged={() => void fetchDashboardStats()}
        />
      )}

      {activeSection === 'reports' && user.role === 'admin' && <ReportsModule />}
    </Layout>
  );
}
