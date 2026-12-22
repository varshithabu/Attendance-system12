import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  createDatabase,
  getTodayISO,
  getTodayWeekday,
  hashPassword,
  semesterToYearOfStudy,
  verifyPassword,
} from './server/db.ts';

type UserRole = 'admin' | 'teacher' | 'student';

interface SessionUser {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  fullName: string;
  studentId: number | null;
  teacherId: number | null;
  usn: string | null;
  facultyId: string | null;
  department: string | null;
  semester: number | null;
  section: string | null;
  phone: string | null;
}

interface AuthedRequest extends Request {
  user?: SessionUser;
  authToken?: string;
}

interface SessionEntry {
  user: SessionUser;
  createdAt: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const sessions = new Map<string, SessionEntry>();
const db = createDatabase();

const PERIOD_OPTIONS = [
  { period: 1, label: 'Period 1', startTime: '09:00', endTime: '10:00' },
  { period: 2, label: 'Period 2', startTime: '10:00', endTime: '11:00' },
  { period: 3, label: 'Period 3', startTime: '11:15', endTime: '12:15' },
  { period: 4, label: 'Period 4', startTime: '12:15', endTime: '13:15' },
  { period: 5, label: 'Period 5', startTime: '14:00', endTime: '15:00' },
  { period: 6, label: 'Period 6', startTime: '15:00', endTime: '16:00' },
  { period: 7, label: 'Period 7', startTime: '16:00', endTime: '17:00' },
  { period: 8, label: 'Period 8', startTime: '17:00', endTime: '18:00' },
];

function calcPercent(present: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Number(((present / total) * 100).toFixed(1));
}

function getSetting(key: string, fallback: string): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? fallback;
}

function getThreshold(): number {
  const val = Number(getSetting('attendance_threshold', '75'));
  return Number.isFinite(val) && val > 0 && val <= 100 ? val : 75;
}

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidMonth(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value);
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function normalizeString(val: unknown, maxLen = 120): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function parsePositiveInt(val: unknown): number | null {
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function getSqlErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('UNIQUE constraint failed')) {
    if (msg.includes('usn')) return 'A student with this USN already exists.';
    if (msg.includes('faculty_id')) return 'A teacher with this Faculty ID already exists.';
    if (msg.includes('subjects.code')) return 'A subject with this subject code already exists.';
    if (msg.includes('departments.code') || msg.includes('departments.name')) {
      return 'A department with this name or code already exists.';
    }
    if (msg.includes('academic_years')) return 'This academic year already exists.';
    if (msg.includes('sections')) return 'This section already exists.';
    if (msg.includes('holidays')) return 'A holiday is already listed for this date.';
    if (msg.includes('timetable')) return 'A timetable entry already exists for this slot.';
    if (msg.includes('teacher_assignments')) return 'This teacher is already assigned to that class and subject.';
    if (msg.includes('email')) return 'This email address is already registered.';
    if (msg.includes('username')) return 'This username is already taken.';
    if (msg.includes('attendance_sessions')) {
      return 'Attendance has already been submitted for this subject, class, date, and period.';
    }
    return 'A duplicate record already exists.';
  }
  return 'Request could not be completed. Please check your input.';
}

function buildSessionUser(userRow: {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  full_name: string;
}): SessionUser {
  let studentRow:
    | { id: number; usn: string; department: string; semester: number; section: string; phone: string }
    | undefined;
  let teacherRow:
    | { id: number; faculty_id: string; department: string; phone: string }
    | undefined;

  if (userRow.role === 'student') {
    studentRow = db
      .prepare('SELECT id, usn, department, semester, section, phone FROM students WHERE user_id = ?')
      .get(userRow.id) as typeof studentRow;
  } else if (userRow.role === 'teacher') {
    teacherRow = db
      .prepare('SELECT id, faculty_id, department, phone FROM teachers WHERE user_id = ?')
      .get(userRow.id) as typeof teacherRow;
  }

  return {
    id: userRow.id,
    email: userRow.email,
    username: userRow.username,
    role: userRow.role,
    fullName: userRow.full_name,
    studentId: studentRow?.id ?? null,
    teacherId: teacherRow?.id ?? null,
    usn: studentRow?.usn ?? null,
    facultyId: teacherRow?.faculty_id ?? null,
    department: studentRow?.department ?? teacherRow?.department ?? null,
    semester: studentRow?.semester ?? null,
    section: studentRow?.section ?? null,
    phone: studentRow?.phone ?? teacherRow?.phone ?? null,
  };
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, entry] of sessions.entries()) {
    if (now - entry.createdAt > SESSION_TTL_MS) sessions.delete(token);
  }
}

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || 'https://varshithabu.github.io')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

