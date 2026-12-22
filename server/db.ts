import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const INSTANCE_DIR = path.resolve(process.cwd(), 'instance');
const DB_PATH = path.join(INSTANCE_DIR, 'attendance.db');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayWeekday(): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[new Date().getDay()] || 'Monday';
}

export function semesterToYearOfStudy(sem: number): string {
  if (sem <= 2) return 'First Year';
  if (sem <= 4) return 'Second Year';
  if (sem <= 6) return 'Third Year';
  return 'Fourth Year';
}

function getPastDates(count: number): string[] {
  const dates: string[] = [];
  const d = new Date();
  while (dates.length < count) {
    if (d.getDay() !== 0) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const dt = String(d.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${dt}`);
    }
    d.setDate(d.getDate() - 1);
  }
  return dates.reverse();
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function createDatabase(): DatabaseSync {
  fs.mkdirSync(INSTANCE_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  // Base core tables (preserved for existing records)
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'student')),
      full_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE,
      name TEXT NOT NULL,
      usn TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      department TEXT NOT NULL,
      semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
      section TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      academic_year TEXT NOT NULL DEFAULT '2026–2027',
      year_of_study TEXT NOT NULL DEFAULT 'Second Year',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE,
      name TEXT NOT NULL,
      faculty_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      department TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      department TEXT NOT NULL,
      semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
      subject_type TEXT NOT NULL DEFAULT 'Theory',
      credits INTEGER NOT NULL DEFAULT 4,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      department TEXT NOT NULL,
      semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
      section TEXT NOT NULL,
      academic_year TEXT NOT NULL DEFAULT '2026–2027',
      year_of_study TEXT NOT NULL DEFAULT 'Second Year',
      class_type TEXT NOT NULL DEFAULT 'Theory',
      UNIQUE(teacher_id, subject_id, department, semester, section),
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      department TEXT NOT NULL,
      semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
      section TEXT NOT NULL,
      subject_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      period INTEGER NOT NULL CHECK(period BETWEEN 1 AND 8),
      academic_year TEXT NOT NULL DEFAULT '2026–2027',
      year_of_study TEXT NOT NULL DEFAULT 'Second Year',
      class_type TEXT NOT NULL DEFAULT 'Theory',
      start_time TEXT NOT NULL DEFAULT '09:00',
      end_time TEXT NOT NULL DEFAULT '10:00',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(date, department, semester, section, subject_id, period),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent')),
      remarks TEXT NOT NULL DEFAULT '',
      UNIQUE(session_id, student_id),
      FOREIGN KEY (session_id) REFERENCES attendance_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    -- Expanded Academic Management Tables
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      is_current INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS years_of_study (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number INTEGER NOT NULL UNIQUE CHECK(number BETWEEN 1 AND 4),
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS semesters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number INTEGER NOT NULL UNIQUE CHECK(number BETWEEN 1 AND 8),
      name TEXT NOT NULL UNIQUE,
      year_of_study_id INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (year_of_study_id) REFERENCES years_of_study(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS class_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS timetable (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year TEXT NOT NULL DEFAULT '2026–2027',
      department TEXT NOT NULL,
      year_of_study TEXT NOT NULL,
      semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
      section TEXT NOT NULL,
      day_of_week TEXT NOT NULL,
      period INTEGER NOT NULL CHECK(period BETWEEN 1 AND 8),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      subject_id INTEGER NOT NULL,
      teacher_id INTEGER NOT NULL,
      class_type TEXT NOT NULL DEFAULT 'Theory',
      room TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(academic_year, department, semester, section, day_of_week, period),
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Non-destructive column migrations for existing databases
  ensureColumn(db, 'students', 'academic_year', "TEXT NOT NULL DEFAULT '2026–2027'");
  ensureColumn(db, 'students', 'year_of_study', "TEXT NOT NULL DEFAULT 'Second Year'");
  ensureColumn(db, 'subjects', 'subject_type', "TEXT NOT NULL DEFAULT 'Theory'");
  ensureColumn(db, 'subjects', 'credits', 'INTEGER NOT NULL DEFAULT 4');
  ensureColumn(db, 'teacher_assignments', 'academic_year', "TEXT NOT NULL DEFAULT '2026–2027'");
  ensureColumn(db, 'teacher_assignments', 'year_of_study', "TEXT NOT NULL DEFAULT 'Second Year'");
  ensureColumn(db, 'teacher_assignments', 'class_type', "TEXT NOT NULL DEFAULT 'Theory'");
  ensureColumn(db, 'attendance_sessions', 'academic_year', "TEXT NOT NULL DEFAULT '2026–2027'");
  ensureColumn(db, 'attendance_sessions', 'year_of_study', "TEXT NOT NULL DEFAULT 'Second Year'");
  ensureColumn(db, 'attendance_sessions', 'class_type', "TEXT NOT NULL DEFAULT 'Theory'");
  ensureColumn(db, 'attendance_sessions', 'start_time', "TEXT NOT NULL DEFAULT '09:00'");
  ensureColumn(db, 'attendance_sessions', 'end_time', "TEXT NOT NULL DEFAULT '10:00'");
  ensureColumn(db, 'attendance_records', 'remarks', "TEXT NOT NULL DEFAULT ''");

  // Always ensure reference academic records exist (idempotent, preserves existing data)
  seedAcademicMasterData(db);

  const userCountRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (userCountRow.count === 0) {
    seedUsersAndDemoAttendance(db);
  }

  // Ensure extended sample subjects, timetable, and holidays exist
  seedAdditionalSubjectsAndSchedule(db);

  return db;
}

function seedAcademicMasterData(db: DatabaseSync): void {
  const insDept = db.prepare(
    'INSERT OR IGNORE INTO departments (name, code, active) VALUES (?, ?, 1)'
  );
  const departments: Array<[string, string]> = [
    ['Computer Science and Engineering', 'CSE'],
    ['Information Science and Engineering', 'ISE'],
    ['Artificial Intelligence and Machine Learning', 'AIML'],
    ['Artificial Intelligence and Data Science', 'AIDS'],
    ['Electronics and Communication Engineering', 'ECE'],
    ['Electrical and Electronics Engineering', 'EEE'],
    ['Mechanical Engineering', 'ME'],
    ['Civil Engineering', 'CE'],
    ['Computer Science and Cyber Security', 'CSCS'],
    ['Computer Science and Data Science', 'CSDS'],
  ];
  for (const [name, code] of departments) insDept.run(name, code);

  const insYear = db.prepare(
    'INSERT OR IGNORE INTO academic_years (name, is_current, active) VALUES (?, ?, 1)'
  );
  insYear.run('2025–2026', 0);
  insYear.run('2026–2027', 1);
  insYear.run('2027–2028', 0);

  const insStudy = db.prepare(
    'INSERT OR IGNORE INTO years_of_study (number, name) VALUES (?, ?)'
  );
  const studyYears: Array<[number, string]> = [
    [1, 'First Year'],
    [2, 'Second Year'],
    [3, 'Third Year'],
    [4, 'Fourth Year'],
  ];
  for (const [num, name] of studyYears) insStudy.run(num, name);

  const insSem = db.prepare(
    'INSERT OR IGNORE INTO semesters (number, name, year_of_study_id, active) VALUES (?, ?, ?, 1)'
  );
  for (let s = 1; s <= 8; s++) {
    const yrNum = Math.ceil(s / 2);
    const yrRow = db.prepare('SELECT id FROM years_of_study WHERE number = ?').get(yrNum) as
      | { id: number }
      | undefined;
    if (yrRow) {
      insSem.run(s, `Semester ${s}`, yrRow.id);
    }
  }

  const insSec = db.prepare('INSERT OR IGNORE INTO sections (name, active) VALUES (?, 1)');
  for (const sec of ['A', 'B', 'C', 'D', 'E', 'F']) insSec.run(sec);

  const insType = db.prepare('INSERT OR IGNORE INTO class_types (name, active) VALUES (?, 1)');
  for (const ct of ['Theory', 'Laboratory', 'Tutorial', 'Practical']) insType.run(ct);

  const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insSetting.run('institution_name', 'Campus Institute of Technology');
  insSetting.run('attendance_threshold', '75');
  insSetting.run('default_academic_year', '2026–2027');
  insSetting.run('default_period_minutes', '60');
}

function seedUsersAndDemoAttendance(db: DatabaseSync): void {
  const insertUser = db.prepare(
    'INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)'
  );
  const insertTeacher = db.prepare(
    'INSERT INTO teachers (user_id, name, faculty_id, email, department, phone) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertStudent = db.prepare(
    `INSERT INTO students (user_id, name, usn, email, department, semester, section, phone, academic_year, year_of_study)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026–2027', ?)`
  );
  const insertSubject = db.prepare(
    'INSERT OR IGNORE INTO subjects (name, code, department, semester, subject_type, credits) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertAssignment = db.prepare(
    `INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
     VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)`
  );
  const insertSession = db.prepare(
    `INSERT INTO attendance_sessions (date, department, semester, section, subject_id, teacher_id, period, academic_year, year_of_study, class_type, start_time, end_time)
     VALUES (?, ?, ?, ?, ?, ?, ?, '2026–2027', 'Second Year', ?, ?, ?)`
  );
  const insertRecord = db.prepare(
    'INSERT INTO attendance_records (session_id, student_id, status, remarks) VALUES (?, ?, ?, ?)'
  );

  db.exec('BEGIN');
  try {
    insertUser.run('admin@example.com', 'admin', hashPassword('Admin@123'), 'admin', 'System Administrator');

    const teacherSeed = [
      { name: 'Dr. Rajesh Kulkarni', facultyId: 'FAC001', email: 'teacher@example.com', username: 'teacher', department: 'CSE', phone: '9845011201' },
      { name: 'Prof. Meera Nair', facultyId: 'FAC002', email: 'meera.nair@example.com', username: 'meera', department: 'CSE', phone: '9845011202' },
      { name: 'Prof. Arvind Rao', facultyId: 'FAC003', email: 'arvind.rao@example.com', username: 'arvind', department: 'CSE', phone: '9845011203' },
    ];
    const teacherIds: number[] = [];
    for (const t of teacherSeed) {
      const uRes = insertUser.run(t.email, t.username, hashPassword('Teacher@123'), 'teacher', t.name);
      const tRes = insertTeacher.run(Number(uRes.lastInsertRowid), t.name, t.facultyId, t.email, t.department, t.phone);
      teacherIds.push(Number(tRes.lastInsertRowid));
    }

    const coreSubjects: Array<[string, string, string, number, string, number]> = [
      ['Data Structures', 'CS401', 'CSE', 4, 'Theory', 4],
      ['Database Management Systems', 'CS402', 'CSE', 4, 'Theory', 4],
      ['Operating Systems', 'CS403', 'CSE', 4, 'Theory', 4],
      ['Computer Networks', 'CS404', 'CSE', 4, 'Theory', 4],
      ['Software Engineering', 'CS405', 'CSE', 4, 'Theory', 3],
    ];
    const subjectIds: number[] = [];
    for (const s of coreSubjects) {
      insertSubject.run(...s);
      const row = db.prepare('SELECT id FROM subjects WHERE code = ?').get(s[1]) as { id: number };
      subjectIds.push(row.id);
    }

    const assignments: Array<[number, number, string, number, string, string]> = [
      [teacherIds[0], subjectIds[0], 'CSE', 4, 'A', 'Theory'],
      [teacherIds[0], subjectIds[0], 'CSE', 4, 'B', 'Theory'],
      [teacherIds[0], subjectIds[1], 'CSE', 4, 'A', 'Theory'],
      [teacherIds[1], subjectIds[2], 'CSE', 4, 'A', 'Theory'],
      [teacherIds[1], subjectIds[2], 'CSE', 4, 'B', 'Theory'],
      [teacherIds[1], subjectIds[3], 'CSE', 4, 'A', 'Theory'],
      [teacherIds[2], subjectIds[4], 'CSE', 4, 'A', 'Theory'],
      [teacherIds[2], subjectIds[4], 'CSE', 4, 'B', 'Theory'],
      [teacherIds[2], subjectIds[1], 'CSE', 4, 'B', 'Theory'],
      [teacherIds[2], subjectIds[3], 'CSE', 4, 'B', 'Theory'],
    ];
    for (const [tid, sid, dept, sem, sec, ct] of assignments) {
      insertAssignment.run(tid, sid, dept, sem, sec, semesterToYearOfStudy(sem), ct);
    }

    const studentSeed = [
      ['Aarav Sharma', '1CS24CS001', 'student@example.com', 'student', 'CSE', 4, 'A', '9880100101'],
      ['Diya Patel', '1CS24CS002', 'diya.patel@example.com', '1cs24cs002', 'CSE', 4, 'A', '9880100102'],
      ['Rohan Verma', '1CS24CS003', 'rohan.verma@example.com', '1cs24cs003', 'CSE', 4, 'A', '9880100103'],
      ['Ananya Iyer', '1CS24CS004', 'ananya.iyer@example.com', '1cs24cs004', 'CSE', 4, 'A', '9880100104'],
      ['Kabir Menon', '1CS24CS005', 'kabir.menon@example.com', '1cs24cs005', 'CSE', 4, 'A', '9880100105'],
      ['Sneha Reddy', '1CS24CS006', 'sneha.reddy@example.com', '1cs24cs006', 'CSE', 4, 'A', '9880100106'],
      ['Vikram Joshi', '1CS24CS007', 'vikram.joshi@example.com', '1cs24cs007', 'CSE', 4, 'A', '9880100107'],
      ['Priya Deshmukh', '1CS24CS008', 'priya.deshmukh@example.com', '1cs24cs008', 'CSE', 4, 'A', '9880100108'],
      ['Arjun Shetty', '1CS24CS009', 'arjun.shetty@example.com', '1cs24cs009', 'CSE', 4, 'A', '9880100109'],
      ['Ishita Bose', '1CS24CS010', 'ishita.bose@example.com', '1cs24cs010', 'CSE', 4, 'A', '9880100110'],
      ['Siddharth Hegde', '1CS24CS011', 'siddharth.hegde@example.com', '1cs24cs011', 'CSE', 4, 'A', '9880100111'],
      ['Kavya Gowda', '1CS24CS012', 'kavya.gowda@example.com', '1cs24cs012', 'CSE', 4, 'A', '9880100112'],
      ['Nikhil Bhat', '1CS24CS013', 'nikhil.bhat@example.com', '1cs24cs013', 'CSE', 4, 'B', '9880100113'],
      ['Riya Kulkarni', '1CS24CS014', 'riya.kulkarni@example.com', '1cs24cs014', 'CSE', 4, 'B', '9880100114'],
      ['Aditya Kamath', '1CS24CS015', 'aditya.kamath@example.com', '1cs24cs015', 'CSE', 4, 'B', '9880100115'],
      ['Tanvi Acharya', '1CS24CS016', 'tanvi.acharya@example.com', '1cs24cs016', 'CSE', 4, 'B', '9880100116'],
      ['Manav Kapoor', '1CS24CS017', 'manav.kapoor@example.com', '1cs24cs017', 'CSE', 4, 'B', '9880100117'],
      ['Meghana Murthy', '1CS24CS018', 'meghana.murthy@example.com', '1cs24cs018', 'CSE', 4, 'B', '9880100118'],
      ['Pranav Pai', '1CS24CS019', 'pranav.pai@example.com', '1cs24cs019', 'CSE', 4, 'B', '9880100119'],
      ['Shruti Shenoy', '1CS24CS020', 'shruti.shenoy@example.com', '1cs24cs020', 'CSE', 4, 'B', '9880100120'],
    ] as const;

    const sectionAIds: number[] = [];
    const sectionBIds: number[] = [];
    for (const [name, usn, email, username, dept, sem, sec, phone] of studentSeed) {
      const uRes = insertUser.run(email, username, hashPassword('Student@123'), 'student', name);
      const stRes = insertStudent.run(Number(uRes.lastInsertRowid), name, usn, email, dept, sem, sec, phone, semesterToYearOfStudy(sem));
      if (sec === 'A') sectionAIds.push(Number(stRes.lastInsertRowid));
      else sectionBIds.push(Number(stRes.lastInsertRowid));
    }

    const periodTimes: Record<number, [string, string]> = {
      1: ['09:00', '10:00'],
      2: ['10:00', '11:00'],
      3: ['11:15', '12:15'],
      4: ['12:15', '13:15'],
      5: ['14:00', '15:00'],
    };

    const dates = getPastDates(8);
    const today = getTodayISO();
    if (!dates.includes(today)) dates[dates.length - 1] = today;

    const isPresent = (studentIdx: number, subjectIdx: number, dayIdx: number): boolean => {
      if (studentIdx === 0 && subjectIdx === 2) return dayIdx % 3 !== 0;
      if (studentIdx === 0) return !((subjectIdx === 1 && dayIdx === 4) || (subjectIdx === 3 && dayIdx === 2));
      if (studentIdx === 4 || studentIdx === 9) return (dayIdx + studentIdx + subjectIdx) % 3 !== 0;
      if (studentIdx === 2 && subjectIdx === 0) return dayIdx % 2 === 0;
      return (dayIdx * 7 + studentIdx * 13 + subjectIdx * 5) % 9 !== 0;
    };

    dates.forEach((date, dayIdx) => {
      const secASubjects = [
        { subIdx: 0, tIdx: 0, period: 1, type: 'Theory' },
        { subIdx: 1, tIdx: 0, period: 2, type: 'Theory' },
        { subIdx: 2, tIdx: 1, period: 3, type: 'Theory' },
        { subIdx: 3, tIdx: 1, period: 4, type: 'Theory' },
        { subIdx: 4, tIdx: 2, period: 5, type: 'Theory' },
      ];
      const activeToday = dayIdx === dates.length - 1 ? secASubjects.slice(0, 2) : secASubjects;
      for (const slot of activeToday) {
        const [st, et] = periodTimes[slot.period] || ['09:00', '10:00'];
        const sesRes = insertSession.run(date, 'CSE', 4, 'A', subjectIds[slot.subIdx], teacherIds[slot.tIdx], slot.period, slot.type, st, et);
        const sessionId = Number(sesRes.lastInsertRowid);
        sectionAIds.forEach((sid, idx) => {
          const present = isPresent(idx, slot.subIdx, dayIdx);
          insertRecord.run(sessionId, sid, present ? 'Present' : 'Absent', present ? '' : '');
        });
      }

      const secBSlots =
        dayIdx % 2 === 0
          ? [
              { subIdx: 0, tIdx: 0, period: 3, type: 'Theory' },
              { subIdx: 4, tIdx: 2, period: 4, type: 'Theory' },
            ]
          : [
              { subIdx: 2, tIdx: 1, period: 1, type: 'Theory' },
              { subIdx: 1, tIdx: 2, period: 2, type: 'Theory' },
            ];
      const activeSecB = dayIdx === dates.length - 1 ? secBSlots.slice(0, 1) : secBSlots;
      for (const slot of activeSecB) {
        const [st, et] = periodTimes[slot.period] || ['09:00', '10:00'];
        const sesRes = insertSession.run(date, 'CSE', 4, 'B', subjectIds[slot.subIdx], teacherIds[slot.tIdx], slot.period, slot.type, st, et);
        const sessionId = Number(sesRes.lastInsertRowid);
        sectionBIds.forEach((sid, idx) => {
          const present = isPresent(idx + 12, slot.subIdx, dayIdx);
          insertRecord.run(sessionId, sid, present ? 'Present' : 'Absent', '');
        });
      }
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedAdditionalSubjectsAndSchedule(db: DatabaseSync): void {
  const insSub = db.prepare(
    'INSERT OR IGNORE INTO subjects (name, code, department, semester, subject_type, credits) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const catalog: Array<[string, string, string, number, string, number]> = [
    ['Engineering Mathematics', 'MA101', 'CSE', 1, 'Theory', 4],
    ['C Programming', 'CS102', 'CSE', 1, 'Theory', 4],
    ['Python Programming', 'CS201', 'CSE', 2, 'Laboratory', 3],
    ['Java Programming', 'CS301', 'CSE', 3, 'Theory', 4],
    ['Design and Analysis of Algorithms', 'CS501', 'CSE', 5, 'Theory', 4],
    ['Formal Language and Automata Theory', 'CS502', 'CSE', 5, 'Theory', 3],
    ['Web Technologies', 'CS503', 'CSE', 5, 'Laboratory', 3],
    ['Machine Learning', 'AI601', 'AIML', 6, 'Theory', 4],
    ['Artificial Intelligence', 'AI501', 'AIML', 5, 'Theory', 4],
    ['Cloud Architecture', 'IS601', 'ISE', 6, 'Theory', 4],
    ['Big Data Tools and Techniques', 'AD601', 'AIDS', 6, 'Laboratory', 4],
    ['DevOps', 'IS701', 'ISE', 7, 'Practical', 3],
    ['Digital Marketing', 'CS702', 'CSE', 7, 'Tutorial', 2],
    ['Cyber Security', 'CY501', 'CSCS', 5, 'Theory', 4],
    ['Internet of Things', 'EC601', 'ECE', 6, 'Laboratory', 3],
    ['Engineering Mathematics', 'MA102', 'ISE', 1, 'Theory', 4],
    ['Python Programming', 'AI201', 'AIML', 2, 'Laboratory', 3],
    ['Data Structures', 'DS301', 'CSDS', 3, 'Theory', 4],
  ];
  for (const s of catalog) insSub.run(...s);

  // Sample timetable entries (only insert if timetable is empty)
  const ttCount = (db.prepare('SELECT COUNT(*) AS c FROM timetable').get() as { c: number }).c;
  if (ttCount === 0) {
    const getSub = (code: string) =>
      db.prepare('SELECT id FROM subjects WHERE code = ?').get(code) as { id: number } | undefined;
    const getTeacher = (fac: string) =>
      db.prepare('SELECT id FROM teachers WHERE faculty_id = ?').get(fac) as { id: number } | undefined;

    const cs401 = getSub('CS401');
    const cs402 = getSub('CS402');
    const cs403 = getSub('CS403');
    const cs404 = getSub('CS404');
    const cs405 = getSub('CS405');
    const t1 = getTeacher('FAC001');
    const t2 = getTeacher('FAC002');
    const t3 = getTeacher('FAC003');

    if (cs401 && cs402 && cs403 && cs404 && cs405 && t1 && t2 && t3) {
      const insTT = db.prepare(
        `INSERT OR IGNORE INTO timetable (academic_year, department, year_of_study, semester, section, day_of_week, period, start_time, end_time, subject_id, teacher_id, class_type, room)
         VALUES ('2026–2027', 'CSE', 'Second Year', 4, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const secAPattern = [
        [1, '09:00', '10:00', cs401.id, t1.id, 'Theory', 'CSE-201'],
        [2, '10:00', '11:00', cs402.id, t1.id, 'Theory', 'CSE-201'],
        [3, '11:15', '12:15', cs403.id, t2.id, 'Theory', 'CSE-202'],
        [4, '12:15', '13:15', cs404.id, t2.id, 'Laboratory', 'Lab-03'],
        [5, '14:00', '15:00', cs405.id, t3.id, 'Tutorial', 'CSE-201'],
      ] as const;
      const secBPattern = [
        [1, '09:00', '10:00', cs403.id, t2.id, 'Theory', 'CSE-204'],
        [2, '10:00', '11:00', cs402.id, t3.id, 'Theory', 'CSE-204'],
        [3, '11:15', '12:15', cs401.id, t1.id, 'Theory', 'CSE-204'],
        [4, '12:15', '13:15', cs405.id, t3.id, 'Theory', 'CSE-204'],
      ] as const;

      for (const day of days) {
        const aSlots = day === 'Saturday' ? secAPattern.slice(0, 3) : secAPattern;
        for (const [period, st, et, sid, tid, ct, room] of aSlots) {
          insTT.run('A', day, period, st, et, sid, tid, ct, room);
        }
        const bSlots = day === 'Saturday' ? secBPattern.slice(0, 2) : secBPattern;
        for (const [period, st, et, sid, tid, ct, room] of bSlots) {
          insTT.run('B', day, period, st, et, sid, tid, ct, room);
        }
      }
    }
  }

  // Sample academic holidays
  const holCount = (db.prepare('SELECT COUNT(*) AS c FROM holidays').get() as { c: number }).c;
  if (holCount === 0) {
    const insHol = db.prepare(
      'INSERT OR IGNORE INTO holidays (date, title, description) VALUES (?, ?, ?)'
    );
    const yr = new Date().getFullYear();
    insHol.run(`${yr}-01-26`, 'Republic Day', 'National Holiday');
    insHol.run(`${yr}-08-15`, 'Independence Day', 'National Holiday');
    insHol.run(`${yr}-10-02`, 'Gandhi Jayanti', 'National Holiday');
    insHol.run(`${yr}-12-25`, 'Winter Academic Break', 'College Holiday');
  }
}
