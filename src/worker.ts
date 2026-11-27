import {
  BLOCKED_DATES,
  MAX_EXPERIENTIAL_DAYS,
  VACATION_START_DATE,
  getDateEligibility,
  groupSelectedDatesIntoApplications,
} from './shared/academicCalendar';

export interface Env {
  ASSETS: Fetcher;
  DB?: D1Database;
  TEACHER_PASSWORD?: string;
  SESSION_SECRET?: string;
  STUDENT_INIT_PASSCODE?: string;
}

interface TeacherSessionPayload {
  role: 'teacher';
  exp: number;
}

interface StudentSessionPayload {
  role: 'student';
  studentNumber: number;
  exp: number;
}

interface StudentRow {
  student_number: number;
  student_name: string;
  round1_days: number;
  round2_days: number;
  round3_days: number;
  round4_days: number;
  base_used_days: number;
}

interface StudentAuthRow {
  student_number: number;
  pin_hash: string;
  must_change_pin: number;
  updated_at: string;
}

interface ResponseRow {
  id: number;
  owner_token: string;
  alias_name: string;
  student_number: number | null;
  start_date: string;
  end_date: string;
  total_days: number;
  sheet_count: number;
  selected_dates_json: string;
  periods_json: string;
  destination: string;
  plan_summary: string;
  docs_checked_json: string;
  status: 'pending' | 'approved' | 'rejected';
  teacher_note: string;
  created_at: string;
  updated_at: string;
}

const TEACHER_COOKIE = 'teacher_session';
const STUDENT_COOKIE = 'student_session';
const ALLOWED_DOCS = new Set(['application', 'pledge', 'report']);
const WEAK_PINS = new Set(['000000', '111111', '222222', '333333', '444444', '555555', '666666', '777777', '888888', '999999', '123456', '654321', '112800']);

const DEFAULT_STUDENTS: readonly {
  number: number;
  name: string;
  round1: number;
  round2: number;
  round3: number;
  round4: number;
  baseUsedDays: number;
}[] = [
  { number: 1, name: '금별', round1: 3, round2: 3, round3: 0, round4: 0, baseUsedDays: 6 },
  { number: 2, name: '김서빈', round1: 4, round2: 2, round3: 3, round4: 0, baseUsedDays: 9 },
  { number: 3, name: '박정현', round1: 1, round2: 5, round3: 0, round4: 0, baseUsedDays: 6 },
  { number: 4, name: '박지원', round1: 2, round2: 0, round3: 0, round4: 0, baseUsedDays: 2 },
  { number: 5, name: '이영롱', round1: 1, round2: 0, round3: 0, round4: 0, baseUsedDays: 1 },
  { number: 6, name: '이지윤', round1: 3, round2: 0, round3: 0, round4: 0, baseUsedDays: 3 },
  { number: 7, name: '이효림', round1: 3, round2: 2, round3: 0, round4: 0, baseUsedDays: 5 },
  { number: 8, name: '정주은', round1: 2, round2: 0, round3: 0, round4: 0, baseUsedDays: 2 },
  { number: 9, name: '최지우', round1: 1, round2: 2, round3: 0, round4: 0, baseUsedDays: 3 },
  { number: 10, name: '김민규', round1: 5, round2: 0, round3: 0, round4: 0, baseUsedDays: 5 },
  { number: 11, name: '김승연', round1: 5, round2: 0, round3: 0, round4: 0, baseUsedDays: 5 },
  { number: 12, name: '김준환', round1: 3, round2: 3, round3: 0, round4: 0, baseUsedDays: 6 },
  { number: 13, name: '김지웅', round1: 10, round2: 3, round3: 0, round4: 0, baseUsedDays: 13 },
  { number: 14, name: '김태환', round1: 3, round2: 1, round3: 0, round4: 0, baseUsedDays: 4 },
  { number: 15, name: '서지후', round1: 0, round2: 0, round3: 0, round4: 0, baseUsedDays: 0 },
  { number: 16, name: '신재훈', round1: 3, round2: 2, round3: 0, round4: 0, baseUsedDays: 5 },
  { number: 17, name: '신제윤', round1: 3, round2: 3, round3: 0, round4: 0, baseUsedDays: 6 },
  { number: 18, name: '신희찬', round1: 0, round2: 0, round3: 0, round4: 0, baseUsedDays: 0 },
  { number: 19, name: '안주영', round1: 3, round2: 2, round3: 0, round4: 0, baseUsedDays: 5 },
  { number: 20, name: '이동현', round1: 1, round2: 1, round3: 2, round4: 0, baseUsedDays: 4 },
  { number: 21, name: '이성권', round1: 4, round2: 3, round3: 0, round4: 0, baseUsedDays: 7 },
  { number: 22, name: '이재이', round1: 0, round2: 0, round3: 0, round4: 0, baseUsedDays: 0 },
  { number: 23, name: '임준모', round1: 1, round2: 5, round3: 0, round4: 0, baseUsedDays: 6 },
  { number: 24, name: '장주원', round1: 3, round2: 0, round3: 0, round4: 0, baseUsedDays: 3 },
  { number: 25, name: '정규연', round1: 5, round2: 0, round3: 0, round4: 0, baseUsedDays: 5 },
];