function isAllowedOrigin(origin: string, expectedHost: string): boolean {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.has(normalized)) {
    return true;
  }
  try {
    const originHost = new URL(normalized).host;
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get('Origin');
  const expectedHost = req.get('X-Forwarded-Host') || req.get('Host') || '';
  if (origin && isAllowedOrigin(origin, expectedHost)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

function csrfCheck(req: Request, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    if (req.get('X-Requested-With') !== 'StudentAttendanceApp') {
      res.status(403).json({ error: 'Invalid request verification header.' });
      return;
    }
    const origin = req.get('Origin');
    if (origin) {
      const expectedHost = req.get('X-Forwarded-Host') || req.get('Host') || '';
      if (!isAllowedOrigin(origin, expectedHost)) {
        res.status(403).json({ error: 'Cross-origin mutation blocked.' });
        return;
      }
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  pruneExpiredSessions();
  const header = req.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  const token = header.slice(7).trim();
  const entry = sessions.get(token);
  if (!entry) {
    res.status(401).json({ error: 'Session expired. Please log in again.' });
    return;
  }
  req.user = entry.user;
  req.authToken = token;
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

function teacherHasAssignment(
  teacherId: number,
  subjectId: number,
  department: string,
  semester: number,
  section: string
): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM teacher_assignments
       WHERE teacher_id = ? AND subject_id = ? AND department = ? AND semester = ? AND section = ?`
    )
    .get(teacherId, subjectId, department, semester, section);
  return Boolean(row);
}

function getTeacherAssignments(teacherId: number) {
  return db
    .prepare(
      `SELECT ta.id, ta.teacher_id AS teacherId, ta.subject_id AS subjectId,
              s.name AS subjectName, s.code AS subjectCode,
              ta.department, ta.semester, ta.section,
              ta.academic_year AS academicYear, ta.year_of_study AS yearOfStudy,
              ta.class_type AS classType
       FROM teacher_assignments ta
       JOIN subjects s ON s.id = ta.subject_id
       WHERE ta.teacher_id = ?
       ORDER BY ta.department, ta.semester, ta.section, s.code`
    )
    .all(teacherId) as Array<{
    id: number;
    teacherId: number;
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    department: string;
    semester: number;
    section: string;
    academicYear: string;
    yearOfStudy: string;
    classType: string;
  }>;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api', corsMiddleware);
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});
app.use('/api', csrfCheck);

// ---------------- AUTH ----------------
app.post('/api/auth/login', (req: Request, res: Response) => {
  const identifier = normalizeString(req.body?.identifier, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role = normalizeString(req.body?.role, 20) as UserRole;

  if (!identifier || !password || !['admin', 'teacher', 'student'].includes(role)) {
    res.status(400).json({ error: 'Please enter username/email, password, and select a role.' });
    return;
  }

  const userRow = db
    .prepare(
      `SELECT id, email, username, password_hash, role, full_name
       FROM users WHERE (email = ? OR username = ?) AND role = ?`
    )
    .get(identifier, identifier, role) as
    | { id: number; email: string; username: string; password_hash: string; role: UserRole; full_name: string }
    | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials or role selection. Please try again.' });
    return;
  }

  const user = buildSessionUser(userRow);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { user, createdAt: Date.now() });
  res.json({ token, user });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  if (req.authToken) sessions.delete(req.authToken);
  res.json({ message: 'Logged out successfully.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

// ---------------- PROFILE & CHANGE PASSWORD ----------------
app.get('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.put('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const fullName = normalizeString(req.body?.fullName, 100);
  const phone = normalizeString(req.body?.phone, 20);
  if (!fullName) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  const user = req.user!;
  db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(fullName, user.id);
  if (user.role === 'teacher' && user.teacherId) {
    db.prepare('UPDATE teachers SET name = ?, phone = ? WHERE id = ?').run(fullName, phone, user.teacherId);
  } else if (user.role === 'student' && user.studentId) {
    db.prepare('UPDATE students SET name = ?, phone = ? WHERE id = ?').run(fullName, phone, user.studentId);
  }
  const updatedRow = db
    .prepare('SELECT id, email, username, role, full_name FROM users WHERE id = ?')
    .get(user.id) as { id: number; email: string; username: string; role: UserRole; full_name: string };
  const refreshed = buildSessionUser(updatedRow);
  if (req.authToken && sessions.has(req.authToken)) {
    sessions.set(req.authToken, { user: refreshed, createdAt: Date.now() });
  }
  res.json({ message: 'Profile updated successfully.', user: refreshed });
});

app.post('/api/profile/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!currentPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Enter your current password and a new password (min 6 characters).' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string }
    | undefined;
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
  res.json({ message: 'Password updated successfully.' });
});

// ---------------- DYNAMIC DEPENDENT DROPDOWNS ----------------
app.get('/api/dropdowns/academic-years', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT id, name, is_current AS isCurrent FROM academic_years WHERE active = 1 ORDER BY name DESC')
    .all();
  res.json({ academicYears: rows });
});

app.get('/api/dropdowns/departments', requireAuth, (req: AuthedRequest, res: Response) => {
  const user = req.user!;
  if (user.role === 'teacher' && user.teacherId) {
    const rows = db
      .prepare(
        `SELECT DISTINCT d.id, d.name, d.code
         FROM departments d
         JOIN teacher_assignments ta ON ta.department = d.code
         WHERE ta.teacher_id = ? AND d.active = 1
         ORDER BY d.code`
      )
      .all(user.teacherId);
    res.json({ departments: rows });
    return;
  }
  const rows = db.prepare('SELECT id, name, code FROM departments WHERE active = 1 ORDER BY code').all();
  res.json({ departments: rows });
});

app.get('/api/dropdowns/years-of-study', requireAuth, (req: AuthedRequest, res: Response) => {
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const user = req.user!;
  if (user.role === 'teacher' && user.teacherId) {
    const rows = db
      .prepare(
        `SELECT DISTINCT ys.id, ys.number, ys.name
         FROM years_of_study ys
         JOIN semesters sem ON sem.year_of_study_id = ys.id
         JOIN teacher_assignments ta ON ta.semester = sem.number
         WHERE ta.teacher_id = ? ${department ? 'AND ta.department = ?' : ''}
         ORDER BY ys.number`
      )
      .all(...(department ? [user.teacherId, department] : [user.teacherId]));
    res.json({ yearsOfStudy: rows });
    return;
  }
  const rows = db.prepare('SELECT id, number, name FROM years_of_study ORDER BY number').all();
  res.json({ yearsOfStudy: rows });
});

app.get('/api/dropdowns/semesters', requireAuth, (req: AuthedRequest, res: Response) => {
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const yearOfStudy = normalizeString(req.query.yearOfStudy, 40);
  const user = req.user!;

  const clauses = ['sem.active = 1'];
  const params: Array<string | number> = [];
  if (yearOfStudy) {
    clauses.push('ys.name = ?');
    params.push(yearOfStudy);
  }
  if (user.role === 'teacher' && user.teacherId) {
    clauses.push(
      `EXISTS (
         SELECT 1 FROM teacher_assignments ta
         WHERE ta.teacher_id = ? AND ta.semester = sem.number ${department ? 'AND ta.department = ?' : ''}
       )`
    );
    params.push(user.teacherId);
    if (department) params.push(department);
  }
  const rows = db
    .prepare(
      `SELECT sem.id, sem.number, sem.name, ys.name AS yearOfStudyName
       FROM semesters sem
       JOIN years_of_study ys ON ys.id = sem.year_of_study_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY sem.number`
    )
    .all(...params);
  res.json({ semesters: rows });
});

app.get('/api/dropdowns/sections', requireAuth, (req: AuthedRequest, res: Response) => {
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const user = req.user!;

  if (user.role === 'teacher' && user.teacherId) {
    const clauses = ['ta.teacher_id = ?'];
    const params: Array<string | number> = [user.teacherId];
    if (department) {
      clauses.push('ta.department = ?');
      params.push(department);
    }
    if (semester) {
      clauses.push('ta.semester = ?');
      params.push(semester);
    }
    const rows = db
      .prepare(
        `SELECT DISTINCT ta.section AS name
         FROM teacher_assignments ta
         WHERE ${clauses.join(' AND ')}
         ORDER BY ta.section`
      )
      .all(...params);
    res.json({ sections: rows });
    return;
  }

  const rows = db.prepare('SELECT id, name FROM sections WHERE active = 1 ORDER BY name').all();
  res.json({ sections: rows });
});

app.get('/api/dropdowns/subjects', requireAuth, (req: AuthedRequest, res: Response) => {
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const section = normalizeString(req.query.section, 10).toUpperCase();
  const user = req.user!;

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (user.role === 'teacher' && user.teacherId) {
    clauses.push('ta.teacher_id = ?');
    params.push(user.teacherId);
    if (department) {
      clauses.push('ta.department = ?');
      params.push(department);
    }
    if (semester) {
      clauses.push('ta.semester = ?');
      params.push(semester);
    }
    if (section) {
      clauses.push('ta.section = ?');
      params.push(section);
    }
    const rows = db
      .prepare(
        `SELECT DISTINCT s.id, s.code, s.name, s.department, s.semester,
                s.subject_type AS subjectType, s.credits
         FROM subjects s
         JOIN teacher_assignments ta ON ta.subject_id = s.id
         WHERE ${clauses.join(' AND ')}
         ORDER BY s.code`
      )
      .all(...params);
    res.json({ subjects: rows });
    return;
  }

  if (department) {
    clauses.push('department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('semester = ?');
    params.push(semester);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, code, name, department, semester, subject_type AS subjectType, credits
       FROM subjects ${where} ORDER BY code`
    )
    .all(...params);
  res.json({ subjects: rows });
});

app.get('/api/dropdowns/class-types', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT id, name FROM class_types WHERE active = 1 ORDER BY id').all();
  res.json({ classTypes: rows });
});

app.get('/api/dropdowns/periods', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.json({ periods: PERIOD_OPTIONS });
});

// ---------------- ACADEMIC MANAGEMENT CRUD (ADMIN) ----------------
app.get('/api/departments', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT d.id, d.name, d.code, d.active,
              (SELECT COUNT(*) FROM students s WHERE s.department = d.code) AS studentCount,
              (SELECT COUNT(*) FROM subjects sub WHERE sub.department = d.code) AS subjectCount
       FROM departments d ORDER BY d.code`
    )
    .all();
  res.json({ departments: rows });
});

app.post('/api/departments', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const name = normalizeString(req.body?.name, 120);
  const code = normalizeString(req.body?.code, 20).toUpperCase();
  if (!name || !code) {
    res.status(400).json({ error: 'Department name and code are required.' });
    return;
  }
  try {
    db.prepare('INSERT INTO departments (name, code, active) VALUES (?, ?, 1)').run(name, code);
    res.status(201).json({ message: 'Department added successfully.' });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.put('/api/departments/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const name = normalizeString(req.body?.name, 120);
  const code = normalizeString(req.body?.code, 20).toUpperCase();
  const active = req.body?.active === 0 || req.body?.active === false ? 0 : 1;
  if (!id || !name || !code) {
    res.status(400).json({ error: 'Valid department name and code are required.' });
    return;
  }
  try {
    db.prepare('UPDATE departments SET name = ?, code = ?, active = ? WHERE id = ?').run(name, code, active, id);
    res.json({ message: 'Department updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.patch('/api/departments/:id/toggle', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid department ID.' });
    return;
  }
  const row = db.prepare('SELECT active FROM departments WHERE id = ?').get(id) as { active: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Department not found.' });
    return;
  }
  const next = row.active ? 0 : 1;
  db.prepare('UPDATE departments SET active = ? WHERE id = ?').run(next, id);
  res.json({ message: next ? 'Department activated.' : 'Department deactivated.', active: next });
});

// Academic Years
app.get('/api/academic-years', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT id, name, is_current AS isCurrent, active FROM academic_years ORDER BY name DESC')
    .all();
  res.json({ academicYears: rows });
});

app.post('/api/academic-years', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const name = normalizeString(req.body?.name, 30);
  if (!name) {
    res.status(400).json({ error: 'Academic year name is required (e.g. 2028–2029).' });
    return;
  }
  try {
    db.prepare('INSERT INTO academic_years (name, is_current, active) VALUES (?, 0, 1)').run(name);
    res.status(201).json({ message: 'Academic year added successfully.' });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.patch('/api/academic-years/:id/current', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid academic year ID.' });
    return;
  }
  const row = db.prepare('SELECT name FROM academic_years WHERE id = ?').get(id) as { name: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Academic year not found.' });
    return;
  }
  db.exec('BEGIN');
  db.prepare('UPDATE academic_years SET is_current = 0').run();
  db.prepare('UPDATE academic_years SET is_current = 1, active = 1 WHERE id = ?').run(id);
  db.prepare("INSERT INTO settings (key, value) VALUES ('default_academic_year', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(row.name);
  db.exec('COMMIT');
  res.json({ message: `${row.name} set as current academic year.` });
});

app.patch('/api/academic-years/:id/toggle', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const row = id ? (db.prepare('SELECT active FROM academic_years WHERE id = ?').get(id) as { active: number } | undefined) : undefined;
  if (!row || !id) {
    res.status(404).json({ error: 'Academic year not found.' });
    return;
  }
  const next = row.active ? 0 : 1;
  db.prepare('UPDATE academic_years SET active = ? WHERE id = ?').run(next, id);
  res.json({ message: next ? 'Academic year activated.' : 'Academic year deactivated.' });
});

// Semesters
app.get('/api/semesters', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT sem.id, sem.number, sem.name, sem.year_of_study_id AS yearOfStudyId,
              ys.name AS yearOfStudyName, sem.active
       FROM semesters sem
       JOIN years_of_study ys ON ys.id = sem.year_of_study_id
       ORDER BY sem.number`
    )
    .all();
  res.json({ semesters: rows });
});

