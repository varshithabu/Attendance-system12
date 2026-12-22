import { useEffect, useState } from 'react';
import { CalendarCheck, CalendarX, Clock, Percent, Printer } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { StudentDashboardData } from '../types';
import { ProgressBar } from './ProgressBar';
import { ToastBanner } from './ToastBanner';

export function StudentDashboardView() {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<StudentDashboardData>('/api/dashboard/student')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load attendance.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ToastBanner
        kind="error"
        message={error || 'Unable to load student dashboard.'}
        onDismiss={() => setError('')}
      />
    );
  }

  const isOverallGood = data.overallPercentage >= 75;

  return (
    <div className="space-y-6">
      {/* Student Profile */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">{data.profile.name}</h2>
          <p className="mt-1 text-sm text-slate-600">
            USN: <span className="font-mono font-semibold text-slate-800">{data.profile.usn}</span>
            <span className="mx-2 text-slate-300">·</span>
            {data.profile.department}, Semester {data.profile.semester}, Section {data.profile.section}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.profile.email}
            {data.profile.phone ? ` · ${data.profile.phone}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print flex items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          <span>Print Summary</span>
        </button>
      </section>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500">Overall Attendance</span>
            <Percent className={`h-4 w-4 ${isOverallGood ? 'text-emerald-600' : 'text-red-600'}`} />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              isOverallGood ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {data.overallPercentage.toFixed(1)}%
          </p>
          <div className="mt-2">
            <ProgressBar percentage={data.overallPercentage} />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">Total Classes Conducted</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {data.totalConducted}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <Clock className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">Total Classes Attended</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {data.totalAttended}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <CalendarCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">Total Classes Absent</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-red-700">
              {data.totalAbsent}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-50 text-red-700">
            <CalendarX className="h-5 w-5" />
          </div>
        </div>
      </section>

      {/* Subject-wise Attendance */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Subject-wise Attendance
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Green represents 75% and above · Red represents below 75%
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Subject Name</th>
                <th className="px-6 py-3 text-right">Total Classes</th>
                <th className="px-6 py-3 text-right">Present</th>
                <th className="px-6 py-3 text-right">Absent</th>
                <th className="px-6 py-3">Attendance Percentage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.subjectWise.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    No subjects found for your semester yet.
                  </td>
                </tr>
              ) : (
                data.subjectWise.map((sub) => (
                  <tr key={sub.subjectId} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5">
                      <div className="font-medium text-slate-900">{sub.subjectName}</div>
                      <div className="font-mono text-xs text-slate-500">{sub.subjectCode}</div>
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700">
                      {sub.totalClasses}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-emerald-700">
                      {sub.present}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-red-700">
                      {sub.absent}
                    </td>
                    <td className="px-6 py-3.5">
                      {sub.totalClasses === 0 ? (
                        <span className="text-xs text-slate-400">No classes conducted</span>
                      ) : (
                        <ProgressBar percentage={sub.percentage} />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Attendance History */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Attendance History
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Period</th>
                <th className="px-6 py-3">Subject</th>
                <th className="px-6 py-3">Faculty</th>
                <th className="px-6 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    No attendance records found yet.
                  </td>
                </tr>
              ) : (
                data.history.map((item) => (
                  <tr key={item.recordId} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-700">
                      {item.date}
                    </td>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-600">
                      Period {item.period}
                    </td>
                    <td className="px-6 py-3">
                      <span className="font-medium text-slate-900">{item.subjectName}</span>
                      <span className="ml-2 font-mono text-xs text-slate-500">
                        {item.subjectCode}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-slate-600">{item.teacherName}</td>
                    <td className="px-6 py-3 text-right">
                      <span
                        className={`text-xs font-semibold ${
                          item.status === 'Present' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {item.status}
                      </span>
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