async function ensureBaseStudents(db: D1Database): Promise<void> {
  const countRes = await db
    .prepare('SELECT COUNT(*) AS cnt FROM students WHERE student_number BETWEEN 1 AND 25')
    .first<{ cnt: number }>();
  if ((countRes?.cnt ?? 0) >= DEFAULT_STUDENTS.length) {
    return;
  }
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO students (student_number, student_name, round1_days, round2_days, round3_days, round4_days, base_used_days) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  await db.batch(
    DEFAULT_STUDENTS.map((s) =>
      stmt.bind(s.number, s.name, s.round1, s.round2, s.round3, s.round4, s.baseUsedDays)
    )
  );
}

function jsonResponse(
  data: unknown,
  status = 200,
  headers?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

function parseCookies(request: Request): Record<string, string> {
  const raw = request.headers.get('Cookie') || '';
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function buildCookieHeader(
  name: string,
  value: string,
  request: Request,
  maxAgeSeconds: number
): string {
  const isHttps = new URL(request.url).protocol === 'https:';
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function constantTimePasswordMatch(input: string, secret: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(input)),
    crypto.subtle.digest('SHA-256', enc.encode(secret)),
  ]);
  return constantTimeEqual(new Uint8Array(hashA), new Uint8Array(hashB));
}

async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `${toHex(salt)}:${toHex(new Uint8Array(bits))}`;
}

async function verifyPin(pin: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, hashHex] = parts;
  if (!saltHex || !hashHex || saltHex.length !== 32 || hashHex.length !== 64) return false;
  const salt = fromHex(saltHex);
  const expected = fromHex(hashHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return constantTimeEqual(new Uint8Array(bits), expected);
}

function getSigningSecret(env: Env): string {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const teacherPw = env.TEACHER_PASSWORD?.trim();
  if (teacherPw) return `derived_session_key:${teacherPw}`;
  return 'classroom_session_signing_default';
}