app.patch('/api/semesters/:id/toggle', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const row = id ? (db.prepare('SELECT active FROM semesters WHERE id = ?').get(id) as { active: number } | undefined) : undefined;
  if (!row || !id) {
    res.status(404).json({ error: 'Semester not found.' });
    return;
  }
  const next = row.active ? 0 : 1;
  db.prepare('UPDATE semesters SET active = ? WHERE id = ?').run(next, id);
  res.json({ message: next ? 'Semester activated.' : 'Semester deactivated.' });
});

// Sections
app.get('/api/sections', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT id, name, active FROM sections ORDER BY name').all();
  res.json({ sections: rows });
});

app.post('/api/sections', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const name = normalizeString(req.body?.name, 10).toUpperCase();
  if (!name) {
    res.status(400).json({ error: 'Section name is required (e.g. G).' });
    return;
  }
  try {
    db.prepare('INSERT INTO sections (name, active) VALUES (?, 1)').run(name);
    res.status(201).json({ message: `Section ${name} added successfully.` });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.patch('/api/sections/:id/toggle', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const row = id ? (db.prepare('SELECT active FROM sections WHERE id = ?').get(id) as { active: number } | undefined) : undefined;
  if (!row || !id) {
    res.status(404).json({ error: 'Section not found.' });
    return;
  }
  const next = row.active ? 0 : 1;
  db.prepare('UPDATE sections SET active = ? WHERE id = ?').run(next, id);
  res.json({ message: next ? 'Section activated.' : 'Section deactivated.' });
});

// Teacher Subject Allocations
app.get('/api/allocations', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    res.json({ allocations: getTeacherAssignments(req.user!.teacherId) });
    return;
  }
  const rows = db
    .prepare(
      `SELECT ta.id, ta.teacher_id AS teacherId, t.name AS teacherName, t.faculty_id AS facultyId,
              ta.subject_id AS subjectId, s.code AS subjectCode, s.name AS subjectName,
              ta.department, ta.semester, ta.section,
              ta.academic_year AS academicYear, ta.year_of_study AS yearOfStudy,
              ta.class_type AS classType
       FROM teacher_assignments ta
       JOIN teachers t ON t.id = ta.teacher_id
       JOIN subjects s ON s.id = ta.subject_id
       ORDER BY t.name, ta.department, ta.semester, ta.section, s.code`
    )
    .all();
  res.json({ allocations: rows });
});

app.post('/api/allocations', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const teacherId = parsePositiveInt(req.body?.teacherId);
  const subjectId = parsePositiveInt(req.body?.subjectId);
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const section = normalizeString(req.body?.section, 10).toUpperCase();
  const academicYear = normalizeString(req.body?.academicYear, 30) || getSetting('default_academic_year', '2026–2027');
  const classType = normalizeString(req.body?.classType, 30) || 'Theory';
  const yearOfStudy = normalizeString(req.body?.yearOfStudy, 30) || (semester ? semesterToYearOfStudy(semester) : 'Second Year');

  if (!teacherId || !subjectId || !department || !semester || semester > 8 || !section) {
    res.status(400).json({ error: 'Please select teacher, department, semester, section, and subject.' });
    return;
  }
  try {
    db.prepare(
      `INSERT INTO teacher_assignments (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(teacherId, subjectId, department, semester, section, academicYear, yearOfStudy, classType);
    res.status(201).json({ message: 'Teacher subject allocation saved.' });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/allocations/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid allocation ID.' });
    return;
  }
  db.prepare('DELETE FROM teacher_assignments WHERE id = ?').run(id);
  res.json({ message: 'Allocation removed.' });
});

// Timetable
app.get('/api/timetable', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const section = normalizeString(req.query.section, 10).toUpperCase();
  const day = normalizeString(req.query.day, 20);

  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    clauses.push('tt.teacher_id = ?');
    params.push(req.user!.teacherId);
  }
  if (department) {
    clauses.push('tt.department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('tt.semester = ?');
    params.push(semester);
  }
  if (section) {
    clauses.push('tt.section = ?');
    params.push(section);
  }
  if (day) {
    clauses.push('tt.day_of_week = ?');
    params.push(day);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const slots = db
    .prepare(
      `SELECT tt.id, tt.academic_year AS academicYear, tt.department, tt.year_of_study AS yearOfStudy,
              tt.semester, tt.section, tt.day_of_week AS dayOfWeek, tt.period,
              tt.start_time AS startTime, tt.end_time AS endTime,
              tt.subject_id AS subjectId, s.name AS subjectName, s.code AS subjectCode,
              tt.teacher_id AS teacherId, t.name AS teacherName,
              tt.class_type AS classType, tt.room
       FROM timetable tt
       JOIN subjects s ON s.id = tt.subject_id
       JOIN teachers t ON t.id = tt.teacher_id
       ${where}
       ORDER BY
         CASE tt.day_of_week
           WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
           WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 ELSE 7
         END,
         tt.period`
    )
    .all(...params);
  res.json({ slots, todayDay: getTodayWeekday() });
});

app.post('/api/timetable', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const academicYear = normalizeString(req.body?.academicYear, 30) || getSetting('default_academic_year', '2026–2027');
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const section = normalizeString(req.body?.section, 10).toUpperCase();
  const dayOfWeek = normalizeString(req.body?.dayOfWeek, 20);
  const period = parsePositiveInt(req.body?.period);
  const startTime = normalizeString(req.body?.startTime, 10) || '09:00';
  const endTime = normalizeString(req.body?.endTime, 10) || '10:00';
  const subjectId = parsePositiveInt(req.body?.subjectId);
  const teacherId = parsePositiveInt(req.body?.teacherId);
  const classType = normalizeString(req.body?.classType, 30) || 'Theory';
  const room = normalizeString(req.body?.room, 30);

  if (!department || !semester || !section || !dayOfWeek || !period || period > 8 || !subjectId || !teacherId) {
    res.status(400).json({ error: 'Please complete all required timetable fields.' });
    return;
  }
  try {
    db.prepare(
      `INSERT INTO timetable (academic_year, department, year_of_study, semester, section, day_of_week, period, start_time, end_time, subject_id, teacher_id, class_type, room)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(academicYear, department, semesterToYearOfStudy(semester), semester, section, dayOfWeek, period, startTime, endTime, subjectId, teacherId, classType, room);
    res.status(201).json({ message: 'Timetable slot added successfully.' });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/timetable/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid timetable ID.' });
    return;
  }
  db.prepare('DELETE FROM timetable WHERE id = ?').run(id);
  res.json({ message: 'Timetable slot removed.' });
});

// Holidays
app.get('/api/holidays', requireAuth, (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT id, date, title, description FROM holidays ORDER BY date ASC').all();
  res.json({ holidays: rows });
});

app.post('/api/holidays', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const date = normalizeString(req.body?.date, 12);
  const title = normalizeString(req.body?.title, 100);
  const description = normalizeString(req.body?.description, 200);
  if (!date || !isValidDate(date) || !title) {
    res.status(400).json({ error: 'Valid date and holiday title are required.' });
    return;
  }
  try {
    db.prepare('INSERT INTO holidays (date, title, description) VALUES (?, ?, ?)').run(date, title, description);
    res.status(201).json({ message: 'Holiday added successfully.' });
  } catch (err) {
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/holidays/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid holiday ID.' });
    return;
  }
  db.prepare('DELETE FROM holidays WHERE id = ?').run(id);
  res.json({ message: 'Holiday deleted.' });
});

