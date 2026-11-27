-- Cloudflare D1 (SQLite) Schema for 덕신고등학교 3학년 1반 체험학습 길잡이
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'teacher')),
  student_number INTEGER,
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  number INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  round1 INTEGER NOT NULL DEFAULT 0,
  round2 INTEGER NOT NULL DEFAULT 0,
  round3 INTEGER NOT NULL DEFAULT 0,
  round4 INTEGER NOT NULL DEFAULT 0,
  base_used_days INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  sheet_number INTEGER NOT NULL,
  total_sheets_in_batch INTEGER NOT NULL,
  student_number INTEGER NOT NULL,
  student_name TEXT NOT NULL,
  student_email TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days INTEGER NOT NULL,
  dates_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  teacher_note TEXT,
  encrypted_pii_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_number) REFERENCES students(number)
);

CREATE TABLE IF NOT EXISTS application_files (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('application', 'pledge', 'report')),
  original_name TEXT NOT NULL,
  r2_object_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  drive_file_id TEXT,
  drive_web_view_link TEXT,
  uploaded_at TEXT NOT NULL,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS custom_blocked_dates (
  date TEXT PRIMARY KEY,
  reason TEXT NOT NULL
);

-- Seed 25 students of Class 3-1
INSERT OR IGNORE INTO students (number, name, email, round1, round2, round3, round4, base_used_days) VALUES
  (1, '금별', 'hd3101@duckshin.net', 3, 3, 0, 0, 6),
  (2, '김서빈', 'hd3102@duckshin.net', 4, 2, 3, 0, 9),
  (3, '박정현', 'hd3103@duckshin.net', 1, 5, 0, 0, 6),
  (4, '박지원', 'hd3104@duckshin.net', 2, 0, 0, 0, 2),
  (5, '이영롱', 'hd3105@duckshin.net', 1, 0, 0, 0, 1),
  (6, '이지윤', 'hd3106@duckshin.net', 3, 0, 0, 0, 3),
  (7, '이효림', 'hd3107@duckshin.net', 3, 2, 0, 0, 5),
  (8, '정주은', 'hd3108@duckshin.net', 2, 0, 0, 0, 2),
  (9, '최지우', 'hd3109@duckshin.net', 1, 2, 0, 0, 3),
  (10, '김민규', 'hd3110@duckshin.net', 5, 0, 0, 0, 5),
  (11, '김승연', 'hd3111@duckshin.net', 5, 0, 0, 0, 5),
  (12, '김준환', 'hd3112@duckshin.net', 3, 3, 0, 0, 6),
  (13, '김지웅', 'hd3113@duckshin.net', 10, 3, 0, 0, 13),
  (14, '김태환', 'hd3114@duckshin.net', 3, 1, 0, 0, 4),
  (15, '서지후', 'hd3115@duckshin.net', 0, 0, 0, 0, 0),
  (16, '신재훈', 'hd3116@duckshin.net', 3, 2, 0, 0, 5),
  (17, '신제윤', 'hd3117@duckshin.net', 3, 3, 0, 0, 6),
  (18, '신희찬', 'hd3118@duckshin.net', 0, 0, 0, 0, 0),
  (19, '안주영', 'hd3119@duckshin.net', 3, 2, 0, 0, 5),
  (20, '이동현', 'hd3120@duckshin.net', 1, 1, 2, 0, 4),
  (21, '이성권', 'hd3121@duckshin.net', 4, 3, 0, 0, 7),
  (22, '이재이', 'hd3122@duckshin.net', 0, 0, 0, 0, 0),
  (23, '임준모', 'hd3123@duckshin.net', 1, 5, 0, 0, 6),
  (24, '장주원', 'hd3124@duckshin.net', 3, 0, 0, 0, 3),
  (25, '정규연', 'hd3125@duckshin.net', 5, 0, 0, 0, 5);
