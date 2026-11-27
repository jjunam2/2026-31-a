import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  BLOCKED_DATES,
  MAX_EXPERIENTIAL_DAYS,
  VACATION_START_DATE,
  getDateEligibility,
} from './src/shared/academicCalendar.ts';
import {
  SessionPayload,
  hashPassword,
  maskName,
  maskPhone,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './src/server/security.ts';
import {
  ApplicationStatus,
  DocType,
  PIIFields,
  StoredApplication,
  UPLOADS_DIR,
  decryptPii,
  encryptPii,
  loadDb,
  saveDb,
} from './src/server/store.ts';

const PORT = 3000;

interface AuthenticatedRequest extends Request {
  auth?: SessionPayload;
}

function getFirebaseApiKey(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      return cfg.apiKey || '';
    }
  } catch {
    // ignore
  }
  return '';
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: '로그인이 필요합니다.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: '세션이 만료되었습니다. 다시 로그인해 주세요.' });
    return;
  }
  req.auth = payload;
  next();
}

function requireTeacher(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'teacher') {
    res.status(403).json({ error: '교사 권한이 필요합니다.' });
    return;
  }
  next();
}

function serializeApplication(appItem: StoredApplication, includeDecrypted: boolean) {
  let piiDecrypted: PIIFields | undefined;
  let piiMasked: PIIFields;
  try {
    const plain = decryptPii(appItem.encryptedPii);
    piiMasked = {
      studentPhone: maskPhone(plain.studentPhone),
      parentName: maskName(plain.parentName),
      parentPhone: maskPhone(plain.parentPhone),
      emergencyRelation: plain.emergencyRelation,
      destination: plain.destination,
      purpose: plain.purpose,
    };
    if (includeDecrypted) {
      piiDecrypted = plain;
    }
  } catch {
    piiMasked = {
      studentPhone: '***-****-****',
      parentName: '***',
      parentPhone: '***-****-****',
      emergencyRelation: '***',
      destination: '(암호화됨)',
      purpose: '(암호화됨)',
    };
  }

  return {
    id: appItem.id,
    batchId: appItem.batchId,
    sheetNumber: appItem.sheetNumber,
    totalSheetsInBatch: appItem.totalSheetsInBatch,
    studentNumber: appItem.studentNumber,
    studentName: appItem.studentName,
    studentEmail: appItem.studentEmail,
    startDate: appItem.startDate,
    endDate: appItem.endDate,
    days: appItem.days,
    dates: appItem.dates,
    status: appItem.status,
    teacherNote: appItem.teacherNote || '',
    encryptionAlgorithm: 'AES-256-GCM',
    piiMasked,
    piiDecrypted,
    files: appItem.files.map((f) => ({
      id: f.id,
      docType: f.docType,
      originalName: f.originalName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      uploadedAt: f.uploadedAt,
      driveFileId: f.driveFileId,
      driveWebViewLink: f.driveWebViewLink,
    })),
    createdAt: appItem.createdAt,
    updatedAt: appItem.updatedAt,
  };
}

function getStudentComputedStats(studentNumber: number) {
  const db = loadDb();
  const student = db.students.find((s) => s.number === studentNumber);
  if (!student) return null;
  const studentApps = db.applications.filter((a) => a.studentNumber === studentNumber);
  const pendingDays = studentApps
    .filter((a) => a.status === 'pending')
    .reduce((sum, a) => sum + a.days, 0);
  const approvedDays = studentApps
    .filter((a) => a.status === 'approved')
    .reduce((sum, a) => sum + a.days, 0);
  const activeUsedDays = student.baseUsedDays + pendingDays + approvedDays;
  const remainingDays = Math.max(0, MAX_EXPERIENTIAL_DAYS - activeUsedDays);

  const usedDateSet = new Set<string>();
  for (const app of studentApps) {
    if (app.status !== 'rejected') {
      app.dates.forEach((d) => usedDateSet.add(d));
    }
  }

  return {
    ...student,
    pendingDays,
    approvedDays,
    activeUsedDays,
    remainingDays,
    appliedDates: Array.from(usedDateSet).sort(),
  };
}

