import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Edit3, Trash2, CheckCheck, UserX } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AttendanceEntry, AttendanceSessionDetail, AttendanceSessionSummary } from '../types';
import { ConfirmModal } from './ConfirmModal';
import { ProgressBar } from './ProgressBar';
import { ToastBanner } from './ToastBanner';

interface AttendanceRecordsViewProps {
  initialEditSessionId?: number | null;
  onClearInitialEdit?: () => void;
}

export function AttendanceRecordsView({
  initialEditSessionId = null,
  onClearInitialEdit,
}: AttendanceRecordsViewProps) {
  const [sessions, setSessions] = useState<AttendanceSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [sectionOptions, setSectionOptions] = useState<Array<{ name: string }>>([]);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const [editingSession, setEditingSession] = useState<AttendanceSessionDetail | null>(null);
  const [editRecords, setEditRecords] = useState<AttendanceEntry[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AttendanceSessionSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFilter) params.set('date', dateFilter);
      if (sectionFilter) params.set('section', sectionFilter);
      const data = await apiRequest<{ sessions: AttendanceSessionSummary[] }>(
        `/api/attendance/sessions?${params.toString()}`
      );
      setSessions(data.sessions);
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to load attendance sessions.',
      });
    } finally {
      setLoading(false);
    }
  }, [dateFilter, sectionFilter]);

  useEffect(() => {
    apiRequest<{ sections: Array<{ name: string }> }>('/api/dropdowns/sections')
      .then((res) => setSectionOptions(res.sections))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  const openEditor = useCallback(
    async (sessionId: number) => {
      setToast(null);
      try {
        const detail = await apiRequest<AttendanceSessionDetail>(
          `/api/attendance/sessions/${sessionId}`
        );
        setEditingSession(detail);
        setEditRecords(detail.records);
      } catch (err) {
        setToast({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Could not load attendance session.',
        });
      }
    },
    []
  );

  useEffect(() => {
    if (initialEditSessionId) {
      openEditor(initialEditSessionId);
      onClearInitialEdit?.();
    }
  }, [initialEditSessionId, openEditor, onClearInitialEdit]);

  async function saveEditedAttendance() {
    if (!editingSession) return;
    setSavingEdit(true);
    setToast(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/attendance/sessions/${editingSession.session.id}`,
        {
          method: 'PUT',
          body: {
            records: editRecords.map((r) => ({
              studentId: r.studentId,
              status: r.status,
              remarks: r.remarks || '',
            })),
          },
        }
      );
      setToast({ kind: 'success', message: res.message });
      setEditingSession(null);
      await fetchSessions();
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not update attendance.',
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/attendance/sessions/${deleteTarget.id}`,
        { method: 'DELETE' }
      );
      setToast({ kind: 'success', message: res.message });
      setDeleteTarget(null);
      await fetchSessions();
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not delete attendance session.',
      });
    } finally {
      setDeleting(false);
    }
  }

  if (editingSession) {
    const presentCount = editRecords.filter((r) => r.status === 'Present').length;
    const absentCount = editRecords.length - presentCount;

    return (
      <div className="space-y-5">
        {toast && (
          <ToastBanner
            kind={toast.kind}
            message={toast.message}
            onDismiss={() => setToast(null)}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <button
              type="button"
              onClick={() => setEditingSession(null)}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Attendance Records</span>
            </button>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Edit Attendance: {editingSession.session.subjectCode} — {editingSession.session.subjectName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {editingSession.session.date} · Period {editingSession.session.period} ·{' '}
              {editingSession.session.department} Sem {editingSession.session.semester} Section{' '}
              {editingSession.session.section} · {editingSession.session.teacherName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setEditRecords((prev) => prev.map((r) => ({ ...r, status: 'Present' })))
              }
              className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
            >
              Mark All Present
            </button>
            <button
              type="button"
              onClick={() =>
                setEditRecords((prev) => prev.map((r) => ({ ...r, status: 'Absent' })))
              }
              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              Mark All Absent
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 bg-slate-50/70 px-6 py-3 text-sm">
            <span className="text-slate-600">
              Total: <strong className="font-mono tabular-nums text-slate-900">{editRecords.length}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <CheckCheck className="h-4 w-4" />
              Present: <strong className="font-mono tabular-nums">{presentCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-red-700">
              <UserX className="h-4 w-4" />
              Absent: <strong className="font-mono tabular-nums">{absentCount}</strong>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3 w-20">S.No.</th>
                  <th className="px-6 py-3">USN</th>
                  <th className="px-6 py-3">Student Name</th>
                  <th className="px-6 py-3 text-center">Present</th>
                  <th className="px-6 py-3 text-center">Absent</th>
                  <th className="px-6 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {editRecords.map((r, idx) => (
                  <tr key={r.studentId} className={r.status === 'Absent' ? 'bg-red-50/40' : ''}>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-800">
                      {r.usn}
                    </td>
                    <td className="px-6 py-3 font-medium text-slate-900">{r.name}</td>
                    <td className="px-6 py-3 text-center">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-emerald-700">
                        <input
                          type="radio"
                          name={`edit-${r.studentId}`}
                          checked={r.status === 'Present'}
                          onChange={() =>
                            setEditRecords((prev) =>
                              prev.map((item) =>
                                item.studentId === r.studentId
                                  ? { ...item, status: 'Present' }
                                  : item
                              )
                            )
                          }
                          className="h-4 w-4 accent-emerald-600"
                        />
                        <span>Present</span>
                      </label>
                    </td>
                    <td className="px-6 py-3 text-center">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-red-700">
                        <input
                          type="radio"
                          name={`edit-${r.studentId}`}
                          checked={r.status === 'Absent'}
                          onChange={() =>
                            setEditRecords((prev) =>
                              prev.map((item) =>
                                item.studentId === r.studentId
                                  ? { ...item, status: 'Absent' }
                                  : item
                              )
                            )
                          }
                          className="h-4 w-4 accent-red-600"
                        />
                        <span>Absent</span>
                      </label>
                    </td>
                    <td className="px-6 py-2.5">
                      <input
                        type="text"
                        value={r.remarks || ''}
                        onChange={(e) =>
                          setEditRecords((prev) =>
                            prev.map((item) =>
                              item.studentId === r.studentId
                                ? { ...item, remarks: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Optional note"
                        maxLength={200}
                        className="w-full min-w-[150px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
            <button
              type="button"
              onClick={() => setEditingSession(null)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveEditedAttendance}
              disabled={savingEdit}
              className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {savingEdit ? 'Saving...' : 'Save Updated Attendance'}
            </button>
          </div>
        </div>
      </div>
    );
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

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter by date"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
        />
        <select
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value)}
          aria-label="Filter by section"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
        >
          <option value="">All Sections</option>
          {sectionOptions.map((s) => (
            <option key={s.name} value={s.name}>Section {s.name}</option>
          ))}
        </select>
        {(dateFilter || sectionFilter) && (
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setSectionFilter('');
            }}
            className="text-xs font-medium text-blue-700 hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Period</th>
                <th className="px-5 py-3">Class</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">Faculty</th>
                <th className="px-5 py-3 text-right">P / A</th>
                <th className="px-5 py-3">Rate</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-5 py-4">
                      <div className="h-4 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No attendance sessions found.
                  </td>
                </tr>
              ) : (
                sessions.map((ses) => (
                  <tr key={ses.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                      {ses.date}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      Period {ses.period}
                    </td>
                    <td className="px-5 py-3 text-slate-700 whitespace-nowrap">
                      {ses.department} Sem {ses.semester} - {ses.section}
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{ses.subjectName}</div>
                      <div className="font-mono text-xs text-slate-500">{ses.subjectCode}</div>
                    </td>
                    <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{ses.teacherName}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-emerald-700">{ses.presentCount}</span>
                      <span className="mx-1 text-slate-300">/</span>
                      <span className="text-red-700">{ses.absentCount}</span>
                    </td>
                    <td className="px-5 py-3">
                      <ProgressBar percentage={ses.percentage} showStatusText={false} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditor(ses.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ses)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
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

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete attendance session?"
        message={
          deleteTarget
            ? `This will permanently remove attendance for ${deleteTarget.subjectCode} on ${deleteTarget.date} (Period ${deleteTarget.period}).`
            : ''
        }
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
