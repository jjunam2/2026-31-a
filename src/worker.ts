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
}

interface TeacherSessionPayload {
  role: 'teacher';
  exp: number;
}

interface StudentOwnerPayload {
  ownerToken: string;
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
const STUDENT_COOKIE = 'student_owner';
const ALLOWED_DOCS = new Set(['application', 'pledge', 'report']);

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

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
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

function getSigningSecret(env: Env): string | null {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const teacherPw = env.TEACHER_PASSWORD?.trim();
  if (teacherPw) return `derived_session_key:${teacherPw}`;
  return null;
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
  secret: string | null
): Promise<T | null> {
  if (!token || !secret) return null;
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
  const cookies = parseCookies(request);
  const secret = getSigningSecret(env);
  const payload = await verifyPayload<TeacherSessionPayload>(cookies[TEACHER_COOKIE], secret);
  return payload?.role === 'teacher';
}

async function getStudentOwnerToken(request: Request, env: Env): Promise<string | null> {
  const cookies = parseCookies(request);
  const secret = getSigningSecret(env) || 'public_owner_cookie_fallback';
  const payload = await verifyPayload<StudentOwnerPayload>(cookies[STUDENT_COOKIE], secret);
  return payload?.ownerToken || null;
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
          'D1 데이터베이스 테이블이 아직 생성되지 않았습니다. Cloudflare D1 Console에서 setup.sql을 먼저 실행해 주세요.',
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

    // Health check with real D1 connectivity verification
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

    // Public calendar rules (no private student data)
    if (pathname === '/api/calendar/overview' && request.method === 'GET') {
      return jsonResponse({
        maxDays: MAX_EXPERIENTIAL_DAYS,
        vacationStartDate: VACATION_START_DATE,
        blockedDates: BLOCKED_DATES,
      });
    }

    // Numeric-only allowance check for a chosen student number (no names or other students' responses)
    if (pathname === '/api/allowance' && request.method === 'GET') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const num = Number(url.searchParams.get('studentNumber'));
      if (!Number.isInteger(num) || num < 1 || num > 25) {
        return jsonResponse({ error: '올바른 학생 번호(1~25)를 선택해 주세요.' }, 400);
      }
      try {
        const student = await env.DB.prepare(
          'SELECT student_number, base_used_days FROM students WHERE student_number = ?'
        )
          .bind(num)
          .first<{ student_number: number; base_used_days: number }>();
        if (!student) {
          return jsonResponse({ error: '학생 기초 데이터를 찾을 수 없습니다.' }, 404);
        }

        const activeSum = await env.DB.prepare(
          "SELECT COALESCE(SUM(total_days), 0) AS sum_days FROM fieldtrip_responses WHERE student_number = ? AND status != 'rejected'"
        )
          .bind(num)
          .first<{ sum_days: number }>();

        const activeUsedDays = student.base_used_days + (activeSum?.sum_days || 0);
        const remainingDays = Math.max(0, MAX_EXPERIENTIAL_DAYS - activeUsedDays);

        return jsonResponse({
          studentNumber: num,
          baseUsedDays: student.base_used_days,
          submittedDays: activeSum?.sum_days || 0,
          activeUsedDays,
          remainingDays,
        });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Student submits one response (with alias instead of real PII)
    if (pathname === '/api/responses' && request.method === 'POST') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: '잘못된 JSON 요청입니다.' }, 400);
      }

      const aliasName = String(body.aliasName ?? '').trim();
      const rawStudentNum = body.studentNumber;
      const studentNumber =
        rawStudentNum === null || rawStudentNum === undefined || rawStudentNum === ''
          ? null
          : Number(rawStudentNum);
      const selectedDatesInput = Array.isArray(body.selectedDates) ? body.selectedDates : [];
      const bridgeWeekends = Boolean(body.bridgeWeekends);
      const destination = String(body.destination ?? '').trim();
      const planSummary = String(body.planSummary ?? '').trim();
      const docsCheckedInput = Array.isArray(body.docsChecked) ? body.docsChecked : [];

      if (aliasName.length < 2 || aliasName.length > 30) {
        return jsonResponse({ error: '가상 별칭은 2자 이상 30자 이하로 입력해 주세요.' }, 400);
      }
      if (
        studentNumber !== null &&
        (!Number.isInteger(studentNumber) || studentNumber < 1 || studentNumber > 25)
      ) {
        return jsonResponse({ error: '학생 번호는 1번부터 25번 사이여야 합니다.' }, 400);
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
        if (studentNumber !== null) {
          const stu = await env.DB.prepare(
            'SELECT base_used_days FROM students WHERE student_number = ?'
          )
            .bind(studentNumber)
            .first<{ base_used_days: number }>();
          if (!stu) {
            return jsonResponse({ error: '해당 학생 번호가 등록되어 있지 않습니다.' }, 404);
          }

          const existingSum = await env.DB.prepare(
            "SELECT COALESCE(SUM(total_days), 0) AS sum_days FROM fieldtrip_responses WHERE student_number = ? AND status != 'rejected'"
          )
            .bind(studentNumber)
            .first<{ sum_days: number }>();

          const remaining =
            MAX_EXPERIENTIAL_DAYS - stu.base_used_days - (existingSum?.sum_days || 0);
          if (cleanDates.length > remaining) {
            return jsonResponse(
              {
                error: `${studentNumber}번의 잔여 신청 가능 일수(${Math.max(
                  0,
                  remaining
                )}일)를 초과했습니다.`,
              },
              400
            );
          }
        }

        let ownerToken = await getStudentOwnerToken(request, env);
        let setCookieHeader: string | undefined;
        if (!ownerToken) {
          ownerToken = crypto.randomUUID();
          const secret = getSigningSecret(env) || 'public_owner_cookie_fallback';
          const signed = await signPayload(
            { ownerToken, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 },
            secret
          );
          setCookieHeader = buildCookieHeader(
            STUDENT_COOKIE,
            signed,
            request,
            60 * 60 * 24 * 30
          );
        }

        const startDate = periods[0].startDate;
        const endDate = periods[periods.length - 1].endDate;
        const totalDays = cleanDates.length;
        const sheetCount = periods.length;

        const result = await env.DB.prepare(
          'INSERT INTO fieldtrip_responses (owner_token, alias_name, student_number, start_date, end_date, total_days, sheet_count, selected_dates_json, periods_json, destination, plan_summary, docs_checked_json, status, teacher_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
          .bind(
            ownerToken,
            aliasName,
            studentNumber,
            startDate,
            endDate,
            totalDays,
            sheetCount,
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

        if (!saved) {
          return jsonResponse({ error: '저장된 응답을 조회하지 못했습니다.' }, 500);
        }

        return jsonResponse(
          { response: formatResponseRow(saved) },
          201,
          setCookieHeader ? { 'Set-Cookie': setCookieHeader } : undefined
        );
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Student reads ONLY their own responses (never other students' responses)
    if (pathname === '/api/responses/mine' && request.method === 'GET') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const ownerToken = await getStudentOwnerToken(request, env);
      if (!ownerToken) {
        return jsonResponse({ responses: [] });
      }
      try {
        const { results } = await env.DB.prepare(
          'SELECT * FROM fieldtrip_responses WHERE owner_token = ? ORDER BY created_at DESC'
        )
          .bind(ownerToken)
          .all<ResponseRow>();
        return jsonResponse({ responses: (results || []).map(formatResponseRow) });
      } catch (err) {
        return mapDbError(err);
      }
    }

    // Delete response (only owner when pending, or authenticated teacher)
    const deleteMatch = pathname.match(/^\/api\/responses\/(\d+)$/);
    if (deleteMatch && request.method === 'DELETE') {
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }
      const id = Number(deleteMatch[1]);
      const isTeacher = await getTeacherAuth(request, env);
      const ownerToken = await getStudentOwnerToken(request, env);

      try {
        const existing = await env.DB.prepare('SELECT * FROM fieldtrip_responses WHERE id = ?')
          .bind(id)
          .first<ResponseRow>();
        if (!existing) {
          return jsonResponse({ error: '응답을 찾을 수 없습니다.' }, 404);
        }

        if (!isTeacher) {
          if (!ownerToken || existing.owner_token !== ownerToken) {
            return jsonResponse({ error: '본인이 제출한 응답만 삭제할 수 있습니다.' }, 403);
          }
          if (existing.status === 'approved') {
            return jsonResponse({ error: '교사가 이미 확인(승인)한 응답은 삭제할 수 없습니다.' }, 400);
          }
        }

        await env.DB.prepare('DELETE FROM fieldtrip_responses WHERE id = ?').bind(id).run();
        return jsonResponse({ ok: true });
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

      const signingSecret = getSigningSecret(env)!;
      const token = await signPayload(
        { role: 'teacher', exp: Date.now() + 1000 * 60 * 60 * 12 },
        signingSecret
      );

      return jsonResponse(
        { ok: true, authenticated: true },
        200,
        { 'Set-Cookie': buildCookieHeader(TEACHER_COOKIE, token, request, 60 * 60 * 12) }
      );
    }

    // Teacher logout (clears protected cookie)
    if (pathname === '/api/teacher/logout' && request.method === 'POST') {
      return jsonResponse(
        { ok: true, authenticated: false },
        200,
        { 'Set-Cookie': buildCookieHeader(TEACHER_COOKIE, '', request, 0) }
      );
    }

    // Teacher fetches all student responses + class roster from D1
    if (pathname === '/api/teacher/responses' && request.method === 'GET') {
      const isTeacher = await getTeacherAuth(request, env);
      if (!isTeacher) {
        return jsonResponse({ error: '교사 로그인이 필요합니다.' }, 401);
      }
      if (!env.DB) {
        return jsonResponse({ error: '데이터베이스(DB)가 연결되지 않았습니다.' }, 503);
      }

      try {
        const [studentsRes, responsesRes] = await Promise.all([
          env.DB.prepare('SELECT * FROM students ORDER BY student_number ASC').all<StudentRow>(),
          env.DB.prepare(
            'SELECT * FROM fieldtrip_responses ORDER BY created_at DESC'
          ).all<ResponseRow>(),
        ]);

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

    return jsonResponse({ error: '요청하신 API 경로를 찾을 수 없습니다.' }, 404);
  },
};
