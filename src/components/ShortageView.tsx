import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Printer } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ShortageRow } from '../types';
import { ProgressBar } from './ProgressBar';
import { ToastBanner } from './ToastBanner';

export function ShortageView() {
  const [rows, setRows] = useState<ShortageRow[]>([]);
  const [threshold, setThreshold] = useState(75);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const loadShortage = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ threshold: number; rows: ShortageRow[] }>(
        `/api/attendance/shortage?threshold=${threshold}`
      );
      setRows(res.rows);
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load shortage list.' });
    } finally {
      setLoading(false);
    }
  }, [threshold]);

  useEffect(() => {
    loadShortage();
  }, [loadShortage]);

  return (
    <div className="space-y-5">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-3 text-sm text-slate-700">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          <span>Showing students below</span>
          <select
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm font-semibold"
          >
            {[65, 70, 75, 80, 85].map((n) => (
              <option key={n} value={n}>{n}%</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          <span>Print List</span>
        </button>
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
                <tr><td colSpan={7} className="px-5 py-10 text-center text-emerald-700">
                  All students meet the {threshold}% attendance requirement.
                </td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.studentId} className="bg-red-50/25 hover:bg-red-50/50">
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">{r.usn}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{r.name}</td>
                    <td className="px-5 py-3 text-slate-600">{r.department} Sem {r.semester} - {r.section}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{r.totalClasses}</td>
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
    </div>
  );
}
