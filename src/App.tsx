import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  ClipboardEdit,
  ClipboardList,
  Download,
  FileSpreadsheet,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  PieChart,
  Settings,
  UserCheck,
  UserCircle2,
  Users,
  GitBranch,
  GraduationCap,
} from 'lucide-react';
import { AcademicManagementView } from './components/AcademicManagementView';
import { ChangePasswordView, ProfileView, SettingsView } from './components/AccountSettingsViews';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AttendanceRecordsView } from './components/AttendanceRecordsView';
import { HolidaysView } from './components/HolidaysView';
import { LoginView } from './components/LoginView';
import { MarkAttendanceView } from './components/MarkAttendanceView';
import { ReportsView } from './components/ReportsView';
import { ShortageView } from './components/ShortageView';
import { SidebarLayout, type NavItem } from './components/SidebarLayout';
import { StudentDashboardView } from './components/StudentDashboardView';
import { StudentsView } from './components/StudentsView';
import { SubjectsView } from './components/SubjectsView';
import { StudentWiseView, SubjectWiseView, TeacherAssignedView } from './components/TeacherAnalyticsViews';
import { TeacherAllocationView } from './components/TeacherAllocationView';
import { TeacherDashboardView } from './components/TeacherDashboardView';
import { TeachersView } from './components/TeachersView';
import { TimetableView } from './components/TimetableView';
import { apiRequest, setAuthToken } from './lib/api';
import type { AuthUser } from './types';

const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
  { id: 'academic', label: 'Academic Management', icon: GraduationCap, group: 'Overview' },
  { id: 'departments', label: 'Manage Departments', icon: Building2, group: 'Academic Setup' },
  { id: 'academic-years', label: 'Manage Academic Years', icon: CalendarRange, group: 'Academic Setup' },
  { id: 'semesters', label: 'Manage Semesters', icon: Layers, group: 'Academic Setup' },
  { id: 'sections', label: 'Manage Sections', icon: LayoutGrid, group: 'Academic Setup' },
  { id: 'subjects', label: 'Manage Subjects', icon: BookOpen, group: 'Academic Setup' },
  { id: 'students', label: 'Manage Students', icon: Users, group: 'People & Schedule' },
  { id: 'teachers', label: 'Manage Teachers', icon: UserCheck, group: 'People & Schedule' },
  { id: 'allocations', label: 'Teacher Subject Allocation', icon: GitBranch, group: 'People & Schedule' },
  { id: 'timetable', label: 'Class Timetable', icon: CalendarClock, group: 'People & Schedule' },
  { id: 'records', label: 'Attendance Records', icon: ClipboardList, group: 'Attendance' },
  { id: 'shortage', label: 'Attendance Shortage', icon: AlertTriangle, group: 'Attendance' },
  { id: 'reports', label: 'Reports', icon: BarChart3, group: 'Attendance' },
  { id: 'holidays', label: 'Holidays', icon: CalendarDays, group: 'System' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
  { id: 'profile', label: 'My Profile', icon: UserCircle2, group: 'System' },
];

const TEACHER_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
  { id: 'my-subjects', label: 'My Assigned Subjects', icon: BookMarked, group: 'Overview' },
  { id: 'my-classes', label: 'My Classes', icon: LayoutGrid, group: 'Overview' },
  { id: 'today-timetable', label: "Today's Timetable", icon: CalendarClock, group: 'Overview' },
  { id: 'students', label: 'Student List', icon: Users, group: 'Overview' },
  { id: 'mark', label: 'Mark Attendance', icon: ClipboardCheck, group: 'Attendance' },
  { id: 'edit-attendance', label: 'Edit Attendance', icon: ClipboardEdit, group: 'Attendance' },
  { id: 'records', label: 'Attendance History', icon: ClipboardList, group: 'Attendance' },
  { id: 'subject-wise', label: 'Subject-Wise Attendance', icon: PieChart, group: 'Reports & Analysis' },
  { id: 'student-wise', label: 'Student-Wise Attendance', icon: Users, group: 'Reports & Analysis' },
  { id: 'shortage', label: 'Attendance Shortage', icon: AlertTriangle, group: 'Reports & Analysis' },
  { id: 'daily-reports', label: 'Daily Reports', icon: FileSpreadsheet, group: 'Reports & Analysis' },
  { id: 'monthly-reports', label: 'Monthly Reports', icon: BarChart3, group: 'Reports & Analysis' },
  { id: 'download-reports', label: 'Download Reports', icon: Download, group: 'Reports & Analysis' },
  { id: 'profile', label: 'My Profile', icon: UserCircle2, group: 'Account' },
  { id: 'change-password', label: 'Change Password', icon: KeyRound, group: 'Account' },
];

const STUDENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Dashboard',
  academic: 'Academic Management',
  departments: 'Manage Departments',
  'academic-years': 'Manage Academic Years',
  semesters: 'Manage Semesters',
  sections: 'Manage Sections',
  subjects: 'Manage Subjects',
  students: 'Manage Students',
  teachers: 'Manage Teachers',
  allocations: 'Teacher Subject Allocation',
  timetable: 'Class Timetable',
  'today-timetable': "Today's Timetable",
  'my-subjects': 'My Assigned Subjects',
  'my-classes': 'My Classes',
  mark: 'Mark Attendance',
  'edit-attendance': 'Edit Attendance',
  records: 'Attendance Records',
  'subject-wise': 'Subject-Wise Attendance',
  'student-wise': 'Student-Wise Attendance',
  shortage: 'Attendance Shortage',
  reports: 'Attendance Reports',
  'daily-reports': 'Daily Reports',
  'monthly-reports': 'Monthly Reports',
  'download-reports': 'Download Reports',
  holidays: 'Holidays',
  settings: 'Settings',
  profile: 'My Profile',
  'change-password': 'Change Password',
};

function readPageFromHash(): string {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  return raw && PAGE_TITLES[raw] ? raw : 'dashboard';
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState<string>(() => readPageFromHash());
  const [pendingEditSessionId, setPendingEditSessionId] = useState<number | null>(null);

  useEffect(() => {
    function handleHashChange() {
      setActivePage(readPageFromHash());
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  function navigateTo(page: string) {
    setActivePage(page);
    const targetHash = `#/${page}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }

  function handleLoginSuccess(loggedInUser: AuthUser) {
    setUser(loggedInUser);
    navigateTo('dashboard');
    setPendingEditSessionId(null);
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on sign out
    }
    setAuthToken(null);
    setUser(null);
    navigateTo('dashboard');
    setPendingEditSessionId(null);
  }

  function handleEditSession(sessionId: number) {
    setPendingEditSessionId(sessionId);
    navigateTo('records');
  }

  if (!user) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  const navItems =
    user.role === 'admin' ? ADMIN_NAV : user.role === 'teacher' ? TEACHER_NAV : STUDENT_NAV;

  const pageTitle =
    user.role === 'student'
      ? 'Student Dashboard'
      : activePage === 'dashboard'
        ? user.role === 'admin'
          ? 'Admin Dashboard'
          : 'Teacher Dashboard'
        : activePage === 'students' && user.role === 'teacher'
          ? 'Student List'
          : activePage === 'records' && user.role === 'teacher'
            ? 'Attendance History'
            : PAGE_TITLES[activePage] || 'Dashboard';

  return (
    <SidebarLayout
      user={user}
      navItems={navItems}
      activePage={activePage}
      pageTitle={pageTitle}
      onNavigate={navigateTo}
      onLogout={handleLogout}
    >
      {user.role === 'admin' && (
        <>
          {activePage === 'dashboard' && <AdminDashboardView onNavigate={navigateTo} />}
          {activePage === 'academic' && <AcademicManagementView mode="overview" onNavigate={navigateTo} />}
          {activePage === 'departments' && <AcademicManagementView mode="departments" />}
          {activePage === 'academic-years' && <AcademicManagementView mode="years" />}
          {activePage === 'semesters' && <AcademicManagementView mode="semesters" />}
          {activePage === 'sections' && <AcademicManagementView mode="sections" />}
          {activePage === 'subjects' && <SubjectsView />}
          {activePage === 'students' && <StudentsView />}
          {activePage === 'teachers' && <TeachersView />}
          {activePage === 'allocations' && <TeacherAllocationView />}
          {activePage === 'timetable' && <TimetableView role="admin" />}
          {activePage === 'records' && (
            <AttendanceRecordsView
              initialEditSessionId={pendingEditSessionId}
              onClearInitialEdit={() => setPendingEditSessionId(null)}
            />
          )}
          {activePage === 'shortage' && <ShortageView />}
          {activePage === 'reports' && <ReportsView mode="all" />}
          {activePage === 'holidays' && <HolidaysView />}
          {activePage === 'settings' && <SettingsView />}
          {activePage === 'profile' && <ProfileView user={user} onUserUpdated={setUser} />}
        </>
      )}

      {user.role === 'teacher' && (
        <>
          {activePage === 'dashboard' && (
            <TeacherDashboardView onNavigate={navigateTo} onEditSession={handleEditSession} />
          )}
          {activePage === 'my-subjects' && <TeacherAssignedView mode="subjects" />}
          {activePage === 'my-classes' && <TeacherAssignedView mode="classes" />}
          {activePage === 'today-timetable' && <TimetableView role="teacher" todayOnly />}
          {activePage === 'students' && <StudentsView readOnly />}
          {activePage === 'mark' && <MarkAttendanceView onEditSession={handleEditSession} />}
          {(activePage === 'edit-attendance' || activePage === 'records') && (
            <AttendanceRecordsView
              initialEditSessionId={pendingEditSessionId}
              onClearInitialEdit={() => setPendingEditSessionId(null)}
            />
          )}
          {activePage === 'subject-wise' && <SubjectWiseView />}
          {activePage === 'student-wise' && <StudentWiseView />}
          {activePage === 'shortage' && <ShortageView />}
          {activePage === 'daily-reports' && <ReportsView mode="daily" />}
          {activePage === 'monthly-reports' && <ReportsView mode="monthly" />}
          {activePage === 'download-reports' && <ReportsView mode="download" />}
          {activePage === 'profile' && <ProfileView user={user} onUserUpdated={setUser} />}
          {activePage === 'change-password' && <ChangePasswordView />}
        </>
      )}

      {user.role === 'student' && <StudentDashboardView />}
    </SidebarLayout>
  );
}
