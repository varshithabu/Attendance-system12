import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Save, UserCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuthUser } from '../types';
import { ToastBanner } from './ToastBanner';

export function SettingsView() {
  const [institutionName, setInstitutionName] = useState('');
  const [threshold, setThreshold] = useState('75');
  const [defaultAcademicYear, setDefaultAcademicYear] = useState('2026–2027');
  const [academicYears, setAcademicYears] = useState<Array<{ name: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ settings: Record<string, string> }>('/api/settings'),
      apiRequest<{ academicYears: Array<{ name: string }> }>('/api/dropdowns/academic-years'),
    ])
      .then(([sRes, ayRes]) => {
        setInstitutionName(sRes.settings.institution_name || '');
        setThreshold(sRes.settings.attendance_threshold || '75');
        setDefaultAcademicYear(sRes.settings.default_academic_year || '2026–2027');
        setAcademicYears(ayRes.academicYears);
      })
      .catch((err) => setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load settings.' }));
  }, []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/settings', {
        method: 'PUT',
        body: {
          institution_name: institutionName,
          attendance_threshold: threshold,
          default_academic_year: defaultAcademicYear,
        },
      });
      setToast({ kind: 'success', message: res.message });
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not save settings.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl space-y-5">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}
      <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">Academic Settings</h2>
        <div>
          <label className="block text-sm font-medium text-slate-700">Institution Name</label>
          <input type="text" value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Minimum Attendance Eligibility (%)</label>
          <input type="number" min={1} max={100} value={threshold} onChange={(e) => setThreshold(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Default Academic Year</label>
          <select value={defaultAcademicYear} onChange={(e) => setDefaultAcademicYear(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {academicYears.map((y) => <option key={y.name} value={y.name}>{y.name}</option>)}
          </select>
        </div>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          <Save className="h-4 w-4" />
          <span>{saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </form>
    </div>
  );
}

export function ProfileView({
  user,
  onUserUpdated,
}: {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone || '');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string; user: AuthUser }>('/api/profile', {
        method: 'PUT',
        body: { fullName, phone },
      });
      onUserUpdated(res.user);
      setToast({ kind: 'success', message: res.message });
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not update profile.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl space-y-5">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}
      <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700">
          <UserCircle2 className="h-7 w-7" />
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">{user.fullName}</h2>
          <p className="text-sm text-slate-500">
            {user.role.toUpperCase()} · {user.email}
            {user.facultyId ? ` · ${user.facultyId}` : ''}
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">Update Profile Details</h3>
        <div>
          <label className="block text-sm font-medium text-slate-700">Full Name</label>
          <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Email (read-only)</label>
          <input type="email" disabled value={user.email} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500" />
        </div>
        {user.role !== 'admin' && (
          <div>
            <label className="block text-sm font-medium text-slate-700">Phone Number</label>
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        )}
        <button type="submit" disabled={saving} className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
}

export function ChangePasswordView() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setToast({ kind: 'error', message: 'New password and confirmation do not match.' });
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/profile/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setToast({ kind: 'success', message: res.message });
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not change password.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-lg space-y-5">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}
      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-blue-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">Change Password</h2>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Current Password</label>
          <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">New Password (min 6 characters)</label>
          <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">Confirm New Password</label>
          <input type="password" required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" disabled={saving} className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          {saving ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