const ALLOWED_EXTENSIONS = new Set([
  '.hwp',
  '.hwpx',
  '.pdf',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // Initialize DB on boot
  loadDb();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/calendar/overview', (_req, res) => {
    const db = loadDb();
    res.json({
      maxDays: MAX_EXPERIENTIAL_DAYS,
      vacationStartDate: VACATION_START_DATE,
      blockedDates: [
        ...BLOCKED_DATES,
        ...db.customBlockedDates.map((b) => ({
          date: b.date,
          reason: b.reason,
          category: 'school_event' as const,
          isCustom: true,
        })),
      ],
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '').trim();

    if (!email || !password) {
      res.status(400).json({ error: '이메일과 비밀번호를 입력해 주세요.' });
      return;
    }

    const db = loadDb();
    const user = db.users[email];
    if (!user) {
      res.status(401).json({ error: '등록되지 않은 계정입니다.' });
      return;
    }

    let valid = false;
    if (user.role === 'teacher' && process.env.TEACHER_PASSCODE?.trim()) {
      const envPass = process.env.TEACHER_PASSCODE.trim();
      const a = Buffer.from(password);
      const b = Buffer.from(envPass);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      valid = verifyPassword(password, user.passwordHash);
    }

    if (!valid) {
      res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
      return;
    }

    const token = signSessionToken({
      email: user.email,
      role: user.role,
      studentNumber: user.studentNumber,
      name: user.name,
    });

    res.json({
      token,
      user: {
        email: user.email,
        name: user.name,
        role: user.role,
        studentNumber: user.studentNumber,
        mustChangePassword: user.mustChangePassword,
      },
      student: user.studentNumber ? getStudentComputedStats(user.studentNumber) : null,
    });
  });

  app.post('/api/auth/google', async (req, res) => {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Google 인증 토큰이 필요합니다.' });
      return;
    }

    const apiKey = getFirebaseApiKey();
    if (!apiKey) {
      res.status(500).json({ error: 'Firebase 인증 설정을 확인할 수 없습니다.' });
      return;
    }

    try {
      const verifyResp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );

      if (!verifyResp.ok) {
        res.status(401).json({ error: '유효하지 않은 Google 로그인 토큰입니다.' });
        return;
      }

      const data = (await verifyResp.json()) as {
        users?: { email?: string; emailVerified?: boolean; displayName?: string }[];
      };
      const fbUser = data.users?.[0];
      const verifiedEmail = fbUser?.email?.trim().toLowerCase();

      if (!verifiedEmail || !fbUser?.emailVerified) {
        res.status(401).json({ error: '이메일 인증이 완료된 Google 계정이 필요합니다.' });
        return;
      }

      const db = loadDb();
      let matchedEmail = verifiedEmail;
      // Allow the teacher's primary Google account (Jjunam2@gmail.com) as teacher alias
      if (verifiedEmail === 'jjunam2@gmail.com' || verifiedEmail === 'junam2@duckshin.net') {
        matchedEmail = 'junam2@duckshin.net';
      }

      const user = db.users[matchedEmail];
      if (!user) {
        res.status(403).json({
          error: `${verifiedEmail} 계정은 3학년 1반 명단에 등록되어 있지 않습니다. 학교 이메일(hd3101~hd3125@duckshin.net)로 로그인한 뒤 Google Drive를 연결해 주세요.`,
        });
        return;
      }

      const token = signSessionToken({
        email: user.email,
        role: user.role,
        studentNumber: user.studentNumber,
        name: user.name,
      });

      res.json({
        token,
        user: {
          email: user.email,
          name: user.name,
          role: user.role,
          studentNumber: user.studentNumber,
          mustChangePassword: false, // Google account verified
        },
        student: user.studentNumber ? getStudentComputedStats(user.studentNumber) : null,
      });
    } catch {
      res.status(500).json({ error: 'Google 인증 확인 중 오류가 발생했습니다.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const newPassword = String(req.body?.newPassword || '').trim();
    const currentPassword = String(req.body?.currentPassword || '').trim();
    const auth = req.auth!;

    const db = loadDb();
    const user = db.users[auth.email];
    if (!user) {
      res.status(404).json({ error: '사용자 정보를 찾을 수 없습니다.' });
      return;
    }

    if (!user.mustChangePassword && currentPassword) {
      if (!verifyPassword(currentPassword, user.passwordHash)) {
        res.status(400).json({ error: '현재 비밀번호가 일치하지 않습니다.' });
        return;
      }
    }

    if (user.role === 'student') {
      if (!/^\d{6}$/.test(newPassword)) {
        res.status(400).json({ error: '학생 비밀번호는 반드시 6자리 숫자여야 합니다.' });
        return;
      }
      if (newPassword === '112800' || newPassword === '000000' || newPassword === '123456') {
        res.status(400).json({ error: '보안을 위해 너무 단순한 6자리 숫자는 사용할 수 없습니다.' });
        return;
      }
    } else if (newPassword.length < 4) {
      res.status(400).json({ error: '비밀번호는 4자 이상이어야 합니다.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    user.mustChangePassword = false;
    user.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({
      ok: true,
      mustChangePassword: false,
    });
  });

  app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    const db = loadDb();
    const user = db.users[auth.email];
    if (!user) {
      res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
      return;
    }

    const myApps =
      auth.role === 'student' && auth.studentNumber
        ? db.applications
            .filter((a) => a.studentNumber === auth.studentNumber)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((a) => serializeApplication(a, true))
        : [];

    res.json({
      user: {
        email: user.email,
        name: user.name,
        role: user.role,
        studentNumber: user.studentNumber,
        mustChangePassword: user.mustChangePassword,
      },
      student: auth.studentNumber ? getStudentComputedStats(auth.studentNumber) : null,
      applications: myApps,
    });
  });

  app.post('/api/applications', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    if (auth.role !== 'student' || !auth.studentNumber) {
      res.status(403).json({ error: '학생 계정으로만 신청할 수 있습니다.' });
      return;
    }

    const db = loadDb();
    const user = db.users[auth.email];
    if (user?.mustChangePassword) {
      res.status(403).json({ error: '임시 비밀번호(1128)를 6자리 숫자로 변경한 뒤 신청할 수 있습니다.' });
      return;
    }

    const periods = req.body?.periods as
      | { startDate: string; endDate: string; days: number; dates: string[] }[]
      | undefined;
    const pii = req.body?.pii as Partial<PIIFields> | undefined;

    if (!Array.isArray(periods) || periods.length === 0) {
      res.status(400).json({ error: '신청할 체험학습 날짜를 1일 이상 선택해 주세요.' });
      return;
    }

    if (
      !pii?.studentPhone?.trim() ||
      !pii?.parentName?.trim() ||
      !pii?.parentPhone?.trim() ||
      !pii?.destination?.trim() ||
      !pii?.purpose?.trim()
    ) {
      res.status(400).json({ error: '필수 개인정보 및 체험학습 내용을 모두 입력해 주세요.' });
      return;
    }

    const customBlockedSet = new Set(db.customBlockedDates.map((b) => b.date));
    const stats = getStudentComputedStats(auth.studentNumber);
    if (!stats) {
      res.status(404).json({ error: '학생 명단 정보를 찾을 수 없습니다.' });
      return;
    }

    const existingDates = new Set(stats.appliedDates);
    let totalNewDays = 0;

    for (const period of periods) {
      if (!Array.isArray(period.dates) || period.dates.length === 0) {
        res.status(400).json({ error: '유효하지 않은 신청 기간이 포함되어 있습니다.' });
        return;
      }
      const sortedDates = Array.from(new Set(period.dates)).sort();
      for (const d of sortedDates) {
        const elig = getDateEligibility(d);
        if (!elig.selectable || customBlockedSet.has(d)) {
          res.status(400).json({
            error: `${d} 날짜는 체험학습 신청이 불가합니다 (${elig.reason || '학사일정 제한'}).`,
          });
          return;
        }
        if (existingDates.has(d)) {
          res.status(400).json({ error: `${d} 날짜는 이미 신청한 내역에 포함되어 있습니다.` });
          return;
        }
        existingDates.add(d);
      }
      totalNewDays += sortedDates.length;
    }

    if (totalNewDays > stats.remainingDays) {
      res.status(400).json({
        error: `잔여 신청 가능 일수(${stats.remainingDays}일)를 초과했습니다. (선택 일수: ${totalNewDays}일)`,
      });
      return;
    }

    const now = new Date().toISOString();
    const batchId = `batch_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const encryptedPii = encryptPii({
      studentPhone: pii.studentPhone.trim(),
      parentName: pii.parentName.trim(),
      parentPhone: pii.parentPhone.trim(),
      emergencyRelation: (pii.emergencyRelation || '보호자').trim(),
      destination: pii.destination.trim(),
      purpose: pii.purpose.trim(),
    });

    const createdApps: StoredApplication[] = periods.map((p, idx) => {
      const sorted = Array.from(new Set(p.dates)).sort();
      return {
        id: `app_${Date.now()}_${idx + 1}_${crypto.randomBytes(4).toString('hex')}`,
        batchId,
        sheetNumber: idx + 1,
        totalSheetsInBatch: periods.length,
        studentNumber: stats.number,
        studentName: stats.name,
        studentEmail: stats.email,
        startDate: sorted[0],
        endDate: sorted[sorted.length - 1],
        days: sorted.length,
        dates: sorted,
        status: 'pending',
        encryptedPii,
        files: [],
        createdAt: now,
        updatedAt: now,
      };
    });

    db.applications.push(...createdApps);
    saveDb(db);

    res.status(201).json({
      applications: createdApps.map((a) => serializeApplication(a, true)),
      student: getStudentComputedStats(auth.studentNumber),
    });
  });

  app.post('/api/applications/:id/files', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    const appId = req.params.id;
    const docType = req.body?.docType as DocType;
    const originalName = String(req.body?.fileName || '').trim();
    const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
    const base64Data = String(req.body?.base64Data || '').trim();

    if (!['application', 'pledge', 'report'].includes(docType)) {
      res.status(400).json({ error: '서류 종류가 올바르지 않습니다. (신청서/서약서/보고서)' });
      return;
    }

    if (!originalName || !base64Data) {
      res.status(400).json({ error: '파일 이름과 파일 데이터가 필요합니다.' });
      return;
    }

    const ext = path.extname(originalName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      res.status(400).json({
        error: '지원하지 않는 파일 형식입니다. (.hwp, .hwpx, .pdf, .doc, .docx, .png, .jpg만 가능)',
      });
      return;
    }

    const db = loadDb();
    const targetApp = db.applications.find((a) => a.id === appId);
    if (!targetApp) {
      res.status(404).json({ error: '신청 내역을 찾을 수 없습니다.' });
      return;
    }

    if (auth.role !== 'teacher' && targetApp.studentNumber !== auth.studentNumber) {
      res.status(403).json({ error: '본인의 신청서에만 파일을 첨부할 수 있습니다.' });
      return;
    }

    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: '파일 크기는 10MB 이하만 업로드할 수 있습니다.' });
      return;
    }

    const fileId = `file_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const storedName = `${targetApp.id}_${docType}_${fileId}${ext}`;
    const resolvedPath = path.resolve(UPLOADS_DIR, storedName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: '잘못된 파일 경로입니다.' });
      return;
    }

    fs.writeFileSync(resolvedPath, buffer);

    // Replace existing file for same docType cleanly
    const existingIdx = targetApp.files.findIndex((f) => f.docType === docType);
    if (existingIdx !== -1) {
      const oldPath = path.resolve(UPLOADS_DIR, targetApp.files[existingIdx].storedName);
      if (oldPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
      targetApp.files.splice(existingIdx, 1);
    }

    targetApp.files.push({
      id: fileId,
      docType,
      originalName: path.basename(originalName),
      storedName,
      mimeType,
      sizeBytes: buffer.length,
      uploadedAt: new Date().toISOString(),
    });
    targetApp.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({
      application: serializeApplication(targetApp, true),
    });
  });

  app.patch('/api/applications/:id/files/:fileId/drive', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    const { id, fileId } = req.params;
    const driveFileId = String(req.body?.driveFileId || '').trim();
    const driveWebViewLink = String(req.body?.driveWebViewLink || '').trim();

    const db = loadDb();
    const targetApp = db.applications.find((a) => a.id === id);
    if (!targetApp) {
      res.status(404).json({ error: '신청 내역을 찾을 수 없습니다.' });
      return;
    }
    if (auth.role !== 'teacher' && targetApp.studentNumber !== auth.studentNumber) {
      res.status(403).json({ error: '접근 권한이 없습니다.' });
      return;
    }

    const fileRec = targetApp.files.find((f) => f.id === fileId);
    if (!fileRec) {
      res.status(404).json({ error: '첨부 파일을 찾을 수 없습니다.' });
      return;
    }

    if (driveWebViewLink && !driveWebViewLink.startsWith('https://')) {
      res.status(400).json({ error: '유효하지 않은 Drive 링크입니다.' });
      return;
    }

    fileRec.driveFileId = driveFileId;
    fileRec.driveWebViewLink = driveWebViewLink;
    targetApp.updatedAt = new Date().toISOString();
    saveDb(db);

    res.json({ application: serializeApplication(targetApp, true) });
  });

  app.get('/api/applications/:id/files/:fileId', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    const { id, fileId } = req.params;
    const db = loadDb();
    const targetApp = db.applications.find((a) => a.id === id);
    if (!targetApp) {
      res.status(404).json({ error: '신청 내역을 찾을 수 없습니다.' });
      return;
    }
    if (auth.role !== 'teacher' && targetApp.studentNumber !== auth.studentNumber) {
      res.status(403).json({ error: '파일 다운로드 권한이 없습니다.' });
      return;
    }
    const fileRec = targetApp.files.find((f) => f.id === fileId);
    if (!fileRec) {
      res.status(404).json({ error: '파일을 찾을 수 없습니다.' });
      return;
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, fileRec.storedName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: '저장된 파일이 존재하지 않습니다.' });
      return;
    }

    const encodedName = encodeURIComponent(fileRec.originalName);
    res.setHeader('Content-Type', fileRec.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodedName}`);
    fs.createReadStream(resolvedPath).pipe(res);
  });

  app.delete('/api/applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    const { id } = req.params;
    const db = loadDb();
    const idx = db.applications.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: '신청 내역을 찾을 수 없습니다.' });
      return;
    }

    const targetApp = db.applications[idx];
    if (auth.role !== 'teacher') {
      if (targetApp.studentNumber !== auth.studentNumber) {
        res.status(403).json({ error: '본인의 신청 내역만 삭제할 수 있습니다.' });
        return;
      }
      if (targetApp.status === 'approved') {
        res.status(400).json({ error: '이미 교사 승인된 신청 내역은 삭제할 수 없습니다.' });
        return;
      }
    }

    for (const f of targetApp.files) {
      const filePath = path.resolve(UPLOADS_DIR, f.storedName);
      if (filePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    db.applications.splice(idx, 1);
    saveDb(db);

    res.json({
      ok: true,
      student: auth.studentNumber ? getStudentComputedStats(auth.studentNumber) : null,
    });
  });

  // Teacher Dashboard Endpoints
  app.get('/api/teacher/dashboard', requireAuth, requireTeacher, (_req, res) => {
    const db = loadDb();
    const students = db.students.map((s) => getStudentComputedStats(s.number)!);
    const applications = db.applications
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((a) => serializeApplication(a, true));

    // Build date-by-date summary
    const byDateMap: Record<
      string,
      {
        date: string;
        entries: {
          applicationId: string;
          studentNumber: number;
          studentName: string;
          status: ApplicationStatus;
          startDate: string;
          endDate: string;
          days: number;
        }[];
      }
    > = {};

    for (const appItem of db.applications) {
      if (appItem.status === 'rejected') continue;
      for (const d of appItem.dates) {
        if (!byDateMap[d]) {
          byDateMap[d] = { date: d, entries: [] };
        }
        byDateMap[d].entries.push({
          applicationId: appItem.id,
          studentNumber: appItem.studentNumber,
          studentName: appItem.studentName,
          status: appItem.status,
          startDate: appItem.startDate,
          endDate: appItem.endDate,
          days: appItem.days,
        });
      }
    }

    const byDate = Object.values(byDateMap)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((group) => ({
        ...group,
        entries: group.entries.sort((x, y) => x.studentNumber - y.studentNumber),
      }));

    res.json({
      students,
      applications,
      byDate,
      customBlockedDates: db.customBlockedDates,
    });
  });

  app.patch(
    '/api/teacher/applications/:id/status',
    requireAuth,
    requireTeacher,
    (req, res) => {
      const { id } = req.params;
      const status = req.body?.status as ApplicationStatus;
      const teacherNote = String(req.body?.teacherNote || '').trim();

      if (!['pending', 'approved', 'rejected'].includes(status)) {
        res.status(400).json({ error: '올바른 상태 값이 아닙니다.' });
        return;
      }

      const db = loadDb();
      const targetApp = db.applications.find((a) => a.id === id);
      if (!targetApp) {
        res.status(404).json({ error: '신청 내역을 찾을 수 없습니다.' });
        return;
      }

      targetApp.status = status;
      targetApp.teacherNote = teacherNote;
      targetApp.updatedAt = new Date().toISOString();
      saveDb(db);

      res.json({
        application: serializeApplication(targetApp, true),
      });
    }
  );

  app.post(
    '/api/teacher/students/:number/reset-pin',
    requireAuth,
    requireTeacher,
    (req, res) => {
      const studentNum = Number(req.params.number);
      const db = loadDb();
      const student = db.students.find((s) => s.number === studentNum);
      if (!student) {
        res.status(404).json({ error: '학생을 찾을 수 없습니다.' });
        return;
      }
      const user = db.users[student.email];
      if (!user) {
        res.status(404).json({ error: '계정을 찾을 수 없습니다.' });
        return;
      }
      user.passwordHash = hashPassword('1128');
      user.mustChangePassword = true;
      user.updatedAt = new Date().toISOString();
      saveDb(db);

      res.json({ ok: true, email: student.email, name: student.name });
    }
  );

  app.post('/api/teacher/blocked-dates', requireAuth, requireTeacher, (req, res) => {
    const date = String(req.body?.date || '').trim();
    const reason = String(req.body?.reason || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !reason) {
      res.status(400).json({ error: '날짜(YYYY-MM-DD)와 사유를 입력해 주세요.' });
      return;
    }
    const db = loadDb();
    if (!db.customBlockedDates.some((b) => b.date === date)) {
      db.customBlockedDates.push({ date, reason });
      saveDb(db);
    }
    res.json({ customBlockedDates: db.customBlockedDates });
  });

  app.delete('/api/teacher/blocked-dates/:date', requireAuth, requireTeacher, (req, res) => {
    const { date } = req.params;
    const db = loadDb();
    db.customBlockedDates = db.customBlockedDates.filter((b) => b.date !== date);
    saveDb(db);
    res.json({ customBlockedDates: db.customBlockedDates });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
