import { CalculatedFormPeriod } from '../shared/academicCalendar';

export type DocType = 'application' | 'pledge' | 'report';
export type ResponseStatus = 'pending' | 'approved' | 'rejected';

export interface StudentSessionInfo {
  number: number;
  name: string;
  round1: number;
  round2: number;
  round3: number;
  round4: number;
  baseUsedDays: number;
  submittedDays: number;
  activeUsedDays: number;
  remainingDays: number;
  mustChangePin: boolean;
}

export interface FieldtripResponse {
  id: number;
  aliasName: string;
  studentNumber: number | null;
  startDate: string;
  endDate: string;
  totalDays: number;
  sheetCount: number;
  selectedDates: string[];
  periods: CalculatedFormPeriod[];
  destination: string;
  planSummary: string;
  docsChecked: DocType[];
  status: ResponseStatus;
  teacherNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherStudentRow {
  number: number;
  name: string;
  round1: number;
  round2: number;
  round3: number;
  round4: number;
  baseUsedDays: number;
  pendingDays: number;
  approvedDays: number;
  activeUsedDays: number;
  remainingDays: number;
  hasCustomPin: boolean;
  mustChangePin: boolean;
  pinUpdatedAt: string | null;
}

export interface DateAttendanceGroup {
  date: string;
  entries: {
    responseId: number;
    aliasName: string;
    studentNumber: number | null;
    status: ResponseStatus;
    startDate: string;
    endDate: string;
    totalDays: number;
  }[];
}

export interface TeacherResponsesPayload {
  students: TeacherStudentRow[];
  responses: FieldtripResponse[];
  byDate: DateAttendanceGroup[];
}
