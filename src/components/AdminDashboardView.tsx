import { useEffect, useState } from 'react';
import { BookOpen, CalendarCheck, CalendarX, Percent, UserCheck, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AdminDashboardData } from '../types';
import { AttendanceChart } from './AttendanceChart';
import { ProgressBar } from './ProgressBar';
import { ToastBanner } from './ToastBanner';

interface AdminDashboardViewProps {
  onNavigate: (pageId: string) => void;
}

export function AdminDashboardView({ onNavigate }: AdminDashboardViewProps) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<AdminDashboardData>('/api/dashboard/admin')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ToastBanner
        kind="error"
        message={error || 'Unable to load dashboard summary.'}
        onDismiss={() => setError('')}
      />
    );
  }

  const cards = [
    { label: 'Total Students', value: data.totalStudents, icon: Users, color: 'text-blue-700 bg-blue-50' },
    { label: 'Total Teachers', value: data.totalTeachers, icon: UserCheck, color: 'text-blue-700 bg-blue-50' },
    { label: 'Total Subjects', value: data.totalSubjects, icon: BookOpen, color: 'text-blue-700 bg-blue-50' },
    { label: "Today's Present Students", value: data.todayPresent, icon: CalendarCheck, color: 'text-emerald-700 bg-emerald-50' },
    { label: "Today's Absent Students", value: data.todayAbsent, icon: CalendarX, color: 'text-red-700 bg-red-50' },
    {
      label: 'Overall Attendance Percentage',
      value: `${data.overallPercentage.toFixed(1)}%`,
      icon: Percent,
      color: data.overallPercentage >= 75 ? 'text-emerald-700 bg-emerald-50' : 'text-red-700 bg-red-50',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <p className="text-sm text-slate-500">{card.label}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {card.value}
                </p>
              </div>
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${card.color}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </section>

      {/* Attendance Trend Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daily Attendance Trend
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Recent class sessions · Dashed line indicates the 75% eligibility requirement
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            View Reports
          </button>
        </div>
        <AttendanceChart data={data.dailyTrend} />
      </section>

      {/* Subject-wise Breakdown */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Subject-wise Attendance Overview
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Green indicates 75% and above · Red indicates below 75%
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('records')}
            className="whitespace-nowrap text-xs font-medium text-blue-700 hover:underline"
          >
            Browse Records
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Subject Code</th>
                <th className="px-6 py-3">Subject Name</th>
                <th className="px-6 py-3 text-right">Conducted</th>
                <th className="px-6 py-3 text-right">Present</th>
                <th className="px-6 py-3 text-right">Absent</th>
                <th className="px-6 py-3">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.subjectBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No subjects available yet.
                  </td>
                </tr>
              ) : (
                data.subjectBreakdown.map((sub) => (
                  <tr key={sub.subjectId} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      {sub.subjectCode}
                    </td>
                    <td className="px-6 py-3.5 font-medium text-slate-900">{sub.subjectName}</td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700">
                      {sub.total}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-emerald-700">
                      {sub.present}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-red-700">
                      {sub.absent}
                    </td>
                    <td className="px-6 py-3.5">
                      {sub.total === 0 ? (
                        <span className="text-xs text-slate-400">No classes yet</span>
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
    </div>
  );
}