// Settings
app.get('/api/settings', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

app.put('/api/settings', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const allowedKeys = ['institution_name', 'attendance_threshold', 'default_academic_year', 'default_period_minutes'];
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  for (const key of allowedKeys) {
    if (req.body?.[key] !== undefined) {
      const val = normalizeString(String(req.body[key]), 120);
      if (key === 'attendance_threshold') {
        const num = Number(val);
        if (!Number.isFinite(num) || num < 1 || num > 100) continue;
      }
      upsert.run(key, val);
    }
  }
  res.json({ message: 'System settings saved successfully.' });
});

// ---------------- SHORTAGE & ANALYTICS ----------------
app.get('/api/attendance/shortage', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const threshold = req.query.threshold ? Number(req.query.threshold) : getThreshold();
  const safeThreshold = Number.isFinite(threshold) && threshold > 0 && threshold <= 100 ? threshold : 75;
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const section = normalizeString(req.query.section, 10).toUpperCase();

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    const assigns = getTeacherAssignments(req.user!.teacherId);
    if (assigns.length === 0) {
      res.json({ threshold: safeThreshold, rows: [] });
      return;
    }
    clauses.push(`(${assigns.map(() => '(st.department = ? AND st.semester = ? AND st.section = ?)').join(' OR ')})`);
    for (const a of assigns) params.push(a.department, a.semester, a.section);
  }
  if (department) {
    clauses.push('st.department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('st.semester = ?');
    params.push(semester);
  }
  if (section) {
    clauses.push('st.section = ?');
    params.push(section);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT st.id AS studentId, st.usn, st.name, st.department, st.semester, st.section,
              COUNT(ar.id) AS totalClasses,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent
       FROM students st
       LEFT JOIN attendance_records ar ON ar.student_id = st.id
       ${where}
       GROUP BY st.id
       HAVING totalClasses > 0
       ORDER BY (CAST(present AS FLOAT) / totalClasses) ASC, st.usn ASC`
    )
    .all(...params) as Array<{
    studentId: number;
    usn: string;
    name: string;
    department: string;
    semester: number;
    section: string;
    totalClasses: number;
    present: number | null;
    absent: number | null;
  }>;

  const shortage = rows
    .map((r) => ({
      ...r,
      present: r.present || 0,
      absent: r.absent || 0,
      percentage: calcPercent(r.present || 0, r.totalClasses || 0),
    }))
    .filter((r) => r.percentage < safeThreshold);

  res.json({ threshold: safeThreshold, rows: shortage });
});

app.get('/api/teacher/subject-wise', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res: Response) => {
  const teacherFilter = req.user!.role === 'teacher' ? req.user!.teacherId : null;
  const where = teacherFilter ? 'WHERE ses.teacher_id = ?' : '';
  const params = teacherFilter ? [teacherFilter] : [];
  const rows = db
    .prepare(
      `SELECT s.id AS subjectId, s.code AS subjectCode, s.name AS subjectName,
              ses.department, ses.semester, ses.section,
              COUNT(DISTINCT ses.id) AS totalSessions,
              COUNT(ar.id) AS totalRecords,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent
       FROM attendance_sessions ses
       JOIN subjects s ON s.id = ses.subject_id
       JOIN attendance_records ar ON ar.session_id = ses.id
       ${where}
       GROUP BY s.id, ses.department, ses.semester, ses.section
       ORDER BY s.code, ses.section`
    )
    .all(...params) as Array<{
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    department: string;
    semester: number;
    section: string;
    totalSessions: number;
    totalRecords: number;
    present: number | null;
    absent: number | null;
  }>;

  res.json({
    rows: rows.map((r) => ({
      ...r,
      present: r.present || 0,
      absent: r.absent || 0,
      percentage: calcPercent(r.present || 0, r.totalRecords || 0),
    })),
  });
});

app.get('/api/teacher/student-wise', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res: Response) => {
  const teacherFilter = req.user!.role === 'teacher' ? req.user!.teacherId : null;
  const search = normalizeString(req.query.search, 80);
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (teacherFilter) {
    const assigns = getTeacherAssignments(teacherFilter);
    if (assigns.length === 0) {
      res.json({ rows: [] });
      return;
    }
    clauses.push(`(${assigns.map(() => '(st.department = ? AND st.semester = ? AND st.section = ?)').join(' OR ')})`);
    for (const a of assigns) params.push(a.department, a.semester, a.section);
  }
  if (search) {
    clauses.push('(st.name LIKE ? OR st.usn LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT st.id AS studentId, st.usn, st.name, st.department, st.semester, st.section,
              COUNT(ar.id) AS totalClasses,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent
       FROM students st
       LEFT JOIN attendance_records ar ON ar.student_id = st.id
       ${where}
       GROUP BY st.id
       ORDER BY st.department, st.semester, st.section, st.usn`
    )
    .all(...params) as Array<{
    studentId: number;
    usn: string;
    name: string;
    department: string;
    semester: number;
    section: string;
    totalClasses: number;
    present: number | null;
    absent: number | null;
  }>;

  res.json({
    rows: rows.map((r) => ({
      ...r,
      present: r.present || 0,
      absent: r.absent || 0,
      percentage: calcPercent(r.present || 0, r.totalClasses || 0),
    })),
  });
});

// ---------------- ADMIN DASHBOARD ----------------
app.get('/api/dashboard/admin', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const todayDate = getTodayISO();
  const threshold = getThreshold();
  const totalStudents = (db.prepare('SELECT COUNT(*) AS c FROM students').get() as { c: number }).c;
  const totalTeachers = (db.prepare('SELECT COUNT(*) AS c FROM teachers').get() as { c: number }).c;
  const totalSubjects = (db.prepare('SELECT COUNT(*) AS c FROM subjects').get() as { c: number }).c;
  const totalDepartments = (db.prepare('SELECT COUNT(*) AS c FROM departments WHERE active = 1').get() as { c: number }).c;

  const todayStats = db
    .prepare(
      `SELECT
         SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
         SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
       FROM attendance_records ar
       JOIN attendance_sessions ses ON ses.id = ar.session_id
       WHERE ses.date = ?`
    )
    .get(todayDate) as { presentCount: number | null; absentCount: number | null };

  const overallStats = db
    .prepare(
      `SELECT COUNT(*) AS totalConducted,
              SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS presentCount
       FROM attendance_records`
    )
    .get() as { totalConducted: number; presentCount: number | null };

  const shortageRows = db
    .prepare(
      `SELECT COUNT(*) AS totalC,
              SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS presC
       FROM attendance_records
       GROUP BY student_id
       HAVING totalC > 0 AND (CAST(presC AS FLOAT) / totalC) * 100 < ?`
    )
    .all(threshold);

  const dailyTrendRows = db
    .prepare(
      `SELECT ses.date,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
              COUNT(ar.id) AS total
       FROM attendance_sessions ses
       JOIN attendance_records ar ON ar.session_id = ses.id
       GROUP BY ses.date ORDER BY ses.date DESC LIMIT 10`
    )
    .all() as Array<{ date: string; present: number; absent: number; total: number }>;

  const subjectRows = db
    .prepare(
      `SELECT s.id AS subjectId, s.name AS subjectName, s.code AS subjectCode,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent,
              COUNT(ar.id) AS total
       FROM subjects s
       JOIN attendance_sessions ses ON ses.subject_id = s.id
       LEFT JOIN attendance_records ar ON ar.session_id = ses.id
       GROUP BY s.id ORDER BY s.code`
    )
    .all() as Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    present: number | null;
    absent: number | null;
    total: number;
  }>;

  res.json({
    totalStudents,
    totalTeachers,
    totalSubjects,
    totalDepartments,
    todayDate,
    todayPresent: todayStats.presentCount || 0,
    todayAbsent: todayStats.absentCount || 0,
    overallPercentage: calcPercent(overallStats.presentCount || 0, overallStats.totalConducted || 0),
    totalClassesConducted: overallStats.totalConducted || 0,
    shortageCount: shortageRows.length,
    threshold,
    dailyTrend: dailyTrendRows.reverse().map((r) => ({
      date: r.date,
      present: r.present || 0,
      absent: r.absent || 0,
      total: r.total || 0,
      percentage: calcPercent(r.present || 0, r.total || 0),
    })),
    subjectBreakdown: subjectRows.map((r) => ({
      subjectId: r.subjectId,
      subjectName: r.subjectName,
      subjectCode: r.subjectCode,
      present: r.present || 0,
      absent: r.absent || 0,
      total: r.total || 0,
      percentage: calcPercent(r.present || 0, r.total || 0),
    })),
  });
});

