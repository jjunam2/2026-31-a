import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  RotateCcw,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import {
  MAX_EXPERIENTIAL_DAYS,
  formatKoreanDate,
  formatShortDate,
  getDateEligibility,
  groupSelectedDatesIntoApplications,
} from '../shared/academicCalendar';
import { DOC_TYPE_LABELS } from '../lib/documentGenerator';
import { AllowanceInfo, DocType, FieldtripResponse } from '../types/app';

interface ScheduleSelectorProps {
  onSubmitted: (saved: FieldtripResponse) => void;
}

const MONTH_OPTIONS = [
  { year: 2026, month: 11, label: '2026년 11월' },
  { year: 2026, month: 12, label: '2026년 12월' },
  { year: 2027, month: 1, label: '2027년 1월' },
];

const DOC_OPTIONS: DocType[] = ['application', 'pledge', 'report'];

export const ScheduleSelector: React.FC<ScheduleSelectorProps> = ({ onSubmitted }) => {
  const [monthIdx, setMonthIdx] = useState(1);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [bridgeWeekends, setBridgeWeekends] = useState(false);
  const [copiedSchedule, setCopiedSchedule] = useState(false);

  const [aliasName, setAliasName] = useState('');
  const [studentNumber, setStudentNumber] = useState<string>('');
  const [allowance, setAllowance] = useState<AllowanceInfo | null>(null);
  const [allowanceError, setAllowanceError] = useState<string | null>(null);

  const [destination, setDestination] = useState('');
  const [planSummary, setPlanSummary] = useState('');
  const [docsChecked, setDocsChecked] = useState<DocType[]>(['application', 'pledge']);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!studentNumber) {
      setAllowance(null);
      setAllowanceError(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch(
          `/api/allowance?studentNumber=${encodeURIComponent(studentNumber)}`,
          { credentials: 'same-origin' }
        );
        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          if (!cancelled) {
            setAllowance(null);
            setAllowanceError('Worker/D1 API가 연결되지 않아 잔여 일수를 조회할 수 없습니다.');
          }
          return;
        }
        const data = (await resp.json()) as { error?: string } & Partial<AllowanceInfo>;
        if (!resp.ok) {
          if (!cancelled) {
            setAllowance(null);
            setAllowanceError(data.error || '잔여 일수 조회에 실패했습니다.');
          }
          return;
        }
        if (!cancelled) {
          setAllowance(data as AllowanceInfo);
          setAllowanceError(null);
        }
      } catch {
        if (!cancelled) {
          setAllowance(null);
          setAllowanceError('서버 연결에 실패해 잔여 일수를 확인할 수 없습니다.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [studentNumber]);

  const remainingDays = allowance ? allowance.remainingDays : MAX_EXPERIENTIAL_DAYS;

  const calculatedPeriods = useMemo(
    () => groupSelectedDatesIntoApplications(selectedDates, bridgeWeekends),
    [selectedDates, bridgeWeekends]
  );

  const shareText = useMemo(() => {
    if (calculatedPeriods.length === 0) return '';
    const who = aliasName.trim() ? aliasName.trim() : '별칭 미입력';
    const header = `[덕신고 3-1 (${who}) 현장체험학습 신청 일정]`;
    const lines = calculatedPeriods.map(
      (p) =>
        `- ${p.sheetNumber}번 신청서: ${formatKoreanDate(p.startDate)} ~ ${formatKoreanDate(
          p.endDate
        )} (주말 제외 ${p.days}일)`
    );
    const totalLine = `총 ${calculatedPeriods.length}장 · 신청 일수 ${selectedDates.length}일`;
    return [header, ...lines, totalLine].join('\n');
  }, [calculatedPeriods, selectedDates.length, aliasName]);

  const toggleDate = (dateStr: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const elig = getDateEligibility(dateStr);
    if (!elig.selectable) return;

    setSelectedDates((prev) => {
      if (prev.includes(dateStr)) {
        return prev.filter((d) => d !== dateStr);
      }
      if (prev.length >= remainingDays) {
        setErrorMsg(
          `신청 가능 일수(${remainingDays}일)를 초과하여 더 이상 선택할 수 없습니다.`
        );
        return prev;
      }
      return [...prev, dateStr].sort();
    });
  };

  const toggleDocCheck = (doc: DocType) => {
    setDocsChecked((prev) =>
      prev.includes(doc) ? prev.filter((d) => d !== doc) : [...prev, doc]
    );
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (calculatedPeriods.length === 0) {
      setErrorMsg('달력에서 체험학습 희망일을 1일 이상 선택해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/responses', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aliasName: aliasName.trim(),
          studentNumber: studentNumber ? Number(studentNumber) : null,
          selectedDates,
          bridgeWeekends,
          destination: destination.trim(),
          planSummary: planSummary.trim(),
          docsChecked,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setErrorMsg(
          '데이터베이스(Cloudflare D1)와 연결된 Worker API 응답을 받지 못했습니다. 저장되지 않았습니다.'
        );
        return;
      }

      const data = (await resp.json()) as {
        error?: string;
        response?: FieldtripResponse;
      };
      if (!resp.ok || !data.response) {
        setErrorMsg(data.error || '응답 저장에 실패했습니다. 다시 확인해 주세요.');
        return;
      }

      setSelectedDates([]);
      setAliasName('');
      setDestination('');
      setPlanSummary('');
      setSuccessMsg(
        `체험학습 일정 응답(${data.response.startDate} ~ ${data.response.endDate}, ${data.response.totalDays}일)이 D1 데이터베이스에 저장되었습니다.`
      );
      onSubmitted(data.response);
    } catch {
      setErrorMsg(
        '네트워크 또는 서버 연결 오류로 저장에 실패했습니다. 데이터가 저장되지 않았습니다.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const currentMonth = MONTH_OPTIONS[monthIdx];
  const calendarCells = useMemo(() => {
    const { year, month } = currentMonth;
    const firstDay = new Date(year, month - 1, 1);
    const startWeekday = firstDay.getDay();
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
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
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
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#ECEFEA] pt-5 md:grid-cols-4">
          <div>
            <p className="text-xs text-[#6E7D7E]">연간 신청 한도</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {MAX_EXPERIENTIAL_DAYS}일
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">선택 번호 누적 사용</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {allowance ? `${allowance.activeUsedDays}일` : '-'}
            </p>
            {allowance && (
              <p className="mt-0.5 text-xs text-[#6E7D7E] tabular-nums">
                기사용 {allowance.baseUsedDays}일 · 금회 {allowance.submittedDays}일
              </p>
            )}
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">신청 가능 잔여일</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#132A2C]">
              {allowance ? `${allowance.remainingDays}일` : `최대 ${MAX_EXPERIENTIAL_DAYS}일`}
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

        {allowanceError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {allowanceError}
          </div>
        )}
      </section>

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

          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-[#526061]">
            <div className="py-1 text-red-600">일</div>
            <div className="py-1">월</div>
            <div className="py-1">화</div>
            <div className="py-1">수</div>
            <div className="py-1">목</div>
            <div className="py-1">금</div>
            <div className="py-1 text-blue-700">토</div>
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {calendarCells.map((dateStr, idx) => {
              if (!dateStr) {
                return <div key={`empty-${idx}`} className="h-20 rounded-lg bg-[#FAFBF9]/50" />;
              }

              const dayNum = Number(dateStr.split('-')[2]);
              const elig = getDateEligibility(dateStr);
              const isSelected = selectedDates.includes(dateStr);
              const isSelectable = elig.selectable;

              let cellClass =
                'border-[#ECEFEA] bg-[#FAFBF9] text-[#8E9B9C] cursor-not-allowed';
              let subLabel = elig.reason || '';

              if (isSelected) {
                cellClass =
                  'border-[#132A2C] bg-[#132A2C] text-white cursor-pointer shadow-xs';
                subLabel = '신청 선택';
              } else if (isSelectable) {
                cellClass =
                  'border-[#DCE2DE] bg-white text-[#111C1D] hover:border-[#132A2C] hover:bg-[#F3F7F6] cursor-pointer';
                subLabel = '신청 가능';
              } else if (elig.status === 'blocked') {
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

        {/* Right: Calculated Dates & D1 Response Form */}
        <section className="space-y-6 lg:col-span-5">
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
                    각각 작성해 제출해야 합니다.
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

          {/* Student Response Form (Virtual Alias) */}
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-[#DCE2DE] bg-white p-6 space-y-4"
          >
            <div className="border-b border-[#ECEFEA] pb-3.5">
              <h2 className="text-base font-semibold text-[#111C1D]">
                체험학습 신청 응답 제출
              </h2>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#526061]">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#132A2C]" />
                실제 연락처·보호자 성명 대신 가상 별칭으로 입력합니다. 응답은 비공개로 교사에게만 전달됩니다.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  가상 별칭 (2~30자)
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={30}
                  value={aliasName}
                  onChange={(e) => setAliasName(e.target.value)}
                  placeholder="예: 3학년1반_초록별"
                  className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  학급 번호 (선택 · 잔여일 확인용)
                </label>
                <select
                  value={studentNumber}
                  onChange={(e) => setStudentNumber(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                >
                  <option value="">번호 미지정 (실습용)</option>
                  {Array.from({ length: 25 }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={String(num)}>
                      {num}번
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#334243]">
                체험학습 장소 (2~80자)
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="예: 국립중앙박물관, 대학 캠퍼스 탐방 등"
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#334243]">
                체험학습 목적 및 활동 계획 (2~500자)
              </label>
              <textarea
                rows={3}
                required
                minLength={2}
                maxLength={500}
                value={planSummary}
                onChange={(e) => setPlanSummary(e.target.value)}
                placeholder="진로 탐색, 문화 체험 등 계획 내용을 간단히 적어 주세요."
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#334243]">
                3종 서류 준비 확인 (체험학습 신청서 · 서약서 · 보고서)
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {DOC_OPTIONS.map((doc) => {
                  const checked = docsChecked.includes(doc);
                  return (
                    <button
                      key={doc}
                      type="button"
                      onClick={() => toggleDocCheck(doc)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        checked
                          ? 'border-[#132A2C] bg-[#EAF0EF] text-[#132A2C]'
                          : 'border-[#DCE2DE] bg-[#FAFBF9] text-[#526061]'
                      }`}
                    >
                      <Check
                        className={`h-3.5 w-3.5 ${
                          checked ? 'opacity-100' : 'opacity-25'
                        }`}
                      />
                      {DOC_TYPE_LABELS[doc].title}
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-800">
                {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || calculatedPeriods.length === 0}
              className="w-full whitespace-nowrap rounded-lg bg-[#132A2C] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3D40] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? '데이터베이스 저장 중...'
                : '선택한 일정으로 체험학습 응답 저장하기'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
