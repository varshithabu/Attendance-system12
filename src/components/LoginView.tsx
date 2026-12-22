import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, GraduationCap, ShieldCheck, UserCheck, Users, AlertCircle } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AuthUser, UserRole } from '../types';

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser) => void;
}

const ROLE_OPTIONS: Array<{ id: UserRole; label: string; icon: typeof ShieldCheck }> = [
  { id: 'admin', label: 'Admin', icon: ShieldCheck },
  { id: 'teacher', label: 'Teacher', icon: UserCheck },
  { id: 'student', label: 'Student', icon: Users },
];

const DEMO_ACCOUNTS: Array<{ role: UserRole; label: string; email: string; password: string }> = [
  { role: 'admin', label: 'Admin', email: 'admin@example.com', password: 'Admin@123' },
  { role: 'teacher', label: 'Teacher', email: 'teacher@example.com', password: 'Teacher@123' },
  { role: 'student', label: 'Student', email: 'student@example.com', password: 'Student@123' },
];

export function LoginView({ onLoginSuccess }: LoginViewProps) {
  const [role, setRole] = useState<UserRole>('admin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      setError('Please enter both username/email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password, role },
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid login credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  function applyDemo(demo: (typeof DEMO_ACCOUNTS)[number]) {
    setRole(demo.role);
    setIdentifier(demo.email);
    setPassword(demo.password);
    setError('');
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto grid min-h-screen max-w-[1440px] grid-cols-1 lg:grid-cols-12">
        {/* Left Academic Identity Panel */}
        <section className="relative flex flex-col justify-between bg-blue-700 px-8 py-10 text-white lg:col-span-5 lg:px-14 lg:py-14">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15">
              <GraduationCap className="h-6 w-6 text-white" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">
              Campus Attendance
            </span>
          </div>

          <div className="my-12 max-w-md lg:my-0">
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              Student Attendance Management System
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-blue-100 sm:text-base">
              Record daily classroom attendance, track subject-wise percentages automatically,
              and generate printable reports from a single academic portal.
            </p>

            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/20 pt-6">
              <div>
                <div className="font-mono text-xl font-semibold tabular-nums">3</div>
                <div className="mt-0.5 text-xs text-blue-100">User Roles</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold tabular-nums">75%</div>
                <div className="mt-0.5 text-xs text-blue-100">Eligibility Rule</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold tabular-nums">CSV</div>
                <div className="mt-0.5 text-xs text-blue-100">Report Export</div>
              </div>
            </div>
          </div>

          <div className="text-xs text-blue-100/90">
            Department Academic Records Portal · Role-Based Access
          </div>
        </section>

        {/* Right Login Form Panel */}
        <section className="flex flex-col items-center justify-center px-6 py-12 lg:col-span-7 lg:px-14">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900">Sign in to continue</h2>
              <p className="mt-1.5 text-sm text-slate-500">
                Select your role and enter your account credentials.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-7 space-y-5" noValidate>
              {/* Role Selection */}
              <div>
                <label className="block text-sm font-medium text-slate-700">Role</label>
                <div
                  className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1"
                  role="radiogroup"
                  aria-label="Select user role"
                >
                  {ROLE_OPTIONS.map((item) => {
                    const Icon = item.icon;
                    const active = role === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          setRole(item.id);
                          setError('');
                        }}
                        className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                          active
                            ? 'bg-white text-blue-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Username or Email */}
              <div>
                <label htmlFor="login-identifier" className="block text-sm font-medium text-slate-700">
                  Username or email
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    role === 'admin'
                      ? 'admin@example.com'
                      : role === 'teacher'
                        ? 'teacher@example.com'
                        : 'student@example.com'
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              {/* Password */}
              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:text-slate-700"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Login'}
              </button>
            </form>

            {/* Demo Account Shortcuts */}
            <div className="mt-8 border-t border-slate-100 pt-6">
              <p className="text-xs font-medium text-slate-500">Demo accounts (click to autofill)</p>
              <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/70">
                {DEMO_ACCOUNTS.map((demo) => (
                  <button
                    key={demo.role}
                    type="button"
                    onClick={() => applyDemo(demo)}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition-colors hover:bg-blue-50/70"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">{demo.label}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="font-mono text-slate-600">{demo.email}</span>
                    </div>
                    <span className="font-mono text-slate-500">{demo.password}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-6 max-w-md text-center text-xs text-slate-500">
            Interactive preview running on Node.js with persistent SQLite storage.
          </p>
        </section>
      </div>
    </div>
  );
}
