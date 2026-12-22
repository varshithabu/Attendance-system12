# Student Attendance Management System (Python Flask + SQLite)

A simple, beginner-friendly web application built with **Python Flask**, **SQLite**, **Jinja2**, **HTML**, **CSS**, and **JavaScript** for managing student records, faculty subject assignments, daily classroom attendance, and downloadable reports.

## Features

- Role-based login with hashed passwords and CSRF protection (Admin, Teacher, Student)
- Admin dashboard with summary cards, daily attendance chart, and subject-wise progress bars
- Full CRUD management for Students, Teachers (with subject assignments), and Subjects
- Teacher dashboard scoped strictly to assigned subjects and class sections
- Mark Attendance workflow with Present/Absent radio buttons, Mark All Present, Mark All Absent, Reset, live counters, duplicate prevention, and editing
- Student dashboard with profile, overall percentage, subject-wise progress bars (green >= 75%, red < 75%), and attendance history
- Filterable Attendance Reports with CSV export and printable layout
- Persistent SQLite database (`instance/attendance.db`) automatically created and seeded on first run

## Demo Login Accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@example.com` | `Admin@123` |
| Teacher | `teacher@example.com` | `Teacher@123` |
| Student | `student@example.com` | `Student@123` |

## Windows VS Code Setup Instructions

1. **Install Python**: Download Python 3.10 or newer from https://www.python.org/downloads/ and check **"Add Python to PATH"** during installation.
2. **Open the folder in VS Code**: Open VS Code and choose **File > Open Folder...** then select the `student_attendance` folder.
3. **Open the integrated terminal**: Press `Ctrl + ~` (or go to **Terminal > New Terminal**).
4. **Create a virtual environment**:
   ```powershell
   python -m venv venv
   ```
5. **Activate the virtual environment**:
   ```powershell
   venv\Scripts\activate
   ```
   *(If PowerShell blocks activation, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once and retry.)*
6. **Install required packages**:
   ```powershell
   pip install -r requirements.txt
   ```
7. **Run the application**:
   ```powershell
   python app.py
   ```
8. **Open in browser**: Visit [http://127.0.0.1:5000](http://127.0.0.1:5000) in Chrome or Edge.

## Resetting Demo Data

Stop the server (`Ctrl + C`), delete `instance/attendance.db`, and run `python app.py` again. The database will be recreated with fresh sample records (20 students, 3 teachers, 5 subjects, and 8 days of attendance).

## Production Note

Before deploying publicly, set a strong random `SECRET_KEY` environment variable and disable Flask debug mode:

```powershell
$env:SECRET_KEY="replace-with-a-long-random-secret"
$env:FLASK_DEBUG="0"
python app.py
```
