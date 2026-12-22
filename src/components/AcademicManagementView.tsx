import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Building2, CalendarRange, Check, Edit3, Layers, LayoutGrid, Plus, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  AcademicYearRecord,
  DepartmentRecord,
  SectionRecord,
  SemesterRecord,
} from '../types';
import { ToastBanner } from './ToastBanner';

type Mode = 'overview' | 'departments' | 'years' | 'semesters' | 'sections';

interface AcademicManagementViewProps {
  mode: Mode;
  onNavigate?: (pageId: string) => void;
}

export function AcademicManagementView({ mode, onNavigate }: AcademicManagementViewProps) {
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [years, setYears] = useState<AcademicYearRecord[]>([]);
  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Department modal
  const [deptModal, setDeptModal] = useState(false);
  const [editDept, setEditDept] = useState<DepartmentRecord | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');

  // Academic year input
  const [newYear, setNewYear] = useState('');
  // Section input
  const [newSection, setNewSection] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, yRes, semRes, secRes] = await Promise.all([
        apiRequest<{ departments: DepartmentRecord[] }>('/api/departments'),
        apiRequest<{ academicYears: AcademicYearRecord[] }>('/api/academic-years'),
        apiRequest<{ semesters: SemesterRecord[] }>('/api/semesters'),
        apiRequest<{ sections: SectionRecord[] }>('/api/sections'),
      ]);
      setDepartments(dRes.departments);
      setYears(yRes.academicYears);
      setSemesters(semRes.semesters);
      setSections(secRes.sections);
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to load academic settings.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveDepartment(e: FormEvent) {
    e.preventDefault();
    setToast(null);
    try {
      if (editDept) {
        const res = await apiRequest<{ message: string }>(`/api/departments/${editDept.id}`, {
          method: 'PUT',
          body: { name: deptName, code: deptCode, active: editDept.active },
        });
        setToast({ kind: 'success', message: res.message });
      } else {
        const res = await apiRequest<{ message: string }>('/api/departments', {
          method: 'POST',
          body: { name: deptName, code: deptCode },
        });
        setToast({ kind: 'success', message: res.message });
      }
      setDeptModal(false);
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not save department.' });
    }
  }

  async function toggleDepartment(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/departments/${id}/toggle`, {
        method: 'PATCH',
      });
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Update failed.' });
    }
  }

  async function addYear(e: FormEvent) {
    e.preventDefault();
    if (!newYear.trim()) return;
    try {
      const res = await apiRequest<{ message: string }>('/api/academic-years', {
        method: 'POST',
        body: { name: newYear.trim() },
      });
      setNewYear('');
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not add academic year.' });
    }
  }

  async function setCurrentYear(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/academic-years/${id}/current`, {
        method: 'PATCH',
      });
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not update academic year.' });
    }
  }

  async function toggleYear(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/academic-years/${id}/toggle`, {
        method: 'PATCH',
      });
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not update academic year.' });
    }
  }

  async function toggleSemester(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/semesters/${id}/toggle`, {
        method: 'PATCH',
      });
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not update semester.' });
    }
  }

  async function addSection(e: FormEvent) {
    e.preventDefault();
    if (!newSection.trim()) return;
    try {
      const res = await apiRequest<{ message: string }>('/api/sections', {
        method: 'POST',
        body: { name: newSection.trim().toUpperCase() },
      });
      setNewSection('');
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not add section.' });
    }
  }

  async function toggleSection(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/sections/${id}/toggle`, {
        method: 'PATCH',
      });
      setToast({ kind: 'success', message: res.message });
      await loadAll();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not update section.' });
    }
  }

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      {toast && (
        <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />
      )}

      {mode === 'overview' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Active Departments',
              count: departments.filter((d) => d.active).length,
              total: `${departments.length} total`,
              target: 'departments',
              icon: Building2,
            },
            {
              label: 'Academic Years',
              count: years.filter((y) => y.active).length,
              total: years.find((y) => y.isCurrent)?.name || '—',
              target: 'academic-years',
              icon: CalendarRange,
            },
            {
              label: 'Active Semesters',
              count: semesters.filter((s) => s.active).length,
              total: 'Year 1 – Year 4',
              target: 'semesters',
              icon: Layers,
            },
            {
              label: 'Active Sections',
              count: sections.filter((s) => s.active).length,
              total: `${sections.map((s) => s.name).join(', ')}`,
              target: 'sections',
              icon: LayoutGrid,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => onNavigate?.(card.target)}
                className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/30"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">{card.label}</span>
                  <Icon className="h-4 w-4 text-blue-700" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {card.count}
                </div>
                <div className="mt-1 truncate text-xs text-slate-500">{card.total}</div>
              </button>
            );
          })}
        </div>
      )}

      {(mode === 'overview' || mode === 'departments') && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">Departments</h2>
              <p className="text-xs text-slate-500">
                Active departments appear dynamically across all dropdown menus.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditDept(null);
                setDeptName('');
                setDeptCode('');
                setDeptModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-4 w-4" />
              <span>Add Department</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Code</th>
                  <th className="px-6 py-3">Department Name</th>
                  <th className="px-6 py-3 text-right">Students</th>
                  <th className="px-6 py-3 text-right">Subjects</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departments.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-800">
                      {d.code}
                    </td>
                    <td className="px-6 py-3 font-medium text-slate-900">{d.name}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                      {d.studentCount ?? 0}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                      {d.subjectCount ?? 0}
                    </td>
                    <td className="px-6 py-3 text-xs font-semibold">
                      <span className={d.active ? 'text-emerald-700' : 'text-slate-400'}>
                        {d.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditDept(d);
                            setDeptName(d.name);
                            setDeptCode(d.code);
                            setDeptModal(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleDepartment(d.id)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                            d.active
                              ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {d.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {mode === 'years' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <form onSubmit={addYear} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1 max-w-xs">
              <label className="block text-xs font-medium text-slate-600">New Academic Year</label>
              <input
                type="text"
                required
                value={newYear}
                onChange={(e) => setNewYear(e.target.value)}
                placeholder="2028–2029"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Add Academic Year
            </button>
          </form>

          <div className="overflow-x-auto border-t border-slate-100 pt-4">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Academic Year</th>
                  <th className="px-5 py-3">Default</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {years.map((y) => (
                  <tr key={y.id}>
                    <td className="px-5 py-3 font-mono font-semibold text-slate-900">{y.name}</td>
                    <td className="px-5 py-3 text-xs font-semibold text-blue-700">
                      {y.isCurrent ? (
                        <span className="inline-flex items-center gap-1">
                          <Check className="h-3.5 w-3.5" /> Current
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold">
                      <span className={y.active ? 'text-emerald-700' : 'text-slate-400'}>
                        {y.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {!y.isCurrent && (
                          <button
                            type="button"
                            onClick={() => setCurrentYear(y.id)}
                            className="rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                          >
                            Set Current
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleYear(y.id)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {y.active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {mode === 'semesters' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Semesters &amp; Year of Study Mapping
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Semester</th>
                  <th className="px-6 py-3">Year of Study</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {semesters.map((s) => (
                  <tr key={s.id}>
                    <td className="px-6 py-3 font-medium text-slate-900">{s.name}</td>
                    <td className="px-6 py-3 text-slate-600">{s.yearOfStudyName}</td>
                    <td className="px-6 py-3 text-xs font-semibold">
                      <span className={s.active ? 'text-emerald-700' : 'text-slate-400'}>
                        {s.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSemester(s.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {s.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {mode === 'sections' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <form onSubmit={addSection} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] max-w-xs flex-1">
              <label className="block text-xs font-medium text-slate-600">Add Section</label>
              <input
                type="text"
                required
                value={newSection}
                onChange={(e) => setNewSection(e.target.value.toUpperCase())}
                placeholder="G"
                maxLength={5}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Add Section
            </button>
          </form>

          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3 md:grid-cols-6">
            {sections.map((sec) => (
              <div
                key={sec.id}
                className="flex flex-col items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-4"
              >
                <span className="font-display text-lg font-bold text-slate-900">
                  Section {sec.name}
                </span>
                <span className={`text-xs font-semibold ${sec.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {sec.active ? 'Active' : 'Inactive'}
                </span>
                <button
                  type="button"
                  onClick={() => toggleSection(sec.id)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {sec.active ? 'Disable' : 'Enable'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Department Add/Edit Modal */}
      {deptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                {editDept ? 'Edit Department' : 'Add Department'}
              </h3>
              <button
                type="button"
                onClick={() => setDeptModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={saveDepartment} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Department Name</label>
                <input
                  type="text"
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="Computer Science and Engineering"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Short Code</label>
                <input
                  type="text"
                  required
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                  placeholder="CSE"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeptModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
