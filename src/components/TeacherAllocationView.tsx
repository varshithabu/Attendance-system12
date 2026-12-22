import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { TeacherAssignment, TeacherRecord } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ToastBanner } from './ToastBanner';

interface DropdownOption {
  id?: number;
  name: string;
  code?: string;
  number?: number;
}

export function TeacherAllocationView() {
  const [allocations, setAllocations] = useState<TeacherAssignment[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [academicYears, setAcademicYears] = useState<DropdownOption[]>([]);
  const [departments, setDepartments] = useState<DropdownOption[]>([]);
  const [yearsOfStudy, setYearsOfStudy] = useState<DropdownOption[]>([]);
  const [semesters, setSemesters] = useState<DropdownOption[]>([]);
  const [sections, setSections] = useState<DropdownOption[]>([]);
  const [subjects, setSubjects] = useState<DropdownOption[]>([]);
  const [classTypes, setClassTypes] = useState<DropdownOption[]>([]);

  const [teacherId, setTeacherId] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [department, setDepartment] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('');
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classType, setClassType] = useState('Theory');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TeacherAssignment | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const [allocRes, tRes, ayRes, dRes, ctRes] = await Promise.all([
        apiRequest<{ allocations: TeacherAssignment[] }>('/api/allocations'),
        apiRequest<{ teachers: TeacherRecord[] }>('/api/teachers'),
        apiRequest<{ academicYears: DropdownOption[] }>('/api/dropdowns/academic-years'),
        apiRequest<{ departments: DropdownOption[] }>('/api/dropdowns/departments'),
        apiRequest<{ classTypes: DropdownOption[] }>('/api/dropdowns/class-types'),
      ]);
      setAllocations(allocRes.allocations);
      setTeachers(tRes.teachers);
      setAcademicYears(ayRes.academicYears);
      setDepartments(dRes.departments);
      setClassTypes(ctRes.classTypes);

      if (tRes.teachers.length) setTeacherId((prev) => prev || String(tRes.teachers[0].id));
      if (ayRes.academicYears.length) setAcademicYear((prev) => prev || ayRes.academicYears[0].name);
      if (dRes.departments.length) {
        setDepartment((prev) => prev || (dRes.departments[0].code || dRes.departments[0].name));
      }
      if (ctRes.classTypes.length) setClassType((prev) => prev || ctRes.classTypes[0].name);
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load allocations.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  // Dependent: Department -> Years of Study
  useEffect(() => {
    if (!department) return;
    apiRequest<{ yearsOfStudy: DropdownOption[] }>(`/api/dropdowns/years-of-study?department=${encodeURIComponent(department)}`)
      .then((res) => {
        setYearsOfStudy(res.yearsOfStudy);
        setYearOfStudy((prev) =>
          res.yearsOfStudy.length && !res.yearsOfStudy.some((y) => y.name === prev)
            ? res.yearsOfStudy[1]?.name || res.yearsOfStudy[0].name
            : prev
        );
      })
      .catch(() => {});
  }, [department]);

  // Dependent: Year of Study -> Semesters
  useEffect(() => {
    if (!department || !yearOfStudy) return;
    apiRequest<{ semesters: DropdownOption[] }>(
      `/api/dropdowns/semesters?department=${encodeURIComponent(department)}&yearOfStudy=${encodeURIComponent(yearOfStudy)}`
    )
      .then((res) => {
        setSemesters(res.semesters);
        setSemester((prev) =>
          res.semesters.length && !res.semesters.some((s) => String(s.number) === prev)
            ? String(res.semesters[0].number)
            : prev
        );
      })
      .catch(() => {});
  }, [department, yearOfStudy]);

  // Dependent: Department + Semester -> Sections & Subjects
  useEffect(() => {
    if (!department || !semester) return;
    apiRequest<{ sections: DropdownOption[] }>(
      `/api/dropdowns/sections?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}`
    )
      .then((res) => {
        setSections(res.sections);
        setSection((prev) =>
          res.sections.length && !res.sections.some((s) => s.name === prev)
            ? res.sections[0].name
            : prev
        );
      })
      .catch(() => {});

    apiRequest<{ subjects: DropdownOption[] }>(
      `/api/dropdowns/subjects?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}`
    )
      .then((res) => {
        setSubjects(res.subjects);
        if (res.subjects.length) setSubjectId(String(res.subjects[0].id));
        else setSubjectId('');
      })
      .catch(() => {});
  }, [department, semester]);

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    if (!teacherId || !subjectId) {
      setToast({ kind: 'error', message: 'Select a teacher and an available subject for that department & semester.' });
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/allocations', {
        method: 'POST',
        body: {
          teacherId: Number(teacherId),
          academicYear,
          department,
          yearOfStudy,
          semester: Number(semester),
          section,
          subjectId: Number(subjectId),
          classType,
        },
      });
      setToast({ kind: 'success', message: res.message });
      await loadBase();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Allocation failed.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget?.id) return;
    try {
      const res = await apiRequest<{ message: string }>(`/api/allocations/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      setToast({ kind: 'success', message: res.message });
      await loadBase();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not remove allocation.' });
    }
  }

  return (
    <div className="space-y-6">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      <form onSubmit={handleAssign} className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Assign Teacher to Subject &amp; Class
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600">Teacher</label>
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.facultyId})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Academic Year</label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {academicYears.map((y) => (
                <option key={y.name} value={y.name}>{y.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Department</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {departments.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Year of Study</label>
            <select
              value={yearOfStudy}
              onChange={(e) => setYearOfStudy(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {yearsOfStudy.map((y) => (
                <option key={y.name} value={y.name}>{y.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {semesters.map((s) => (
                <option key={s.number} value={s.number}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Section</label>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {sections.map((s) => (
                <option key={s.name} value={s.name}>Section {s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {subjects.length === 0 ? (
                <option value="">No subjects for this dept/sem</option>
              ) : (
                subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Class Type</label>
            <select
              value={classType}
              onChange={(e) => setClassType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {classTypes.map((ct) => (
                <option key={ct.name} value={ct.name}>{ct.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={saving || !subjectId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{saving ? 'Assigning...' : 'Add Allocation'}</span>
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Active Teacher Subject Allocations
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Teacher</th>
                <th className="px-5 py-3">Academic Year</th>
                <th className="px-5 py-3">Department</th>
                <th className="px-5 py-3">Class</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">Loading...</td></tr>
              ) : allocations.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">No allocations yet.</td></tr>
              ) : (
                allocations.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {a.teacherName} <span className="font-mono text-xs text-slate-400">· {a.facultyId}</span>
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">{a.academicYear}</td>
                    <td className="px-5 py-3 text-slate-700">{a.department}</td>
                    <td className="px-5 py-3 text-slate-700">Sem {a.semester} - Sec {a.section}</td>
                    <td className="px-5 py-3">
                      <span className="font-mono text-xs font-semibold text-slate-800">{a.subjectCode}</span>{' '}
                      <span>{a.subjectName}</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{a.classType || 'Theory'}</td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(a)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove teacher allocation?"
        message={
          deleteTarget
            ? `Unassign ${deleteTarget.teacherName} from ${deleteTarget.subjectCode} (${deleteTarget.department} Sem ${deleteTarget.semester} Sec ${deleteTarget.section})?`
            : ''
        }
        confirmLabel="Remove"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
