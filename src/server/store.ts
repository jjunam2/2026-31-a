import fs from 'fs';
import path from 'path';
import { INITIAL_STUDENTS, TEACHER_ACCOUNT } from '../shared/studentsData.ts';
import { EncryptedBlob, decryptText, encryptText, hashPassword } from './security.ts';

export type DocType = 'application' | 'pledge' | 'report';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface UserAccount {
  email: string;
  name: string;
  role: 'student' | 'teacher';
  studentNumber?: number;
  passwordHash: string;
  mustChangePassword: boolean;
  updatedAt: string;
}

export interface StudentRecord {
  number: number;
  name: string;
  email: string;
  round1: number;
  round2: number;
  round3: number;
  round4: number;
  baseUsedDays: number;
}

export interface AttachedDocument {
  id: string;
  docType: DocType;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  driveFileId?: string;
  driveWebViewLink?: string;
}

export interface PIIFields {
  studentPhone: string;
  parentName: string;
  parentPhone: string;
  emergencyRelation: string;
  destination: string;
  purpose: string;
}

export interface StoredApplication {
  id: string;
  batchId: string;
  sheetNumber: number;
  totalSheetsInBatch: number;
  studentNumber: number;
  studentName: string;
  studentEmail: string;
  startDate: string;
  endDate: string;
  days: number;
  dates: string[];
  status: ApplicationStatus;
  teacherNote?: string;
  encryptedPii: {
    studentPhone: EncryptedBlob;
    parentName: EncryptedBlob;
    parentPhone: EncryptedBlob;
    emergencyRelation: EncryptedBlob;
    destination: EncryptedBlob;
    purpose: EncryptedBlob;
  };
  files: AttachedDocument[];
  createdAt: string;
  updatedAt: string;
}

export interface DatabaseState {
  users: Record<string, UserAccount>;
  students: StudentRecord[];
  applications: StoredApplication[];
  customBlockedDates: { date: string; reason: string }[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function createInitialDb(): DatabaseState {
  const now = new Date().toISOString();
  const users: Record<string, UserAccount> = {};

  const teacherDefaultPass = process.env.TEACHER_PASSCODE?.trim() || '4091';
  users[TEACHER_ACCOUNT.email] = {
    email: TEACHER_ACCOUNT.email,
    name: TEACHER_ACCOUNT.name,
    role: 'teacher',
    passwordHash: hashPassword(teacherDefaultPass),
    mustChangePassword: false,
    updatedAt: now,
  };

  const students: StudentRecord[] = INITIAL_STUDENTS.map((s) => {
    users[s.email] = {
      email: s.email,
      name: s.name,
      role: 'student',
      studentNumber: s.number,
      passwordHash: hashPassword('1128'),
      mustChangePassword: true,
      updatedAt: now,
    };
    return {
      number: s.number,
      name: s.name,
      email: s.email,
      round1: s.round1,
      round2: s.round2,
      round3: s.round3,
      round4: s.round4,
      baseUsedDays: s.usedDays,
    };
  });

  return {
    users,
    students,
    applications: [],
    customBlockedDates: [],
  };
}

let memoryDb: DatabaseState | null = null;

export function loadDb(): DatabaseState {
  ensureDirectories();
  if (memoryDb) return memoryDb;

  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && parsed.users && parsed.students && Array.isArray(parsed.applications)) {
        memoryDb = parsed;
        return memoryDb;
      }
    } catch {
      // fall through to re-initialize
    }
  }

  memoryDb = createInitialDb();
  saveDb(memoryDb);
  return memoryDb;
}

export function saveDb(db: DatabaseState): void {
  ensureDirectories();
  memoryDb = db;
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function encryptPii(pii: PIIFields): StoredApplication['encryptedPii'] {
  return {
    studentPhone: encryptText(pii.studentPhone.trim()),
    parentName: encryptText(pii.parentName.trim()),
    parentPhone: encryptText(pii.parentPhone.trim()),
    emergencyRelation: encryptText(pii.emergencyRelation.trim()),
    destination: encryptText(pii.destination.trim()),
    purpose: encryptText(pii.purpose.trim()),
  };
}

export function decryptPii(enc: StoredApplication['encryptedPii']): PIIFields {
  return {
    studentPhone: decryptText(enc.studentPhone),
    parentName: decryptText(enc.parentName),
    parentPhone: decryptText(enc.parentPhone),
    emergencyRelation: decryptText(enc.emergencyRelation),
    destination: decryptText(enc.destination),
    purpose: decryptText(enc.purpose),
  };
}