function getInitialStudentPasscode(env: Env): string {
  return env.STUDENT_INIT_PASSCODE?.trim() || '1128';
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function signPayload(payload: unknown, secret: string): Promise<string> {
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return `${body}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifyPayload<T extends { exp: number }>(
  token: string | undefined,
  secret: string
): Promise<T | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sigStr] = parts;
  try {
    const key = await importHmacKey(secret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
    );
    const providedSig = fromBase64Url(sigStr);
    if (!constantTimeEqual(expectedSig, providedSig)) return null;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as T;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

async function getTeacherAuth(request: Request, env: Env): Promise<boolean> {
  if (!env.TEACHER_PASSWORD?.trim()) return false;
  const cookies = parseCookies(request);
  const payload = await verifyPayload<TeacherSessionPayload>(
    cookies[TEACHER_COOKIE],
    getSigningSecret(env)
  );
  return payload?.role === 'teacher';
}

async function getStudentSession(
  request: Request,
  env: Env
): Promise<StudentSessionPayload | null> {
  const cookies = parseCookies(request);
  const payload = await verifyPayload<StudentSessionPayload>(
    cookies[STUDENT_COOKIE],
    getSigningSecret(env)
  );
  if (payload?.role !== 'student' || !Number.isInteger(payload.studentNumber)) {
    return null;
  }
  return payload;
}

async function buildStudentSessionInfo(db: D1Database, studentNumber: number) {
  await ensureBaseStudents(db);
  const student = await db
    .prepare('SELECT * FROM students WHERE student_number = ?')
    .bind(studentNumber)
    .first<StudentRow>();
  const fallback = DEFAULT_STUDENTS.find((s) => s.number === studentNumber);
  if (!student && !fallback) return null;

  const resolved = student ?? {
    student_number: fallback!.number,
    student_name: fallback!.name,
    round1_days: fallback!.round1,
    round2_days: fallback!.round2,
    round3_days: fallback!.round3,
    round4_days: fallback!.round4,
    base_used_days: fallback!.baseUsedDays,
  };

  const authRow = await db
    .prepare('SELECT * FROM student_auth WHERE student_number = ?')
    .bind(studentNumber)
    .first<StudentAuthRow>();

  const sumRes = await db
    .prepare(
      "SELECT COALESCE(SUM(total_days), 0) AS sum_days FROM fieldtrip_responses WHERE student_number = ? AND status != 'rejected'"
    )
    .bind(studentNumber)
    .first<{ sum_days: number }>();

  const submittedDays = sumRes?.sum_days || 0;
  const activeUsedDays = resolved.base_used_days + submittedDays;
  const remainingDays = Math.max(0, MAX_EXPERIENTIAL_DAYS - activeUsedDays);
  const mustChangePin = authRow ? authRow.must_change_pin === 1 : true;

  return {
    number: resolved.student_number,
    name: resolved.student_name,
    round1: resolved.round1_days,
    round2: resolved.round2_days,
    round3: resolved.round3_days,
    round4: resolved.round4_days,
    baseUsedDays: resolved.base_used_days,
    submittedDays,
    activeUsedDays,
    remainingDays,
    mustChangePin,
  };
}

function formatResponseRow(row: ResponseRow) {
  return {
    id: row.id,
    aliasName: row.alias_name,
    studentNumber: row.student_number,
    startDate: row.start_date,
    endDate: row.end_date,
    totalDays: row.total_days,
    sheetCount: row.sheet_count,
    selectedDates: JSON.parse(row.selected_dates_json || '[]') as string[],
    periods: JSON.parse(row.periods_json || '[]'),
    destination: row.destination,
    planSummary: row.plan_summary,
    docsChecked: JSON.parse(row.docs_checked_json || '[]') as string[],
    status: row.status,
    teacherNote: row.teacher_note || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDbError(err: unknown): Response {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('no such table')) {
    return jsonResponse(
      {
        error:
          'D1 데이터베이스 테이블이 준비되지 않았습니다. Cloudflare D1 Console에서 최신 setup.sql을 먼저 실행해 주세요.',
      },
      503
    );
  }
  return jsonResponse({ error: `데이터베이스 처리 중 오류가 발생했습니다: ${msg}` }, 500);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === '/api/health' && request.method === 'GET') {
      if (!env.DB) {
        return jsonResponse(
          { ok: false, error: 'D1 데이터베이스(DB)가 바인딩되지 않았습니다.' },
          503
        );
      }
      try {
        await env.DB.prepare('SELECT 1 AS ok').first();
        return jsonResponse({ ok: true, database: 'connected' });
      } catch (err) {
        return mapDbError(err);
      }
    }

    if (pathname === '/api/calendar/overview' && request.method === 'GET') {
      return jsonResponse({
        maxDays: MAX_EXPERIENTIAL_DAYS,
        vacationStartDate: VACATION_START_DATE,
        blockedDates: BLOCKED_DATES,
      });
    }

    // Check current student session
    if (pathname === '/api/student/session' && request.method === 'GET') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const sess = await getStudentSession(request, env);
      if (!sess) {
        return jsonResponse({ authenticated: false, student: null });
      }
      try {
        const studentInfo = await buildStudentSessionInfo(env.DB, sess.studentNumber);
        if (!studentInfo) {
          return jsonResponse({ authenticated: false, student: null });
        }
        return jsonResponse({ authenticated: true, student: studentInfo });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Student login by selecting student number (1~25) + password
    if (pathname === '/api/student/login' && request.method === 'POST') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      let body: { studentNumber?: unknown; password?: unknown };
      try {
        body = (await request.json()) as { studentNumber?: unknown; password?: unknown };
      } catch {
        return jsonResponse({ error: '잘못된 요청입니다.' }, 400);
      }

      const studentNumber = Number(body.studentNumber);
      const password = String(body.password ?? '').trim();

      if (!Number.isInteger(studentNumber) || studentNumber < 1 || studentNumber > 25) {
        return jsonResponse({ error: '학급 번호(1번~25번)를 선택해 주세요.' }, 400);
      }
      if (!password) {
        return jsonResponse({ error: '비밀번호를 입력해 주세요.' }, 400);
      }

      try {
        await ensureBaseStudents(env.DB);
        const student = await env.DB.prepare(
          'SELECT student_number FROM students WHERE student_number = ?'
        )
          .bind(studentNumber)
          .first<{ student_number: number }>();

        if (!student) {
          return jsonResponse(
            { error: '1번부터 25번 사이의 학급 번호를 선택해 주세요.' },
            404
          );
        }

        const authRow = await env.DB.prepare(
          'SELECT * FROM student_auth WHERE student_number = ?'
        )
          .bind(studentNumber)
          .first<StudentAuthRow>();

        let valid = false;
        if (authRow && authRow.pin_hash) {
          valid = await verifyPin(password, authRow.pin_hash);
        } else {
          valid = await constantTimePasswordMatch(password, getInitialStudentPasscode(env));
        }

        if (!valid) {
          return jsonResponse(
            { error: '선택한 번호의 비밀번호가 일치하지 않습니다.' },
            401
          );
        }

        const studentInfo = await buildStudentSessionInfo(env.DB, studentNumber);
        const token = await signPayload(
          {
            role: 'student',
            studentNumber,
            exp: Date.now() + 1000 * 60 * 60 * 12,
          },
          getSigningSecret(env)
        );

        return jsonResponse(
          {
            ok: true,
            authenticated: true,
            student: studentInfo,
          },
          200,
          { 'Set-Cookie': buildCookieHeader(STUDENT_COOKIE, token, request, 60 * 60 * 12) }
        );
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Student sets or changes their 6-digit PIN
    if (pathname === '/api/student/change-pin' && request.method === 'POST') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const sess = await getStudentSession(request, env);
      if (!sess) {
        return jsonResponse({ error: '학생 번호로 먼저 로그인해 주세요.' }, 401);
      }

      let body: { newPin?: unknown; currentPin?: unknown };
      try {
        body = (await request.json()) as { newPin?: unknown; currentPin?: unknown };
      } catch {
        return jsonResponse({ error: '잘못된 요청입니다.' }, 400);
      }

      const newPin = String(body.newPin ?? '').trim();
      const currentPin = String(body.currentPin ?? '').trim();

      if (!/^\d{6}$/.test(newPin)) {
        return jsonResponse(
          { error: '새 비밀번호는 반드시 숫자 6자리로 입력해 주세요.' },
          400
        );
      }
      if (WEAK_PINS.has(newPin)) {
        return jsonResponse(
          { error: '보안을 위해 123456, 000000 등 단순한 6자리 숫자는 사용할 수 없습니다.' },
          400
        );
      }

      try {
        const authRow = await env.DB.prepare(
          'SELECT * FROM student_auth WHERE student_number = ?'
        )
          .bind(sess.studentNumber)
          .first<StudentAuthRow>();

        const mustChange = authRow ? authRow.must_change_pin === 1 : true;
        if (!mustChange && authRow?.pin_hash) {
          if (!currentPin) {
            return jsonResponse({ error: '현재 비밀번호를 입력해 주세요.' }, 400);
          }
          const ok = await verifyPin(currentPin, authRow.pin_hash);
          if (!ok) {
            return jsonResponse({ error: '현재 비밀번호가 일치하지 않습니다.' }, 401);
          }
        }

        const hashed = await hashPin(newPin);
        await env.DB.prepare(
          "INSERT INTO student_auth (student_number, pin_hash, must_change_pin, updated_at) VALUES (?, ?, 0, datetime('now')) ON CONFLICT(student_number) DO UPDATE SET pin_hash = excluded.pin_hash, must_change_pin = 0, updated_at = datetime('now')"
        )
          .bind(sess.studentNumber, hashed)
          .run();

        const studentInfo = await buildStudentSessionInfo(env.DB, sess.studentNumber);
        return jsonResponse({ ok: true, student: studentInfo });
      } catch (err) {
        return mapDbError(err);
      }
    }

    if (pathname === '/api/student/logout' && request.method === 'POST') {
      return jsonResponse(
        { ok: true, authenticated: false },
        200,
        { 'Set-Cookie': buildCookieHeader(STUDENT_COOKIE, '', request, 0) }
      );
    }

    // Authenticated student submits one experiential learning response
    if (pathname === '/api/responses' && request.method === 'POST') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const sess = await getStudentSession(request, env);
      if (!sess) {
        return jsonResponse(
          { error: '학생 번호를 선택하고 로그인한 뒤 신청서를 제출해 주세요.' },
          401
        );
      }

      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: '잘못된 JSON 요청입니다.' }, 400);
      }

      const aliasName = String(body.aliasName ?? '').trim();
      const selectedDatesInput = Array.isArray(body.selectedDates) ? body.selectedDates : [];
      const bridgeWeekends = Boolean(body.bridgeWeekends);
      const destination = String(body.destination ?? '').trim();
      const planSummary = String(body.planSummary ?? '').trim();
      const docsCheckedInput = Array.isArray(body.docsChecked) ? body.docsChecked : [];

      if (aliasName.length < 2 || aliasName.length > 30) {
        return jsonResponse({ error: '가상 별칭은 2자 이상 30자 이하로 입력해 주세요.' }, 400);
      }
      if (destination.length < 2 || destination.length > 80) {
        return jsonResponse({ error: '체험학습 장소는 2자 이상 80자 이하로 입력해 주세요.' }, 400);
      }
      if (planSummary.length < 2 || planSummary.length > 500) {
        return jsonResponse({ error: '활동 계획은 2자 이상 500자 이하로 입력해 주세요.' }, 400);
      }

      const cleanDates = Array.from(
        new Set(selectedDatesInput.map((d) => String(d).trim()))
      ).sort();

      if (cleanDates.length === 0 || cleanDates.length > MAX_EXPERIENTIAL_DAYS) {
        return jsonResponse(
          { error: `체험학습 희망일은 1일 이상 ${MAX_EXPERIENTIAL_DAYS}일 이하로 선택해 주세요.` },
          400
        );
      }

      for (const dateStr of cleanDates) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          return jsonResponse({ error: `유효하지 않은 날짜 형식입니다: ${dateStr}` }, 400);
        }
        const elig = getDateEligibility(dateStr);
        if (!elig.selectable) {
          return jsonResponse(
            {
              error: `${dateStr} 날짜는 선택할 수 없습니다 (${elig.reason || '학사일정 제한'}).`,
            },
            400
          );
        }
      }

      const periods = groupSelectedDatesIntoApplications(cleanDates, bridgeWeekends);
      if (periods.length === 0) {
        return jsonResponse({ error: '유효한 신청 기간이 계산되지 않았습니다.' }, 400);
      }

      const docsChecked = Array.from(
        new Set(docsCheckedInput.map((d) => String(d)).filter((d) => ALLOWED_DOCS.has(d)))
      );

      try {
        const studentInfo = await buildStudentSessionInfo(env.DB, sess.studentNumber);
        if (!studentInfo) {
          return jsonResponse({ error: '학생 정보를 찾을 수 없습니다.' }, 404);
        }
        if (studentInfo.mustChangePin) {
          return jsonResponse(
            { error: '본인의 6자리 비밀번호를 먼저 설정한 뒤 제출할 수 있습니다.' },
            403
          );
        }
        if (cleanDates.length > studentInfo.remainingDays) {
          return jsonResponse(
            {
              error: `잔여 신청 가능 일수(${studentInfo.remainingDays}일)를 초과했습니다.`,
            },
            400
          );
        }

        const ownerToken = `stu_${sess.studentNumber}`;
        const startDate = periods[0].startDate;
        const endDate = periods[periods.length - 1].endDate;

        const result = await env.DB.prepare(
          'INSERT INTO fieldtrip_responses (owner_token, alias_name, student_number, start_date, end_date, total_days, sheet_count, selected_dates_json, periods_json, destination, plan_summary, docs_checked_json, status, teacher_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(
            ownerToken,
            aliasName,
            sess.studentNumber,
            startDate,
            endDate,
            cleanDates.length,
            periods.length,
            JSON.stringify(cleanDates),
            JSON.stringify(periods),
            destination,
            planSummary,
            JSON.stringify(docsChecked),
            'pending',
            ''
          )
          .run();

        const insertedId = result.meta?.last_row_id;
        if (!result.success || !insertedId) {
          return jsonResponse({ error: '응답을 데이터베이스에 저장하지 못했습니다.' }, 500);
        }

        const saved = await env.DB.prepare('SELECT * FROM fieldtrip_responses WHERE id = ?')
          .bind(insertedId)
          .first<ResponseRow>();

        const updatedStudent = await buildStudentSessionInfo(env.DB, sess.studentNumber);
        return jsonResponse(
          {
            response: saved ? formatResponseRow(saved) : null,
            student: updatedStudent,
          },
          201
        );
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Student reads ONLY their own submitted responses
    if (pathname === '/api/responses/mine' && request.method === 'GET') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const sess = await getStudentSession(request, env);
      if (!sess) {
        return jsonResponse({ responses: [] });
      }
      try {
        const { results } = await env.DB.prepare(
          'SELECT * FROM fieldtrip_responses WHERE student_number = ? ORDER BY created_at DESC'
        )
          .bind(sess.studentNumber)
          .all<ResponseRow>();
        return jsonResponse({ responses: (results || []).map(formatResponseRow) });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Delete response (owning student when pending, or authenticated teacher)
    const deleteMatch = pathname.match(/^\/api\/responses\/(\d+)$/);
    if (deleteMatch && request.method === 'DELETE') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const id = Number(deleteMatch[1]);
      const isTeacher = await getTeacherAuth(request, env);
      const studentSess = await getStudentSession(request, env);

      try {
        const existing = await env.DB.prepare('SELECT * FROM fieldtrip_responses WHERE id = ?')
          .bind(id)
          .first<ResponseRow>();
        if (!existing) {
          return jsonResponse({ error: '응답을 찾을 수 없습니다.' }, 404);
        }

        if (!isTeacher) {
          if (!studentSess || existing.student_number !== studentSess.studentNumber) {
            return jsonResponse({ error: '본인이 제출한 응답만 삭제할 수 있습니다.' }, 403);
          }
          if (existing.status === 'approved') {
            return jsonResponse({ error: '교사가 이미 확인(승인)한 응답은 삭제할 수 없습니다.' }, 400);
          }
        }

        await env.DB.prepare('DELETE FROM fieldtrip_responses WHERE id = ?').bind(id).run();
        const updatedStudent = studentSess
          ? await buildStudentSessionInfo(env.DB, studentSess.studentNumber)
          : null;
        return jsonResponse({ ok: true, student: updatedStudent });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Teacher session check
    if (pathname === '/api/teacher/session' && request.method === 'GET') {
      const authenticated = await getTeacherAuth(request, env);
      return jsonResponse({ authenticated });
    }

    // Teacher login using TEACHER_PASSWORD Secret and HttpOnly cookie
    if (pathname === '/api/teacher/login' && request.method === 'POST') {
      const secretPass = env.TEACHER_PASSWORD?.trim();
      if (!secretPass) {
        return jsonResponse(
          {
            error:
              '서버에 TEACHER_PASSWORD Secret이 설정되지 않았습니다. Cloudflare Secret을 먼저 등록해 주세요.',
          },
          503
        );
      }

      let body: { password?: string };
      try {
        body = (await request.json()) as { password?: string };
      } catch {
        return jsonResponse({ error: '잘못된 요청입니다.' }, 400);
      }

      const password = String(body.password ?? '').trim();
      if (!password) {
        return jsonResponse({ error: '교사 비밀번호를 입력해 주세요.' }, 400);
      }

      const matched = await constantTimePasswordMatch(password, secretPass);
      if (!matched) {
        return jsonResponse({ error: '교사 비밀번호가 일치하지 않습니다.' }, 401);
      }

      const token = await signPayload(
        { role: 'teacher', exp: Date.now() + 1000 * 60 * 60 * 12 },
        getSigningSecret(env)
      );

      return jsonResponse(
        { ok: true, authenticated: true },
        200,
        { 'Set-Cookie': buildCookieHeader(TEACHER_COOKIE, token, request, 60 * 60 * 12) }
      );
    }

    if (pathname === '/api/teacher/logout' && request.method === 'POST') {
      return jsonResponse(
        { ok: true, authenticated: false },
        200,
        { 'Set-Cookie': buildCookieHeader(TEACHER_COOKIE, '', request, 0) }
      );
    }

    // Teacher fetches all student responses + class roster + PIN status from D1
    if (pathname === '/api/teacher/responses' && request.method === 'GET') {
      const isTeacher = await getTeacherAuth(request, env);
      if (!isTeacher) {
        return jsonResponse({ error: '교사 로그인이 필요합니다.' }, 401);
      }
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }

      try {
        await ensureBaseStudents(env.DB);
        const [studentsRes, authRes, responsesRes] = await Promise.all([
          env.DB.prepare('SELECT * FROM students ORDER BY student_number ASC').all<StudentRow>(),
          env.DB.prepare('SELECT * FROM student_auth').all<StudentAuthRow>(),
          env.DB.prepare(
            'SELECT * FROM fieldtrip_responses ORDER BY created_at DESC'
          ).all<ResponseRow>(),
        ]);

        const authMap = new Map<number, StudentAuthRow>();
        for (const row of authRes.results || []) {
          authMap.set(row.student_number, row);
        }

        const rawResponses = responsesRes.results || [];
        const formattedResponses = rawResponses.map(formatResponseRow);

        const students = (studentsRes.results || []).map((s) => {
          const matching = formattedResponses.filter(
            (r) => r.studentNumber === s.student_number
          );
          const pendingDays = matching
            .filter((r) => r.status === 'pending')
            .reduce((sum, r) => sum + r.totalDays, 0);
          const approvedDays = matching
            .filter((r) => r.status === 'approved')
            .reduce((sum, r) => sum + r.totalDays, 0);
          const activeUsedDays = s.base_used_days + pendingDays + approvedDays;
          const authInfo = authMap.get(s.student_number);

          return {
            number: s.student_number,
            name: s.student_name,
            round1: s.round1_days,
            round2: s.round2_days,
            round3: s.round3_days,
            round4: s.round4_days,
            baseUsedDays: s.base_used_days,
            pendingDays,
            approvedDays,
            activeUsedDays,
            remainingDays: Math.max(0, MAX_EXPERIENTIAL_DAYS - activeUsedDays),
            hasCustomPin: Boolean(authInfo && authInfo.pin_hash),
            mustChangePin: authInfo ? authInfo.must_change_pin === 1 : true,
            pinUpdatedAt: authInfo?.updated_at || null,
          };
        });

        const byDateMap: Record<
          string,
          {
            date: string;
            entries: {
              responseId: number;
              aliasName: string;
              studentNumber: number | null;
              status: 'pending' | 'approved' | 'rejected';
              startDate: string;
              endDate: string;
              totalDays: number;
            }[];
          }
        > = {};

        for (const r of formattedResponses) {
          if (r.status === 'rejected') continue;
          for (const d of r.selectedDates) {
            if (!byDateMap[d]) {
              byDateMap[d] = { date: d, entries: [] };
            }
            byDateMap[d].entries.push({
              responseId: r.id,
              aliasName: r.aliasName,
              studentNumber: r.studentNumber,
              status: r.status,
              startDate: r.startDate,
              endDate: r.endDate,
              totalDays: r.totalDays,
            });
          }
        }

        const byDate = Object.values(byDateMap).sort((a, b) => a.date.localeCompare(b.date));

        return jsonResponse({
          students,
          responses: formattedResponses,
          byDate,
        });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Teacher updates status / note on a response
    const patchMatch = pathname.match(/^\/api\/teacher\/responses\/(\d+)$/);
    if (patchMatch && request.method === 'PATCH') {
      const isTeacher = await getTeacherAuth(request, env);
      if (!isTeacher) {
        return jsonResponse({ error: '교사 권한이 필요합니다.' }, 401);
      }
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }

      const id = Number(patchMatch[1]);
      let body: { status?: string; teacherNote?: string };
      try {
        body = (await request.json()) as { status?: string; teacherNote?: string };
      } catch {
        return jsonResponse({ error: '잘못된 요청입니다.' }, 400);
      }

      const status = String(body.status ?? '');
      const teacherNote = String(body.teacherNote ?? '').trim();
      if (!['pending', 'approved', 'rejected'].includes(status)) {
        return jsonResponse({ error: '올바른 상태 값이 아닙니다.' }, 400);
      }
      if (teacherNote.length > 200) {
        return jsonResponse({ error: '교사 메모는 200자 이하로 입력해 주세요.' }, 400);
      }

      try {
        const res = await env.DB.prepare(
          "UPDATE fieldtrip_responses SET status = ?, teacher_note = ?, updated_at = datetime('now') WHERE id = ?"
        )
          .bind(status, teacherNote, id)
          .run();

        if (!res.success || (res.meta?.changes ?? 0) === 0) {
          return jsonResponse({ error: '해당 응답을 찾지 못했거나 수정에 실패했습니다.' }, 404);
        }

        const updated = await env.DB.prepare('SELECT * FROM fieldtrip_responses WHERE id = ?')
          .bind(id)
          .first<ResponseRow>();

        return jsonResponse({ response: updated ? formatResponseRow(updated) : null });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Teacher resets a student's password (either back to initial passcode or to a custom 4~6 digit temp PIN)
    const pinResetMatch = pathname.match(/^\/api\/teacher\/students\/(\d+)\/reset-pin$/);
    if (pinResetMatch && request.method === 'POST') {
      const isTeacher = await getTeacherAuth(request, env);
      if (!isTeacher) {
        return jsonResponse({ error: '교사 권한이 필요합니다.' }, 401);
      }
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }

      const studentNumber = Number(pinResetMatch[1]);
      if (!Number.isInteger(studentNumber) || studentNumber < 1 || studentNumber > 25) {
        return jsonResponse({ error: '올바른 학생 번호가 아닙니다.' }, 400);
      }

      let tempPin = '';
      try {
        const body = (await request.json()) as { tempPin?: unknown };
        tempPin = String(body?.tempPin ?? '').trim();
      } catch {
        tempPin = '';
      }

      if (tempPin && !/^\d{4,6}$/.test(tempPin)) {
        return jsonResponse(
          { error: '임시 비밀번호는 숫자 4~6자리로 입력하거나 비워 두세요(초기값 복원).' },
          400
        );
      }

      try {
        const hashed = tempPin ? await hashPin(tempPin) : '';
        await env.DB.prepare(
          "INSERT INTO student_auth (student_number, pin_hash, must_change_pin, updated_at) VALUES (?, ?, 1, datetime('now')) ON CONFLICT(student_number) DO UPDATE SET pin_hash = excluded.pin_hash, must_change_pin = 1, updated_at = datetime('now')"
        )
          .bind(studentNumber, hashed)
          .run();

        return jsonResponse({
          ok: true,
          studentNumber,
          mode: tempPin ? 'custom_temp' : 'initial_default',
        });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Teacher resets ALL students' PINs back to initial passcode
    if (pathname === '/api/teacher/students/reset-all-pins' && request.method === 'POST') {
      const isTeacher = await getTeacherAuth(request, env);
      if (!isTeacher) {
        return jsonResponse({ error: '교사 권한이 필요합니다.' }, 401);
      }
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      try {
        await env.DB.prepare(
          "UPDATE student_auth SET pin_hash = '', must_change_pin = 1, updated_at = datetime('now')"
        ).run();
        return jsonResponse({ ok: true });
      } catch (err) {
        return mapDbError(err);
      }
    }

    return jsonResponse({ error: '요청하신 API 경로를 찾을 수 없습니다.' }, 404);
  },
};
