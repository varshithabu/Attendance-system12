import csv
import io
import os
import secrets
import sqlite3
from datetime import date, timedelta
from functools import wraps

from flask import (
    Flask,
    Response,
    abort,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__, instance_relative_config=True)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

os.makedirs(app.instance_path, exist_ok=True)
DB_PATH = os.path.join(app.instance_path, "attendance.db")

PERIOD_OPTIONS = [
    {"period": 1, "label": "Period 1 (09:00 – 10:00)", "startTime": "09:00", "endTime": "10:00"},
    {"period": 2, "label": "Period 2 (10:00 – 11:00)", "startTime": "10:00", "endTime": "11:00"},
    {"period": 3, "label": "Period 3 (11:15 – 12:15)", "startTime": "11:15", "endTime": "12:15"},
    {"period": 4, "label": "Period 4 (12:15 – 13:15)", "startTime": "12:15", "endTime": "13:15"},
    {"period": 5, "label": "Period 5 (14:00 – 15:00)", "startTime": "14:00", "endTime": "15:00"},
    {"period": 6, "label": "Period 6 (15:00 – 16:00)", "startTime": "15:00", "endTime": "16:00"},
    {"period": 7, "label": "Period 7 (16:00 – 17:00)", "startTime": "16:00", "endTime": "17:00"},
    {"period": 8, "label": "Period 8 (17:00 – 18:00)", "startTime": "17:00", "endTime": "18:00"},
]

DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        g.db = conn
    return g.db


