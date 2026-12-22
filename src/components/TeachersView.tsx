import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit3, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { SubjectRecord, TeacherRecord } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ToastBanner } from './ToastBanner';

interface AssignmentDraft {
  subjectId: number;
  department: string;
  semester: number;
  section: string;
}

export function TeachersView() {
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [departments, setDepartments] = useState<Array<{ code: string; name: string }>>([]);
  const [sections, setSections] = useState<Array<{ name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherRecord | null>(null);
  const [name, setName] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [phone, setPhone] = useState('');
  const [assignments, setAssignments] = useState<AssignmentDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const [draftSubjectId, setDraftSubjectId] = useState<number>(0);
  const [draftSection, setDraftSection] = useState('A');

  const [deleteTarget, setDeleteTarget] = useState<TeacherRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, sRes, dRes, secRes] = await Promise.all([
        apiRequest<{ teachers: TeacherRecord[] }>('/api/teachers'),
        apiRequest<{ subjects: SubjectRecord[] }>('/api/subjects'),
        apiRequest<{ departments: Array<{ code: string; name: string }> }>('/api/dropdowns/departments'),
        apiRequest<{ sections: Array<{ name: string }> }>('/api/dropdowns/sections'),
      ]);
      setTeachers(tRes.teachers);
      setSubjects(sRes.subjects);
      setDepartments(dRes.departments);
      setSections(secRes.sections);
      if (sRes.subjects.length > 0) {
        setDraftSubjectId((prev) => prev || sRes.subjects[0].id);
      }
      if (dRes.departments.length > 0) {
        setDepartment((prev) => prev || dRes.departments[0].code);
      }
      if (secRes.sections.length > 0) {
        setDraftSection((prev) => prev || secRes.sections[0].name);
      }
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to load teachers.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openAdd() {
    setEditing(null);
    setName('');
    setFacultyId('');
    setEmail('');
    setDepartment('CSE');
    setPhone('');
    setAssignments([]);
    if (subjects.length > 0) setDraftSubjectId(subjects[0].id);
    setDraftSection('A');
    setModalOpen(true);
  }

  function openEdit(t: TeacherRecord) {
    setEditing(t);
    setName(t.name);
    setFacultyId(t.facultyId);
    setEmail(t.email);
    setDepartment(t.department);
    setPhone(t.phone);
    setAssignments(
      t.assignments.map((a) => ({
        subjectId: a.subjectId,
        department: a.department,
        semester: a.semester,
        section: a.section,
      }))
    );
    if (subjects.length > 0) setDraftSubjectId(subjects[0].id);
    setDraftSection('A');
    setModalOpen(true);
  }

  function addAssignment() {
    const sub = subjects.find((s) => s.id === draftSubjectId);
    if (!sub) return;
    const exists = assignments.some(
      (a) =>
        a.subjectId === sub.id &&
        a.department === sub.department &&
        a.semester === sub.semester &&
        a.section === draftSection
    );
    if (exists) return;
    setAssignments((prev) => [
      ...prev,
      {
        subjectId: sub.id,
        department: sub.department,
        semester: sub.semester,
        section: draftSection,
      },
    ]);
  }

  function removeAssignment(index: number) {
    setAssignments((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setToast(null);
    try {
      const payload = { name, facultyId, email, department, phone, assignments };
      if (editing) {
        const res = await apiRequest<{ message: string }>(`/api/teachers/${editing.id}`, {
          method: 'PUT',
          body: payload,
        });
        setToast({ kind: 'success', message: res.message });
      } else {
        const res = await apiRequest<{ message: string }>('/api/teachers', {
          method: 'POST',
          body: payload,
        });
        setToast({ kind: 'success', message: res.message });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not save teacher.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/teachers/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setToast({ kind: 'success', message: res.message });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not delete teacher.',
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {toast && (
        <ToastBanner
          kind={toast.kind}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-600">
          Manage faculty records and assign subjects and class sections.
        </p>
        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
        >
          <Plus className="h-4 w-4" />
          <span>Add Teacher</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Faculty ID</th>
                <th className="px-5 py-3">Teacher Name</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Department</th>
                <th className="px-5 py-3">Assigned Subjects</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6} className="px-5 py-4">
                      <div className="h-4 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : teachers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    No teachers found. Click Add Teacher to create a faculty record.
                  </td>
                </tr>
              ) : (
                teachers.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {t.facultyId}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                      {t.name}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{t.email}</td>
                    <td className="px-5 py-3.5 text-slate-700">{t.department}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {t.assignments.length === 0 ? (
                        <span className="text-slate-400">None assigned</span>
                      ) : (
                        <div className="space-y-1">
                          {t.assignments.map((a, i) => (
                            <div key={i}>
                              <span className="font-mono font-semibold text-slate-700">
                                {a.subjectCode}
                              </span>{' '}
                              {a.subjectName} · Sem {a.semester} Sec {a.section}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Teacher Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 id="teacher-modal-title" className="font-display text-lg font-semibold text-slate-900">
                {editing ? 'Edit Teacher' : 'Add Teacher'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">Teacher Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Prof. Anjali Menon"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Faculty ID</label>
                  <input
                    type="text"
                    required
                    value={facultyId}
                    onChange={(e) => setFacultyId(e.target.value.toUpperCase())}
                    placeholder="FAC004"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Department</label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.code} — {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="teacher.name@example.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9845011204"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              {/* Assign Subjects */}
              <div className="border-t border-slate-100 pt-4">
                <label className="block text-sm font-medium text-slate-700">Assign Subjects</label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    value={draftSubjectId}
                    onChange={(e) => setDraftSubjectId(Number(e.target.value))}
                    className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.code} — {sub.name} (Sem {sub.semester})
                      </option>
                    ))}
                  </select>
                  <select
                    value={draftSection}
                    onChange={(e) => setDraftSection(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    {sections.map((s) => (
                      <option key={s.name} value={s.name}>
                        Section {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addAssignment}
                    className="whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
                  >
                    Assign
                  </button>
                </div>

                {assignments.length > 0 && (
                  <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/70">
                    {assignments.map((a, idx) => {
                      const sub = subjects.find((s) => s.id === a.subjectId);
                      return (
                        <li key={idx} className="flex items-center justify-between px-3 py-2 text-xs">
                          <span className="text-slate-700">
                            <span className="font-mono font-semibold">{sub?.code}</span>{' '}
                            {sub?.name} · {a.department} Sem {a.semester} Section {a.section}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeAssignment(idx)}
                            className="text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Teacher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete teacher record?"
        message={
          deleteTarget
            ? `This will permanently remove ${deleteTarget.name} (${deleteTarget.facultyId}) and their subject assignments.`
            : ''
        }
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
