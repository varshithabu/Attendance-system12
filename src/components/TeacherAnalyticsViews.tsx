import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ShortageRow, TeacherAssignment } from '../types';
import { ProgressBar } from './ProgressBar';
import { ToastBanner } from './ToastBanner';

export function TeacherAssignedView({ mode }: { mode: 'subjects' | 'classes' }) {
  const [allocations, setAllocations] = useState<TeacherAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ allocations: TeacherAssignment[] }>('/api/allocations')
      .then((res) => setAllocations(res.allocations))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load assignments.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  if (error) return <ToastBanner kind="error" message={error} onDismiss={() => setError('')} />;

  if (mode === 'subjects') {
    const uniqueSubjects = Array.from(
      new Map(allocations.map((a) => [`${a.subjectId}`, a])).values()
    );
    return (
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">My Assigned Subjects</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Subject Code</th>
                <th className="px-6 py-3">Subject Name</th>
                <th className="px-6 py-3">Department</th>
                <th className="px-6 py-3">Semester</th>
                <th className="px-6 py-3">Class Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {uniqueSubjects.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-8 text-center text-slate-500">No subjects assigned yet.</td></tr>
              ) : (
                uniqueSubjects.map((a) => (
                  <tr key={a.subjectId}>
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-800">{a.subjectCode}</td>
                    <td className="px-6 py-3 font-medium text-slate-900">{a.subjectName}</td>
                    <td className="px-6 py-3 text-slate-700">{a.department}</td>
                    <td className="px-6 py-3 font-mono">Sem {a.semester}</td>
                    <td className="px-6 py-3 text-slate-600">{a.classType || 'Theory'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {allocations.length === 0 ? (
        <div className="col-span-full rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No classes assigned to your account yet.
        </div>
      ) : (
        allocations.map((a) => (
          <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="font-mono text-xs font-semibold text-blue-700">{a.subjectCode}</div>
            <h3 className="mt-1 font-display text-base font-semibold text-slate-900">{a.subjectName}</h3>
            <p className="mt-2 text-sm text-slate-600">
              {a.department} · Semester {a.semester} · Section {a.section}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {a.academicYear || '2026–2027'} · {a.classType || 'Theory'}
            </p>
          </div>
        ))
      )}
    </div>
  );
}

interface SubjectWiseRow {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  department: string;
  semester: number;
  section: string;
  totalSessions: number;
  totalRecords: number;
  present: number;
  absent: number;
  percentage: number;
}

export function SubjectWiseView() {
  const [rows, setRows] = useState<SubjectWiseRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ rows: SubjectWiseRow[] }>('/api/teacher/subject-wise')
      .then((res) => setRows(res.rows))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-6 py-4">
        <h2 className="font-display text-base font-semibold text-slate-900">Subject-Wise Attendance Summary</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="px-5 py-3">Code</th>
              <th className="px-5 py-3">Subject</th>
              <th className="px-5 py-3">Class</th>
              <th className="px-5 py-3 text-right">Sessions</th>
              <th className="px-5 py-3 text-right">Present</th>
              <th className="px-5 py-3 text-right">Absent</th>
              <th className="px-5 py-3">Attendance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">Loading...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">No attendance recorded yet.</td></tr>
            ) : (
              rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-5 py-3 font-mono text-xs font-semibold">{r.subjectCode}</td>
                  <td className="px-5 py-3 font-medium text-slate-900">{r.subjectName}</td>
                  <td className="px-5 py-3 text-slate-600">{r.department} S{r.semester}-{r.section}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{r.totalSessions}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-emerald-700">{r.present}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-red-700">{r.absent}</td>
                  <td className="px-5 py-3"><ProgressBar percentage={r.percentage} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StudentWiseView() {
  const [rows, setRows] = useState<ShortageRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLoading(true);
      apiRequest<{ rows: ShortageRow[] }>(`/api/teacher/student-wise?search=${encodeURIComponent(search)}`)
        .then((res) => setRows(res.rows))
        .finally(() => setLoading(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [search]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name or USN"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">USN</th>
                <th className="px-5 py-3">Student Name</th>
                <th className="px-5 py-3">Class</th>
                <th className="px-5 py-3 text-right">Conducted</th>
                <th className="px-5 py-3 text-right">Present</th>
                <th className="px-5 py-3 text-right">Absent</th>
                <th className="px-5 py-3">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">Loading...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">No students found.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.studentId}>
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{r.usn}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{r.name}</td>
                    <td className="px-5 py-3 text-slate-600">{r.department} S{r.semester}-{r.section}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{r.totalClasses}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-emerald-700">{r.present}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-red-700">{r.absent}</td>
                    <td className="px-5 py-3">
                      {r.totalClasses === 0 ? (
                        <span className="text-xs text-slate-400">No classes yet</span>
                      ) : (
                        <ProgressBar percentage={r.percentage} />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