// ---------------- TEACHER DASHBOARD ----------------
app.get('/api/dashboard/teacher', requireAuth, requireRole('teacher'), (req: AuthedRequest, res: Response) => {
  const teacherId = req.user!.teacherId;
  if (!teacherId) {
    res.status(404).json({ error: 'Teacher profile not found.' });
    return;
  }
  const teacherRow = db
    .prepare('SELECT id, name, faculty_id AS facultyId, email, department, phone FROM teachers WHERE id = ?')
    .get(teacherId) as { id: number; name: string; facultyId: string; email: string; department: string; phone: string };
  const assignments = getTeacherAssignments(teacherId);
  const uniqueSubjects = new Set(assignments.map((a) => a.subjectId));

  const studentSet = new Set<number>();
  const findClassStudents = db.prepare('SELECT id FROM students WHERE department = ? AND semester = ? AND section = ?');
  for (const a of assignments) {
    for (const r of findClassStudents.all(a.department, a.semester, a.section) as Array<{ id: number }>) {
      studentSet.add(r.id);
    }
  }

  const todayDate = getTodayISO();
  const todayStats = db
    .prepare(
      `SELECT COUNT(DISTINCT ses.id) AS classes,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
       FROM attendance_sessions ses
       LEFT JOIN attendance_records ar ON ar.session_id = ses.id
       WHERE ses.teacher_id = ? AND ses.date = ?`
    )
    .get(teacherId, todayDate) as { classes: number; presentCount: number | null; absentCount: number | null };

  const overallStats = db
    .prepare(
      `SELECT COUNT(ar.id) AS totalConducted,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS presentCount
       FROM attendance_sessions ses
       JOIN attendance_records ar ON ar.session_id = ses.id
       WHERE ses.teacher_id = ?`
    )
    .get(teacherId) as { totalConducted: number; presentCount: number | null };

  const recentRows = db
    .prepare(
      `SELECT ses.id, ses.date, ses.department, ses.semester, ses.section,
              ses.academic_year AS academicYear, ses.year_of_study AS yearOfStudy,
              ses.class_type AS classType, ses.start_time AS startTime, ses.end_time AS endTime,
              ses.subject_id AS subjectId, s.name AS subjectName, s.code AS subjectCode,
              ses.teacher_id AS teacherId, t.name AS teacherName, ses.period,
              COUNT(ar.id) AS totalStudents,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
       FROM attendance_sessions ses
       JOIN subjects s ON s.id = ses.subject_id
       JOIN teachers t ON t.id = ses.teacher_id
       LEFT JOIN attendance_records ar ON ar.session_id = ses.id
       WHERE ses.teacher_id = ?
       GROUP BY ses.id ORDER BY ses.date DESC, ses.period DESC LIMIT 8`
    )
    .all(teacherId) as Array<Record<string, unknown>>;

  const breakdownRows = assignments.map((a) => {
    const stats = db
      .prepare(
        `SELECT COUNT(ar.id) AS total,
                SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent
         FROM attendance_sessions ses
         JOIN attendance_records ar ON ar.session_id = ses.id
         WHERE ses.teacher_id = ? AND ses.subject_id = ? AND ses.department = ? AND ses.semester = ? AND ses.section = ?`
      )
      .get(teacherId, a.subjectId, a.department, a.semester, a.section) as {
      total: number;
      present: number | null;
      absent: number | null;
    };
    return {
      subjectId: a.subjectId,
      subjectName: a.subjectName,
      subjectCode: a.subjectCode,
      section: `${a.department} Sem ${a.semester} - ${a.section}`,
      present: stats.present || 0,
      absent: stats.absent || 0,
      total: stats.total || 0,
      percentage: calcPercent(stats.present || 0, stats.total || 0),
    };
  });

  res.json({
    teacher: { ...teacherRow, assignments },
    totalAssignedSubjects: uniqueSubjects.size,
    totalAssignedStudents: studentSet.size,
    todayClasses: todayStats.classes || 0,
    todayPresent: todayStats.presentCount || 0,
    todayAbsent: todayStats.absentCount || 0,
    overallPercentage: calcPercent(overallStats.presentCount || 0, overallStats.totalConducted || 0),
    recentSessions: recentRows.map((r) => ({
      ...r,
      presentCount: Number(r.presentCount || 0),
      absentCount: Number(r.absentCount || 0),
      percentage: calcPercent(Number(r.presentCount || 0), Number(r.totalStudents || 0)),
    })),
    subjectBreakdown: breakdownRows,
  });
});

// ---------------- STUDENT DASHBOARD ----------------
app.get('/api/dashboard/student', requireAuth, requireRole('student'), (req: AuthedRequest, res: Response) => {
  const studentId = req.user!.studentId;
  if (!studentId) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }
  const profile = db
    .prepare(
      `SELECT id, name, usn, email, department, semester, section, phone,
              academic_year AS academicYear, year_of_study AS yearOfStudy
       FROM students WHERE id = ?`
    )
    .get(studentId) as { id: number; name: string; usn: string; email: string; department: string; semester: number; section: string; phone: string };

  const overall = db
    .prepare(
      `SELECT COUNT(*) AS totalConducted,
              SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS totalAttended,
              SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS totalAbsent
       FROM attendance_records WHERE student_id = ?`
    )
    .get(studentId) as { totalConducted: number; totalAttended: number | null; totalAbsent: number | null };

  const subjectWiseRows = db
    .prepare(
      `SELECT s.id AS subjectId, s.name AS subjectName, s.code AS subjectCode,
              COUNT(ar.id) AS totalClasses,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absent
       FROM subjects s
       LEFT JOIN attendance_sessions ses
         ON ses.subject_id = s.id AND ses.department = ? AND ses.semester = ? AND ses.section = ?
       LEFT JOIN attendance_records ar
         ON ar.session_id = ses.id AND ar.student_id = ?
       WHERE s.department = ? AND s.semester = ?
       GROUP BY s.id ORDER BY s.code`
    )
    .all(profile.department, profile.semester, profile.section, studentId, profile.department, profile.semester) as Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    totalClasses: number;
    present: number | null;
    absent: number | null;
  }>;

  const history = db
    .prepare(
      `SELECT ar.id AS recordId, ses.date, ses.period, ses.class_type AS classType,
              s.name AS subjectName, s.code AS subjectCode,
              t.name AS teacherName, ar.status, ar.remarks
       FROM attendance_records ar
       JOIN attendance_sessions ses ON ses.id = ar.session_id
       JOIN subjects s ON s.id = ses.subject_id
       JOIN teachers t ON t.id = ses.teacher_id
       WHERE ar.student_id = ?
       ORDER BY ses.date DESC, ses.period DESC LIMIT 60`
    )
    .all(studentId);

  const totalConducted = overall.totalConducted || 0;
  const totalAttended = overall.totalAttended || 0;
  res.json({
    profile,
    overallPercentage: calcPercent(totalAttended, totalConducted),
    totalConducted,
    totalAttended,
    totalAbsent: overall.totalAbsent || 0,
    subjectWise: subjectWiseRows.map((r) => ({
      ...r,
      totalClasses: r.totalClasses || 0,
      present: r.present || 0,
      absent: r.absent || 0,
      percentage: calcPercent(r.present || 0, r.totalClasses || 0),
    })),
    history,
  });
});

