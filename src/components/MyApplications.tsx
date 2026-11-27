import React, { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  SUBMISSION_DRIVE_FOLDER_URL,
  formatKoreanDate,
} from '../shared/academicCalendar';
import { DOC_TYPE_LABELS, downloadPrefilledWordDoc } from '../lib/documentGenerator';
import { DocType, FieldtripResponse, StudentSessionInfo } from '../types/app';
import { ConfirmModal } from './ConfirmModal';

interface MyApplicationsProps {
  studentSession: StudentSessionInfo | null;
  responses: FieldtripResponse[];
  loading: boolean;
  error: string | null;
  onGoToSelector: () => void;
  onRefresh: () => Promise<void>;
  onStudentUpdated?: (student: StudentSessionInfo | null) => void;
}

const DOC_TYPES: DocType[] = ['application', 'pledge', 'report'];

export const MyApplications: React.FC<MyApplicationsProps> = ({
  studentSession,
  responses,
  loading,
  error,
  onGoToSelector,
  onRefresh,
  onStudentUpdated,
}) => {
  const [deleteTarget, setDeleteTarget] = useState<FieldtripResponse | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const handleCopySchedule = async (item: FieldtripResponse) => {
    const lines = [
      `[덕신고 3-1 (${item.aliasName}) 현장체험학습 신청 일정]`,
      ...item.periods.map(
        (p) =>
          `- ${p.sheetNumber}번 신청서: ${formatKoreanDate(p.startDate)} ~ ${formatKoreanDate(
            p.endDate
          )} (주말 제외 ${p.days}일)`
      ),
      `총 ${item.sheetCount}장 · 합계 ${item.totalDays}일`,
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const executeDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionMsg(null);
    try {
      const resp = await fetch(`/api/responses/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setActionMsg({
          type: 'err',
          text: 'Worker/D1 서버 응답을 받지 못해 삭제하지 못했습니다.',
        });
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        student?: StudentSessionInfo | null;
      };
      if (!resp.ok) {
        setActionMsg({ type: 'err', text: data.error || '삭제에 실패했습니다.' });
        return;
      }
      if (data.student && onStudentUpdated) {
        onStudentUpdated(data.student);
      }
      setActionMsg({ type: 'ok', text: '제출한 응답이 취소되었습니다.' });
      await onRefresh();
    } catch {
      setActionMsg({ type: 'err', text: '삭제 요청 중 오류가 발생했습니다.' });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const statusLabel = (s: FieldtripResponse['status']) =>
    s === 'approved' ? '교사 확인 완료' : s === 'rejected' ? '반려됨' : '확인 대기 중';

  const statusColor = (s: FieldtripResponse['status']) =>
    s === 'approved'
      ? 'text-emerald-700'
      : s === 'rejected'
      ? 'text-red-700'
      : 'text-amber-700';

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              {studentSession
                ? `3학년 1반 ${studentSession.number}번 본인 세션에서 제출한 응답만 표시됩니다 (다른 학생 비공개 응답 차단)`
                : '학급 번호로 로그인한 본인 세션의 응답만 표시됩니다 (다른 학생 비공개 응답 차단)'}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              나의 신청 내역 및 3종 서류 준비
            </h1>
            <p className="mt-1 text-sm text-[#526061]">
              계산된 기간이 반영된 3종 서식(.doc)을 내려받아 확인하고, 완성한 한글 파일을 제출 폴더에 올릴 수 있습니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3.5 py-2 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>
            <a
              href={SUBMISSION_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#132A2C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3D40]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              제출 Google Drive 폴더 열기
            </a>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {actionMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            actionMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {!error && !studentSession ? (
        <div className="rounded-xl border border-[#DCE2DE] bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-[#7A898A]" />
          <h2 className="mt-3 text-base font-semibold text-[#111C1D]">
            먼저 학급 번호로 로그인해 주세요
          </h2>
          <p className="mt-1 text-sm text-[#526061]">
            일정 선택하기 화면에서 본인 학급 번호(1번~25번)를 선택하고 로그인하면 내가 제출한 신청 내역과
            잔여 일수를 확인할 수 있습니다.
          </p>
          <button
            type="button"
            onClick={onGoToSelector}
            className="mt-5 whitespace-nowrap rounded-lg bg-[#132A2C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3D40]"
          >
            번호 선택 및 로그인하기
          </button>
        </div>
      ) : !error && responses.length === 0 ? (
        <div className="rounded-xl border border-[#DCE2DE] bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-[#7A898A]" />
          <h2 className="mt-3 text-base font-semibold text-[#111C1D]">
            {studentSession?.number}번으로 제출한 신청 응답이 아직 없습니다
          </h2>
          <p className="mt-1 text-sm text-[#526061]">
            일정 선택하기 화면에서 희망 날짜와 가상 별칭을 입력해 응답을 저장해 주세요.
          </p>
          <button
            type="button"
            onClick={onGoToSelector}
            className="mt-5 whitespace-nowrap rounded-lg bg-[#132A2C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E3D40]"
          >
            일정 선택하러 가기
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {responses.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-[#DCE2DE] bg-white p-6"
            >
              <div className="flex flex-col gap-3 border-b border-[#ECEFEA] pb-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#526061]">
                    <span className="font-semibold text-[#111C1D]">{item.aliasName}</span>
                    {item.studentNumber && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{item.studentNumber}번</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${statusColor(item.status)}`}>
                      {statusLabel(item.status)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">신청서 {item.sheetCount}장</span>
                  </div>
                  <h2 className="mt-1 font-mono text-lg font-bold tabular-nums text-[#111C1D]">
                    {formatKoreanDate(item.startDate)} ~ {formatKoreanDate(item.endDate)}{' '}
                    <span className="text-sm font-semibold text-[#132A2C]">
                      (주말 제외 {item.totalDays}일)
                    </span>
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopySchedule(item)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
                  >
                    {copiedId === item.id ? (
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

                  {item.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      응답 취소
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-[#FAFBF9] p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[#6E7D7E]">체험학습 장소</span>
                  <p className="mt-0.5 font-medium text-[#111C1D]">{item.destination}</p>
                </div>
                <div>
                  <span className="text-[#6E7D7E]">목적 및 계획</span>
                  <p className="mt-0.5 text-[#334243]">{item.planSummary}</p>
                </div>
                {item.periods.length >= 2 && (
                  <div className="sm:col-span-2 border-t border-[#ECEFEA] pt-2.5">
                    <span className="font-semibold text-[#334243]">분할된 신청서 일정:</span>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[#526061]">
                      {item.periods.map((p) => (
                        <span key={p.sheetNumber}>
                          {p.sheetNumber}번: {p.startDate} ~ {p.endDate} ({p.days}일)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {item.teacherNote && (
                  <div className="sm:col-span-2 border-t border-[#ECEFEA] pt-2 text-[#132A2C] font-medium">
                    교사 안내 메모: {item.teacherNote}
                  </div>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                {DOC_TYPES.map((dt) => {
                  const info = DOC_TYPE_LABELS[dt];
                  const isChecked = item.docsChecked.includes(dt);
                  return (
                    <div
                      key={dt}
                      className="flex flex-col justify-between rounded-lg border border-[#DCE2DE] bg-white p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#111C1D]">{info.title}</span>
                          <span
                            className={
                              isChecked ? 'font-medium text-emerald-700' : 'text-[#8E9B9C]'
                            }
                          >
                            {isChecked ? '준비 체크됨' : '미체크'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#6E7D7E]">{info.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadPrefilledWordDoc(item, dt)}
                        className="mt-3 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-[#DCE2DE] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F2F5F2]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        자동 채움 양식 받기 (.doc)
                      </button>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="제출한 응답을 취소하시겠습니까?"
        description={
          deleteTarget
            ? `${deleteTarget.aliasName} (${deleteTarget.startDate} ~ ${deleteTarget.endDate}) 응답이 삭제됩니다.`
            : ''
        }
        confirmLabel="응답 취소"
        variant="danger"
        loading={deleting}
        onConfirm={executeDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
