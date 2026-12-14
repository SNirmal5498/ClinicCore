import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Stethoscope,
  User,
  UserCheck,
} from 'lucide-react';
import React, { useState } from 'react';
import type { AuthStatusResponse, AuthUser, UserRole } from '../types';
import { ApiError, apiRequest, setAuthToken } from '../lib/api';

interface AuthScreenProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (user: AuthUser) => void;
  onRefreshStatus: () => Promise<void>;
}

const SIGNUP_ROLE_OPTIONS: Array<{ value: UserRole; label: string; hint: string }> = [
  {
    value: 'receptionist',
    label: 'Receptionist',
    hint: 'Patients, bookings, check-in & billing',
  },
  {
    value: 'doctor',
    label: 'Doctor',
    hint: 'Consultations, medical notes & prescriptions',
  },
  {
    value: 'admin',
    label: 'Admin',
    hint: 'Full clinic, staff, billing & reports',
  },
];

export function AuthScreen({ authStatus, onAuthenticated, onRefreshStatus }: AuthScreenProps) {
  const isSetupMode = !authStatus.initialized;
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  const [signupRole, setSignupRole] = useState<UserRole>('receptionist');
  const [fullName, setFullName] = useState(isSetupMode ? 'Meenakshi Sundaram' : '');
  const [email, setEmail] = useState(isSetupMode ? 'admin@cliniccore.in' : '');
  const [phone, setPhone] = useState('');
  const [specialization, setSpecialization] = useState('General Medicine');
  const [department, setDepartment] = useState('General Medicine & OPD');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [consultationFee, setConsultationFee] = useState('500');
  const [adminAccessCode, setAdminAccessCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchMode(nextMode: 'login' | 'signup') {
    setAuthMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setAdminAccessCode('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isSetupMode) {
      if (password.length < 8) {
        setError('Workspace password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/bootstrap', {
          method: 'POST',
          body: { adminName: fullName.trim(), adminEmail: email.trim(), password },
        });
        setAuthToken(res.token);
        await onRefreshStatus();
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to initialize workspace.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (authMode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (signupRole === 'admin' && !adminAccessCode.trim()) {
        setError('Enter the Clinic Admin Access Code to create an Admin account.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/signup', {
          method: 'POST',
          body: {
            name: fullName.trim(),
            email: email.trim(),
            phone: phone.trim() || undefined,
            password,
            role: signupRole,
            adminAccessCode: signupRole === 'admin' ? adminAccessCode.trim() : undefined,
            specialization: signupRole === 'doctor' ? specialization.trim() || 'General Medicine' : undefined,
            department: signupRole === 'doctor' ? department.trim() || 'General Medicine & OPD' : undefined,
            licenseNumber: signupRole === 'doctor' ? licenseNumber.trim() || undefined : undefined,
            consultationFee: signupRole === 'doctor' ? Number(consultationFee) || 500 : undefined,
          },
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to create account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed. Verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  const isSignUp = !isSetupMode && authMode === 'signup';
  const selectedRoleMeta = SIGNUP_ROLE_OPTIONS.find((r) => r.value === signupRole);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Brand & Clinical Governance Column */}
      <div className="lg:w-[44%] xl:w-[42%] bg-indigo-950 text-white px-5 py-6 sm:px-8 sm:py-8 lg:px-14 lg:py-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Stethoscope className="h-5 w-5" />
            </div>
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
              ClinicCore
            </span>
          </div>

          <div className="mt-4 lg:mt-14 max-w-md">
            <h1 className="font-display text-xl sm:text-2xl lg:text-4xl font-semibold tracking-tight leading-tight text-white [text-wrap:balance]">
              Centralized clinical operations for modern medical practices.
            </h1>
            <p className="mt-2 lg:mt-4 text-xs sm:text-sm leading-relaxed text-indigo-200">
              Manage doctors, patient charts, OPD appointments, prescriptions, and Rupee billing inside a role-isolated workspace.
            </p>
          </div>

          <div className="hidden lg:block mt-12 space-y-6 border-t border-indigo-800/70 pt-8 max-w-md">
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-300" />
              <div>
                <h2 className="text-sm font-semibold text-white">Role-Isolated Clinical Access</h2>
                <p className="mt-1 text-xs leading-relaxed text-indigo-200/90">
                  Administrators manage doctors, staff, billing, and reports; doctors manage consultations and prescriptions; receptionists handle patients, scheduling, check-in, and invoicing.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-300" />
              <div>
                <h2 className="text-sm font-semibold text-white">Authenticated Backend & Audit Trail</h2>
                <p className="mt-1 text-xs leading-relaxed text-indigo-200/90">
                  Every API endpoint verifies signed JWT tokens, bcrypt-hashed credentials, and strict per-role permissions before returning or modifying clinic data.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="hidden lg:block mt-12 text-xs text-indigo-300/80">
          ClinicCore Medical Administration · Tamil Nadu Healthcare Practice Management
        </p>
      </div>

      {/* Right Authentication Form */}
      <div className="flex-1 flex items-start lg:items-center justify-center px-4 py-6 sm:px-6 sm:py-10 lg:px-14">
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
            {!isSetupMode && (
              <div className="mb-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                    authMode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors ${
                    authMode === 'signup'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
              {isSetupMode
                ? 'Initialize ClinicCore Workspace'
                : isSignUp
                ? 'Create your account'
                : 'Sign in to ClinicCore'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {isSetupMode
                ? 'Set your clinic workspace password to create your Administrator account.'
                : isSignUp
                ? 'Select your role and create an account to access your dashboard.'
                : 'Enter your email and password to access your role dashboard.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {/* Role selector on Create Account */}
              {isSignUp && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Account Role</label>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {SIGNUP_ROLE_OPTIONS.map((opt) => {
                      const active = signupRole === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setSignupRole(opt.value);
                            setError(null);
                          }}
                          className={`min-h-[42px] rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {selectedRoleMeta && (
                    <p className="mt-1.5 text-[11px] text-slate-500">{selectedRoleMeta.hint}</p>
                  )}
                </div>
              )}

              {(isSetupMode || isSignUp) && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700">
                    {isSetupMode ? 'Administrator Full Name' : signupRole === 'doctor' ? 'Doctor Full Name' : 'Full Name'}
                  </label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={signupRole === 'doctor' ? 'Dr. Senthil Kumar' : 'Enter your full name'}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700">
                  {isSetupMode ? 'Administrator Email' : 'Email Address'}
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@cliniccore.in"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                  />
                </div>
              </div>

              {isSignUp && (
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-700">
                    Mobile Number <span className="text-slate-400 font-normal">(optional)</span>
                  </label>
                  <div className="relative mt-1.5">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98400 00000"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>
                </div>
              )}

              {/* Doctor-specific fields */}
              {isSignUp && signupRole === 'doctor' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                  <div>
                    <label htmlFor="doc-spec" className="block text-[11px] font-medium text-slate-700">
                      Specialization
                    </label>
                    <input
                      id="doc-spec"
                      type="text"
                      required
                      value={specialization}
                      onChange={(e) => setSpecialization(e.target.value)}
                      placeholder="Cardiology / General Medicine"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="doc-dept" className="block text-[11px] font-medium text-slate-700">
                      Department
                    </label>
                    <input
                      id="doc-dept"
                      type="text"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="General Medicine & OPD"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="doc-tnmc" className="block text-[11px] font-medium text-slate-700">
                      TNMC Reg # <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      id="doc-tnmc"
                      type="text"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="TNMC-95120"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="doc-fee" className="block text-[11px] font-medium text-slate-700">
                      OPD Fee (₹)
                    </label>
                    <input
                      id="doc-fee"
                      type="number"
                      min={0}
                      value={consultationFee}
                      onChange={(e) => setConsultationFee(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Admin access verification */}
              {isSignUp && signupRole === 'admin' && (
                <div>
                  <label htmlFor="admin-access-code" className="block text-xs font-medium text-slate-700">
                    Clinic Admin Access Code
                  </label>
                  <div className="relative mt-1.5">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="admin-access-code"
                      type="password"
                      required
                      value={adminAccessCode}
                      onChange={(e) => setAdminAccessCode(e.target.value)}
                      placeholder="Enter ADMIN_INVITE_CODE or workspace admin password"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Verified on the server against <span className="font-mono">ADMIN_INVITE_CODE</span> or <span className="font-mono">ADMIN_PASSWORD</span>.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700">
                  {isSetupMode
                    ? 'Create Workspace Password (min 8 characters)'
                    : isSignUp
                    ? 'Password (min 8 characters)'
                    : 'Password'}
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isSetupMode || isSignUp ? 8 : 1}
                    autoComplete={isSetupMode || isSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSetupMode || isSignUp ? 'Enter a strong password' : 'Enter your password'}
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {(isSetupMode || isSignUp) && (
                <div>
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-700">
                    Confirm Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                {submitting
                  ? isSetupMode
                    ? 'Provisioning ClinicCore...'
                    : isSignUp
                    ? 'Creating account...'
                    : 'Signing in...'
                  : isSetupMode
                  ? 'Initialize Workspace & Sign In'
                  : isSignUp
                  ? `Create ${selectedRoleMeta?.label ?? ''} Account`
                  : 'Sign In'}
              </button>
            </form>

            {!isSetupMode && (
              <div className="mt-6 border-t border-slate-200 pt-5 text-center text-xs text-slate-500">
                {isSignUp ? (
                  <p>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Sign in
                    </button>
                  </p>
                ) : (
                  <p>
                    New to ClinicCore?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Create an account
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