@app.teardown_appcontext
def close_db(_exc=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def calc_percentage(present: int, total: int) -> float:
    if not total or total <= 0:
        return 0.0
    return round((present / total) * 100, 1)


def semester_to_year_of_study(sem: int) -> str:
    if sem <= 2:
        return "First Year"
    if sem <= 4:
        return "Second Year"
    if sem <= 6:
        return "Third Year"
    return "Fourth Year"


def csv_safe(val) -> str:
    text = str("" if val is None else val)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def get_csrf_token() -> str:
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


def get_threshold(db) -> float:
    row = db.execute("SELECT value FROM settings WHERE key = 'attendance_threshold'").fetchone()
    try:
        return float(row["value"]) if row else 75.0
    except (TypeError, ValueError):
        return 75.0


@app.context_processor
def inject_globals():
    return {
        "csrf_token": get_csrf_token(),
        "today_label": date.today().strftime("%a, %b %d, %Y"),
        "current_user": {
            "id": session.get("user_id"),
            "name": session.get("full_name"),
            "role": session.get("role"),
            "usn": session.get("usn"),
            "faculty_id": session.get("faculty_id"),
        }
        if session.get("user_id")
        else None,
    }


@app.before_request
def verify_csrf():
    if request.method == "POST":
        sent_token = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token", "")
        expected = session.get("csrf_token", "")
        if not expected or not secrets.compare_digest(sent_token, expected):
            abort(403, description="Invalid or missing CSRF token.")


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("user_id"):
            return redirect(url_for("login"))
        return view(*args, **kwargs)

    return wrapped


def role_required(*roles):
    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not session.get("user_id"):
                return redirect(url_for("login"))
            if session.get("role") not in roles:
                flash("You do not have permission to access that page.", "error")
                return redirect(url_for("home"))
            return view(*args, **kwargs)

        return wrapped

    return decorator


def ensure_column(conn: sqlite3.Connection, table: str, column: str, definition: str):
    cols = [row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()]
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(
        """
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
        """
    )

    # Non-destructive column migrations preserving existing database rows
    ensure_column(conn, "students", "academic_year", "TEXT NOT NULL DEFAULT '2026–2027'")
    ensure_column(conn, "students", "year_of_study", "TEXT NOT NULL DEFAULT 'Second Year'")
    ensure_column(conn, "subjects", "subject_type", "TEXT NOT NULL DEFAULT 'Theory'")
    ensure_column(conn, "subjects", "credits", "INTEGER NOT NULL DEFAULT 4")
    ensure_column(conn, "teacher_assignments", "academic_year", "TEXT NOT NULL DEFAULT '2026–2027'")
    ensure_column(conn, "teacher_assignments", "year_of_study", "TEXT NOT NULL DEFAULT 'Second Year'")
    ensure_column(conn, "teacher_assignments", "class_type", "TEXT NOT NULL DEFAULT 'Theory'")
    ensure_column(conn, "attendance_sessions", "academic_year", "TEXT NOT NULL DEFAULT '2026–2027'")
    ensure_column(conn, "attendance_sessions", "year_of_study", "TEXT NOT NULL DEFAULT 'Second Year'")
    ensure_column(conn, "attendance_sessions", "class_type", "TEXT NOT NULL DEFAULT 'Theory'")
    ensure_column(conn, "attendance_sessions", "start_time", "TEXT NOT NULL DEFAULT '09:00'")
    ensure_column(conn, "attendance_sessions", "end_time", "TEXT NOT NULL DEFAULT '10:00'")
    ensure_column(conn, "attendance_records", "remarks", "TEXT NOT NULL DEFAULT ''")

    seed_academic_master_data(conn)

    user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if user_count == 0:
        seed_demo_data(conn)

    seed_additional_subjects_and_schedule(conn)
    conn.commit()
    conn.close()


def seed_academic_master_data(conn: sqlite3.Connection):
    departments = [
        ("Computer Science and Engineering", "CSE"),
        ("Information Science and Engineering", "ISE"),
        ("Artificial Intelligence and Machine Learning", "AIML"),
        ("Artificial Intelligence and Data Science", "AIDS"),
        ("Electronics and Communication Engineering", "ECE"),
        ("Electrical and Electronics Engineering", "EEE"),
        ("Mechanical Engineering", "ME"),
        ("Civil Engineering", "CE"),
        ("Computer Science and Cyber Security", "CSCS"),
        ("Computer Science and Data Science", "CSDS"),
    ]
    conn.executemany(
        "INSERT OR IGNORE INTO departments (name, code, active) VALUES (?, ?, 1)",
        departments,
    )

    conn.executemany(
        "INSERT OR IGNORE INTO academic_years (name, is_current, active) VALUES (?, ?, 1)",
        [("2025–2026", 0), ("2026–2027", 1), ("2027–2028", 0)],
    )

    study_years = [
        (1, "First Year"),
        (2, "Second Year"),
        (3, "Third Year"),
        (4, "Fourth Year"),
    ]
    conn.executemany(
        "INSERT OR IGNORE INTO years_of_study (number, name) VALUES (?, ?)",
        study_years,
    )

    for s in range(1, 9):
        yr_num = (s + 1) // 2
        yr = conn.execute("SELECT id FROM years_of_study WHERE number = ?", (yr_num,)).fetchone()
        if yr:
            conn.execute(
                "INSERT OR IGNORE INTO semesters (number, name, year_of_study_id, active) VALUES (?, ?, ?, 1)",
                (s, f"Semester {s}", yr[0]),
            )

    conn.executemany(
        "INSERT OR IGNORE INTO sections (name, active) VALUES (?, 1)",
        [(sec,) for sec in ("A", "B", "C", "D", "E", "F")],
    )

    conn.executemany(
        "INSERT OR IGNORE INTO class_types (name, active) VALUES (?, 1)",
        [(ct,) for ct in ("Theory", "Laboratory", "Tutorial", "Practical")],
    )

    conn.executemany(
        "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
        [
            ("institution_name", "Campus Institute of Technology"),
            ("attendance_threshold", "75"),
            ("default_academic_year", "2026–2027"),
            ("default_period_minutes", "60"),
        ],
    )


def seed_demo_data(conn: sqlite3.Connection):
    cur = conn.cursor()

    cur.execute(
        "INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)",
        ("admin@example.com", "admin", generate_password_hash("Admin@123"), "admin", "System Administrator"),
    )

    teachers_seed = [
        ("Dr. Rajesh Kulkarni", "FAC001", "teacher@example.com", "teacher", "CSE", "9845011201"),
        ("Prof. Meera Nair", "FAC002", "meera.nair@example.com", "meera", "CSE", "9845011202"),
        ("Prof. Arvind Rao", "FAC003", "arvind.rao@example.com", "arvind", "CSE", "9845011203"),
    ]
    teacher_ids = []
    for name, fac_id, email, username, dept, phone in teachers_seed:
        cur.execute(
            "INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)",
            (email, username, generate_password_hash("Teacher@123"), "teacher", name),
        )
        uid = cur.lastrowid
        cur.execute(
            "INSERT INTO teachers (user_id, name, faculty_id, email, department, phone) VALUES (?, ?, ?, ?, ?, ?)",
            (uid, name, fac_id, email, dept, phone),
        )
        teacher_ids.append(cur.lastrowid)

    subjects_seed = [
        ("Data Structures", "CS401", "CSE", 4, "Theory", 4),
        ("Database Management Systems", "CS402", "CSE", 4, "Theory", 4),
        ("Operating Systems", "CS403", "CSE", 4, "Theory", 4),
        ("Computer Networks", "CS404", "CSE", 4, "Theory", 4),
        ("Software Engineering", "CS405", "CSE", 4, "Theory", 3),
    ]
    subject_ids = []
    for name, code, dept, sem, s_type, credits in subjects_seed:
        cur.execute(
            "INSERT OR IGNORE INTO subjects (name, code, department, semester, subject_type, credits) VALUES (?, ?, ?, ?, ?, ?)",
            (name, code, dept, sem, s_type, credits),
        )
        row = cur.execute("SELECT id FROM subjects WHERE code = ?", (code,)).fetchone()
        subject_ids.append(row[0])

    assignments = [
        (teacher_ids[0], subject_ids[0], "CSE", 4, "A"),
        (teacher_ids[0], subject_ids[0], "CSE", 4, "B"),
        (teacher_ids[0], subject_ids[1], "CSE", 4, "A"),
        (teacher_ids[1], subject_ids[2], "CSE", 4, "A"),
        (teacher_ids[1], subject_ids[2], "CSE", 4, "B"),
        (teacher_ids[1], subject_ids[3], "CSE", 4, "A"),
        (teacher_ids[2], subject_ids[4], "CSE", 4, "A"),
        (teacher_ids[2], subject_ids[4], "CSE", 4, "B"),
        (teacher_ids[2], subject_ids[1], "CSE", 4, "B"),
        (teacher_ids[2], subject_ids[3], "CSE", 4, "B"),
    ]
    cur.executemany(
        """INSERT OR IGNORE INTO teacher_assignments
           (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
           VALUES (?, ?, ?, ?, ?, '2026–2027', 'Second Year', 'Theory')""",
        assignments,
    )

    students_seed = [
        ("Aarav Sharma", "1CS24CS001", "student@example.com", "student", "CSE", 4, "A", "9880100101"),
        ("Diya Patel", "1CS24CS002", "diya.patel@example.com", "1cs24cs002", "CSE", 4, "A", "9880100102"),
        ("Rohan Verma", "1CS24CS003", "rohan.verma@example.com", "1cs24cs003", "CSE", 4, "A", "9880100103"),
        ("Ananya Iyer", "1CS24CS004", "ananya.iyer@example.com", "1cs24cs004", "CSE", 4, "A", "9880100104"),
        ("Kabir Menon", "1CS24CS005", "kabir.menon@example.com", "1cs24cs005", "CSE", 4, "A", "9880100105"),
        ("Sneha Reddy", "1CS24CS006", "sneha.reddy@example.com", "1cs24cs006", "CSE", 4, "A", "9880100106"),
        ("Vikram Joshi", "1CS24CS007", "vikram.joshi@example.com", "1cs24cs007", "CSE", 4, "A", "9880100107"),
        ("Priya Deshmukh", "1CS24CS008", "priya.deshmukh@example.com", "1cs24cs008", "CSE", 4, "A", "9880100108"),
        ("Arjun Shetty", "1CS24CS009", "arjun.shetty@example.com", "1cs24cs009", "CSE", 4, "A", "9880100109"),
        ("Ishita Bose", "1CS24CS010", "ishita.bose@example.com", "1cs24cs010", "CSE", 4, "A", "9880100110"),
        ("Siddharth Hegde", "1CS24CS011", "siddharth.hegde@example.com", "1cs24cs011", "CSE", 4, "A", "9880100111"),
        ("Kavya Gowda", "1CS24CS012", "kavya.gowda@example.com", "1cs24cs012", "CSE", 4, "A", "9880100112"),
        ("Nikhil Bhat", "1CS24CS013", "nikhil.bhat@example.com", "1cs24cs013", "CSE", 4, "B", "9880100113"),
        ("Riya Kulkarni", "1CS24CS014", "riya.kulkarni@example.com", "1cs24cs014", "CSE", 4, "B", "9880100114"),
        ("Aditya Kamath", "1CS24CS015", "aditya.kamath@example.com", "1cs24cs015", "CSE", 4, "B", "9880100115"),
        ("Tanvi Acharya", "1CS24CS016", "tanvi.acharya@example.com", "1cs24cs016", "CSE", 4, "B", "9880100116"),
        ("Manav Kapoor", "1CS24CS017", "manav.kapoor@example.com", "1cs24cs017", "CSE", 4, "B", "9880100117"),
        ("Meghana Murthy", "1CS24CS018", "meghana.murthy@example.com", "1cs24cs018", "CSE", 4, "B", "9880100118"),
        ("Pranav Pai", "1CS24CS019", "pranav.pai@example.com", "1cs24cs019", "CSE", 4, "B", "9880100119"),
        ("Shruti Shenoy", "1CS24CS020", "shruti.shenoy@example.com", "1cs24cs020", "CSE", 4, "B", "9880100120"),
    ]
    sec_a_ids, sec_b_ids = [], []
    for name, usn, email, username, dept, sem, sec, phone in students_seed:
        cur.execute(
            "INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)",
            (email, username, generate_password_hash("Student@123"), "student", name),
        )
        uid = cur.lastrowid
        cur.execute(
            """INSERT INTO students (user_id, name, usn, email, department, semester, section, phone, academic_year, year_of_study)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026–2027', ?)""",
            (uid, name, usn, email, dept, sem, sec, phone, semester_to_year_of_study(sem)),
        )
        (sec_a_ids if sec == "A" else sec_b_ids).append(cur.lastrowid)

    past_dates = []
    d = date.today()
    while len(past_dates) < 8:
        if d.weekday() != 6:
            past_dates.append(d.isoformat())
        d -= timedelta(days=1)
    past_dates.reverse()
    today_iso = date.today().isoformat()
    if today_iso not in past_dates:
        past_dates[-1] = today_iso

    period_times = {
        1: ("09:00", "10:00"),
        2: ("10:00", "11:00"),
        3: ("11:15", "12:15"),
        4: ("12:15", "13:15"),
        5: ("14:00", "15:00"),
    }

    def is_present(student_idx: int, subject_idx: int, day_idx: int) -> bool:
        if student_idx == 0 and subject_idx == 2:
            return day_idx % 3 != 0
        if student_idx == 0:
            return not ((subject_idx == 1 and day_idx == 4) or (subject_idx == 3 and day_idx == 2))
        if student_idx in (4, 9):
            return (day_idx + student_idx + subject_idx) % 3 != 0
        return (day_idx * 7 + student_idx * 13 + subject_idx * 5) % 9 != 0

    for day_idx, dt in enumerate(past_dates):
        slots_a = [(0, 0, 1), (1, 0, 2), (2, 1, 3), (3, 1, 4), (4, 2, 5)]
        if day_idx == len(past_dates) - 1:
            slots_a = slots_a[:2]
        for sub_idx, t_idx, period in slots_a:
            st, et = period_times[period]
            cur.execute(
                """INSERT INTO attendance_sessions
                   (date, department, semester, section, subject_id, teacher_id, period, academic_year, year_of_study, class_type, start_time, end_time)
                   VALUES (?, ?, ?, ?, ?, ?, ?, '2026–2027', 'Second Year', 'Theory', ?, ?)""",
                (dt, "CSE", 4, "A", subject_ids[sub_idx], teacher_ids[t_idx], period, st, et),
            )
            ses_id = cur.lastrowid
            for idx, sid in enumerate(sec_a_ids):
                status = "Present" if is_present(idx, sub_idx, day_idx) else "Absent"
                cur.execute(
                    "INSERT INTO attendance_records (session_id, student_id, status, remarks) VALUES (?, ?, ?, '')",
                    (ses_id, sid, status),
                )

        slots_b = [(0, 0, 3), (4, 2, 4)] if day_idx % 2 == 0 else [(2, 1, 1), (1, 2, 2)]
        if day_idx == len(past_dates) - 1:
            slots_b = slots_b[:1]
        for sub_idx, t_idx, period in slots_b:
            st, et = period_times[period]
            cur.execute(
                """INSERT INTO attendance_sessions
                   (date, department, semester, section, subject_id, teacher_id, period, academic_year, year_of_study, class_type, start_time, end_time)
                   VALUES (?, ?, ?, ?, ?, ?, ?, '2026–2027', 'Second Year', 'Theory', ?, ?)""",
                (dt, "CSE", 4, "B", subject_ids[sub_idx], teacher_ids[t_idx], period, st, et),
            )
            ses_id = cur.lastrowid
            for idx, sid in enumerate(sec_b_ids):
                status = "Present" if is_present(idx + 12, sub_idx, day_idx) else "Absent"
                cur.execute(
                    "INSERT INTO attendance_records (session_id, student_id, status, remarks) VALUES (?, ?, ?, '')",
                    (ses_id, sid, status),
                )


def seed_additional_subjects_and_schedule(conn: sqlite3.Connection):
    catalog = [
        ("Engineering Mathematics", "MA101", "CSE", 1, "Theory", 4),
        ("C Programming", "CS102", "CSE", 1, "Theory", 4),
        ("Python Programming", "CS201", "CSE", 2, "Laboratory", 3),
        ("Java Programming", "CS301", "CSE", 3, "Theory", 4),
        ("Design and Analysis of Algorithms", "CS501", "CSE", 5, "Theory", 4),
        ("Formal Language and Automata Theory", "CS502", "CSE", 5, "Theory", 3),
        ("Web Technologies", "CS503", "CSE", 5, "Laboratory", 3),
        ("Machine Learning", "AI601", "AIML", 6, "Theory", 4),
        ("Artificial Intelligence", "AI501", "AIML", 5, "Theory", 4),
        ("Cloud Architecture", "IS601", "ISE", 6, "Theory", 4),
        ("Big Data Tools and Techniques", "AD601", "AIDS", 6, "Laboratory", 4),
        ("DevOps", "IS701", "ISE", 7, "Practical", 3),
        ("Digital Marketing", "CS702", "CSE", 7, "Tutorial", 2),
        ("Cyber Security", "CY501", "CSCS", 5, "Theory", 4),
        ("Internet of Things", "EC601", "ECE", 6, "Laboratory", 3),
        ("Engineering Mathematics", "MA102", "ISE", 1, "Theory", 4),
        ("Python Programming", "AI201", "AIML", 2, "Laboratory", 3),
        ("Data Structures", "DS301", "CSDS", 3, "Theory", 4),
    ]
    conn.executemany(
        "INSERT OR IGNORE INTO subjects (name, code, department, semester, subject_type, credits) VALUES (?, ?, ?, ?, ?, ?)",
        catalog,
    )

    if conn.execute("SELECT COUNT(*) FROM timetable").fetchone()[0] == 0:
        def get_sub(code):
            r = conn.execute("SELECT id FROM subjects WHERE code = ?", (code,)).fetchone()
            return r[0] if r else None

        def get_teacher(fac):
            r = conn.execute("SELECT id FROM teachers WHERE faculty_id = ?", (fac,)).fetchone()
            return r[0] if r else None

        cs401, cs402, cs403, cs404, cs405 = (
            get_sub("CS401"), get_sub("CS402"), get_sub("CS403"), get_sub("CS404"), get_sub("CS405")
        )
        t1, t2, t3 = get_teacher("FAC001"), get_teacher("FAC002"), get_teacher("FAC003")
        if all([cs401, cs402, cs403, cs404, cs405, t1, t2, t3]):
            sec_a = [
                (1, "09:00", "10:00", cs401, t1, "Theory", "CSE-201"),
                (2, "10:00", "11:00", cs402, t1, "Theory", "CSE-201"),
                (3, "11:15", "12:15", cs403, t2, "Theory", "CSE-202"),
                (4, "12:15", "13:15", cs404, t2, "Laboratory", "Lab-03"),
                (5, "14:00", "15:00", cs405, t3, "Tutorial", "CSE-201"),
            ]
            sec_b = [
                (1, "09:00", "10:00", cs403, t2, "Theory", "CSE-204"),
                (2, "10:00", "11:00", cs402, t3, "Theory", "CSE-204"),
                (3, "11:15", "12:15", cs401, t1, "Theory", "CSE-204"),
                (4, "12:15", "13:15", cs405, t3, "Theory", "CSE-204"),
            ]
            for day in DAYS_OF_WEEK:
                for p, st, et, sid, tid, ct, room in (sec_a[:3] if day == "Saturday" else sec_a):
                    conn.execute(
                        """INSERT OR IGNORE INTO timetable
                           (academic_year, department, year_of_study, semester, section, day_of_week, period, start_time, end_time, subject_id, teacher_id, class_type, room)
                           VALUES ('2026–2027', 'CSE', 'Second Year', 4, 'A', ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (day, p, st, et, sid, tid, ct, room),
                    )
                for p, st, et, sid, tid, ct, room in (sec_b[:2] if day == "Saturday" else sec_b):
                    conn.execute(
                        """INSERT OR IGNORE INTO timetable
                           (academic_year, department, year_of_study, semester, section, day_of_week, period, start_time, end_time, subject_id, teacher_id, class_type, room)
                           VALUES ('2026–2027', 'CSE', 'Second Year', 4, 'B', ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (day, p, st, et, sid, tid, ct, room),
                    )

    if conn.execute("SELECT COUNT(*) FROM holidays").fetchone()[0] == 0:
        yr = date.today().year
        conn.executemany(
            "INSERT OR IGNORE INTO holidays (date, title, description) VALUES (?, ?, ?)",
            [
                (f"{yr}-01-26", "Republic Day", "National Holiday"),
                (f"{yr}-08-15", "Independence Day", "National Holiday"),
                (f"{yr}-10-02", "Gandhi Jayanti", "National Holiday"),
                (f"{yr}-12-25", "Winter Academic Break", "College Holiday"),
            ],
        )


def teacher_has_assignment(db, teacher_id, subject_id, dept, sem, sec) -> bool:
    row = db.execute(
        """SELECT 1 FROM teacher_assignments
           WHERE teacher_id = ? AND subject_id = ? AND department = ? AND semester = ? AND section = ?""",
        (teacher_id, subject_id, dept, sem, sec),
    ).fetchone()
    return row is not None


# ---------------- DYNAMIC DROPDOWN JSON API ----------------
@app.route("/api/dropdowns/academic-years")
@login_required
def api_dropdown_academic_years():
    db = get_db()
    rows = db.execute("SELECT id, name, is_current FROM academic_years WHERE active = 1 ORDER BY is_current DESC, name DESC").fetchall()
    return jsonify({"academicYears": [dict(r) for r in rows]})


@app.route("/api/dropdowns/departments")
@login_required
def api_dropdown_departments():
    db = get_db()
    if session.get("role") == "teacher":
        rows = db.execute(
            """SELECT DISTINCT d.id, d.name, d.code
               FROM departments d
               JOIN teacher_assignments ta ON UPPER(ta.department) = UPPER(d.code)
               WHERE d.active = 1 AND ta.teacher_id = ?
               ORDER BY d.code""",
            (session.get("teacher_id"),),
        ).fetchall()
    else:
        rows = db.execute("SELECT id, name, code FROM departments WHERE active = 1 ORDER BY code").fetchall()
    return jsonify({"departments": [dict(r) for r in rows]})


@app.route("/api/dropdowns/years-of-study")
@login_required
def api_dropdown_years_of_study():
    db = get_db()
    dept = request.args.get("department", "").strip().upper()
    if session.get("role") == "teacher":
        sql = """SELECT DISTINCT y.id, y.number, y.name
                 FROM teacher_assignments ta
                 JOIN semesters s ON s.number = ta.semester
                 JOIN years_of_study y ON y.id = s.year_of_study_id
                 WHERE ta.teacher_id = ?"""
        params = [session.get("teacher_id")]
        if dept:
            sql += " AND UPPER(ta.department) = ?"
            params.append(dept)
        sql += " ORDER BY y.number"
        rows = db.execute(sql, params).fetchall()
    else:
        rows = db.execute("SELECT id, number, name FROM years_of_study ORDER BY number").fetchall()
    return jsonify({"yearsOfStudy": [dict(r) for r in rows]})


@app.route("/api/dropdowns/semesters")
@login_required
def api_dropdown_semesters():
    db = get_db()
    dept = request.args.get("department", "").strip().upper()
    yos = request.args.get("yearOfStudy", "").strip()
    if session.get("role") == "teacher":
        sql = """SELECT DISTINCT s.id, s.number, s.name, y.name AS yearOfStudy
                 FROM teacher_assignments ta
                 JOIN semesters s ON s.number = ta.semester
                 JOIN years_of_study y ON y.id = s.year_of_study_id
                 WHERE s.active = 1 AND ta.teacher_id = ?"""
        params = [session.get("teacher_id")]
        if dept:
            sql += " AND UPPER(ta.department) = ?"
            params.append(dept)
        if yos:
            sql += " AND y.name = ?"
            params.append(yos)
        sql += " ORDER BY s.number"
        rows = db.execute(sql, params).fetchall()
    else:
        sql = """SELECT s.id, s.number, s.name, y.name AS yearOfStudy
                 FROM semesters s
                 JOIN years_of_study y ON y.id = s.year_of_study_id
                 WHERE s.active = 1"""
        params = []
        if yos:
            sql += " AND y.name = ?"
            params.append(yos)
        sql += " ORDER BY s.number"
        rows = db.execute(sql, params).fetchall()
    return jsonify({"semesters": [dict(r) for r in rows]})


@app.route("/api/dropdowns/sections")
@login_required
def api_dropdown_sections():
    db = get_db()
    dept = request.args.get("department", "").strip().upper()
    sem = request.args.get("semester", "").strip()
    if session.get("role") == "teacher":
        sql = """SELECT DISTINCT sec.id, sec.name
                 FROM teacher_assignments ta
                 JOIN sections sec ON UPPER(sec.name) = UPPER(ta.section)
                 WHERE sec.active = 1 AND ta.teacher_id = ?"""
        params = [session.get("teacher_id")]
        if dept:
            sql += " AND UPPER(ta.department) = ?"
            params.append(dept)
        if sem.isdigit():
            sql += " AND ta.semester = ?"
            params.append(int(sem))
        sql += " ORDER BY sec.name"
        rows = db.execute(sql, params).fetchall()
    else:
        rows = db.execute("SELECT id, name FROM sections WHERE active = 1 ORDER BY name").fetchall()
    return jsonify({"sections": [dict(r) for r in rows]})


@app.route("/api/dropdowns/subjects")
@login_required
def api_dropdown_subjects():
    db = get_db()
    dept = request.args.get("department", "").strip().upper()
    sem = request.args.get("semester", "").strip()
    sec = request.args.get("section", "").strip().upper()
    if session.get("role") == "teacher" and request.args.get("all") != "1":
        sql = """SELECT DISTINCT s.id, s.code, s.name, s.department, s.semester, s.subject_type AS subjectType
                 FROM teacher_assignments ta
                 JOIN subjects s ON s.id = ta.subject_id
                 WHERE ta.teacher_id = ?"""
        params = [session.get("teacher_id")]
        if dept:
            sql += " AND UPPER(ta.department) = ?"
            params.append(dept)
        if sem.isdigit():
            sql += " AND ta.semester = ?"
            params.append(int(sem))
        if sec:
            sql += " AND UPPER(ta.section) = ?"
            params.append(sec)
        sql += " ORDER BY s.code"
        rows = db.execute(sql, params).fetchall()
    else:
        sql = "SELECT id, code, name, department, semester, subject_type AS subjectType FROM subjects WHERE 1=1"
        params = []
        if dept:
            sql += " AND UPPER(department) = ?"
            params.append(dept)
        if sem.isdigit():
            sql += " AND semester = ?"
            params.append(int(sem))
        sql += " ORDER BY code"
        rows = db.execute(sql, params).fetchall()
    return jsonify({"subjects": [dict(r) for r in rows]})


@app.route("/api/dropdowns/class-types")
@login_required
def api_dropdown_class_types():
    db = get_db()
    rows = db.execute("SELECT id, name FROM class_types WHERE active = 1 ORDER BY id").fetchall()
    return jsonify({"classTypes": [dict(r) for r in rows]})


@app.route("/api/dropdowns/periods")
@login_required
def api_dropdown_periods():
    return jsonify({"periods": PERIOD_OPTIONS})


# ---------------- AUTH ROUTES ----------------
@app.route("/")
def home():
    role = session.get("role")
    if role == "admin":
        return redirect(url_for("admin_dashboard"))
    if role == "teacher":
        return redirect(url_for("teacher_dashboard"))
    if role == "student":
        return redirect(url_for("student_dashboard"))
    return redirect(url_for("login"))


@app.route("/login", methods=["GET", "POST"])
def login():
    if session.get("user_id"):
        return redirect(url_for("home"))

    error = None
    selected_role = "admin"
    identifier = ""

    if request.method == "POST":
        identifier = request.form.get("identifier", "").strip()
        password = request.form.get("password", "")
        selected_role = request.form.get("role", "").strip().lower()

        if not identifier or not password or selected_role not in ("admin", "teacher", "student"):
            error = "Please enter username/email, password, and select a role."
        else:
            db = get_db()
            user = db.execute(
                "SELECT * FROM users WHERE (email = ? OR username = ?) AND role = ?",
                (identifier, identifier, selected_role),
            ).fetchone()
            if user and check_password_hash(user["password_hash"], password):
                session.clear()
                session["user_id"] = user["id"]
                session["full_name"] = user["full_name"]
                session["role"] = user["role"]
                session["csrf_token"] = secrets.token_urlsafe(32)
                if user["role"] == "teacher":
                    t = db.execute("SELECT id, faculty_id FROM teachers WHERE user_id = ?", (user["id"],)).fetchone()
                    if t:
                        session["teacher_id"] = t["id"]
                        session["faculty_id"] = t["faculty_id"]
                elif user["role"] == "student":
                    st = db.execute("SELECT id, usn FROM students WHERE user_id = ?", (user["id"],)).fetchone()
                    if st:
                        session["student_id"] = st["id"]
                        session["usn"] = st["usn"]
                return redirect(url_for("home"))
            error = "Invalid username/email, password, or role selection."

    return render_template("login.html", error=error, selected_role=selected_role, identifier=identifier)


@app.route("/logout", methods=["POST"])
@login_required
def logout():
    session.clear()
    flash("You have been logged out.", "success")
    return redirect(url_for("login"))


# ---------------- ADMIN DASHBOARD & ACADEMIC MANAGEMENT ----------------
@app.route("/admin/dashboard")
@role_required("admin")
def admin_dashboard():
    db = get_db()
    today_iso = date.today().isoformat()
    total_students = db.execute("SELECT COUNT(*) FROM students").fetchone()[0]
    total_teachers = db.execute("SELECT COUNT(*) FROM teachers").fetchone()[0]
    total_subjects = db.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]

    today_row = db.execute(
        """SELECT
             COALESCE(SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_c,
             COALESCE(SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_c
           FROM attendance_records ar
           JOIN attendance_sessions ses ON ses.id = ar.session_id
           WHERE ses.date = ?""",
        (today_iso,),
    ).fetchone()

    overall_row = db.execute(
        """SELECT COUNT(*) AS total_c,
                  COALESCE(SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END), 0) AS present_c
           FROM attendance_records"""
    ).fetchone()

    trend_rows = db.execute(
        """SELECT ses.date,
                  SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END) AS present_c,
                  COUNT(ar.id) AS total_c
           FROM attendance_sessions ses
           JOIN attendance_records ar ON ar.session_id = ses.id
           GROUP BY ses.date
           ORDER BY ses.date DESC
           LIMIT 10"""
    ).fetchall()
    daily_trend = [
        {"date": r["date"], "pct": calc_percentage(r["present_c"], r["total_c"])}
        for r in reversed(trend_rows)
    ]

    subject_rows = db.execute(
        """SELECT s.code, s.name,
                  COALESCE(SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_c,
                  COALESCE(SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_c,
                  COUNT(ar.id) AS total_c
           FROM subjects s
           LEFT JOIN attendance_sessions ses ON ses.subject_id = s.id
           LEFT JOIN attendance_records ar ON ar.session_id = ses.id
           GROUP BY s.id
           HAVING total_c > 0
           ORDER BY s.code"""
    ).fetchall()
    subjects_summary = [
        {
            "code": r["code"],
            "name": r["name"],
            "present": r["present_c"],
            "absent": r["absent_c"],
            "total": r["total_c"],
            "pct": calc_percentage(r["present_c"], r["total_c"]),
        }
        for r in subject_rows
    ]

    return render_template(
        "admin_dashboard.html",
        active_page="dashboard",
        page_title="Admin Dashboard",
        total_students=total_students,
        total_teachers=total_teachers,
        total_subjects=total_subjects,
        today_present=today_row["present_c"],
        today_absent=today_row["absent_c"],
        overall_pct=calc_percentage(overall_row["present_c"], overall_row["total_c"]),
        daily_trend=daily_trend,
        subjects_summary=subjects_summary,
    )


@app.route("/admin/academic")
@role_required("admin")
def academic_overview():
    db = get_db()
    return render_template(
        "academic_overview.html",
        active_page="academic",
        page_title="Academic Management",
        departments_count=db.execute("SELECT COUNT(*) FROM departments WHERE active = 1").fetchone()[0],
        years_count=db.execute("SELECT COUNT(*) FROM academic_years WHERE active = 1").fetchone()[0],
        semesters_count=db.execute("SELECT COUNT(*) FROM semesters WHERE active = 1").fetchone()[0],
        sections_count=db.execute("SELECT COUNT(*) FROM sections WHERE active = 1").fetchone()[0],
        subjects_count=db.execute("SELECT COUNT(*) FROM subjects").fetchone()[0],
        current_year=db.execute("SELECT name FROM academic_years WHERE is_current = 1 LIMIT 1").fetchone(),
    )


@app.route("/admin/departments", methods=["GET", "POST"])
@role_required("admin")
def departments_manage():
    db = get_db()
    if request.method == "POST":
        action = request.form.get("action", "add")
        if action == "toggle":
            dept_id = int(request.form.get("dept_id", 0))
            db.execute("UPDATE departments SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?", (dept_id,))
            db.commit()
            flash("Department status updated.", "success")
        elif action == "edit":
            dept_id = int(request.form.get("dept_id", 0))
            name = request.form.get("name", "").strip()
            code = request.form.get("code", "").strip().upper()
            try:
                db.execute("UPDATE departments SET name = ?, code = ? WHERE id = ?", (name, code, dept_id))
                db.commit()
                flash("Department updated successfully.", "success")
            except sqlite3.IntegrityError:
                db.rollback()
                flash("Department name or code already exists.", "error")
        else:
            name = request.form.get("name", "").strip()
            code = request.form.get("code", "").strip().upper()
            if name and code:
                try:
                    db.execute("INSERT INTO departments (name, code, active) VALUES (?, ?, 1)", (name, code))
                    db.commit()
                    flash("Department added successfully.", "success")
                except sqlite3.IntegrityError:
                    db.rollback()
                    flash("Department name or code already exists.", "error")
        return redirect(url_for("departments_manage"))

    departments = db.execute("SELECT * FROM departments ORDER BY active DESC, code").fetchall()
    return render_template(
        "departments.html",
        active_page="departments",
        page_title="Manage Departments",
        departments=departments,
    )


@app.route("/admin/academic-years", methods=["GET", "POST"])
@role_required("admin")
def academic_years_manage():
    db = get_db()
    if request.method == "POST":
        action = request.form.get("action", "add")
        if action == "set_current":
            ay_id = int(request.form.get("ay_id", 0))
            db.execute("UPDATE academic_years SET is_current = 0")
            db.execute("UPDATE academic_years SET is_current = 1, active = 1 WHERE id = ?", (ay_id,))
            db.commit()
            flash("Current academic year updated.", "success")
        elif action == "toggle":
            ay_id = int(request.form.get("ay_id", 0))
            db.execute("UPDATE academic_years SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?", (ay_id,))
            db.commit()
            flash("Academic year status updated.", "success")
        else:
            name = request.form.get("name", "").strip()
            if name:
                try:
                    db.execute("INSERT INTO academic_years (name, is_current, active) VALUES (?, 0, 1)", (name,))
                    db.commit()
                    flash("Academic year added successfully.", "success")
                except sqlite3.IntegrityError:
                    db.rollback()
                    flash("Academic year already exists.", "error")
        return redirect(url_for("academic_years_manage"))

    years = db.execute("SELECT * FROM academic_years ORDER BY is_current DESC, name DESC").fetchall()
    return render_template(
        "academic_years.html",
        active_page="academic_years",
        page_title="Manage Academic Years",
        years=years,
    )


@app.route("/admin/semesters", methods=["GET", "POST"])
@role_required("admin")
def semesters_manage():
    db = get_db()
    if request.method == "POST":
        sem_id = int(request.form.get("sem_id", 0))
        db.execute("UPDATE semesters SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?", (sem_id,))
        db.commit()
        flash("Semester status updated.", "success")
        return redirect(url_for("semesters_manage"))

    semesters = db.execute(
        """SELECT s.*, y.name AS year_of_study
           FROM semesters s
           JOIN years_of_study y ON y.id = s.year_of_study_id
           ORDER BY s.number"""
    ).fetchall()
    return render_template(
        "semesters.html",
        active_page="semesters",
        page_title="Manage Semesters",
        semesters=semesters,
    )


@app.route("/admin/sections", methods=["GET", "POST"])
@role_required("admin")
def sections_manage():
    db = get_db()
    if request.method == "POST":
        action = request.form.get("action", "add")
        if action == "toggle":
            sec_id = int(request.form.get("sec_id", 0))
            db.execute("UPDATE sections SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?", (sec_id,))
            db.commit()
            flash("Section status updated.", "success")
        else:
            name = request.form.get("name", "").strip().upper()
            if name:
                try:
                    db.execute("INSERT INTO sections (name, active) VALUES (?, 1)", (name,))
                    db.commit()
                    flash("Section added successfully.", "success")
                except sqlite3.IntegrityError:
                    db.rollback()
                    flash("Section already exists.", "error")
        return redirect(url_for("sections_manage"))

    sections = db.execute("SELECT * FROM sections ORDER BY active DESC, name").fetchall()
    return render_template(
        "sections.html",
        active_page="sections",
        page_title="Manage Sections",
        sections=sections,
    )


# ---------------- STUDENTS CRUD ----------------
@app.route("/admin/students")
@role_required("admin")
def students_list():
    db = get_db()
    search = request.args.get("search", "").strip()
    dept = request.args.get("department", "").strip().upper()
    section = request.args.get("section", "").strip().upper()

    clauses, params = [], []
    if search:
        clauses.append("(name LIKE ? OR usn LIKE ? OR email LIKE ?)")
        like = f"%{search}%"
        params.extend([like, like, like])
    if dept:
        clauses.append("department = ?")
        params.append(dept)
    if section:
        clauses.append("section = ?")
        params.append(section)

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    students = db.execute(
        f"SELECT * FROM students {where} ORDER BY department, semester, section, usn", params
    ).fetchall()
    departments = db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall()
    sections = db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall()
    return render_template(
        "students.html",
        active_page="students",
        page_title="Manage Students",
        students=students,
        departments=departments,
        sections=sections,
        search=search,
        dept=dept,
        section=section,
    )


@app.route("/admin/students/new", methods=["GET", "POST"])
@role_required("admin")
def student_add():
    db = get_db()
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        usn = request.form.get("usn", "").strip().upper()
        email = request.form.get("email", "").strip().lower()
        department = request.form.get("department", "CSE").strip().upper()
        semester = int(request.form.get("semester", 4))
        section = request.form.get("section", "A").strip().upper()
        phone = request.form.get("phone", "").strip()
        academic_year = request.form.get("academic_year", "2026–2027").strip()
        try:
            cur = db.execute(
                "INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)",
                (email, usn.lower(), generate_password_hash("Student@123"), "student", name),
            )
            db.execute(
                """INSERT INTO students (user_id, name, usn, email, department, semester, section, phone, academic_year, year_of_study)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (cur.lastrowid, name, usn, email, department, semester, section, phone, academic_year, semester_to_year_of_study(semester)),
            )
            db.commit()
            flash("Student added successfully.", "success")
            return redirect(url_for("students_list"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("A student with this USN or email already exists.", "error")

    return render_template(
        "student_form.html",
        active_page="students",
        page_title="Add Student",
        student=None,
        departments=db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall(),
        semesters=db.execute("SELECT number, name FROM semesters WHERE active = 1 ORDER BY number").fetchall(),
        sections=db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall(),
        academic_years=db.execute("SELECT name FROM academic_years WHERE active = 1 ORDER BY is_current DESC, name DESC").fetchall(),
    )


@app.route("/admin/students/<int:student_id>/edit", methods=["GET", "POST"])
@role_required("admin")
def student_edit(student_id):
    db = get_db()
    student = db.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
    if not student:
        abort(404)

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        usn = request.form.get("usn", "").strip().upper()
        email = request.form.get("email", "").strip().lower()
        department = request.form.get("department", "CSE").strip().upper()
        semester = int(request.form.get("semester", 4))
        section = request.form.get("section", "A").strip().upper()
        phone = request.form.get("phone", "").strip()
        academic_year = request.form.get("academic_year", "2026–2027").strip()
        try:
            db.execute(
                """UPDATE students
                   SET name=?, usn=?, email=?, department=?, semester=?, section=?, phone=?, academic_year=?, year_of_study=?
                   WHERE id=?""",
                (name, usn, email, department, semester, section, phone, academic_year, semester_to_year_of_study(semester), student_id),
            )
            if student["user_id"]:
                db.execute("UPDATE users SET email=?, full_name=? WHERE id=?", (email, name, student["user_id"]))
            db.commit()
            flash("Student updated successfully.", "success")
            return redirect(url_for("students_list"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("A student with this USN or email already exists.", "error")

    return render_template(
        "student_form.html",
        active_page="students",
        page_title="Edit Student",
        student=student,
        departments=db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall(),
        semesters=db.execute("SELECT number, name FROM semesters WHERE active = 1 ORDER BY number").fetchall(),
        sections=db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall(),
        academic_years=db.execute("SELECT name FROM academic_years WHERE active = 1 ORDER BY is_current DESC, name DESC").fetchall(),
    )


@app.route("/admin/students/<int:student_id>/delete", methods=["POST"])
@role_required("admin")
def student_delete(student_id):
    db = get_db()
    student = db.execute("SELECT user_id FROM students WHERE id = ?", (student_id,)).fetchone()
    if student:
        db.execute("DELETE FROM students WHERE id = ?", (student_id,))
        if student["user_id"]:
            db.execute("DELETE FROM users WHERE id = ?", (student["user_id"],))
        db.commit()
        flash("Student deleted successfully.", "success")
    return redirect(url_for("students_list"))


# ---------------- TEACHERS & ALLOCATIONS ----------------
@app.route("/admin/teachers")
@role_required("admin")
def teachers_list():
    db = get_db()
    rows = db.execute("SELECT * FROM teachers ORDER BY faculty_id").fetchall()
    teachers = []
    for t in rows:
        assigns = db.execute(
            """SELECT s.code, s.name, ta.department, ta.semester, ta.section
               FROM teacher_assignments ta
               JOIN subjects s ON s.id = ta.subject_id
               WHERE ta.teacher_id = ?
               ORDER BY s.code, ta.section""",
            (t["id"],),
        ).fetchall()
        teachers.append({"info": t, "assignments": assigns})
    return render_template(
        "teachers.html",
        active_page="teachers",
        page_title="Manage Teachers",
        teachers=teachers,
    )


@app.route("/admin/teachers/new", methods=["GET", "POST"])
@role_required("admin")
def teacher_add():
    db = get_db()
    subjects = db.execute("SELECT * FROM subjects ORDER BY department, semester, code").fetchall()
    departments = db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall()
    sections_list = db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall()
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        faculty_id = request.form.get("faculty_id", "").strip().upper()
        email = request.form.get("email", "").strip().lower()
        department = request.form.get("department", "CSE").strip().upper()
        phone = request.form.get("phone", "").strip()
        subject_ids = request.form.getlist("subject_ids")
        sections = request.form.getlist("sections") or ["A"]

        try:
            cur = db.execute(
                "INSERT INTO users (email, username, password_hash, role, full_name) VALUES (?, ?, ?, ?, ?)",
                (email, faculty_id.lower(), generate_password_hash("Teacher@123"), "teacher", name),
            )
            tcur = db.execute(
                "INSERT INTO teachers (user_id, name, faculty_id, email, department, phone) VALUES (?, ?, ?, ?, ?, ?)",
                (cur.lastrowid, name, faculty_id, email, department, phone),
            )
            tid = tcur.lastrowid
            for sid in subject_ids:
                sub = db.execute("SELECT department, semester, subject_type FROM subjects WHERE id = ?", (int(sid),)).fetchone()
                if sub:
                    for sec in sections:
                        db.execute(
                            """INSERT OR IGNORE INTO teacher_assignments
                               (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
                               VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)""",
                            (tid, int(sid), sub["department"], sub["semester"], sec, semester_to_year_of_study(sub["semester"]), sub["subject_type"]),
                        )
            db.commit()
            flash("Teacher added successfully.", "success")
            return redirect(url_for("teachers_list"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("A teacher with this Faculty ID or email already exists.", "error")

    return render_template(
        "teacher_form.html",
        active_page="teachers",
        page_title="Add Teacher",
        teacher=None,
        subjects=subjects,
        departments=departments,
        sections_list=sections_list,
        assigned_subject_ids=[],
        assigned_sections=["A"],
    )


@app.route("/admin/teachers/<int:teacher_id>/edit", methods=["GET", "POST"])
@role_required("admin")
def teacher_edit(teacher_id):
    db = get_db()
    teacher = db.execute("SELECT * FROM teachers WHERE id = ?", (teacher_id,)).fetchone()
    if not teacher:
        abort(404)
    subjects = db.execute("SELECT * FROM subjects ORDER BY department, semester, code").fetchall()
    departments = db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall()
    sections_list = db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall()

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        faculty_id = request.form.get("faculty_id", "").strip().upper()
        email = request.form.get("email", "").strip().lower()
        department = request.form.get("department", "CSE").strip().upper()
        phone = request.form.get("phone", "").strip()
        subject_ids = request.form.getlist("subject_ids")
        sections = request.form.getlist("sections") or ["A"]

        try:
            db.execute(
                "UPDATE teachers SET name=?, faculty_id=?, email=?, department=?, phone=? WHERE id=?",
                (name, faculty_id, email, department, phone, teacher_id),
            )
            if teacher["user_id"]:
                db.execute("UPDATE users SET email=?, full_name=? WHERE id=?", (email, name, teacher["user_id"]))
            db.execute("DELETE FROM teacher_assignments WHERE teacher_id = ?", (teacher_id,))
            for sid in subject_ids:
                sub = db.execute("SELECT department, semester, subject_type FROM subjects WHERE id = ?", (int(sid),)).fetchone()
                if sub:
                    for sec in sections:
                        db.execute(
                            """INSERT OR IGNORE INTO teacher_assignments
                               (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
                               VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)""",
                            (teacher_id, int(sid), sub["department"], sub["semester"], sec, semester_to_year_of_study(sub["semester"]), sub["subject_type"]),
                        )
            db.commit()
            flash("Teacher updated successfully.", "success")
            return redirect(url_for("teachers_list"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("A teacher with this Faculty ID or email already exists.", "error")

    existing_assigns = db.execute(
        "SELECT subject_id, section FROM teacher_assignments WHERE teacher_id = ?", (teacher_id,)
    ).fetchall()
    return render_template(
        "teacher_form.html",
        active_page="teachers",
        page_title="Edit Teacher",
        teacher=teacher,
        subjects=subjects,
        departments=departments,
        sections_list=sections_list,
        assigned_subject_ids=list({r["subject_id"] for r in existing_assigns}),
        assigned_sections=list({r["section"] for r in existing_assigns}) or ["A"],
    )


@app.route("/admin/teachers/<int:teacher_id>/delete", methods=["POST"])
@role_required("admin")
def teacher_delete(teacher_id):
    db = get_db()
    teacher = db.execute("SELECT user_id FROM teachers WHERE id = ?", (teacher_id,)).fetchone()
    if teacher:
        db.execute("DELETE FROM teachers WHERE id = ?", (teacher_id,))
        if teacher["user_id"]:
            db.execute("DELETE FROM users WHERE id = ?", (teacher["user_id"],))
        db.commit()
        flash("Teacher deleted successfully.", "success")
    return redirect(url_for("teachers_list"))


@app.route("/admin/allocations", methods=["GET", "POST"])
@role_required("admin")
def allocations_manage():
    db = get_db()
    if request.method == "POST":
        action = request.form.get("action", "add")
        if action == "delete":
            alloc_id = int(request.form.get("alloc_id", 0))
            db.execute("DELETE FROM teacher_assignments WHERE id = ?", (alloc_id,))
            db.commit()
            flash("Allocation removed.", "success")
        else:
            teacher_id = int(request.form.get("teacher_id", 0))
            academic_year = request.form.get("academic_year", "2026–2027").strip()
            department = request.form.get("department", "").strip().upper()
            year_of_study = request.form.get("year_of_study", "").strip()
            semester = int(request.form.get("semester", 1))
            section = request.form.get("section", "A").strip().upper()
            subject_id = int(request.form.get("subject_id", 0))
            class_type = request.form.get("class_type", "Theory").strip()
            if teacher_id and subject_id and department:
                try:
                    db.execute(
                        """INSERT INTO teacher_assignments
                           (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                        (teacher_id, subject_id, department, semester, section, academic_year, year_of_study or semester_to_year_of_study(semester), class_type),
                    )
                    db.commit()
                    flash("Teacher allocation added successfully.", "success")
                except sqlite3.IntegrityError:
                    db.rollback()
                    flash("This teacher allocation already exists.", "error")
        return redirect(url_for("allocations_manage"))

    allocations = db.execute(
        """SELECT ta.*, t.name AS teacher_name, t.faculty_id, s.code AS subject_code, s.name AS subject_name
           FROM teacher_assignments ta
           JOIN teachers t ON t.id = ta.teacher_id
           JOIN subjects s ON s.id = ta.subject_id
           ORDER BY t.name, ta.department, ta.semester, ta.section"""
    ).fetchall()
    teachers = db.execute("SELECT id, name, faculty_id FROM teachers ORDER BY name").fetchall()
    return render_template(
        "allocations.html",
        active_page="allocations",
        page_title="Teacher Subject Allocation",
        allocations=allocations,
        teachers=teachers,
    )


# ---------------- SUBJECTS CRUD ----------------
@app.route("/admin/subjects")
@role_required("admin")
def subjects_list():
    db = get_db()
    dept = request.args.get("department", "").strip().upper()
    sem = request.args.get("semester", "").strip()
    search = request.args.get("search", "").strip()

    clauses, params = [], []
    if dept:
        clauses.append("department = ?")
        params.append(dept)
    if sem.isdigit():
        clauses.append("semester = ?")
        params.append(int(sem))
    if search:
        clauses.append("(name LIKE ? OR code LIKE ?)")
        like = f"%{search}%"
        params.extend([like, like])

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.execute(f"SELECT * FROM subjects {where} ORDER BY department, semester, code", params).fetchall()
    subjects = []
    for s in rows:
        teachers = db.execute(
            """SELECT t.name, ta.section
               FROM teacher_assignments ta
               JOIN teachers t ON t.id = ta.teacher_id
               WHERE ta.subject_id = ?
               ORDER BY ta.section, t.name""",
            (s["id"],),
        ).fetchall()
        subjects.append({"info": s, "teachers": teachers})
    return render_template(
        "subjects.html",
        active_page="subjects",
        page_title="Manage Subjects",
        subjects=subjects,
        departments=db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall(),
        semesters=db.execute("SELECT number, name FROM semesters WHERE active = 1 ORDER BY number").fetchall(),
        dept=dept,
        sem=sem,
        search=search,
    )


@app.route("/admin/subjects/new", methods=["GET", "POST"])
@role_required("admin")
def subject_add():
    db = get_db()
    teachers = db.execute("SELECT * FROM teachers ORDER BY name").fetchall()
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        code = request.form.get("code", "").strip().upper()
        department = request.form.get("department", "CSE").strip().upper()
        semester = int(request.form.get("semester", 4))
        subject_type = request.form.get("subject_type", "Theory").strip()
        credits = int(request.form.get("credits", 4))
        teacher_id = request.form.get("teacher_id", "").strip()
        sections = request.form.getlist("sections") or ["A"]

        try:
            cur = db.execute(
                "INSERT INTO subjects (name, code, department, semester, subject_type, credits) VALUES (?, ?, ?, ?, ?, ?)",
                (name, code, department, semester, subject_type, credits),
            )
            if teacher_id:
                for sec in sections:
                    db.execute(
                        """INSERT OR IGNORE INTO teacher_assignments
                           (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
                           VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)""",
                        (int(teacher_id), cur.lastrowid, department, semester, sec, semester_to_year_of_study(semester), subject_type),
                    )
            db.commit()
            flash("Subject added successfully.", "success")
            return redirect(url_for("subjects_list"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("A subject with this code already exists.", "error")

    return render_template(
        "subject_form.html",
        active_page="subjects",
        page_title="Add Subject",
        subject=None,
        teachers=teachers,
        departments=db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall(),
        semesters=db.execute("SELECT number, name FROM semesters WHERE active = 1 ORDER BY number").fetchall(),
        sections_list=db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall(),
        class_types=db.execute("SELECT name FROM class_types WHERE active = 1 ORDER BY id").fetchall(),
        assigned_teacher_id="",
        assigned_sections=["A", "B"],
    )


@app.route("/admin/subjects/<int:subject_id>/edit", methods=["GET", "POST"])
@role_required("admin")
def subject_edit(subject_id):
    db = get_db()
    subject = db.execute("SELECT * FROM subjects WHERE id = ?", (subject_id,)).fetchone()
    if not subject:
        abort(404)
    teachers = db.execute("SELECT * FROM teachers ORDER BY name").fetchall()
    current_assigns = db.execute(
        "SELECT teacher_id, section FROM teacher_assignments WHERE subject_id = ?", (subject_id,)
    ).fetchall()

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        code = request.form.get("code", "").strip().upper()
        department = request.form.get("department", "CSE").strip().upper()
        semester = int(request.form.get("semester", 4))
        subject_type = request.form.get("subject_type", "Theory").strip()
        credits = int(request.form.get("credits", 4))
        teacher_id = request.form.get("teacher_id", "").strip()
        sections = request.form.getlist("sections") or ["A"]

        try:
            db.execute(
                "UPDATE subjects SET name=?, code=?, department=?, semester=?, subject_type=?, credits=? WHERE id=?",
                (name, code, department, semester, subject_type, credits, subject_id),
            )
            db.execute("DELETE FROM teacher_assignments WHERE subject_id = ?", (subject_id,))
            if teacher_id:
                for sec in sections:
                    db.execute(
                        """INSERT OR IGNORE INTO teacher_assignments
                           (teacher_id, subject_id, department, semester, section, academic_year, year_of_study, class_type)
                           VALUES (?, ?, ?, ?, ?, '2026–2027', ?, ?)""",
                        (int(teacher_id), subject_id, department, semester, sec, semester_to_year_of_study(semester), subject_type),
                    )
            db.commit()
            flash("Subject updated successfully.", "success")
            return redirect(url_for("subjects_list"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("A subject with this code already exists.", "error")

    return render_template(
        "subject_form.html",
        active_page="subjects",
        page_title="Edit Subject",
        subject=subject,
        teachers=teachers,
        departments=db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall(),
        semesters=db.execute("SELECT number, name FROM semesters WHERE active = 1 ORDER BY number").fetchall(),
        sections_list=db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall(),
        class_types=db.execute("SELECT name FROM class_types WHERE active = 1 ORDER BY id").fetchall(),
        assigned_teacher_id=str(current_assigns[0]["teacher_id"]) if current_assigns else "",
        assigned_sections=list({r["section"] for r in current_assigns}) or ["A"],
    )


@app.route("/admin/subjects/<int:subject_id>/delete", methods=["POST"])
@role_required("admin")
def subject_delete(subject_id):
    db = get_db()
    db.execute("DELETE FROM subjects WHERE id = ?", (subject_id,))
    db.commit()
    flash("Subject deleted successfully.", "success")
    return redirect(url_for("subjects_list"))


# ---------------- TIMETABLE, HOLIDAYS & SETTINGS ----------------
@app.route("/admin/timetable", methods=["GET", "POST"])
@role_required("admin")
def timetable_manage():
    db = get_db()
    if request.method == "POST":
        action = request.form.get("action", "add")
        if action == "delete":
            tid = int(request.form.get("entry_id", 0))
            db.execute("DELETE FROM timetable WHERE id = ?", (tid,))
            db.commit()
            flash("Timetable slot deleted.", "success")
        else:
            academic_year = request.form.get("academic_year", "2026–2027").strip()
            department = request.form.get("department", "CSE").strip().upper()
            year_of_study = request.form.get("year_of_study", "").strip()
            semester = int(request.form.get("semester", 4))
            section = request.form.get("section", "A").strip().upper()
            day_of_week = request.form.get("day_of_week", "Monday").strip()
            period = int(request.form.get("period", 1))
            start_time = request.form.get("start_time", "09:00").strip()
            end_time = request.form.get("end_time", "10:00").strip()
            subject_id = int(request.form.get("subject_id", 0))
            teacher_id = int(request.form.get("teacher_id", 0))
            class_type = request.form.get("class_type", "Theory").strip()
            room = request.form.get("room", "").strip()
            try:
                db.execute(
                    """INSERT INTO timetable
                       (academic_year, department, year_of_study, semester, section, day_of_week, period, start_time, end_time, subject_id, teacher_id, class_type, room)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (academic_year, department, year_of_study or semester_to_year_of_study(semester), semester, section, day_of_week, period, start_time, end_time, subject_id, teacher_id, class_type, room),
                )
                db.commit()
                flash("Timetable slot added successfully.", "success")
            except sqlite3.IntegrityError:
                db.rollback()
                flash("A class is already scheduled for that day, period, and section.", "error")
        return redirect(url_for("timetable_manage"))

    entries = db.execute(
        """SELECT tt.*, s.code AS subject_code, s.name AS subject_name, t.name AS teacher_name
           FROM timetable tt
           JOIN subjects s ON s.id = tt.subject_id
           JOIN teachers t ON t.id = tt.teacher_id
           ORDER BY tt.department, tt.semester, tt.section,
                    CASE tt.day_of_week
                      WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3
                      WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6
                      ELSE 7 END, tt.period"""
    ).fetchall()
    return render_template(
        "timetable.html",
        active_page="timetable",
        page_title="Class Timetable",
        entries=entries,
        days=DAYS_OF_WEEK,
        teachers=db.execute("SELECT id, name FROM teachers ORDER BY name").fetchall(),
        is_teacher=False,
    )


@app.route("/teacher/timetable")
@role_required("teacher")
def teacher_today_timetable():
    db = get_db()
    today_name = date.today().strftime("%A")
    entries = db.execute(
        """SELECT tt.*, s.code AS subject_code, s.name AS subject_name, t.name AS teacher_name
           FROM timetable tt
           JOIN subjects s ON s.id = tt.subject_id
           JOIN teachers t ON t.id = tt.teacher_id
           WHERE tt.teacher_id = ? AND tt.day_of_week = ?
           ORDER BY tt.period""",
        (session.get("teacher_id"), today_name),
    ).fetchall()
    return render_template(
        "timetable.html",
        active_page="today_timetable",
        page_title=f"Today's Timetable ({today_name})",
        entries=entries,
        days=DAYS_OF_WEEK,
        teachers=[],
        is_teacher=True,
    )


@app.route("/admin/holidays", methods=["GET", "POST"])
@role_required("admin")
def holidays_manage():
    db = get_db()
    if request.method == "POST":
        action = request.form.get("action", "add")
        if action == "delete":
            hid = int(request.form.get("holiday_id", 0))
            db.execute("DELETE FROM holidays WHERE id = ?", (hid,))
            db.commit()
            flash("Holiday deleted.", "success")
        else:
            hdate = request.form.get("date", "").strip()
            title = request.form.get("title", "").strip()
            description = request.form.get("description", "").strip()
            if hdate and title:
                try:
                    db.execute(
                        "INSERT INTO holidays (date, title, description) VALUES (?, ?, ?)",
                        (hdate, title, description),
                    )
                    db.commit()
                    flash("Holiday added successfully.", "success")
                except sqlite3.IntegrityError:
                    db.rollback()
                    flash("A holiday already exists on that date.", "error")
        return redirect(url_for("holidays_manage"))

    holidays = db.execute("SELECT * FROM holidays ORDER BY date").fetchall()
    return render_template(
        "holidays.html",
        active_page="holidays",
        page_title="Holidays",
        holidays=holidays,
    )


@app.route("/admin/settings", methods=["GET", "POST"])
@role_required("admin")
def settings_manage():
    db = get_db()
    if request.method == "POST":
        for key in ("institution_name", "attendance_threshold", "default_academic_year", "default_period_minutes"):
            val = request.form.get(key, "").strip()
            if val:
                db.execute(
                    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (key, val),
                )
        db.commit()
        flash("System settings saved.", "success")
        return redirect(url_for("settings_manage"))

    rows = db.execute("SELECT key, value FROM settings").fetchall()
    cfg = {r["key"]: r["value"] for r in rows}
    years = db.execute("SELECT name FROM academic_years WHERE active = 1 ORDER BY is_current DESC, name DESC").fetchall()
    return render_template(
        "settings.html",
        active_page="settings",
        page_title="Settings",
        cfg=cfg,
        years=years,
    )


# ---------------- PROFILE & CHANGE PASSWORD ----------------
@app.route("/profile", methods=["GET", "POST"])
@login_required
def profile_view():
    db = get_db()
    uid = session.get("user_id")
    if request.method == "POST":
        full_name = request.form.get("full_name", "").strip()
        phone = request.form.get("phone", "").strip()
        if full_name:
            db.execute("UPDATE users SET full_name = ? WHERE id = ?", (full_name, uid))
            session["full_name"] = full_name
            if session.get("role") == "teacher":
                db.execute("UPDATE teachers SET name = ?, phone = ? WHERE user_id = ?", (full_name, phone, uid))
            elif session.get("role") == "student":
                db.execute("UPDATE students SET name = ?, phone = ? WHERE user_id = ?", (full_name, phone, uid))
            db.commit()
            flash("Profile updated successfully.", "success")
        return redirect(url_for("profile_view"))

    user = db.execute("SELECT id, email, username, role, full_name FROM users WHERE id = ?", (uid,)).fetchone()
    extra = None
    if user["role"] == "teacher":
        extra = db.execute("SELECT faculty_id, department, phone FROM teachers WHERE user_id = ?", (uid,)).fetchone()
    elif user["role"] == "student":
        extra = db.execute("SELECT usn, department, semester, section, phone FROM students WHERE user_id = ?", (uid,)).fetchone()
    return render_template(
        "profile.html",
        active_page="profile",
        page_title="My Profile",
        user=user,
        extra=extra,
    )


@app.route("/change-password", methods=["GET", "POST"])
@login_required
def change_password():
    db = get_db()
    if request.method == "POST":
        current_pw = request.form.get("current_password", "")
        new_pw = request.form.get("new_password", "")
        confirm_pw = request.form.get("confirm_password", "")
        user = db.execute("SELECT password_hash FROM users WHERE id = ?", (session.get("user_id"),)).fetchone()
        if not user or not check_password_hash(user["password_hash"], current_pw):
            flash("Current password is incorrect.", "error")
        elif len(new_pw) < 6:
            flash("New password must be at least 6 characters.", "error")
        elif new_pw != confirm_pw:
            flash("New password and confirmation do not match.", "error")
        else:
            db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (generate_password_hash(new_pw), session.get("user_id")))
            db.commit()
            flash("Password changed successfully.", "success")
            return redirect(url_for("change_password"))
    return render_template(
        "change_password.html",
        active_page="password",
        page_title="Change Password",
    )


# ---------------- TEACHER DASHBOARD & ANALYTICS ----------------
@app.route("/teacher/dashboard")
@role_required("teacher")
def teacher_dashboard():
    db = get_db()
    teacher_id = session.get("teacher_id")
    teacher = db.execute("SELECT * FROM teachers WHERE id = ?", (teacher_id,)).fetchone()
    assigns = db.execute(
        """SELECT ta.*, s.code, s.name AS subject_name
           FROM teacher_assignments ta
           JOIN subjects s ON s.id = ta.subject_id
           WHERE ta.teacher_id = ?
           ORDER BY s.code, ta.section""",
        (teacher_id,),
    ).fetchall()

    class_cards = []
    student_ids = set()
    for a in assigns:
        st_rows = db.execute(
            "SELECT id FROM students WHERE department=? AND semester=? AND section=?",
            (a["department"], a["semester"], a["section"]),
        ).fetchall()
        for st in st_rows:
            student_ids.add(st["id"])
        stats = db.execute(
            """SELECT COUNT(ar.id) AS total_c,
                      COALESCE(SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_c,
                      COALESCE(SUM(CASE WHEN ar.status = 'Absent' THEN 1 ELSE 0 END), 0) AS absent_c
               FROM attendance_sessions ses
               JOIN attendance_records ar ON ar.session_id = ses.id
               WHERE ses.teacher_id=? AND ses.subject_id=? AND ses.department=? AND ses.semester=? AND ses.section=?""",
            (teacher_id, a["subject_id"], a["department"], a["semester"], a["section"]),
        ).fetchone()
        class_cards.append(
            {
                "code": a["code"],
                "subject_name": a["subject_name"],
                "class_label": f"{a['department']} Sem {a['semester']} - {a['section']}",
                "present": stats["present_c"],
                "absent": stats["absent_c"],
                "total": stats["total_c"],
                "pct": calc_percentage(stats["present_c"], stats["total_c"]),
            }
        )

    today_classes = db.execute(
        "SELECT COUNT(*) FROM attendance_sessions WHERE teacher_id = ? AND date = ?",
        (teacher_id, date.today().isoformat()),
    ).fetchone()[0]
    overall = db.execute(
        """SELECT COUNT(ar.id) AS total_c,
                  COALESCE(SUM(CASE WHEN ar.status = 'Present' THEN 1 ELSE 0 END), 0) AS present_c
           FROM attendance_sessions ses
           JOIN attendance_records ar ON ar.session_id = ses.id
           WHERE ses.teacher_id = ?""",
        (teacher_id,),
    ).fetchone()
    recent_sessions = db.execute(
        """SELECT ses.*, s.code, s.name AS subject_name,
                  COUNT(ar.id) AS total_c,
                  COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c
           FROM attendance_sessions ses
           JOIN subjects s ON s.id = ses.subject_id
           LEFT JOIN attendance_records ar ON ar.session_id = ses.id
           WHERE ses.teacher_id = ?
           GROUP BY ses.id
           ORDER BY ses.date DESC, ses.period DESC
           LIMIT 6""",
        (teacher_id,),
    ).fetchall()

    return render_template(
        "teacher_dashboard.html",
        active_page="dashboard",
        page_title="Teacher Dashboard",
        teacher=teacher,
        total_subjects=len({a["subject_id"] for a in assigns}),
        total_students=len(student_ids),
        today_classes=today_classes,
        overall_pct=calc_percentage(overall["present_c"], overall["total_c"]),
        class_cards=class_cards,
        recent_sessions=recent_sessions,
    )


@app.route("/teacher/my-subjects")
@role_required("teacher")
def teacher_assigned_subjects():
    db = get_db()
    rows = db.execute(
        """SELECT DISTINCT s.code, s.name, s.department, s.semester, s.subject_type, s.credits, ta.academic_year
           FROM teacher_assignments ta
           JOIN subjects s ON s.id = ta.subject_id
           WHERE ta.teacher_id = ?
           ORDER BY s.department, s.semester, s.code""",
        (session.get("teacher_id"),),
    ).fetchall()
    return render_template(
        "teacher_assigned.html",
        active_page="my_subjects",
        page_title="My Assigned Subjects",
        mode="subjects",
        rows=rows,
    )


@app.route("/teacher/my-classes")
@role_required("teacher")
def teacher_classes():
    db = get_db()
    rows = db.execute(
        """SELECT ta.*, s.code, s.name AS subject_name,
                  (SELECT COUNT(*) FROM students st WHERE st.department=ta.department AND st.semester=ta.semester AND st.section=ta.section) AS student_count
           FROM teacher_assignments ta
           JOIN subjects s ON s.id = ta.subject_id
           WHERE ta.teacher_id = ?
           ORDER BY ta.department, ta.semester, ta.section, s.code""",
        (session.get("teacher_id"),),
    ).fetchall()
    return render_template(
        "teacher_assigned.html",
        active_page="my_classes",
        page_title="My Classes",
        mode="classes",
        rows=rows,
    )


@app.route("/teacher/subject-wise")
@role_required("teacher")
def teacher_subject_wise():
    db = get_db()
    rows = db.execute(
        """SELECT s.code, s.name, ses.department, ses.semester, ses.section,
                  COUNT(DISTINCT ses.id) AS sessions_c,
                  COUNT(ar.id) AS total_c,
                  COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                  COALESCE(SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
           FROM attendance_sessions ses
           JOIN subjects s ON s.id = ses.subject_id
           LEFT JOIN attendance_records ar ON ar.session_id = ses.id
           WHERE ses.teacher_id = ?
           GROUP BY s.id, ses.department, ses.semester, ses.section
           ORDER BY s.code, ses.section""",
        (session.get("teacher_id"),),
    ).fetchall()
    items = [dict(r) | {"pct": calc_percentage(r["present_c"], r["total_c"])} for r in rows]
    return render_template(
        "subject_wise.html",
        active_page="subject_wise",
        page_title="Subject-Wise Attendance",
        items=items,
    )


@app.route("/teacher/student-wise")
@role_required("teacher")
def teacher_student_wise():
    db = get_db()
    rows = db.execute(
        """SELECT st.usn, st.name, st.department, st.semester, st.section,
                  COUNT(ar.id) AS total_c,
                  COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                  COALESCE(SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
           FROM attendance_sessions ses
           JOIN attendance_records ar ON ar.session_id = ses.id
           JOIN students st ON st.id = ar.student_id
           WHERE ses.teacher_id = ?
           GROUP BY st.id
           ORDER BY st.department, st.semester, st.section, st.usn""",
        (session.get("teacher_id"),),
    ).fetchall()
    items = [dict(r) | {"pct": calc_percentage(r["present_c"], r["total_c"])} for r in rows]
    return render_template(
        "student_wise.html",
        active_page="student_wise",
        page_title="Student-Wise Attendance",
        items=items,
    )


@app.route("/shortage")
@role_required("admin", "teacher")
def shortage_report():
    db = get_db()
    threshold = float(request.args.get("threshold") or get_threshold(db))
    if session.get("role") == "teacher":
        rows = db.execute(
            """SELECT st.usn, st.name, st.department, st.semester, st.section,
                      COUNT(ar.id) AS total_c,
                      COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                      COALESCE(SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
               FROM attendance_sessions ses
               JOIN attendance_records ar ON ar.session_id = ses.id
               JOIN students st ON st.id = ar.student_id
               WHERE ses.teacher_id = ?
               GROUP BY st.id
               ORDER BY st.usn""",
            (session.get("teacher_id"),),
        ).fetchall()
    else:
        rows = db.execute(
            """SELECT st.usn, st.name, st.department, st.semester, st.section,
                      COUNT(ar.id) AS total_c,
                      COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                      COALESCE(SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
               FROM students st
               JOIN attendance_records ar ON ar.student_id = st.id
               GROUP BY st.id
               ORDER BY st.department, st.semester, st.section, st.usn"""
        ).fetchall()
    shortage_items = []
    for r in rows:
        pct = calc_percentage(r["present_c"], r["total_c"])
        if r["total_c"] > 0 and pct < threshold:
            shortage_items.append(dict(r) | {"pct": pct})
    shortage_items.sort(key=lambda x: x["pct"])
    return render_template(
        "shortage.html",
        active_page="shortage",
        page_title="Attendance Shortage",
        threshold=threshold,
        items=shortage_items,
    )


@app.route("/teacher/students")
@role_required("teacher")
def teacher_students():
    db = get_db()
    teacher_id = session.get("teacher_id")
    assigns = db.execute(
        "SELECT DISTINCT department, semester, section FROM teacher_assignments WHERE teacher_id = ?",
        (teacher_id,),
    ).fetchall()
    students = []
    if assigns:
        clauses = " OR ".join(["(department=? AND semester=? AND section=?)"] * len(assigns))
        params = []
        for a in assigns:
            params.extend([a["department"], a["semester"], a["section"]])
        students = db.execute(
            f"SELECT * FROM students WHERE {clauses} ORDER BY department, semester, section, usn", params
        ).fetchall()
    return render_template(
        "teacher_students.html",
        active_page="students",
        page_title="Student List",
        students=students,
    )


# ---------------- MARK, VIEW & EDIT ATTENDANCE ----------------
@app.route("/teacher/mark-attendance", methods=["GET", "POST"])
@role_required("teacher")
def mark_attendance():
    db = get_db()
    teacher_id = session.get("teacher_id")

    if request.method == "POST":
        academic_year = request.form.get("academic_year", "2026–2027").strip()
        department = request.form.get("department", "").strip().upper()
        year_of_study = request.form.get("year_of_study", "").strip()
        semester = int(request.form.get("semester", 4))
        section = request.form.get("section", "").strip().upper()
        subject_id = int(request.form.get("subject_id", 0))
        class_type = request.form.get("class_type", "Theory").strip()
        att_date = request.form.get("date", date.today().isoformat()).strip()
        period = int(request.form.get("period", 1))
        start_time = request.form.get("start_time", "09:00").strip()
        end_time = request.form.get("end_time", "10:00").strip()

        if not teacher_has_assignment(db, teacher_id, subject_id, department, semester, section):
            flash("You are not authorized to mark attendance for this class.", "error")
            return redirect(url_for("mark_attendance"))

        existing = db.execute(
            """SELECT id FROM attendance_sessions
               WHERE date=? AND department=? AND semester=? AND section=? AND subject_id=? AND period=?""",
            (att_date, department, semester, section, subject_id, period),
        ).fetchone()
        if existing:
            flash("Attendance already exists for this class, subject, date, and period.", "error")
            return redirect(url_for("edit_attendance", session_id=existing["id"]))

        students = db.execute(
            "SELECT id FROM students WHERE department=? AND semester=? AND section=?",
            (department, semester, section),
        ).fetchall()
        try:
            cur = db.execute(
                """INSERT INTO attendance_sessions
                   (date, department, semester, section, subject_id, teacher_id, period, academic_year, year_of_study, class_type, start_time, end_time)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (att_date, department, semester, section, subject_id, teacher_id, period, academic_year, year_of_study or semester_to_year_of_study(semester), class_type, start_time, end_time),
            )
            ses_id = cur.lastrowid
            for st in students:
                status = request.form.get(f"status_{st['id']}", "Present")
                if status not in ("Present", "Absent"):
                    status = "Present"
                remarks = request.form.get(f"remarks_{st['id']}", "").strip()[:200]
                db.execute(
                    "INSERT INTO attendance_records (session_id, student_id, status, remarks) VALUES (?, ?, ?, ?)",
                    (ses_id, st["id"], status, remarks),
                )
            db.commit()
            flash("Attendance saved successfully.", "success")
            return redirect(url_for("attendance_records"))
        except sqlite3.IntegrityError:
            db.rollback()
            flash("Duplicate attendance entry prevented.", "error")

    selected = None
    students = []
    existing_session = None
    holiday = None
    if request.args.get("department") and request.args.get("subject_id"):
        academic_year = request.args.get("academic_year", "2026–2027").strip()
        dept = request.args.get("department", "").strip().upper()
        yos = request.args.get("year_of_study", "").strip()
        sem = int(request.args.get("semester", 4))
        sec = request.args.get("section", "A").strip().upper()
        sub_id = int(request.args.get("subject_id", 0))
        class_type = request.args.get("class_type", "Theory").strip()
        att_date = request.args.get("date", date.today().isoformat()).strip()
        period = int(request.args.get("period", 3))
        start_time = request.args.get("start_time", "11:15").strip()
        end_time = request.args.get("end_time", "12:15").strip()

        if teacher_has_assignment(db, teacher_id, sub_id, dept, sem, sec):
            sub_row = db.execute("SELECT code, name FROM subjects WHERE id=?", (sub_id,)).fetchone()
            selected = {
                "academic_year": academic_year,
                "department": dept,
                "year_of_study": yos or semester_to_year_of_study(sem),
                "semester": sem,
                "section": sec,
                "subject_id": sub_id,
                "subject_code": sub_row["code"] if sub_row else "",
                "subject_name": sub_row["name"] if sub_row else "",
                "class_type": class_type,
                "date": att_date,
                "period": period,
                "start_time": start_time,
                "end_time": end_time,
            }
            holiday = db.execute("SELECT title FROM holidays WHERE date = ?", (att_date,)).fetchone()
            existing_session = db.execute(
                """SELECT id FROM attendance_sessions
                   WHERE date=? AND department=? AND semester=? AND section=? AND subject_id=? AND period=?""",
                (att_date, dept, sem, sec, sub_id, period),
            ).fetchone()
            students = db.execute(
                "SELECT id, usn, name FROM students WHERE department=? AND semester=? AND section=? ORDER BY usn",
                (dept, sem, sec),
            ).fetchall()
        else:
            flash("Select one of your assigned classes and subjects.", "error")

    return render_template(
        "mark_attendance.html",
        active_page="mark",
        page_title="Mark Attendance",
        selected=selected,
        students=students,
        existing_session=existing_session,
        holiday=holiday,
        default_date=request.args.get("date", date.today().isoformat()),
    )


@app.route("/attendance/records")
@role_required("admin", "teacher")
def attendance_records():
    db = get_db()
    date_filter = request.args.get("date", "").strip()
    section_filter = request.args.get("section", "").strip().upper()
    mode = request.args.get("mode", "")

    clauses, params = [], []
    if session.get("role") == "teacher":
        clauses.append("ses.teacher_id = ?")
        params.append(session.get("teacher_id"))
    if date_filter:
        clauses.append("ses.date = ?")
        params.append(date_filter)
    if section_filter:
        clauses.append("ses.section = ?")
        params.append(section_filter)

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.execute(
        f"""SELECT ses.*, s.code, s.name AS subject_name, t.name AS teacher_name,
                   COUNT(ar.id) AS total_c,
                   COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                   COALESCE(SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
            FROM attendance_sessions ses
            JOIN subjects s ON s.id = ses.subject_id
            JOIN teachers t ON t.id = ses.teacher_id
            LEFT JOIN attendance_records ar ON ar.session_id = ses.id
            {where}
            GROUP BY ses.id
            ORDER BY ses.date DESC, ses.period DESC
            LIMIT 100""",
        params,
    ).fetchall()
    sessions = [dict(r) | {"pct": calc_percentage(r["present_c"], r["total_c"])} for r in rows]
    sections = db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall()
    active_page = "edit_attendance" if mode == "edit" and session.get("role") == "teacher" else "records"
    page_title = "Edit Attendance" if active_page == "edit_attendance" else "Attendance History" if session.get("role") == "teacher" else "Attendance Records"
    return render_template(
        "attendance_records.html",
        active_page=active_page,
        page_title=page_title,
        sessions=sessions,
        sections=sections,
        date_filter=date_filter,
        section_filter=section_filter,
    )


@app.route("/attendance/<int:session_id>/edit", methods=["GET", "POST"])
@role_required("admin", "teacher")
def edit_attendance(session_id):
    db = get_db()
    ses = db.execute(
        """SELECT ses.*, s.code, s.name AS subject_name, t.name AS teacher_name
           FROM attendance_sessions ses
           JOIN subjects s ON s.id = ses.subject_id
           JOIN teachers t ON t.id = ses.teacher_id
           WHERE ses.id = ?""",
        (session_id,),
    ).fetchone()
    if not ses:
        abort(404)
    if session.get("role") == "teacher" and ses["teacher_id"] != session.get("teacher_id"):
        abort(403)

    records = db.execute(
        """SELECT ar.student_id, ar.status, ar.remarks, st.usn, st.name
           FROM attendance_records ar
           JOIN students st ON st.id = ar.student_id
           WHERE ar.session_id = ?
           ORDER BY st.usn""",
        (session_id,),
    ).fetchall()

    if request.method == "POST":
        for r in records:
            status = request.form.get(f"status_{r['student_id']}", "Present")
            if status not in ("Present", "Absent"):
                status = "Present"
            remarks = request.form.get(f"remarks_{r['student_id']}", "").strip()[:200]
            db.execute(
                "UPDATE attendance_records SET status = ?, remarks = ? WHERE session_id = ? AND student_id = ?",
                (status, remarks, session_id, r["student_id"]),
            )
        db.execute("UPDATE attendance_sessions SET updated_at = datetime('now') WHERE id = ?", (session_id,))
        db.commit()
        flash("Attendance updated successfully.", "success")
        return redirect(url_for("attendance_records"))

    return render_template(
        "edit_attendance.html",
        active_page="records",
        page_title="Edit Attendance",
        ses=ses,
        records=records,
    )


@app.route("/attendance/<int:session_id>/delete", methods=["POST"])
@role_required("admin", "teacher")
def delete_attendance(session_id):
    db = get_db()
    ses = db.execute("SELECT teacher_id FROM attendance_sessions WHERE id = ?", (session_id,)).fetchone()
    if ses:
        if session.get("role") == "teacher" and ses["teacher_id"] != session.get("teacher_id"):
            abort(403)
        db.execute("DELETE FROM attendance_sessions WHERE id = ?", (session_id,))
        db.commit()
        flash("Attendance session deleted.", "success")
    return redirect(url_for("attendance_records"))


# ---------------- REPORTS & CSV EXPORT ----------------
def query_report_rows(db):
    clauses, params = [], []
    if session.get("role") == "teacher":
        clauses.append("ses.teacher_id = ?")
        params.append(session.get("teacher_id"))
    for key, col, upper in [
        ("date", "ses.date", False),
        ("department", "ses.department", True),
        ("section", "ses.section", True),
        ("class_type", "ses.class_type", False),
    ]:
        val = request.args.get(key, "").strip()
        if val:
            clauses.append(f"{col} = ?")
            params.append(val.upper() if upper else val)
    month = request.args.get("month", "").strip()
    if month:
        clauses.append("ses.date LIKE ?")
        params.append(f"{month}%")
    sem = request.args.get("semester", "").strip()
    if sem.isdigit():
        clauses.append("ses.semester = ?")
        params.append(int(sem))
    subject_id = request.args.get("subject_id", "").strip()
    if subject_id.isdigit():
        clauses.append("ses.subject_id = ?")
        params.append(int(subject_id))
    usn = request.args.get("usn", "").strip()
    if usn:
        clauses.append("st.usn LIKE ?")
        params.append(f"%{usn.upper()}%")

    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    return db.execute(
        f"""SELECT ses.date, ses.period, ses.class_type, ses.department, ses.semester, ses.section,
                   s.code AS subject_code, s.name AS subject_name,
                   st.usn, st.name AS student_name, t.name AS teacher_name,
                   ar.status, ar.remarks, ses.id AS session_id
            FROM attendance_records ar
            JOIN attendance_sessions ses ON ses.id = ar.session_id
            JOIN students st ON st.id = ar.student_id
            JOIN subjects s ON s.id = ses.subject_id
            JOIN teachers t ON t.id = ses.teacher_id
            {where}
            ORDER BY ses.date DESC, ses.period DESC, st.usn""",
        params,
    ).fetchall()


@app.route("/reports")
@role_required("admin", "teacher")
def reports():
    db = get_db()
    mode = request.args.get("mode", "all")
    rows = query_report_rows(db)
    total = len(rows)
    attended = sum(1 for r in rows if r["status"] == "Present")
    absent = total - attended
    subjects = (
        db.execute(
            """SELECT DISTINCT s.id, s.code, s.name
               FROM teacher_assignments ta JOIN subjects s ON s.id = ta.subject_id
               WHERE ta.teacher_id = ? ORDER BY s.code""",
            (session.get("teacher_id"),),
        ).fetchall()
        if session.get("role") == "teacher"
        else db.execute("SELECT id, code, name FROM subjects ORDER BY code").fetchall()
    )
    active_map = {
        "daily": "daily_reports",
        "monthly": "monthly_reports",
        "download": "download_reports",
    }
    title_map = {
        "daily": "Daily Reports",
        "monthly": "Monthly Reports",
        "download": "Download Reports",
    }
    return render_template(
        "reports.html",
        active_page=active_map.get(mode, "reports"),
        page_title=title_map.get(mode, "Attendance Reports"),
        mode=mode,
        rows=rows[:250],
        total_rows=total,
        sessions_count=len({r["session_id"] for r in rows}),
        attended=attended,
        absent=absent,
        pct=calc_percentage(attended, total),
        subjects=subjects,
        departments=db.execute("SELECT code, name FROM departments WHERE active = 1 ORDER BY code").fetchall(),
        semesters=db.execute("SELECT number, name FROM semesters WHERE active = 1 ORDER BY number").fetchall(),
        sections=db.execute("SELECT name FROM sections WHERE active = 1 ORDER BY name").fetchall(),
        class_types=db.execute("SELECT name FROM class_types WHERE active = 1 ORDER BY id").fetchall(),
        filters=request.args,
    )


@app.route("/reports/export")
@role_required("admin", "teacher")
def reports_export():
    db = get_db()
    rows = query_report_rows(db)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Date", "Period", "Class Type", "Department", "Semester", "Section", "Subject Code", "Subject Name", "USN", "Student Name", "Teacher", "Status", "Remarks"])
    for r in rows:
        writer.writerow([csv_safe(r[k]) for k in ("date", "period", "class_type", "department", "semester", "section", "subject_code", "subject_name", "usn", "student_name", "teacher_name", "status", "remarks")])
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename=attendance_report_{date.today().isoformat()}.csv"},
    )


# ---------------- STUDENT DASHBOARD ----------------
@app.route("/student/dashboard")
@role_required("student")
def student_dashboard():
    db = get_db()
    student_id = session.get("student_id")
    student = db.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
    if not student:
        flash("Student profile not found.", "error")
        return redirect(url_for("logout"))

    overall = db.execute(
        """SELECT COUNT(*) AS total_c,
                  COALESCE(SUM(CASE WHEN status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                  COALESCE(SUM(CASE WHEN status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
           FROM attendance_records
           WHERE student_id = ?""",
        (student_id,),
    ).fetchone()
    overall_pct = calc_percentage(overall["present_c"], overall["total_c"])

    sub_rows = db.execute(
        """SELECT s.code, s.name,
                  COUNT(ar.id) AS total_c,
                  COALESCE(SUM(CASE WHEN ar.status='Present' THEN 1 ELSE 0 END), 0) AS present_c,
                  COALESCE(SUM(CASE WHEN ar.status='Absent' THEN 1 ELSE 0 END), 0) AS absent_c
           FROM subjects s
           JOIN attendance_sessions ses ON ses.subject_id = s.id
           JOIN attendance_records ar ON ar.session_id = ses.id
           WHERE ar.student_id = ?
           GROUP BY s.id
           ORDER BY s.code""",
        (student_id,),
    ).fetchall()
    subjects = [
        {
            "code": r["code"],
            "name": r["name"],
            "conducted": r["total_c"],
            "attended": r["present_c"],
            "absent": r["absent_c"],
            "pct": calc_percentage(r["present_c"], r["total_c"]),
        }
        for r in sub_rows
    ]

    history = db.execute(
        """SELECT ses.date, ses.period, s.code, s.name AS subject_name, ar.status, ar.remarks
           FROM attendance_records ar
           JOIN attendance_sessions ses ON ses.id = ar.session_id
           JOIN subjects s ON s.id = ses.subject_id
           WHERE ar.student_id = ?
           ORDER BY ses.date DESC, ses.period DESC
           LIMIT 30""",
        (student_id,),
    ).fetchall()

    return render_template(
        "student_dashboard.html",
        active_page="dashboard",
        page_title="Student Dashboard",
        student=student,
        total_conducted=overall["total_c"],
        total_attended=overall["present_c"],
        total_absent=overall["absent_c"],
        overall_pct=overall_pct,
        subjects=subjects,
        history=history,
    )


@app.route("/health")
def health():
    return jsonify({"status": "ok"})


# Initialize SQLite tables and seed defaults automatically (safe & idempotent for Gunicorn).
init_db()


if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1", host="127.0.0.1", port=int(os.environ.get("PORT", 5000)))
