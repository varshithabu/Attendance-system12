import { useCallback, useEffect, useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import { apiRequest, downloadCsv } from '../lib/api';
import type { ReportResponse } from '../types';
import { ToastBanner } from './ToastBanner';

interface DropdownOpt {
  id?: number;
  name: string;
  code?: string;
  number?: number;
}

interface ReportsViewProps {
  mode?: 'all' | 'daily' | 'monthly' | 'download';
}

function getTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function ReportsView({ mode = 'all' }: ReportsViewProps) {
  const [departments, setDepartments] = useState<DropdownOpt[]>([]);
  const [semesters, setSemesters] = useState<DropdownOpt[]>([]);
  const [sections, setSections] = useState<DropdownOpt[]>([]);
  const [subjects, setSubjects] = useState<DropdownOpt[]>([]);
  const [classTypes, setClassTypes] = useState<DropdownOpt[]>([]);

  const [date, setDate] = useState(mode === 'daily' ? getTodayISO() : '');
  const [month, setMonth] = useState(mode === 'monthly' ? getTodayISO().slice(0, 7) : '');
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classType, setClassType] = useState('');
  const [usn, setUsn] = useState('');

  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setDate(mode === 'daily' ? getTodayISO() : '');
    setMonth(mode === 'monthly' ? getTodayISO().slice(0, 7) : '');
  }, [mode]);

  useEffect(() => {
    Promise.all([
      apiRequest<{ departments: DropdownOpt[] }>('/api/dropdowns/departments'),
      apiRequest<{ semesters: DropdownOpt[] }>('/api/dropdowns/semesters'),
      apiRequest<{ sections: DropdownOpt[] }>('/api/dropdowns/sections'),
      apiRequest<{ classTypes: DropdownOpt[] }>('/api/dropdowns/class-types'),
    ])
      .then(([d, sem, sec, ct]) => {
        setDepartments(d.departments);
        setSemesters(sem.semesters);
        setSections(sec.sections);
        setClassTypes(ct.classTypes);
      })
      .catch(() => {});
  }, []);

  // Dependent: Department/Semester -> Subjects
  useEffect(() => {
    const params = new URLSearchParams();
    if (department) params.set('department', department);
    if (semester) params.set('semester', semester);
    if (section) params.set('section', section);
    apiRequest<{ subjects: DropdownOpt[] }>(`/api/dropdowns/subjects?${params.toString()}`)
      .then((res) => setSubjects(res.subjects))
      .catch(() => {});
  }, [department, semester, section]);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (month) params.set('month', month);
    if (department) params.set('department', department);
    if (semester) params.set('semester', semester);
    if (section) params.set('section', section);
    if (subjectId) params.set('subjectId', subjectId);
    if (classType) params.set('classType', classType);
    if (usn.trim()) params.set('usn', usn.trim());
    return params;
  }, [date, month, department, semester, section, subjectId, classType, usn]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ReportResponse>(`/api/reports?${buildParams().toString()}`);
      setReport(data);
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load attendance report.' });
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    const timer = window.setTimeout(fetchReport, 180);
    return () => window.clearTimeout(timer);
  }, [fetchReport]);

  async function handleDownloadCsv() {
    setExporting(true);
    setToast(null);
    try {
      await downloadCsv(
        `/api/reports/export?${buildParams().toString()}`,
        `attendance_report_${mode}_${getTodayISO()}.csv`
      );
      setToast({ kind: 'success', message: 'CSV report downloaded successfully.' });
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not download CSV.' });
    } finally {
      setExporting(false);
    }
  }

  function clearFilters() {
    setDate(mode === 'daily' ? getTodayISO() : '');
    setMonth(mode === 'monthly' ? getTodayISO().slice(0, 7) : '');
    setDepartment('');
    setSemester('');
    setSection('');
    setSubjectId('');
    setClassType('');
    setUsn('');
  }

  const summary = report?.summary || {
    totalSessions: 0,
    totalConducted: 0,
    totalAttended: 0,
    totalAbsent: 0,
    percentage: 0,
  };

  return (
    <div className="space-y-6">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      <section className="no-print rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            {mode === 'daily'
              ? 'Daily Attendance Report'
              : mode === 'monthly'
                ? 'Monthly Attendance Report'
                : mode === 'download'
                  ? 'Export & Download Reports'
                  : 'Filter Report'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={exporting || (report?.rows.length || 0) === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{exporting ? 'Exporting...' : 'Download CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {mode === 'monthly' ? (
            <div>
              <label className="block text-xs font-medium text-slate-600">Month</label>
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-600">Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600">Department</label>
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All Departments</option>
              {departments.map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">Semester</label>
              <select value={semester} onChange={(e) => setSemester(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                <option value="">All</option>
                {semesters.map((s) => <option key={s.number} value={s.number}>S{s.number}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Section</label>
              <select value={section} onChange={(e) => setSection(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                <option value="">All</option>
                {sections.map((s) => <option key={s.name} value={s.name}>Sec {s.name}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Class Type</label>
            <select value={classType} onChange={(e) => setClassType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All Types</option>
              {classTypes.map((ct) => <option key={ct.name} value={ct.name}>{ct.name}</option>)}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600">Subject</label>
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All Subjects</option>
              {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.code} — {sub.name}</option>)}
            </select>
          </div>

          <div className="sm:col-span-2 flex items-end gap-2">
            <div className="relative flex-1">
              <label className="block text-xs font-medium text-slate-600">Student USN</label>
              <Search className="pointer-events-none absolute left-3 bottom-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={usn}
                onChange={(e) => setUsn(e.target.value.toUpperCase())}
                placeholder="e.g. 1CS24CS001"
                className="mt-1 w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 font-mono text-sm"
              />
            </div>
            <button type="button" onClick={clearFilters} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
              Clear
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="print-card rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Classes Conducted</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{summary.totalConducted}</p>
        </div>
        <div className="print-card rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Classes Attended</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">{summary.totalAttended}</p>
        </div>
        <div className="print-card rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Classes Absent</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-700">{summary.totalAbsent}</p>
        </div>
        <div className="print-card rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Attendance Percentage</p>
          <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${summary.percentage >= 75 ? 'text-emerald-700' : 'text-red-700'}`}>
            {summary.percentage.toFixed(1)}%
          </p>
        </div>
      </section>

      <section className="print-card overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Period / Type</th>
                <th className="px-5 py-3">Class</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">USN</th>
                <th className="px-5 py-3">Student</th>
                <th className="px-5 py-3">Remarks</th>
                <th className="px-5 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-slate-500">Loading...</td></tr>
              ) : !report || report.rows.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-slate-500">No attendance records match the selected filters.</td></tr>
              ) : (
                report.rows.slice(0, 250).map((row) => (
                  <tr key={row.recordId} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-mono text-xs tabular-nums whitespace-nowrap">{row.date}</td>
                    <td className="px-5 py-2.5 font-mono text-xs whitespace-nowrap">P{row.period} · {row.classType}</td>
                    <td className="px-5 py-2.5 text-xs whitespace-nowrap">{row.department} S{row.semester}-{row.section}</td>
                    <td className="px-5 py-2.5 text-xs"><span className="font-mono font-semibold">{row.subjectCode}</span> {row.subjectName}</td>
                    <td className="px-5 py-2.5 font-mono text-xs font-semibold whitespace-nowrap">{row.usn}</td>
                    <td className="px-5 py-2.5 text-slate-900 whitespace-nowrap">{row.studentName}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-500">{row.remarks || '—'}</td>
                    <td className="px-5 py-2.5 text-right">
                      <span className={`text-xs font-semibold ${row.status === 'Present' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {report && report.rows.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs text-slate-500">
            Showing {Math.min(report.rows.length, 250)} of {report.rows.length} record(s) across {summary.totalSessions} session(s)
          </div>
        )}
      </section>
    </div>
  );
}
