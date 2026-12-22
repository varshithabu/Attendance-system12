import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { PeriodOption, TeacherRecord, TimetableSlot } from '../types';
import { ToastBanner } from './ToastBanner';

interface TimetableViewProps {
  role: 'admin' | 'teacher';
  todayOnly?: boolean;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function TimetableView({ role, todayOnly = false }: TimetableViewProps) {
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [todayDay, setTodayDay] = useState('Monday');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Admin creation options
  const [departments, setDepartments] = useState<Array<{ code: string; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [sections, setSections] = useState<Array<{ name: string }>>([]);
  const [periods, setPeriods] = useState<PeriodOption[]>([]);
  const [classTypes, setClassTypes] = useState<Array<{ name: string }>>([]);

  const [dept, setDept] = useState('CSE');
  const [sem, setSem] = useState(4);
  const [sec, setSec] = useState('A');
  const [day, setDay] = useState('Monday');
  const [period, setPeriod] = useState(6);
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [classType, setClassType] = useState('Theory');
  const [room, setRoom] = useState('CSE-201');

  const fetchTimetable = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ slots: TimetableSlot[]; todayDay: string }>('/api/timetable');
      setTodayDay(res.todayDay);
      setSlots(todayOnly ? res.slots.filter((s) => s.dayOfWeek === res.todayDay) : res.slots);
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load timetable.' });
    } finally {
      setLoading(false);
    }
  }, [todayOnly]);

  useEffect(() => {
    fetchTimetable();
  }, [fetchTimetable]);

  useEffect(() => {
    if (role !== 'admin') return;
    Promise.all([
      apiRequest<{ departments: Array<{ code: string; name: string }> }>('/api/dropdowns/departments'),
      apiRequest<{ teachers: TeacherRecord[] }>('/api/teachers'),
      apiRequest<{ sections: Array<{ name: string }> }>('/api/dropdowns/sections'),
      apiRequest<{ periods: PeriodOption[] }>('/api/dropdowns/periods'),
      apiRequest<{ classTypes: Array<{ name: string }> }>('/api/dropdowns/class-types'),
    ])
      .then(([d, t, sc, p, ct]) => {
        setDepartments(d.departments);
        setTeachers(t.teachers);
        setSections(sc.sections);
        setPeriods(p.periods);
        setClassTypes(ct.classTypes);
        if (t.teachers.length) setTeacherId(String(t.teachers[0].id));
      })
      .catch(() => {});
  }, [role]);

  useEffect(() => {
    if (role !== 'admin') return;
    apiRequest<{ subjects: Array<{ id: number; code: string; name: string }> }>(
      `/api/dropdowns/subjects?department=${encodeURIComponent(dept)}&semester=${sem}`
    )
      .then((res) => {
        setSubjects(res.subjects);
        if (res.subjects.length) setSubjectId(String(res.subjects[0].id));
        else setSubjectId('');
      })
      .catch(() => {});
  }, [role, dept, sem]);

  async function addSlot(e: FormEvent) {
    e.preventDefault();
    const pObj = periods.find((p) => p.period === period);
    try {
      const res = await apiRequest<{ message: string }>('/api/timetable', {
        method: 'POST',
        body: {
          department: dept,
          semester: sem,
          section: sec,
          dayOfWeek: day,
          period,
          startTime: pObj?.startTime || '09:00',
          endTime: pObj?.endTime || '10:00',
          subjectId: Number(subjectId),
          teacherId: Number(teacherId),
          classType,
          room,
        },
      });
      setToast({ kind: 'success', message: res.message });
      await fetchTimetable();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not add timetable slot.' });
    }
  }

  async function removeSlot(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/timetable/${id}`, { method: 'DELETE' });
      setToast({ kind: 'success', message: res.message });
      await fetchTimetable();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not remove slot.' });
    }
  }

  return (
    <div className="space-y-6">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      {role === 'admin' && (
        <form onSubmit={addSlot} className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">Add Timetable Slot</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select value={dept} onChange={(e) => setDept(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {departments.map((d) => <option key={d.code} value={d.code}>{d.code}</option>)}
            </select>
            <select value={sem} onChange={(e) => setSem(Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>Semester {n}</option>)}
            </select>
            <select value={sec} onChange={(e) => setSec(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {sections.map((s) => <option key={s.name} value={s.name}>Section {s.name}</option>)}
            </select>
            <select value={day} onChange={(e) => setDay(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select value={period} onChange={(e) => setPeriod(Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {periods.map((p) => <option key={p.period} value={p.period}>{p.label} ({p.startTime}-{p.endTime})</option>)}
            </select>
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {subjects.length === 0 ? <option value="">No subjects</option> : subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
            <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <div className="flex gap-2">
              <select value={classType} onChange={(e) => setClassType(e.target.value)} className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                {classTypes.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
              <input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Room" className="w-24 rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={!subjectId} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
              <Plus className="h-4 w-4" />
              <span>Add Slot</span>
            </button>
          </div>
        </form>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-blue-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              {todayOnly ? `Today's Timetable (${todayDay})` : 'Class Timetable'}
            </h2>
          </div>
          <span className="text-xs text-slate-500">{slots.length} scheduled slot(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Day</th>
                <th className="px-5 py-3">Period / Time</th>
                <th className="px-5 py-3">Class</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Faculty</th>
                <th className="px-5 py-3">Room</th>
                {role === 'admin' && <th className="px-5 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-slate-500">Loading timetable...</td></tr>
              ) : slots.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                  {todayOnly ? `No classes scheduled for ${todayDay}.` : 'No timetable slots configured yet.'}
                </td></tr>
              ) : (
                slots.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{s.dayOfWeek}</td>
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      P{s.period} · {s.startTime}–{s.endTime}
                    </td>
                    <td className="px-5 py-3 text-slate-700 whitespace-nowrap">
                      {s.department} S{s.semester}-{s.section}
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-mono text-xs font-semibold text-slate-800">{s.subjectCode}</span>{' '}
                      <span>{s.subjectName}</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{s.classType}</td>
                    <td className="px-5 py-3 text-slate-600">{s.teacherName}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">{s.room || '—'}</td>
                    {role === 'admin' && (
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeSlot(s.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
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
