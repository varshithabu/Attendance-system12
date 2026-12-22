import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { HolidayRecord } from '../types';
import { ToastBanner } from './ToastBanner';

export function HolidaysView() {
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [date, setDate] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  async function loadHolidays() {
    try {
      const res = await apiRequest<{ holidays: HolidayRecord[] }>('/api/holidays');
      setHolidays(res.holidays);
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Failed to load holidays.' });
    }
  }

  useEffect(() => {
    loadHolidays();
  }, []);

  async function addHoliday(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ message: string }>('/api/holidays', {
        method: 'POST',
        body: { date, title, description },
      });
      setDate('');
      setTitle('');
      setDescription('');
      setToast({ kind: 'success', message: res.message });
      await loadHolidays();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not add holiday.' });
    }
  }

  async function deleteHoliday(id: number) {
    try {
      const res = await apiRequest<{ message: string }>(`/api/holidays/${id}`, { method: 'DELETE' });
      setToast({ kind: 'success', message: res.message });
      await loadHolidays();
    } catch (err) {
      setToast({ kind: 'error', message: err instanceof Error ? err.message : 'Could not delete holiday.' });
    }
  }

  return (
    <div className="space-y-6">
      {toast && <ToastBanner kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />}

      <form onSubmit={addHoliday} className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">Add Academic Holiday</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Date</label>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Holiday Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Annual Sports Day" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Notes (optional)</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="College Closed" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
            <Plus className="h-4 w-4" />
            <span>Add Holiday</span>
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
          <CalendarDays className="h-4 w-4 text-blue-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">Holiday Calendar</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Title</th>
                <th className="px-6 py-3">Description</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {holidays.length === 0 ? (
                <tr><td colSpan={4} className="px-6 py-8 text-center text-slate-500">No holidays added yet.</td></tr>
              ) : (
                holidays.map((h) => (
                  <tr key={h.id}>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-800">{h.date}</td>
                    <td className="px-6 py-3 font-medium text-slate-900">{h.title}</td>
                    <td className="px-6 py-3 text-slate-600">{h.description || '—'}</td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => deleteHoliday(h.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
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