// ---------------- STUDENTS CRUD ----------------
app.get('/api/students', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const search = normalizeString(req.query.search, 80);
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const section = normalizeString(req.query.section, 10).toUpperCase();

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    const assignments = getTeacherAssignments(req.user!.teacherId);
    if (assignments.length === 0) {
      res.json({ students: [] });
      return;
    }
    clauses.push(`(${assignments.map(() => '(department = ? AND semester = ? AND section = ?)').join(' OR ')})`);
    for (const a of assignments) params.push(a.department, a.semester, a.section);
  }
  if (search) {
    clauses.push('(name LIKE ? OR usn LIKE ? OR email LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  if (department) {
    clauses.push('department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('semester = ?');
    params.push(semester);
  }
  if (section) {
    clauses.push('section = ?');
    params.push(section);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const students = db
    .prepare(
      `SELECT id, name, usn, email, department, semester, section, phone,
              academic_year AS academicYear, year_of_study AS yearOfStudy, created_at AS createdAt
       FROM students ${where} ORDER BY department, semester, section, usn`
    )
    .all(...params);
  res.json({ students });
});

app.post('/api/students', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const name = normalizeString(req.body?.name, 100);
  const usn = normalizeString(req.body?.usn, 30).toUpperCase();
  const email = normalizeString(req.body?.email, 120).toLowerCase();
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const section = normalizeString(req.body?.section, 5).toUpperCase();
  const phone = normalizeString(req.body?.phone, 20);
  const academicYear = normalizeString(req.body?.academicYear, 30) || getSetting('default_academic_year', '2026–2027');
  const yearOfStudy = semester ? semesterToYearOfStudy(semester) : 'First Year';

  if (!name || !usn || !email || !isValidEmail(email) || !department || !semester || semester > 8 || !section) {
    res.status(400).json({ error: 'Please provide valid student details.' });
    return;
  }

  db.exec('BEGIN');
  try {
    const uRes = db
      .prepare('INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)')
      .run(email, usn.toLowerCase(), hashPassword('Student@123'), 'student', name);
    db.prepare(
      `INSERT INTO students (user_id, name, usn, email, department, semester, section, phone, academic_year, year_of_study)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(Number(uRes.lastInsertRowid), name, usn, email, department, semester, section, phone, academicYear, yearOfStudy);
    db.exec('COMMIT');
    res.status(201).json({ message: 'Student added successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.put('/api/students/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const existing = id
    ? (db.prepare('SELECT id, user_id FROM students WHERE id = ?').get(id) as { id: number; user_id: number | null } | undefined)
    : undefined;
  if (!existing || !id) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  const name = normalizeString(req.body?.name, 100);
  const usn = normalizeString(req.body?.usn, 30).toUpperCase();
  const email = normalizeString(req.body?.email, 120).toLowerCase();
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const section = normalizeString(req.body?.section, 5).toUpperCase();
  const phone = normalizeString(req.body?.phone, 20);
  const academicYear = normalizeString(req.body?.academicYear, 30) || getSetting('default_academic_year', '2026–2027');

  if (!name || !usn || !email || !isValidEmail(email) || !department || !semester || semester > 8 || !section) {
    res.status(400).json({ error: 'Please provide valid student details.' });
    return;
  }
  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE students SET name = ?, usn = ?, email = ?, department = ?, semester = ?, section = ?, phone = ?, academic_year = ?, year_of_study = ? WHERE id = ?`
    ).run(name, usn, email, department, semester, section, phone, academicYear, semesterToYearOfStudy(semester), id);
    if (existing.user_id) {
      db.prepare('UPDATE users SET email = ?, full_name = ? WHERE id = ?').run(email, name, existing.user_id);
    }
    db.exec('COMMIT');
    res.json({ message: 'Student updated successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/students/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const existing = id
    ? (db.prepare('SELECT id, user_id FROM students WHERE id = ?').get(id) as { id: number; user_id: number | null } | undefined)
    : undefined;
  if (!existing || !id) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    if (existing.user_id) db.prepare('DELETE FROM users WHERE id = ?').run(existing.user_id);
    db.exec('COMMIT');
    res.json({ message: 'Student deleted successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

// ---------------- TEACHERS CRUD ----------------
app.get('/api/teachers', requireAuth, requireRole('admin'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT id, name, faculty_id AS facultyId, email, department, phone FROM teachers ORDER BY faculty_id')
    .all() as Array<{ id: number; name: string; facultyId: string; email: string; department: string; phone: string }>;
  res.json({ teachers: rows.map((t) => ({ ...t, assignments: getTeacherAssignments(t.id) })) });
});

app.post('/api/teachers', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const name = normalizeString(req.body?.name, 100);
  const facultyId = normalizeString(req.body?.facultyId, 30).toUpperCase();
  const email = normalizeString(req.body?.email, 120).toLowerCase();
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const phone = normalizeString(req.body?.phone, 20);
  const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : [];

  if (!name || !facultyId || !email || !isValidEmail(email) || !department) {
    res.status(400).json({ error: 'Please enter valid teacher name, Faculty ID, email, and department.' });
    return;
  }
  db.exec('BEGIN');
  try {
    const uRes = db
      .prepare('INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)')
      .run(email, facultyId.toLowerCase(), hashPassword('Teacher@123'), 'teacher', name);
    const tRes = db
      .prepare('INSERT INTO teachers (user_id, name, faculty_id, email, department, phone) VALUES (?, ?, ?, ?, ?, ?)')
      .run(Number(uRes.lastInsertRowid), name, facultyId, email, department, phone);
    const teacherId = Number(tRes.lastInsertRowid);
    const insAssign = db.prepare(
      `INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
       VALUES (?, ?, ?, ?, ?, '2026–2027', ?, 'Theory')`
    );
    for (const a of assignments) {
      const subId = parsePositiveInt(a?.subjectId);
      const sem = parsePositiveInt(a?.semester);
      const dept = normalizeString(a?.department || department, 20).toUpperCase();
      const sec = normalizeString(a?.section || 'A', 5).toUpperCase();
      if (subId && sem && sem <= 8 && sec) insAssign.run(teacherId, subId, dept, sem, sec, semesterToYearOfStudy(sem));
    }
    db.exec('COMMIT');
    res.status(201).json({ message: 'Teacher added successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.put('/api/teachers/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const existing = id
    ? (db.prepare('SELECT id, user_id FROM teachers WHERE id = ?').get(id) as { id: number; user_id: number | null } | undefined)
    : undefined;
  if (!existing || !id) {
    res.status(404).json({ error: 'Teacher not found.' });
    return;
  }
  const name = normalizeString(req.body?.name, 100);
  const facultyId = normalizeString(req.body?.facultyId, 30).toUpperCase();
  const email = normalizeString(req.body?.email, 120).toLowerCase();
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const phone = normalizeString(req.body?.phone, 20);
  const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : null;

  if (!name || !facultyId || !email || !isValidEmail(email) || !department) {
    res.status(400).json({ error: 'Please fill in all required teacher fields.' });
    return;
  }
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE teachers SET name = ?, faculty_id = ?, email = ?, department = ?, phone = ? WHERE id = ?').run(
      name, facultyId, email, department, phone, id
    );
    if (existing.user_id) {
      db.prepare('UPDATE users SET email = ?, full_name = ? WHERE id = ?').run(email, name, existing.user_id);
    }
    if (assignments !== null) {
      db.prepare('DELETE FROM teacher_assignments WHERE teacher_id = ?').run(id);
      const insAssign = db.prepare(
        `INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
         VALUES (?, ?, ?, ?, ?, '2026–2027', ?, 'Theory')`
      );
      for (const a of assignments) {
        const subId = parsePositiveInt(a?.subjectId);
        const sem = parsePositiveInt(a?.semester);
        const dept = normalizeString(a?.department || department, 20).toUpperCase();
        const sec = normalizeString(a?.section || 'A', 5).toUpperCase();
        if (subId && sem && sem <= 8 && sec) insAssign.run(id, subId, dept, sem, sec, semesterToYearOfStudy(sem));
      }
    }
    db.exec('COMMIT');
    res.json({ message: 'Teacher updated successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/teachers/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const existing = id
    ? (db.prepare('SELECT id, user_id FROM teachers WHERE id = ?').get(id) as { id: number; user_id: number | null } | undefined)
    : undefined;
  if (!existing || !id) {
    res.status(404).json({ error: 'Teacher not found.' });
    return;
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
    if (existing.user_id) db.prepare('DELETE FROM users WHERE id = ?').run(existing.user_id);
    db.exec('COMMIT');
    res.json({ message: 'Teacher deleted successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

// ---------------- SUBJECTS CRUD ----------------
app.get('/api/subjects', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (department) {
    clauses.push('department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('semester = ?');
    params.push(semester);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, name, code, department, semester, subject_type AS subjectType, credits
       FROM subjects ${where} ORDER BY department, semester, code`
    )
    .all(...params) as Array<{ id: number; name: string; code: string; department: string; semester: number; subjectType: string; credits: number }>;

  const findTeachers = db.prepare(
    `SELECT ta.teacher_id AS teacherId, t.name AS teacherName, ta.section
     FROM teacher_assignments ta
     JOIN teachers t ON t.id = ta.teacher_id
     WHERE ta.subject_id = ? ORDER BY ta.section, t.name`
  );

  const subjects = rows
    .filter((s) => {
      if (req.user!.role === 'teacher' && req.user!.teacherId) {
        return Boolean(
          db.prepare('SELECT 1 FROM teacher_assignments WHERE teacher_id = ? AND subject_id = ?').get(req.user!.teacherId, s.id)
        );
      }
      return true;
    })
    .map((s) => ({ ...s, assignedTeachers: findTeachers.all(s.id) }));

  res.json({ subjects });
});

app.post('/api/subjects', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const name = normalizeString(req.body?.name, 120);
  const code = normalizeString(req.body?.code, 20).toUpperCase();
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const subjectType = normalizeString(req.body?.subjectType, 30) || 'Theory';
  const credits = parsePositiveInt(req.body?.credits) || 4;
  const assignedTeacherId = req.body?.teacherId ? parsePositiveInt(req.body.teacherId) : null;
  const sectionsRaw = Array.isArray(req.body?.sections) ? req.body.sections : ['A'];

  if (!name || !code || !department || !semester || semester > 8) {
    res.status(400).json({ error: 'Please enter valid subject name, code, department, and semester.' });
    return;
  }
  db.exec('BEGIN');
  try {
    const sRes = db
      .prepare('INSERT INTO subjects (name, code, department, semester, subject_type, credits) VALUES (?, ?, ?, ?, ?, ?)')
      .run(name, code, department, semester, subjectType, Math.min(credits, 10));
    const subjectId = Number(sRes.lastInsertRowid);
    if (assignedTeacherId) {
      const insAssign = db.prepare(
        `INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
         VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)`
      );
      for (const secVal of sectionsRaw) {
        const sec = normalizeString(secVal, 5).toUpperCase();
        if (sec) insAssign.run(assignedTeacherId, subjectId, department, semester, sec, semesterToYearOfStudy(semester), subjectType);
      }
    }
    db.exec('COMMIT');
    res.status(201).json({ message: 'Subject added successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.put('/api/subjects/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id || !db.prepare('SELECT id FROM subjects WHERE id = ?').get(id)) {
    res.status(404).json({ error: 'Subject not found.' });
    return;
  }
  const name = normalizeString(req.body?.name, 120);
  const code = normalizeString(req.body?.code, 20).toUpperCase();
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const subjectType = normalizeString(req.body?.subjectType, 30) || 'Theory';
  const credits = parsePositiveInt(req.body?.credits) || 4;
  const assignedTeacherId = req.body?.teacherId ? parsePositiveInt(req.body.teacherId) : null;

  if (!name || !code || !department || !semester || semester > 8) {
    res.status(400).json({ error: 'Please enter valid subject details.' });
    return;
  }
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE subjects SET name = ?, code = ?, department = ?, semester = ?, subject_type = ?, credits = ? WHERE id = ?').run(
      name, code, department, semester, subjectType, Math.min(credits, 10), id
    );
    if (req.body?.updateTeacherAssignment) {
      db.prepare('DELETE FROM teacher_assignments WHERE subject_id = ?').run(id);
      if (assignedTeacherId) {
        const secs = Array.isArray(req.body?.sections) && req.body.sections.length ? req.body.sections : ['A'];
        const insAssign = db.prepare(
          `INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
           VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)`
        );
        for (const sVal of secs) {
          const sec = normalizeString(sVal, 5).toUpperCase();
          if (sec) insAssign.run(assignedTeacherId, id, department, semester, sec, semesterToYearOfStudy(semester), subjectType);
        }
      }
    }
    db.exec('COMMIT');
    res.json({ message: 'Subject updated successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/subjects/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id || !db.prepare('DELETE FROM subjects WHERE id = ?').run(id).changes) {
    res.status(404).json({ error: 'Subject not found.' });
    return;
  }
  res.json({ message: 'Subject deleted successfully.' });
});

// ---------------- ATTENDANCE ----------------
app.get('/api/attendance/roster', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res: Response) => {
  const date = normalizeString(req.query.date, 12);
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.query.semester);
  const section = normalizeString(req.query.section, 10).toUpperCase();
  const subjectId = parsePositiveInt(req.query.subjectId);
  const period = parsePositiveInt(req.query.period);

  if (!date || !isValidDate(date) || !department || !semester || !section || !subjectId || !period || period > 8) {
    res.status(400).json({ error: 'Please select valid academic year, department, semester, section, subject, date, and period.' });
    return;
  }
  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    if (!teacherHasAssignment(req.user!.teacherId, subjectId, department, semester, section)) {
      res.status(403).json({ error: 'You are not assigned to this subject and class section.' });
      return;
    }
  }
  const existingSession = db
    .prepare(
      `SELECT id FROM attendance_sessions
       WHERE date = ? AND department = ? AND semester = ? AND section = ? AND subject_id = ? AND period = ?`
    )
    .get(date, department, semester, section, subjectId, period) as { id: number } | undefined;

  const holiday = db.prepare('SELECT title FROM holidays WHERE date = ?').get(date) as { title: string } | undefined;
  const students = db
    .prepare('SELECT id AS studentId, usn, name FROM students WHERE department = ? AND semester = ? AND section = ? ORDER BY usn')
    .all(department, semester, section);

  res.json({ students, existingSessionId: existingSession?.id ?? null, holidayTitle: holiday?.title ?? null });
});

app.post('/api/attendance/submit', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res: Response) => {
  const date = normalizeString(req.body?.date, 12);
  const department = normalizeString(req.body?.department, 20).toUpperCase();
  const semester = parsePositiveInt(req.body?.semester);
  const section = normalizeString(req.body?.section, 10).toUpperCase();
  const subjectId = parsePositiveInt(req.body?.subjectId);
  const period = parsePositiveInt(req.body?.period);
  const academicYear = normalizeString(req.body?.academicYear, 30) || getSetting('default_academic_year', '2026–2027');
  const yearOfStudy = normalizeString(req.body?.yearOfStudy, 30) || (semester ? semesterToYearOfStudy(semester) : 'Second Year');
  const classType = normalizeString(req.body?.classType, 30) || 'Theory';
  const startTime = normalizeString(req.body?.startTime, 10) || '09:00';
  const endTime = normalizeString(req.body?.endTime, 10) || '10:00';
  const records = Array.isArray(req.body?.records) ? req.body.records : [];

  if (!date || !isValidDate(date) || !department || !semester || semester > 8 || !section || !subjectId || !period || period > 8) {
    res.status(400).json({ error: 'Invalid class or session details provided.' });
    return;
  }
  if (records.length === 0) {
    res.status(400).json({ error: 'No student attendance entries to submit.' });
    return;
  }

  let teacherId = req.user!.teacherId;
  if (req.user!.role === 'teacher') {
    if (!teacherId || !teacherHasAssignment(teacherId, subjectId, department, semester, section)) {
      res.status(403).json({ error: 'You are not authorized to mark attendance for this class.' });
      return;
    }
  } else {
    const assigned = db
      .prepare('SELECT teacher_id FROM teacher_assignments WHERE subject_id = ? AND department = ? AND semester = ? AND section = ? LIMIT 1')
      .get(subjectId, department, semester, section) as { teacher_id: number } | undefined;
    const fallback = db.prepare('SELECT id FROM teachers ORDER BY id LIMIT 1').get() as { id: number } | undefined;
    teacherId = assigned?.teacher_id ?? fallback?.id ?? null;
    if (!teacherId) {
      res.status(400).json({ error: 'At least one teacher must exist before marking attendance.' });
      return;
    }
  }

  const duplicate = db
    .prepare(
      `SELECT id FROM attendance_sessions
       WHERE date = ? AND department = ? AND semester = ? AND section = ? AND subject_id = ? AND period = ?`
    )
    .get(date, department, semester, section, subjectId, period) as { id: number } | undefined;
  if (duplicate) {
    res.status(409).json({
      error: 'Attendance has already been submitted for this subject, class, date, and period.',
      existingSessionId: duplicate.id,
    });
    return;
  }

  const validSet = new Set(
    (db.prepare('SELECT id FROM students WHERE department = ? AND semester = ? AND section = ?').all(department, semester, section) as Array<{ id: number }>).map((s) => s.id)
  );

  db.exec('BEGIN');
  try {
    const sesRes = db
      .prepare(
        `INSERT INTO attendance_sessions (date, department, semester, section, subject_id, teacher_id, period, academic_year, year_of_study, class_type, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(date, department, semester, section, subjectId, teacherId, period, academicYear, yearOfStudy, classType, startTime, endTime);
    const sessionId = Number(sesRes.lastInsertRowid);
    const insertRec = db.prepare(
      'INSERT INTO attendance_records (session_id, student_id, status, remarks) VALUES (?, ?, ?, ?)'
    );
    let saved = 0;
    for (const entry of records) {
      const sid = parsePositiveInt(entry?.studentId);
      const status = entry?.status === 'Present' ? 'Present' : entry?.status === 'Absent' ? 'Absent' : null;
      const remarks = normalizeString(entry?.remarks, 120);
      if (sid && status && validSet.has(sid)) {
        insertRec.run(sessionId, sid, status, remarks);
        saved += 1;
      }
    }
    if (saved === 0) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'No matching students found for this class.' });
      return;
    }
    db.exec('COMMIT');
    res.status(201).json({ message: 'Attendance saved successfully.', sessionId, savedCount: saved });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.get('/api/attendance/sessions', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const date = normalizeString(req.query.date, 12);
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const section = normalizeString(req.query.section, 10).toUpperCase();
  const subjectId = req.query.subjectId ? parsePositiveInt(req.query.subjectId) : null;

  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    clauses.push('ses.teacher_id = ?');
    params.push(req.user!.teacherId);
  }
  if (date && isValidDate(date)) {
    clauses.push('ses.date = ?');
    params.push(date);
  }
  if (department) {
    clauses.push('ses.department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('ses.semester = ?');
    params.push(semester);
  }
  if (section) {
    clauses.push('ses.section = ?');
    params.push(section);
  }
  if (subjectId) {
    clauses.push('ses.subject_id = ?');
    params.push(subjectId);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT ses.id, ses.date, ses.department, ses.semester, ses.section,
              ses.academic_year AS academicYear, ses.year_of_study AS yearOfStudy,
              ses.class_type AS classType, ses.start_time AS startTime, ses.end_time AS endTime,
              ses.subject_id AS subjectId, s.name AS subjectName, s.code AS subjectCode,
              ses.teacher_id AS teacherId, t.name AS teacherName, ses.period,
              COUNT(ar.id) AS totalStudents,
              SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS presentCount,
              SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END) AS absentCount
       FROM attendance_sessions ses
       JOIN subjects s ON s.id = ses.subject_id
       JOIN teachers t ON t.id = ses.teacher_id
       LEFT JOIN attendance_records ar ON ar.session_id = ses.id
       ${where}
       GROUP BY ses.id ORDER BY ses.date DESC, ses.period DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  res.json({
    sessions: rows.map((r) => ({
      ...r,
      presentCount: Number(r.presentCount || 0),
      absentCount: Number(r.absentCount || 0),
      percentage: calcPercent(Number(r.presentCount || 0), Number(r.totalStudents || 0)),
    })),
  });
});

app.get('/api/attendance/sessions/:id', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }
  const session = db
    .prepare(
      `SELECT ses.id, ses.date, ses.department, ses.semester, ses.section,
              ses.academic_year AS academicYear, ses.year_of_study AS yearOfStudy,
              ses.class_type AS classType, ses.start_time AS startTime, ses.end_time AS endTime,
              ses.subject_id AS subjectId, s.name AS subjectName, s.code AS subjectCode,
              ses.teacher_id AS teacherId, t.name AS teacherName, ses.period
       FROM attendance_sessions ses
       JOIN subjects s ON s.id = ses.subject_id
       JOIN teachers t ON t.id = ses.teacher_id
       WHERE ses.id = ?`
    )
    .get(id) as { teacherId: number } | undefined;

  if (!session) {
    res.status(404).json({ error: 'Attendance session not found.' });
    return;
  }
  if (req.user!.role === 'teacher' && session.teacherId !== req.user!.teacherId) {
    res.status(403).json({ error: 'You can only view attendance sessions for your own classes.' });
    return;
  }
  const records = db
    .prepare(
      `SELECT ar.student_id AS studentId, st.usn, st.name, ar.status, ar.remarks
       FROM attendance_records ar
       JOIN students st ON st.id = ar.student_id
       WHERE ar.session_id = ? ORDER BY st.usn`
    )
    .all(id);
  res.json({ session, records });
});

app.put('/api/attendance/sessions/:id', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const session = id
    ? (db.prepare('SELECT id, teacher_id AS teacherId FROM attendance_sessions WHERE id = ?').get(id) as { id: number; teacherId: number } | undefined)
    : undefined;
  if (!session || !id) {
    res.status(404).json({ error: 'Attendance session not found.' });
    return;
  }
  if (req.user!.role === 'teacher' && session.teacherId !== req.user!.teacherId) {
    res.status(403).json({ error: 'You can only edit attendance for your assigned classes.' });
    return;
  }
  const records = Array.isArray(req.body?.records) ? req.body.records : [];
  db.exec('BEGIN');
  try {
    const upsert = db.prepare(
      `INSERT INTO attendance_records (session_id, student_id, status, remarks)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status, remarks = excluded.remarks`
    );
    for (const entry of records) {
      const sid = parsePositiveInt(entry?.studentId);
      const status = entry?.status === 'Present' ? 'Present' : entry?.status === 'Absent' ? 'Absent' : null;
      const remarks = normalizeString(entry?.remarks, 120);
      if (sid && status) upsert.run(id, sid, status, remarks);
    }
    db.prepare("UPDATE attendance_sessions SET updated_at = datetime('now') WHERE id = ?").run(id);
    db.exec('COMMIT');
    res.json({ message: 'Attendance updated successfully.' });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: getSqlErrorMessage(err) });
  }
});

app.delete('/api/attendance/sessions/:id', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  const session = id
    ? (db.prepare('SELECT id, teacher_id AS teacherId FROM attendance_sessions WHERE id = ?').get(id) as { id: number; teacherId: number } | undefined)
    : undefined;
  if (!session || !id) {
    res.status(404).json({ error: 'Attendance session not found.' });
    return;
  }
  if (req.user!.role === 'teacher' && session.teacherId !== req.user!.teacherId) {
    res.status(403).json({ error: 'You can only delete attendance sessions for your own classes.' });
    return;
  }
  db.prepare('DELETE FROM attendance_sessions WHERE id = ?').run(id);
  res.json({ message: 'Attendance session deleted.' });
});

// ---------------- REPORTS & CSV ----------------
function queryReportRows(req: AuthedRequest) {
  const date = normalizeString(req.query.date, 12);
  const month = normalizeString(req.query.month, 8);
  const department = normalizeString(req.query.department, 20).toUpperCase();
  const semester = req.query.semester ? parsePositiveInt(req.query.semester) : null;
  const section = normalizeString(req.query.section, 10).toUpperCase();
  const subjectId = req.query.subjectId ? parsePositiveInt(req.query.subjectId) : null;
  const classType = normalizeString(req.query.classType, 30);
  const usn = normalizeString(req.query.usn, 30).toUpperCase();

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (req.user!.role === 'teacher' && req.user!.teacherId) {
    clauses.push('ses.teacher_id = ?');
    params.push(req.user!.teacherId);
  }
  if (date && isValidDate(date)) {
    clauses.push('ses.date = ?');
    params.push(date);
  }
  if (month && isValidMonth(month)) {
    clauses.push('ses.date LIKE ?');
    params.push(`${month}-%`);
  }
  if (department) {
    clauses.push('ses.department = ?');
    params.push(department);
  }
  if (semester) {
    clauses.push('ses.semester = ?');
    params.push(semester);
  }
  if (section) {
    clauses.push('ses.section = ?');
    params.push(section);
  }
  if (subjectId) {
    clauses.push('ses.subject_id = ?');
    params.push(subjectId);
  }
  if (classType) {
    clauses.push('ses.class_type = ?');
    params.push(classType);
  }
  if (usn) {
    clauses.push('st.usn LIKE ?');
    params.push(`%${usn}%`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT ar.id AS recordId, ses.id AS sessionId, ses.date, ses.period,
              ses.department, ses.semester, ses.section,
              ses.academic_year AS academicYear, ses.class_type AS classType,
              s.name AS subjectName, s.code AS subjectCode,
              st.name AS studentName, st.usn, t.name AS teacherName, ar.status, ar.remarks
       FROM attendance_records ar
       JOIN attendance_sessions ses ON ses.id = ar.session_id
       JOIN subjects s ON s.id = ses.subject_id
       JOIN students st ON st.id = ar.student_id
       JOIN teachers t ON t.id = ses.teacher_id
       ${where}
       ORDER BY ses.date DESC, ses.period DESC, st.usn ASC`
    )
    .all(...params) as Array<{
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
  }>;

  const sessionSet = new Set(rows.map((r) => r.sessionId));
  const totalConducted = rows.length;
  const totalAttended = rows.filter((r) => r.status === 'Present').length;
  return {
    summary: {
      totalSessions: sessionSet.size,
      totalConducted,
      totalAttended,
      totalAbsent: totalConducted - totalAttended,
      percentage: calcPercent(totalAttended, totalConducted),
    },
    rows,
  };
}

app.get('/api/reports', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  res.json(queryReportRows(req));
});

app.get('/api/reports/export', requireAuth, requireRole('admin', 'teacher'), (req: AuthedRequest, res: Response) => {
  const { summary, rows } = queryReportRows(req);
  const header = [
    'Academic Year', 'Date', 'Period', 'Class Type', 'Department', 'Semester', 'Section',
    'Subject Code', 'Subject Name', 'USN', 'Student Name', 'Faculty', 'Status', 'Remarks',
  ];
  const lines = [
    header.map(csvSafeCell).join(','),
    ...rows.map((r) =>
      [
        r.academicYear, r.date, r.period, r.classType, r.department, r.semester, r.section,
        r.subjectCode, r.subjectName, r.usn, r.studentName, r.teacherName, r.status, r.remarks,
      ].map(csvSafeCell).join(',')
    ),
    '',
    ['Summary', 'Sessions', summary.totalSessions, 'Conducted', summary.totalConducted, 'Present', summary.totalAttended, 'Absent', summary.totalAbsent, 'Percentage', `${summary.percentage}%`].map(csvSafeCell).join(','),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="attendance_report_${getTodayISO()}.csv"`);
  res.send(lines.join('\r\n'));
});

// ---------------- START SERVER ----------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);
  if (!isProd) {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use('/Attendance-system12', express.static(distDir));
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Endpoint not found.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`Student Attendance Management System running on http://localhost:${port}`);
  });
}

startServer();
