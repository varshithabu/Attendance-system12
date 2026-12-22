import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { SubjectRecord, TeacherRecord } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ToastBanner } from './ToastBanner';

interface DropdownOpt {
  code?: string;
  name: string;
  number?: number;
}

export function SubjectsView() {
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [departments, setDepartments] = useState<DropdownOpt[]>([]);
  const [semesters, setSemesters] = useState<DropdownOpt[]>([]);
  const [sections, setSections] = useState<DropdownOpt[]>([]);
  const [classTypes, setClassTypes] = useState<DropdownOpt[]>([]);

  const [deptFilter, setDeptFilter] = useState('');
  const [semFilter, setSemFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SubjectRecord | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [semester, setSemester] = useState(4);
  const [subjectType, setSubjectType] = useState('Theory');
  const [credits, setCredits] = useState(4);
  const [teacherId, setTeacherId] = useState('');
  const [sectionChoice, setSectionChoice] = useState('BOTH');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SubjectRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (deptFilter) params.set('department', deptFilter);
      if (semFilter) params.set('semester', semFilter);
      const [sRes, tRes, dRes, semRes, secRes, ctRes] = await Promise.all([
        apiRequest<{ subjects: SubjectRecord[] }>(`/api/subjects?${params.toString()}`),
        apiRequest<{ teachers: TeacherRecord[] }>('/api/teachers'),
        apiRequest<{ departments: DropdownOpt[] }>('/api/dropdowns/departments'),
        apiRequest<{ semesters: DropdownOpt[] }>('/api/dropdowns/semesters'),
        apiRequest<{ sections: DropdownOpt[] }>('/api/dropdowns/sections'),
        apiRequest<{ classTypes: DropdownOpt[] }>('/api/dropdowns/class-types'),
      ]);
      setSubjects(sRes.subjects);
      setTeachers(tRes.teachers);
      setDepartments(dRes.departments);
      setSemesters(semRes.semesters);
      setSections(secRes.sections);
      setClassTypes(ctRes.classTypes);
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load subjects.' });
    } finally {
      setLoading(false);
    }
  }, [deptFilter, semFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = subjects.filter((s) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
  });

  function openAdd() {
    setEditing(null);
    setName('');
    setCode('');
    setDepartment(deptFilter || departments[0]?.code || 'CSE');
    setSemester(semFilter ? Number(semFilter) : 4);
    setSubjectType('Theory');
    setCredits(4);
    setTeacherId('');
    setSectionChoice('BOTH');
    setModalOpen(true);
  }

  function openEdit(sub: SubjectRecord) {
    setEditing(sub);
    setName(sub.name);
    setCode(sub.code);
    setDepartment(sub.department);
    setSemester(sub.semester);
    setSubjectType(sub.subjectType || 'Theory');
    setCredits(sub.credits || 4);
    setTeacherId(sub.assignedTeachers[0] ? String(sub.assignedTeachers[0].teacherId) : '');
    const secs = new Set(sub.assignedTeachers.map((a) => a.section));
    if (secs.has('A') && secs.has('B')) setSectionChoice('BOTH');
    else if (secs.has('B')) setSectionChoice('B');
    else setSectionChoice('A');
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        code,
        department,
        semester,
        subjectType,
        credits,
        teacherId: teacherId ? Number(teacherId) : null,
        sections: sectionChoice === 'BOTH' ? ['A', 'B'] : [sectionChoice],
        updateTeacherAssignment: Boolean(editing),
      };
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/subjects/${editing.id}`, {
          method: 'PUT',
          body: payload,
        });
        setToast({ kind: 'success', message: res.message });
      } else {
        const res = await apiRequest<{ message: string }>('/api/subjects', {
          method: 'POST',
          body: payload,
        });
        setToast({ kind: 'success', message: res.message });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not save subject.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/subjects/${deleteTarget.id}`, { method: 'DELETE' });
      setToast({ kind: 'success', message: res.message });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not delete subject.' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject code or name"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">All Departments</option>
            {departments.map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
          </select>
          <select value={semFilter} onChange={(e) => setSemFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">All Semesters</option>
            {semesters.map((s) => <option key={s.number} value={s.number}>{s.name}</option>)}
          </select>
        </div>
        <button type="button" onClick={openAdd} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
          <Plus className="h-4 w-4" />
          <span>Add Subject</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Code</th>
                <th className="px-5 py-3">Subject Name</th>
                <th className="px-5 py-3">Dept / Sem</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3 text-right">Credits</th>
                <th className="px-5 py-3">Assigned Teacher</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">Loading subjects...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No subjects match your filter.</td></tr>
              ) : (
                filtered.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">{sub.code}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{sub.name}</td>
                    <td className="px-5 py-3 text-slate-700">{sub.department} · Sem {sub.semester}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{sub.subjectType || 'Theory'}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">{sub.credits ?? 4}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {sub.assignedTeachers.length === 0 ? (
                        <span className="text-slate-400">Unassigned</span>
                      ) : (
                        sub.assignedTeachers.map((at, i) => (
                          <div key={i}>{at.teacherName} <span className="text-slate-400">· Sec {at.section}</span></div>
                        ))
                      )}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button type="button" onClick={() => openEdit(sub)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          <Edit3 className="h-3.5 w-3.5" /><span>Edit</span>
                        </button>
                        <button type="button" onClick={() => setDeleteTarget(sub)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50">
                          <Trash2 className="h-3.5 w-3.5" /><span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs text-slate-500">
          Showing <span className="font-mono font-semibold">{filtered.length}</span> subject(s)
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-lg font-semibold text-slate-900">{editing ? 'Edit Subject' : 'Add Subject'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-slate-700">Subject Name</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Subject Code</label>
                <input type="text" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Type</label>
                  <select value={subjectType} onChange={(e) => setSubjectType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                    {classTypes.map((ct) => <option key={ct.name} value={ct.name}>{ct.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Credits</label>
                  <input type="number" min={1} max={10} required value={credits} onChange={(e) => setCredits(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Department</label>
                <select value={department} onChange={(e) => setDepartment(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  {departments.map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Semester</label>
                <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  {semesters.map((s) => <option key={s.number} value={s.number}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Assigned Teacher</label>
                <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="">Unassigned</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Sections</label>
                <select value={sectionChoice} onChange={(e) => setSectionChoice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="BOTH">Sections A &amp; B</option>
                  {sections.map((s) => (
                    <option key={s.name} value={s.name}>Section {s.name} only</option>
                  ))}
                </select>
              </div>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete subject?"
        message={deleteTarget ? `Remove ${deleteTarget.code} (${deleteTarget.name}) and any linked attendance sessions?` : ''}
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
