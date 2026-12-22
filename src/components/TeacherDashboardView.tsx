import { useEffect, useState } from 'react';
import { BookOpen, CalendarCheck, Percent, Users, Edit3, ClipboardCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { TeacherDashboardData } from '../types';
import { ProgressBar } from './ProgressBar';
import { ToastBanner } from './ToastBanner';

interface TeacherDashboardViewProps {
  onNavigate: (pageId: string) => void;
  onEditSession: (sessionId: number) => void;
}

export function TeacherDashboardView({ onNavigate, onEditSession }: TeacherDashboardViewProps) {
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest<TeacherDashboardData>('/api/dashboard/teacher')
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
        message={error || 'Unable to load teacher dashboard.'}
        onDismiss={() => setError('')}
      />
    );
  }

  const stats = [
    { label: 'Assigned Subjects', value: data.totalAssignedSubjects, icon: BookOpen, color: 'text-blue-700 bg-blue-50' },
    { label: 'Students in My Classes', value: data.totalAssignedStudents, icon: Users, color: 'text-blue-700 bg-blue-50' },
    { label: "Today's Classes Marked", value: data.todayClasses, icon: CalendarCheck, color: 'text-emerald-700 bg-emerald-50' },
    {
      label: 'Overall Class Attendance',
      value: `${data.overallPercentage.toFixed(1)}%`,
      icon: Percent,
      color: data.overallPercentage >= 75 ? 'text-emerald-700 bg-emerald-50' : 'text-red-700 bg-red-50',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Faculty greeting strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">{data.teacher.name}</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {data.teacher.facultyId} · Department of {data.teacher.department} · {data.teacher.email}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('mark')}
          className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
        >
          <ClipboardCheck className="h-4 w-4" />
          <span>Mark Attendance</span>
        </button>
      </section>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <p className="text-xs text-slate-500">{card.label}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {card.value}
                </p>
              </div>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${card.color}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </section>

      {/* Assigned Classes */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Assigned Subjects &amp; Classes
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Code</th>
                <th className="px-6 py-3">Subject</th>
                <th className="px-6 py-3">Class</th>
                <th className="px-6 py-3 text-right">Present</th>
                <th className="px-6 py-3 text-right">Absent</th>
                <th className="px-6 py-3">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.subjectBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No subjects are currently assigned to your account.
                  </td>
                </tr>
              ) : (
                data.subjectBreakdown.map((item, idx) => (
                  <tr key={`${item.subjectId}-${item.section}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      {item.subjectCode}
                    </td>
                    <td className="px-6 py-3.5 font-medium text-slate-900">{item.subjectName}</td>
                    <td className="px-6 py-3.5 text-slate-600">{item.section}</td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-emerald-700">
                      {item.present}
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums text-red-700">
                      {item.absent}
                    </td>
                    <td className="px-6 py-3.5">
                      {item.total === 0 ? (
                        <span className="text-xs text-slate-400">No classes yet</span>
                      ) : (
                        <ProgressBar percentage={item.percentage} />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Attendance Sessions */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Recent Attendance Submissions
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('records')}
            className="whitespace-nowrap text-xs font-medium text-blue-700 hover:underline"
          >
            View All
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Period</th>
                <th className="px-6 py-3">Class</th>
                <th className="px-6 py-3">Subject</th>
                <th className="px-6 py-3 text-right">Present / Total</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentSessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No attendance sessions submitted yet.
                  </td>
                </tr>
              ) : (
                data.recentSessions.map((ses) => (
                  <tr key={ses.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-700">
                      {ses.date}
                    </td>
                    <td className="px-6 py-3 font-mono text-xs tabular-nums text-slate-700">
                      Period {ses.period}
                    </td>
                    <td className="px-6 py-3 text-slate-700">
                      {ses.department} Sem {ses.semester} - {ses.section}
                    </td>
                    <td className="px-6 py-3 font-medium text-slate-900">
                      {ses.subjectCode} · {ses.subjectName}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {ses.presentCount} / {ses.totalStudents}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onEditSession(ses.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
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
