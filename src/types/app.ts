export type UserRole = 'student' | 'teacher';
export type DocType = 'application' | 'pledge' | 'report';
export type ApplicationStatus = 'pending' | 'approved' | 'rejected';

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
  studentNumber?: number;
  mustChangePassword: boolean;
}

export interface StudentSummary {
  number: number;
  name: string;
  email: string;
  round1: number;
  round2: number;
  round3: number;
  round4: number;
  baseUsedDays: number;
  pendingDays: number;
  approvedDays: number;
  activeUsedDays: number;
  remainingDays: number;
  appliedDates: string[];
}

export interface PIIFields {
  studentPhone: string;
  parentName: string;
  parentPhone: string;
  emergencyRelation: string;
  destination: string;
  purpose: string;
}

export interface AttachedFileMeta {
  id: string;
  docType: DocType;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  driveFileId?: string;
  driveWebViewLink?: string;
}

export interface ApplicationRecord {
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
  teacherNote: string;
  encryptionAlgorithm: string;
  piiMasked: PIIFields;
  piiDecrypted?: PIIFields;
  files: AttachedFileMeta[];
  createdAt: string;
  updatedAt: string;
}

export interface DateAttendanceGroup {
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

export interface TeacherDashboardData {
  students: StudentSummary[];
  applications: ApplicationRecord[];
  byDate: DateAttendanceGroup[];
  customBlockedDates: { date: string; reason: string }[];
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}
