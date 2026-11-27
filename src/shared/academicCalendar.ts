export const MAX_EXPERIENTIAL_DAYS = 19;

export const TEMPLATE_DRIVE_FOLDER_ID = '1yMw9OC62n617qcE3xzRVL1V5Lop3Er8P';
export const TEMPLATE_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1yMw9OC62n617qcE3xzRVL1V5Lop3Er8P';

export const SUBMISSION_DRIVE_FOLDER_ID = '1_9fsXPXpAkIElqlVSD648JyZKPUpZjqE';
export const SUBMISSION_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1_9fsXPXpAkIElqlVSD648JyZKPUpZjqE';

export interface BlockedDateInfo {
  date: string; // YYYY-MM-DD
  reason: string;
  category: 'exam' | 'school_event' | 'vacation' | 'graduation';
}

export const BLOCKED_DATES: BlockedDateInfo[] = [
  // 11월 23일 ~ 11월 27일: 기말고사
  { date: '2026-11-23', reason: '기말고사', category: 'exam' },
  { date: '2026-11-24', reason: '기말고사', category: 'exam' },
  { date: '2026-11-25', reason: '기말고사', category: 'exam' },
  { date: '2026-11-26', reason: '기말고사', category: 'exam' },
  { date: '2026-11-27', reason: '기말고사', category: 'exam' },
  // 11월 30일 ~ 12월 2일: 기말고사 성적확인
  { date: '2026-11-30', reason: '기말고사 성적확인', category: 'exam' },
  { date: '2026-12-01', reason: '기말고사 성적확인', category: 'exam' },
  { date: '2026-12-02', reason: '기말고사 성적확인', category: 'exam' },
  // 12월 주요 학사일정 (교장선생님 결재 불가)
  { date: '2026-12-18', reason: '수시 최종 발표', category: 'school_event' },
  { date: '2026-12-23', reason: '하람제', category: 'school_event' },
  { date: '2026-12-24', reason: '방학식', category: 'school_event' },
  // 1월 졸업식 관련 일정
  { date: '2027-01-19', reason: '졸업식 예행연습', category: 'graduation' },
  { date: '2027-01-20', reason: '졸업식', category: 'graduation' },
];

export const BLOCKED_DATE_MAP: Record<string, BlockedDateInfo> = Object.fromEntries(
  BLOCKED_DATES.map((item) => [item.date, item])
);

export const VACATION_START_DATE = '2026-12-25';

export function isWeekend(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay();
  return day === 0 || day === 6;
}

export function getDayOfWeekKo(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return ['일', '월', '화', '수', '목', '금', '토'][dt.getDay()];
}

export function formatKoreanDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일 (${getDayOfWeekKo(dateStr)})`;
}

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}.${d}(${getDayOfWeekKo(dateStr)})`;
}

export interface DateEligibility {
  date: string;
  selectable: boolean;
  status: 'available' | 'weekend' | 'blocked' | 'vacation' | 'past_window';
  reason?: string;
}

export function getDateEligibility(dateStr: string): DateEligibility {
  if (BLOCKED_DATE_MAP[dateStr]) {
    return {
      date: dateStr,
      selectable: false,
      status: 'blocked',
      reason: BLOCKED_DATE_MAP[dateStr].reason,
    };
  }
  if (dateStr >= VACATION_START_DATE) {
    return {
      date: dateStr,
      selectable: false,
      status: 'vacation',
      reason: '겨울방학 (해당 없음)',
    };
  }
  if (isWeekend(dateStr)) {
    return {
      date: dateStr,
      selectable: false,
      status: 'weekend',
      reason: '주말 제외',
    };
  }
  if (dateStr < '2026-11-23') {
    return {
      date: dateStr,
      selectable: false,
      status: 'past_window',
      reason: '신청 기간 이전',
    };
  }
  return {
    date: dateStr,
    selectable: true,
    status: 'available',
  };
}

export function getAllAvailableDates(): string[] {
  const result: string[] = [];
  // 2026-11-23 through 2026-12-24
  const start = new Date(2026, 10, 23);
  const end = new Date(2026, 11, 24);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const str = `${yyyy}-${mm}-${dd}`;
    if (getDateEligibility(str).selectable) {
      result.push(str);
    }
  }
  return result;
}

export function addDays(dateStr: string, offset: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offset);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export interface CalculatedFormPeriod {
  sheetNumber: number;
  startDate: string;
  endDate: string;
  days: number;
  dates: string[];
  splitReason?: string;
}

/**
 * Splits user-selected eligible dates into 1 or more experiential learning application forms.
 * - Always splits when a blocked date (결재 불가일) or an unselected available weekday lies in between.
 * - If `bridgeWeekends` is true, Friday + Monday with only Sat/Sun in between stay on 1 form (still counting weekdays only).
 * - If `bridgeWeekends` is false, contiguous weekday blocks become separate forms.
 */
export function groupSelectedDatesIntoApplications(
  selectedDates: string[],
  bridgeWeekends = false
): CalculatedFormPeriod[] {
  const validSorted = Array.from(new Set(selectedDates))
    .filter((d) => getDateEligibility(d).selectable)
    .sort();

  if (validSorted.length === 0) return [];

  const groups: CalculatedFormPeriod[] = [];
  let currentDates: string[] = [validSorted[0]];
  let pendingSplitReason: string | undefined;

  for (let i = 1; i < validSorted.length; i++) {
    const prev = validSorted[i - 1];
    const curr = validSorted[i];

    // Inspect every calendar day strictly between prev and curr
    let cursor = addDays(prev, 1);
    let canMerge = true;
    let reason = '';

    while (cursor < curr) {
      const elig = getDateEligibility(cursor);
      if (elig.status === 'blocked') {
        canMerge = false;
        reason = `${formatShortDate(cursor)} ${elig.reason} (결재 불가일 포함으로 분리)`;
        break;
      }
      if (elig.status === 'vacation') {
        canMerge = false;
        reason = '방학 기간 포함으로 분리';
        break;
      }
      if (elig.status === 'available') {
        canMerge = false;
        reason = `${formatShortDate(cursor)} 미선택 평일 존재로 분리`;
        break;
      }
      if (elig.status === 'weekend' && !bridgeWeekends) {
        canMerge = false;
        reason = '주말 경계로 신청서 분리';
        break;
      }
      cursor = addDays(cursor, 1);
    }

    if (canMerge) {
      currentDates.push(curr);
    } else {
      groups.push({
        sheetNumber: groups.length + 1,
        startDate: currentDates[0],
        endDate: currentDates[currentDates.length - 1],
        days: currentDates.length,
        dates: currentDates,
        splitReason: pendingSplitReason,
      });
      currentDates = [curr];
      pendingSplitReason = reason;
    }
  }

  groups.push({
    sheetNumber: groups.length + 1,
    startDate: currentDates[0],
    endDate: currentDates[currentDates.length - 1],
    days: currentDates.length,
    dates: currentDates,
    splitReason: pendingSplitReason,
  });

  return groups;
}
