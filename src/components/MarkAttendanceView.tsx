import { useEffect, useState } from 'react';
import { CheckCheck, RotateCcw, Users, UserX, AlertTriangle, Edit3, CalendarDays } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { PeriodOption } from '../types';
import { ToastBanner } from './ToastBanner';

interface DropdownOption {
  id?: number;
  name: string;
  code?: string;
  number?: number;
}

interface RosterStudent {
  studentId: number;
  usn: string;
  name: string;
}

interface MarkAttendanceViewProps {
  onEditSession: (sessionId: number) => void;
}

function getTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function MarkAttendanceView({ onEditSession }: MarkAttendanceViewProps) {
  const [academicYears, setAcademicYears] = useState<DropdownOption[]>([]);
  const [departments, setDepartments] = useState<DropdownOption[]>([]);
  const [yearsOfStudy, setYearsOfStudy] = useState<DropdownOption[]>([]);
  const [semesters, setSemesters] = useState<DropdownOption[]>([]);
  const [sections, setSections] = useState<DropdownOption[]>([]);
  const [subjects, setSubjects] = useState<DropdownOption[]>([]);
  const [classTypes, setClassTypes] = useState<DropdownOption[]>([]);
  const [periods, setPeriods] = useState<PeriodOption[]>([]);

  const [academicYear, setAcademicYear] = useState('');
  const [department, setDepartment] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('');
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classType, setClassType] = useState('Theory');
  const [date, setDate] = useState(getTodayISO());
  const [period, setPeriod] = useState(3);
  const [startTime, setStartTime] = useState('11:15');
  const [endTime, setEndTime] = useState('12:15');

  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [statusMap, setStatusMap] = useState<Record<number, 'Present' | 'Absent'>>({});
  const [remarksMap, setRemarksMap] = useState<Record<number, string>>({});
  const [existingSessionId, setExistingSessionId] = useState<number | null>(null);
  const [holidayTitle, setHolidayTitle] = useState<string | null>(null);
  const [rosterLoaded, setRosterLoaded] = useState(false);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Initial master dropdowns from SQLite
  useEffect(() => {
    Promise.all([
      apiRequest<{ academicYears: DropdownOption[] }>('/api/dropdowns/academic-years'),
      apiRequest<{ departments: DropdownOption[] }>('/api/dropdowns/departments'),
      apiRequest<{ classTypes: DropdownOption[] }>('/api/dropdowns/class-types'),
      apiRequest<{ periods: PeriodOption[] }>('/api/dropdowns/periods'),
    ])
      .then(([ay, d, ct, p]) => {
        setAcademicYears(ay.academicYears);
        setDepartments(d.departments);
        setClassTypes(ct.classTypes);
        setPeriods(p.periods);
        if (ay.academicYears.length) setAcademicYear(ay.academicYears[0].name);
        if (d.departments.length) setDepartment(d.departments[0].code || d.departments[0].name);
        if (ct.classTypes.length) setClassType(ct.classTypes[0].name);
        const defP = p.periods.find((x) => x.period === 3) || p.periods[0];
        if (defP) {
          setPeriod(defP.period);
          setStartTime(defP.startTime);
          setEndTime(defP.endTime);
        }
      })
      .catch((err) => {
        setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load class options.' });
      });
  }, []);

  // Dependent: Department -> Years of Study
  useEffect(() => {
    if (!department) return;
    apiRequest<{ yearsOfStudy: DropdownOption[] }>(
      `/api/dropdowns/years-of-study?department=${encodeURIComponent(department)}`
    )
      .then((res) => {
        setYearsOfStudy(res.yearsOfStudy);
        if (res.yearsOfStudy.length) {
          setYearOfStudy((prev) =>
            res.yearsOfStudy.some((y) => y.name === prev) ? prev : res.yearsOfStudy[0].name
          );
        } else {
          setYearOfStudy('');
        }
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
        if (res.semesters.length) {
          setSemester((prev) =>
            res.semesters.some((s) => String(s.number) === prev) ? prev : String(res.semesters[0].number)
          );
        } else {
          setSemester('');
        }
      })
      .catch(() => {});
  }, [department, yearOfStudy]);

  // Dependent: Semester -> Sections
  useEffect(() => {
    if (!department || !semester) return;
    apiRequest<{ sections: DropdownOption[] }>(
      `/api/dropdowns/sections?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}`
    )
      .then((res) => {
        setSections(res.sections);
        if (res.sections.length) {
          setSection((prev) =>
            res.sections.some((s) => s.name === prev) ? prev : res.sections[0].name
          );
        } else {
          setSection('');
        }
      })
      .catch(() => {});
  }, [department, semester]);

  // Dependent: Section -> Subjects
  useEffect(() => {
    if (!department || !semester || !section) return;
    apiRequest<{ subjects: DropdownOption[] }>(
      `/api/dropdowns/subjects?department=${encodeURIComponent(department)}&semester=${encodeURIComponent(semester)}&section=${encodeURIComponent(section)}`
    )
      .then((res) => {
        setSubjects(res.subjects);
        if (res.subjects.length) {
          setSubjectId((prev) =>
            res.subjects.some((s) => String(s.id) === prev) ? prev : String(res.subjects[0].id)
          );
        } else {
          setSubjectId('');
        }
      })
      .catch(() => {});
  }, [department, semester, section]);

  function handlePeriodChange(nextPeriod: number) {
    setPeriod(nextPeriod);
    const pObj = periods.find((p) => p.period === nextPeriod);
    if (pObj) {
      setStartTime(pObj.startTime);
      setEndTime(pObj.endTime);
    }
    setRosterLoaded(false);
  }

  async function loadStudents() {
    setToast(null);
    setExistingSessionId(null);
    setHolidayTitle(null);
    if (!subjectId || !department || !semester || !section) {
      setToast({ kind: 'error', message: 'Please select an assigned department, semester, section, and subject.' });
      return;
    }
    setLoadingRoster(true);
    try {
      const params = new URLSearchParams({
        date,
        department,
        semester,
        section,
        subjectId,
        period: String(period),
      });
      const res = await apiRequest<{
        students: RosterStudent[];
        existingSessionId: number | null;
        holidayTitle: string | null;
      }>(`/api/attendance/roster?${params.toString()}`);

      setStudents(res.students);
      setExistingSessionId(res.existingSessionId);
      setHolidayTitle(res.holidayTitle);
      const initStatus: Record<number, 'Present' | 'Absent'> = {};
      const initRemarks: Record<number, string> = {};
      for (const s of res.students) {
        initStatus[s.studentId] = 'Present';
        initRemarks[s.studentId] = '';
      }
      setStatusMap(initStatus);
      setRemarksMap(initRemarks);
      setRosterLoaded(true);
    } catch (err) {
      setRosterLoaded(false);
      setStudents([]);
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not load student roster.' });
    } finally {
      setLoadingRoster(false);
    }
  }

  function markAll(status: 'Present' | 'Absent') {
    const next: Record<number, 'Present' | 'Absent'> = {};
    for (const s of students) next[s.studentId] = status;
    setStatusMap(next);
  }

  const totalCount = students.length;
  const presentCount = students.filter((s) => statusMap[s.studentId] === 'Present').length;
  const absentCount = totalCount - presentCount;

  async function handleSubmit() {
    if (existingSessionId) {
      setToast({ kind: 'error', message: 'Attendance already exists for this session. Use Edit Attendance to update.' });
      return;
    }
    setSubmitting(true);
    setToast(null);
    try {
      const res = await apiRequest<{ message: string; sessionId: number; savedCount: number }>(
        '/api/attendance/submit',
        {
          method: 'POST',
          body: {
            academicYear,
            department,
            yearOfStudy,
            semester: Number(semester),
            section,
            subjectId: Number(subjectId),
            classType,
            date,
            period,
            startTime,
            endTime,
            records: students.map((s) => ({
              studentId: s.studentId,
              status: statusMap[s.studentId] || 'Present',
              remarks: remarksMap[s.studentId] || '',
            })),
          },
        }
      );
      setExistingSessionId(res.sessionId);
      setToast({
        kind: 'success',
        message: `${res.message} Recorded ${res.savedCount} student(s) (${presentCount} present, ${absentCount} absent).`,
      });
    } catch (err) {
      const e = err as Error & { data?: { existingSessionId?: number } };
      if (e.data?.existingSessionId) setExistingSessionId(e.data.existingSessionId);
      setToast({ kind: 'error', message: e.message || 'Could not submit attendance.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Select Academic Class &amp; Session
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Options load dynamically in order: Academic Year → Department → Year of Study → Semester → Section → Subject
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600">Academic Year</label>
            <select value={academicYear} onChange={(e) => { setAcademicYear(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {academicYears.map((y) => <option key={y.name} value={y.name}>{y.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Department</label>
            <select value={department} onChange={(e) => { setDepartment(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {departments.map((d) => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Year of Study</label>
            <select value={yearOfStudy} onChange={(e) => { setYearOfStudy(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {yearsOfStudy.map((y) => <option key={y.name} value={y.name}>{y.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Semester</label>
            <select value={semester} onChange={(e) => { setSemester(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {semesters.map((s) => <option key={s.number} value={s.number}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Section</label>
            <select value={section} onChange={(e) => { setSection(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {sections.map((s) => <option key={s.name} value={s.name}>Section {s.name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600">Subject</label>
            <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {subjects.length === 0 ? (
                <option value="">No assigned subject for this class</option>
              ) : (
                subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.code} — {sub.name}</option>)
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Class Type</label>
            <select value={classType} onChange={(e) => { setClassType(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {classTypes.map((ct) => <option key={ct.name} value={ct.name}>{ct.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Date</label>
            <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setRosterLoaded(false); }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Period</label>
            <select value={period} onChange={(e) => handlePeriodChange(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {periods.map((p) => <option key={p.period} value={p.period}>{p.label}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">Start Time</label>
              <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">End Time</label>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
            </div>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={loadStudents}
              disabled={loadingRoster || !subjectId}
              className="w-full whitespace-nowrap rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
            >
              {loadingRoster ? 'Loading...' : 'Load Students'}
            </button>
          </div>
        </div>
      </section>

      {rosterLoaded && holidayTitle && (
        <div className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-sm text-blue-900">
          <CalendarDays className="h-4 w-4 text-blue-700" />
          <span>Note: {date} is marked as a holiday ({holidayTitle}).</span>
        </div>
      )}

      {rosterLoaded && existingSessionId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">Attendance already submitted for this class session</p>
              <p className="mt-0.5 text-xs text-amber-800">Duplicate attendance submissions are prevented.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onEditSession(existingSessionId)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit Existing Attendance</span>
          </button>
        </div>
      )}

      {rosterLoaded && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/70 px-6 py-4">
            <div className="flex flex-wrap items-center gap-6 text-sm">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <Users className="h-4 w-4 text-slate-400" /> Total: <strong className="font-mono tabular-nums">{totalCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <CheckCheck className="h-4 w-4" /> Present: <strong className="font-mono tabular-nums">{presentCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-red-700">
                <UserX className="h-4 w-4" /> Absent: <strong className="font-mono tabular-nums">{absentCount}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => markAll('Present')} className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50">
                Mark All Present
              </button>
              <button type="button" onClick={() => markAll('Absent')} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50">
                Mark All Absent
              </button>
              <button type="button" onClick={() => { markAll('Present'); setRemarksMap({}); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3 w-16">S.No.</th>
                  <th className="px-5 py-3">USN</th>
                  <th className="px-5 py-3">Student Name</th>
                  <th className="px-5 py-3 text-center">Present</th>
                  <th className="px-5 py-3 text-center">Absent</th>
                  <th className="px-5 py-3">Remarks (optional)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                      No students enrolled in {department} Semester {semester} Section {section}.
                    </td>
                  </tr>
                ) : (
                  students.map((st, idx) => {
                    const status = statusMap[st.studentId] || 'Present';
                    return (
                      <tr key={st.studentId} className={status === 'Absent' ? 'bg-red-50/40' : 'hover:bg-slate-50/60'}>
                        <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">{st.usn}</td>
                        <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap">{st.name}</td>
                        <td className="px-5 py-3 text-center">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <input type="radio" name={`status-${st.studentId}`} checked={status === 'Present'} onChange={() => setStatusMap((p) => ({ ...p, [st.studentId]: 'Present' }))} className="h-4 w-4 accent-emerald-600" />
                            <span>Present</span>
                          </label>
                        </td>
                        <td className="px-5 py-3 text-center">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-red-700">
                            <input type="radio" name={`status-${st.studentId}`} checked={status === 'Absent'} onChange={() => setStatusMap((p) => ({ ...p, [st.studentId]: 'Absent' }))} className="h-4 w-4 accent-red-600" />
                            <span>Absent</span>
                          </label>
                        </td>
                        <td className="px-5 py-2">
                          <input
                            type="text"
                            value={remarksMap[st.studentId] || ''}
                            onChange={(e) => setRemarksMap((p) => ({ ...p, [st.studentId]: e.target.value }))}
                            placeholder="Late, medical, OD..."
                            maxLength={120}
                            className="w-full min-w-[160px] rounded-md border border-slate-200 px-2.5 py-1 text-xs focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {students.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
              <p className="text-xs text-slate-500">
                {academicYear} · {classType} · {date} · Period {period} ({startTime}–{endTime})
              </p>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting || Boolean(existingSessionId)}
                className="whitespace-nowrap rounded-lg bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Attendance'}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
