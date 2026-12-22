export type UserRole = 'admin' | 'teacher' | 'student';

export interface AuthUser {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  fullName: string;
  studentId?: number | null;
  teacherId?: number | null;
  usn?: string | null;
  facultyId?: string | null;
  department?: string | null;
  semester?: number | null;
  section?: string | null;
  phone?: string | null;
}

export interface DepartmentRecord {
  id: number;
  name: string;
  code: string;
  active: number;
  studentCount?: number;
  subjectCount?: number;
}

export interface AcademicYearRecord {
  id: number;
  name: string;
  isCurrent: number;
  active: number;
}

export interface YearOfStudyRecord {
  id: number;
  number: number;
  name: string;
}

export interface SemesterRecord {
  id: number;
  number: number;
  name: string;
  yearOfStudyId: number;
  yearOfStudyName: string;
  active: number;
}

export interface SectionRecord {
  id: number;
  name: string;
  active: number;
}

export interface ClassTypeRecord {
  id: number;
  name: string;
  active: number;
}

export interface StudentRecord {
  id: number;
  name: string;
  usn: string;
  email: string;
  department: string;
  semester: number;
  section: string;
  phone: string;
  academicYear?: string;
  yearOfStudy?: string;
  createdAt?: string;
}

export interface TeacherAssignment {
  id?: number;
  teacherId?: number;
  teacherName?: string;
  facultyId?: string;
  subjectId: number;
  subjectName?: string;
  subjectCode?: string;
  department: string;
  semester: number;
  section: string;
  academicYear?: string;
  yearOfStudy?: string;
  classType?: string;
}

export interface TeacherRecord {
  id: number;
  name: string;
  facultyId: string;
  email: string;
  department: string;
  phone: string;
  assignments: TeacherAssignment[];
}

export interface SubjectRecord {
  id: number;
  name: string;
  code: string;
  department: string;
  semester: number;
  subjectType: string;
  credits: number;
  assignedTeachers: Array<{
    teacherId: number;
    teacherName: string;
    section: string;
  }>;
}

export interface TimetableSlot {
  id: number;
  academicYear: string;
  department: string;
  yearOfStudy: string;
  semester: number;
  section: string;
  dayOfWeek: string;
  period: number;
  startTime: string;
  endTime: string;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  teacherId: number;
  teacherName: string;
  classType: string;
  room: string;
}

export interface HolidayRecord {
  id: number;
  date: string;
  title: string;
  description: string;
}

export interface AttendanceSessionSummary {
  id: number;
  date: string;
  department: string;
  semester: number;
  section: string;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  teacherId: number;
  teacherName: string;
  period: number;
  academicYear: string;
  yearOfStudy: string;
  classType: string;
  startTime: string;
  endTime: string;
  totalStudents: number;
  presentCount: number;
  absentCount: number;
  percentage: number;
}

export interface AttendanceEntry {
  studentId: number;
  usn: string;
  name: string;
  status: 'Present' | 'Absent';
  remarks: string;
}

export interface AttendanceSessionDetail {
  session: {
    id: number;
    date: string;
    department: string;
    semester: number;
    section: string;
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    teacherId: number;
    teacherName: string;
    period: number;
    academicYear: string;
    yearOfStudy: string;
    classType: string;
    startTime: string;
    endTime: string;
  };
  records: AttendanceEntry[];
}

export interface AdminDashboardData {
  totalStudents: number;
  totalTeachers: number;
  totalSubjects: number;
  totalDepartments: number;
  todayDate: string;
  todayPresent: number;
  todayAbsent: number;
  overallPercentage: number;
  totalClassesConducted: number;
  shortageCount: number;
  threshold: number;
  dailyTrend: Array<{
    date: string;
    present: number;
    absent: number;
    total: number;
    percentage: number;
  }>;
  subjectBreakdown: Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    present: number;
    absent: number;
    total: number;
    percentage: number;
  }>;
}

export interface TeacherDashboardData {
  teacher: TeacherRecord;
  totalAssignedSubjects: number;
  totalAssignedStudents: number;
  todayClasses: number;
  todayPresent: number;
  todayAbsent: number;
  overallPercentage: number;
  recentSessions: AttendanceSessionSummary[];
  subjectBreakdown: Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    section: string;
    present: number;
    absent: number;
    total: number;
    percentage: number;
  }>;
}

export interface StudentDashboardData {
  profile: StudentRecord;
  overallPercentage: number;
  totalConducted: number;
  totalAttended: number;
  totalAbsent: number;
  subjectWise: Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    totalClasses: number;
    present: number;
    absent: number;
    percentage: number;
  }>;
  history: Array<{
    recordId: number;
    date: string;
    period: number;
    subjectName: string;
    subjectCode: string;
    teacherName: string;
    classType: string;
    status: 'Present' | 'Absent';
    remarks: string;
  }>;
}

export interface ShortageRow {
  studentId: number;
  usn: string;
  name: string;
  department: string;
  semester: number;
  section: string;
  totalClasses: number;
  present: number;
  absent: number;
  percentage: number;
}

export interface ReportRow {
  recordId: number;
  sessionId: number;
  date: string;
  period: number;
  department: string;
  semester: number;
  section: string;
  academicYear: string;
  classType: string;
  subjectName: string;
  subjectCode: string;
  studentName: string;
  usn: string;
  teacherName: string;
  status: 'Present' | 'Absent';
  remarks: string;
}

export interface ReportResponse {
  summary: {
    totalSessions: number;
    totalConducted: number;
    totalAttended: number;
    totalAbsent: number;
    percentage: number;
  };
  rows: ReportRow[];
}

export interface PeriodOption {
  period: number;
  label: string;
  startTime: string;
  endTime: string;
}
