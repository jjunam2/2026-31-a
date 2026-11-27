import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  RotateCcw,
  Share2,
} from 'lucide-react';
import {
  MAX_EXPERIENTIAL_DAYS,
  formatKoreanDate,
  formatShortDate,
  getDateEligibility,
  groupSelectedDatesIntoApplications,
} from '../shared/academicCalendar';
import { AuthUser, PIIFields, StudentSummary } from '../types/app';

interface ScheduleSelectorProps {
  user: AuthUser | null;
  student: StudentSummary | null;
  token: string | null;
  customBlockedDates: { date: string; reason: string }[];
  onOpenLogin: () => void;
  onSubmitted: (updatedStudent: StudentSummary | null) => void;
}

const MONTH_OPTIONS = [
  { year: 2026, month: 11, label: '2026년 11월' },
  { year: 2026, month: 12, label: '2026년 12월' },
  { year: 2027, month: 1, label: '2027년 1월' },
];

export const ScheduleSelector: React.FC<ScheduleSelectorProps> = ({
  user,
  student,
  token,
  customBlockedDates,
  onOpenLogin,
  onSubmitted,
}) => {
  const [monthIdx, setMonthIdx] = useState(1); // Default to 2026년 12월
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [bridgeWeekends, setBridgeWeekends] = useState(false);
  const [copiedSchedule, setCopiedSchedule] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [pii, setPii] = useState<PIIFields>({
    studentPhone: '',
    parentName: '',
    parentPhone: '',
    emergencyRelation: '모',
    destination: '',
    purpose: '',
  });

  const customBlockedMap = useMemo(
    () => Object.fromEntries(customBlockedDates.map((b) => [b.date, b.reason])),
    [customBlockedDates]
  );

  const appliedDateSet = useMemo(
    () => new Set(student?.appliedDates || []),
    [student]
  );

  const remainingDays = student ? student.remainingDays : MAX_EXPERIENTIAL_DAYS;

  const calculatedPeriods = useMemo(
    () => groupSelectedDatesIntoApplications(selectedDates, bridgeWeekends),
    [selectedDates, bridgeWeekends]
  );

  const shareText = useMemo(() => {
    if (calculatedPeriods.length === 0) return '';
    const header = student
      ? `[덕신고 3-1 ${student.number}번 ${student.name} 현장체험학습 신청 일정]`
      : `[덕신고 3-1 현장체험학습 신청 일정]`;
    const lines = calculatedPeriods.map(
      (p) =>
        `- ${p.sheetNumber}번 신청서: ${formatKoreanDate(p.startDate)} ~ ${formatKoreanDate(
          p.endDate
        )} (주말 제외 ${p.days}일)`
    );
    const totalLine = `총 ${calculatedPeriods.length}장 / 금회 신청 ${selectedDates.length}일 (기존 ${
      student?.activeUsedDays ?? 0
    }일 + 금회 ${selectedDates.length}일 = ${(student?.activeUsedDays ?? 0) + selectedDates.length}일 / 19일 한도)`;
    return [header, ...lines, totalLine].join('\n');
  }, [calculatedPeriods, selectedDates.length, student]);

  const toggleDate = (dateStr: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const elig = getDateEligibility(dateStr);
    if (!elig.selectable || customBlockedMap[dateStr] || appliedDateSet.has(dateStr)) {
      return;
    }

    setSelectedDates((prev) => {
      if (prev.includes(dateStr)) {
        return prev.filter((d) => d !== dateStr);
      }
      if (prev.length >= remainingDays) {
        setErrorMsg(
          `잔여 신청 가능 일수(${remainingDays}일)를 초과하여 더 이상 선택할 수 없습니다.`
        );
        return prev;
      }
      return [...prev, dateStr].sort();
    });
  };

  const handleCopySchedule = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedSchedule(true);
      setTimeout(() => setCopiedSchedule(false), 2000);
    } catch {
      setErrorMsg('클립보드 복사를 지원하지 않는 브라우저입니다.');
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!user || !token) {
      onOpenLogin();
      return;
    }
    if (user.role !== 'student') {
      setErrorMsg('학생 계정으로 로그인해야 체험학습을 신청할 수 있습니다.');
      return;
    }
    if (user.mustChangePassword) {
      onOpenLogin();
      return;
    }
    if (calculatedPeriods.length === 0) {
      setErrorMsg('달력에서 체험학습 희망일을 1일 이상 선택해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          periods: calculatedPeriods.map((p) => ({
            startDate: p.startDate,
            endDate: p.endDate,
            days: p.days,
            dates: p.dates,
          })),
          pii,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || '신청 저장에 실패했습니다.');
        return;
      }

      setSelectedDates([]);
      setPii({
        studentPhone: '',
        parentName: '',
        parentPhone: '',
        emergencyRelation: '모',
        destination: '',
        purpose: '',
      });
      setSuccessMsg(
        `총 ${calculatedPeriods.length}장의 체험학습 신청 일정이 암호화되어 저장되었습니다. '나의 신청 내역'에서 3종 서류를 첨부해 주세요.`
      );
      onSubmitted(data.student || null);
    } catch {
      setErrorMsg('신청 처리 중 네트워크 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const currentMonth = MONTH_OPTIONS[monthIdx];
  const calendarCells = useMemo(() => {
    const { year, month } = currentMonth;
    const firstDay = new Date(year, month - 1, 1);
    const startWeekday = firstDay.getDay(); // 0=Sun
    const daysInMonth = new Date(year, month, 0).getDate();

    const cells: (string | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(month).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push(`${year}-${mm}-${dd}`);
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [currentMonth]);

  return (
    <div className="space-y-6">
      {/* Top Hero / Student Allowance Summary */}
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              학교장 승인 기준 · 주말 및 겨울방학(12.25~) 제외
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              현장체험학습 신청 일정 선택
            </h1>
            <p className="mt-1.5 text-sm text-[#526061]">
              달력에서 희망 날짜를 체크하면 신청서 작성 시작일과 종료일을 자동으로 계산하고,
              결재 불가일이 끼어 있으면 2장 이상의 신청서로 자동 분할합니다.
            </p>
          </div>
          {!user && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="whitespace-nowrap shrink-0 rounded-lg bg-[#132A2C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3D40]"
            >
              로그인하고 내 잔여 일수 확인
            </button>
          )}
        </div>

        {/* 4-column tabular KPI strip */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#ECEFEA] pt-5 md:grid-cols-4">
          <div>
            <p className="text-xs text-[#6E7D7E]">연간 신청 한도</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {MAX_EXPERIENTIAL_DAYS}일
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">기존 누적 사용</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {student ? `${student.activeUsedDays}일` : '-'}
            </p>
            {student && (
              <p className="mt-0.5 text-xs text-[#6E7D7E] tabular-nums">
                기사용 {student.baseUsedDays}일 · 금회신청 {student.pendingDays + student.approvedDays}일
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">신청 가능 잔여일</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#132A2C]">
              {student ? `${student.remainingDays}일` : '최대 19일'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">현재 선택 일수 / 신청서 수</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {selectedDates.length}일{' '}
              <span className="text-base font-normal text-[#526061]">
                / {calculatedPeriods.length}장
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Main 2-column workspace: Calendar on left, Calculated Periods & Encrypted Form on right */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interactive Calendar */}
        <section className="rounded-xl border border-[#DCE2DE] bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEFEA] pb-4">
            <div className="flex items-center gap-1 rounded-lg bg-[#F2F5F2] p-1">
              {MONTH_OPTIONS.map((m, idx) => (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => setMonthIdx(idx)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    monthIdx === idx
                      ? 'bg-white text-[#111C1D] shadow-xs'
                      : 'text-[#526061] hover:text-[#111C1D]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMonthIdx((i) => Math.max(0, i - 1))}
                disabled={monthIdx === 0}
                className="rounded-lg border border-[#DCE2DE] p-1.5 text-[#334243] hover:bg-[#F4F6F3] disabled:opacity-40"
                aria-label="이전 달"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMonthIdx((i) => Math.min(MONTH_OPTIONS.length - 1, i + 1))}
                disabled={monthIdx === MONTH_OPTIONS.length - 1}
                className="rounded-lg border border-[#DCE2DE] p-1.5 text-[#334243] hover:bg-[#F4F6F3] disabled:opacity-40"
                aria-label="다음 달"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {selectedDates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDates([])}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] px-2.5 py-1.5 text-xs font-medium text-[#526061] hover:bg-[#F4F6F3] hover:text-[#111C1D]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  선택 초기화
                </button>
              )}
            </div>
          </div>

          {/* Weekday Header */}
          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-[#526061]">
            <div className="py-1 text-red-600">일</div>
            <div className="py-1">월</div>
            <div className="py-1">화</div>
            <div className="py-1">수</div>
            <div className="py-1">목</div>
            <div className="py-1">금</div>
            <div className="py-1 text-blue-700">토</div>
          </div>

          {/* Calendar Grid */}
          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {calendarCells.map((dateStr, idx) => {
              if (!dateStr) {
                return <div key={`empty-${idx}`} className="h-20 rounded-lg bg-[#FAFBF9]/50" />;
              }

              const dayNum = Number(dateStr.split('-')[2]);
              const elig = getDateEligibility(dateStr);
              const customReason = customBlockedMap[dateStr];
              const isApplied = appliedDateSet.has(dateStr);
              const isSelected = selectedDates.includes(dateStr);

              const blockedReason = customReason || elig.reason;
              const isSelectable = elig.selectable && !customReason && !isApplied;

              let cellClass =
                'border-[#ECEFEA] bg-[#FAFBF9] text-[#8E9B9C] cursor-not-allowed';
              let subLabel = blockedReason || '';

              if (isApplied) {
                cellClass =
                  'border-[#9FB6B4] bg-[#EAF0EF] text-[#132A2C] cursor-not-allowed';
                subLabel = '기신청됨';
              } else if (isSelected) {
                cellClass =
                  'border-[#132A2C] bg-[#132A2C] text-white cursor-pointer shadow-xs';
                subLabel = '신청 선택';
              } else if (isSelectable) {
                cellClass =
                  'border-[#DCE2DE] bg-white text-[#111C1D] hover:border-[#132A2C] hover:bg-[#F3F7F6] cursor-pointer';
                subLabel = '신청 가능';
              } else if (elig.status === 'blocked' || customReason) {
                cellClass =
                  'border-red-200/80 bg-red-50/70 text-red-800 cursor-not-allowed';
              } else if (elig.status === 'vacation') {
                cellClass =
                  'border-[#ECEFEA] bg-[#F4F5F3] text-[#7A898A] cursor-not-allowed';
                subLabel = '방학(제외)';
              } else if (elig.status === 'weekend') {
                cellClass =
                  'border-[#ECEFEA] bg-[#F9FAF8] text-[#9AA6A7] cursor-not-allowed';
                subLabel = '주말';
              }

              return (
                <button
                  key={dateStr}
                  type="button"
                  disabled={!isSelectable && !isSelected}
                  onClick={() => toggleDate(dateStr)}
                  className={`flex h-20 flex-col justify-between rounded-lg border p-2 text-left transition-colors ${cellClass}`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {dayNum}
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-white" />}
                  </div>
                  <span className="line-clamp-2 text-[11px] leading-tight font-medium">
                    {subLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Legend & Blocked Schedule Reference */}
          <div className="mt-5 border-t border-[#ECEFEA] pt-4 text-xs text-[#526061]">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs border border-[#DCE2DE] bg-white" />
                신청 가능 평일
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs bg-[#132A2C]" />
                내가 선택한 희망일
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs border border-red-200 bg-red-50" />
                교장선생님 결재 불가일
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs border border-[#ECEFEA] bg-[#F4F5F3]" />
                주말 · 겨울방학(12.25~)
              </span>
            </div>

            <div className="mt-3 rounded-lg border border-[#ECEFEA] bg-[#FAFBF9] p-3.5 leading-relaxed">
              <p className="font-semibold text-[#111C1D]">교장선생님 결재 불가 일정 안내</p>
              <p className="mt-1">
                11.23~11.27 기말고사 · 11.30~12.02 기말고사 성적확인 · 12.18 수시 최종 발표 ·
                12.23 하람제 · 12.24 방학식 · 12.25~ 겨울방학(해당 없음) · 1.19 졸업식 예행연습 · 1.20 졸업식
              </p>
            </div>
          </div>
        </section>

        {/* Right: Auto-calculated Application Forms & Encrypted Submission */}
        <section className="space-y-6 lg:col-span-5">
          {/* Calculated Dates Card */}
          <div className="rounded-xl border border-[#DCE2DE] bg-white p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[#ECEFEA] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#111C1D]">
                  신청서 작성 시작일 · 종료일 계산 결과
                </h2>
                <p className="mt-1 text-xs text-[#526061]">
                  선택하신 희망일을 기준으로 작성해야 할 신청서 매수와 기간을 안내합니다.
                </p>
              </div>
              {calculatedPeriods.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopySchedule}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs font-medium text-[#111C1D] hover:bg-[#F4F6F3]"
                >
                  {copiedSchedule ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      복사됨
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" />
                      일정 공유 복사
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[#F7F9F6] px-3 py-2 text-xs text-[#334243]">
              <span>주말(토·일)을 건너뛰어 1장으로 이어서 작성</span>
              <button
                type="button"
                onClick={() => setBridgeWeekends((v) => !v)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  bridgeWeekends
                    ? 'bg-[#132A2C] text-white'
                    : 'border border-[#DCE2DE] bg-white text-[#526061]'
                }`}
              >
                {bridgeWeekends ? '켜짐 (주말 제외 합산)' : '꺼짐 (평일 구간별 분리)'}
              </button>
            </div>

            {calculatedPeriods.length === 0 ? (
              <div className="mt-5 rounded-lg border border-dashed border-[#DCE2DE] bg-[#FAFBF9] p-6 text-center">
                <CalendarCheck className="mx-auto h-6 w-6 text-[#7A898A]" />
                <p className="mt-2 text-sm font-medium text-[#334243]">
                  달력에서 체험학습 희망일을 선택해 주세요
                </p>
                <p className="mt-1 text-xs text-[#6E7D7E]">
                  예: 12월 14일~17일과 21일~22일을 선택하면 12월 18일(수시 최종 발표)을 피해 2장의 신청서 기간이 자동 계산됩니다.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {calculatedPeriods.length >= 2 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                    <strong>2장 이상의 신청서 작성 안내:</strong> 결재 불가일 또는 비연속 구간이 포함되어 총{' '}
                    <span className="font-mono font-semibold">{calculatedPeriods.length}장</span>의 체험학습 신청서를
                    각각 작성해 제출해야 합니다. 우측 상단 <strong>&ldquo;일정 공유 복사&rdquo;</strong>로 전체 일정을
                    공유하세요.
                  </div>
                )}

                {calculatedPeriods.map((period) => (
                  <div
                    key={period.sheetNumber}
                    className="rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#111C1D]">
                        {period.sheetNumber}번 신청서
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#132A2C]">
                        주말 제외 {period.days}일
                      </span>
                    </div>
                    {period.splitReason && (
                      <p className="mt-1 text-xs text-amber-800">{period.splitReason}</p>
                    )}
                    <div className="mt-2.5 grid grid-cols-2 gap-3 border-t border-[#ECEFEA] pt-2.5 text-xs">
                      <div>
                        <span className="text-[#6E7D7E]">신청서 작성 시작일</span>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#111C1D]">
                          {formatKoreanDate(period.startDate)}
                        </p>
                      </div>
                      <div>
                        <span className="text-[#6E7D7E]">신청서 작성 종료일</span>
                        <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#111C1D]">
                          {formatKoreanDate(period.endDate)}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] text-[#6E7D7E] tabular-nums">
                      포함 날짜: {period.dates.map(formatShortDate).join(', ')}
                    </p>
                  </div>
                ))}

                {calculatedPeriods.length >= 2 && (
                  <div className="rounded-lg border border-[#ECEFEA] bg-white p-3">
                    <div className="flex items-center justify-between text-xs font-medium text-[#334243]">
                      <span>2장 이상 공유용 요약</span>
                      <button
                        type="button"
                        onClick={handleCopySchedule}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#132A2C] hover:underline"
                      >
                        <Copy className="h-3 w-3" />
                        복사
                      </button>
                    </div>
                    <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#526061]">
                      {shareText}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Encrypted PII Form & Submit */}
          <form
            onSubmit={handleSubmitApplication}
            className="rounded-xl border border-[#DCE2DE] bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#ECEFEA] pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-[#111C1D]">
                  신청자 개인정보 및 체험학습 내용
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#526061]">
                  <Lock className="h-3.5 w-3.5 text-[#132A2C]" />
                  모든 연락처와 상세 내용은 서버에서 AES-256-GCM 암호화 처리됩니다.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  학생 연락처
                </label>
                <input
                  type="tel"
                  required
                  value={pii.studentPhone}
                  onChange={(e) => setPii({ ...pii, studentPhone: e.target.value })}
                  placeholder="010-0000-0000"
                  className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  보호자 관계
                </label>
                <input
                  type="text"
                  required
                  value={pii.emergencyRelation}
                  onChange={(e) => setPii({ ...pii, emergencyRelation: e.target.value })}
                  placeholder="부 / 모 / 조부 등"
                  className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  보호자 성명
                </label>
                <input
                  type="text"
                  required
                  value={pii.parentName}
                  onChange={(e) => setPii({ ...pii, parentName: e.target.value })}
                  placeholder="보호자 성함"
                  className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  보호자 연락처
                </label>
                <input
                  type="tel"
                  required
                  value={pii.parentPhone}
                  onChange={(e) => setPii({ ...pii, parentPhone: e.target.value })}
                  placeholder="010-0000-0000"
                  className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#334243]">
                체험학습 장소
              </label>
              <input
                type="text"
                required
                value={pii.destination}
                onChange={(e) => setPii({ ...pii, destination: e.target.value })}
                placeholder="예: 서울특별시 종로구 일대 / 가족 친지 방문 등"
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#334243]">
                체험학습 목적 및 활동 계획
              </label>
              <textarea
                rows={3}
                required
                value={pii.purpose}
                onChange={(e) => setPii({ ...pii, purpose: e.target.value })}
                placeholder="진로 탐색, 대학 탐방, 가족 동반 체험 등 구체적 계획을 작성해 주세요."
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || calculatedPeriods.length === 0}
              className="w-full whitespace-nowrap rounded-lg bg-[#132A2C] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3D40] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {!user
                ? '로그인 후 신청 일정 확정하기'
                : submitting
                ? '암호화 저장 중...'
                : `${calculatedPeriods.length || 1}장 신청 일정 저장 및 서류 첨부로 이동`}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
