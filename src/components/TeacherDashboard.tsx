import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  MAX_EXPERIENTIAL_DAYS,
  formatKoreanDate,
  getAllAvailableDates,
  getDayOfWeekKo,
} from '../shared/academicCalendar';
import { DOC_TYPE_LABELS } from '../lib/documentGenerator';
import {
  FieldtripResponse,
  ResponseStatus,
  TeacherResponsesPayload,
  TeacherStudentRow,
} from '../types/app';
import { ConfirmModal } from './ConfirmModal';

interface TeacherDashboardProps {
  authenticated: boolean;
  data: TeacherResponsesPayload | null;
  loading: boolean;
  error: string | null;
  onLoginSuccess: () => Promise<void>;
  onLogout: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  authenticated,
  data,
  loading,
  error,
  onLoginSuccess,
  onLogout,
  onRefresh,
}) => {
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'responses' | 'students' | 'by_date' | 'pins'>(
    'responses'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ResponseStatus>('all');
  const [pinFilter, setPinFilter] = useState<'all' | 'configured' | 'needs_setup'>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [tempPinDrafts, setTempPinDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pinBusyNumber, setPinBusyNumber] = useState<number | 'all' | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<FieldtripResponse | null>(null);
  const [resetAllModalOpen, setResetAllModalOpen] = useState(false);
  const [selectedDateFilter, setSelectedDateFilter] = useState<string | null>(null);

  const allSchoolDays = useMemo(() => getAllAvailableDates(), []);

  const filteredResponses = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.responses.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.aliasName.toLowerCase().includes(q) ||
        r.destination.toLowerCase().includes(q) ||
        (r.studentNumber !== null && String(r.studentNumber) === q)
      );
    });
  }, [data, search, statusFilter]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = search.trim();
    return data.students.filter(
      (s) => !q || s.name.includes(q) || String(s.number) === q
    );
  }, [data, search]);

  const filteredPinStudents = useMemo(() => {
    if (!data) return [];
    const q = search.trim();
    return data.students.filter((s) => {
      if (pinFilter === 'configured' && (s.mustChangePin || !s.hasCustomPin)) return false;
      if (pinFilter === 'needs_setup' && !s.mustChangePin && s.hasCustomPin) return false;
      if (!q) return true;
      return s.name.includes(q) || String(s.number) === q;
    });
  }, [data, search, pinFilter]);

  const pinStats = useMemo(() => {
    const list = data?.students ?? [];
    const configured = list.filter((s) => s.hasCustomPin && !s.mustChangePin).length;
    const tempIssued = list.filter((s) => s.hasCustomPin && s.mustChangePin).length;
    const initialOnly = list.length - configured - tempIssued;
    return { configured, tempIssued, initialOnly };
  }, [data]);

  const handleTeacherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const resp = await fetch('/api/teacher/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setLoginError(
          'Worker 서버와 연결되지 않았습니다. Cloudflare Worker(wrangler dev 또는 배포 환경)에서 확인해 주세요.'
        );
        return;
      }
      const json = (await resp.json()) as { authenticated?: boolean; error?: string };
      if (!resp.ok || !json.authenticated) {
        setLoginError(json.error || '교사 로그인에 실패했습니다.');
        return;
      }
      setPassword('');
      await onLoginSuccess();
    } catch {
      setLoginError('서버 연결 중 오류가 발생했습니다.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleStatusUpdate = async (id: number, status: ResponseStatus) => {
    setBusyId(id);
    setActionMsg(null);
    try {
      const resp = await fetch(`/api/teacher/responses/${id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          teacherNote: noteDrafts[id] ?? '',
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setActionMsg({ type: 'err', text: 'Worker/D1 서버 응답을 받지 못했습니다.' });
        return;
      }
      const json = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        setActionMsg({ type: 'err', text: json.error || '상태 업데이트에 실패했습니다.' });
        return;
      }
      setActionMsg({
        type: 'ok',
        text: `응답 #${id} 상태가 '${
          status === 'approved' ? '승인' : status === 'rejected' ? '반려' : '대기'
        }'(으)로 저장되었습니다.`,
      });
      await onRefresh();
    } catch {
      setActionMsg({ type: 'err', text: '상태 저장 중 오류가 발생했습니다.' });
    } finally {
      setBusyId(null);
    }
  };

  const executeDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setActionMsg(null);
    try {
      const resp = await fetch(`/api/responses/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setActionMsg({ type: 'err', text: 'Worker/D1 서버 응답을 받지 못했습니다.' });
        return;
      }
      const json = (await resp.json()) as { error?: string };
      if (!resp.ok) {
        setActionMsg({ type: 'err', text: json.error || '삭제에 실패했습니다.' });
        return;
      }
      setActionMsg({ type: 'ok', text: `응답 #${deleteTarget.id}이 삭제되었습니다.` });
      await onRefresh();
    } catch {
      setActionMsg({ type: 'err', text: '삭제 중 오류가 발생했습니다.' });
    } finally {
      setBusyId(null);
      setDeleteTarget(null);
    }
  };

  const handleResetStudentPin = async (
    student: TeacherStudentRow,
    useTempPinInput: boolean
  ) => {
    const tempPin = useTempPinInput ? (tempPinDrafts[student.number] ?? '').trim() : '';
    if (useTempPinInput && !/^\d{4,6}$/.test(tempPin)) {
      setActionMsg({
        type: 'err',
        text: `${student.number}번 ${student.name} 학생의 임시 비밀번호는 숫자 4~6자리로 입력해 주세요.`,
      });
      return;
    }

    setPinBusyNumber(student.number);
    setActionMsg(null);
    try {
      const resp = await fetch(`/api/teacher/students/${student.number}/reset-pin`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(useTempPinInput ? { tempPin } : {}),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setActionMsg({ type: 'err', text: 'Worker/D1 서버 응답을 받지 못했습니다.' });
        return;
      }
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        mode?: 'custom_temp' | 'initial_default';
      };
      if (!resp.ok || !json.ok) {
        setActionMsg({
          type: 'err',
          text: json.error || '학생 비밀번호 초기화에 실패했습니다.',
        });
        return;
      }

      if (useTempPinInput) {
        setTempPinDrafts((prev) => ({ ...prev, [student.number]: '' }));
        setActionMsg({
          type: 'ok',
          text: `${student.number}번(${student.name}) 학생에게 임시 비밀번호(${tempPin})가 발급되었습니다. 학생 로그인 후 6자리 변경이 안내됩니다.`,
        });
      } else {
        setActionMsg({
          type: 'ok',
          text: `${student.number}번(${student.name}) 학생의 비밀번호가 초기 상태로 리셋되었습니다. 로그인 후 새 6자리 설정이 안내됩니다.`,
        });
      }
      await onRefresh();
    } catch {
      setActionMsg({ type: 'err', text: '비밀번호 초기화 요청 중 오류가 발생했습니다.' });
    } finally {
      setPinBusyNumber(null);
    }
  };

  const executeResetAllPins = async () => {
    setPinBusyNumber('all');
    setActionMsg(null);
    try {
      const resp = await fetch('/api/teacher/students/reset-all-pins', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setActionMsg({ type: 'err', text: 'Worker/D1 서버 응답을 받지 못했습니다.' });
        return;
      }
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (!resp.ok || !json.ok) {
        setActionMsg({
          type: 'err',
          text: json.error || '전체 학생 비밀번호 초기화에 실패했습니다.',
        });
        return;
      }
      setActionMsg({
        type: 'ok',
        text: '전체 학생(1번~25번)의 비밀번호가 초기 상태로 리셋되었습니다.',
      });
      await onRefresh();
    } catch {
      setActionMsg({ type: 'err', text: '전체 초기화 중 오류가 발생했습니다.' });
    } finally {
      setPinBusyNumber(null);
      setResetAllModalOpen(false);
    }
  };

  const handleExportStudentsCsv = () => {
    if (!data) return;
    const headers = [
      '번호',
      '이름',
      '1차',
      '2차',
      '3차',
      '4차',
      '기존누적',
      '금회대기',
      '금회승인',
      '총사용일수',
      '잔여가능일',
    ];
    const rows = data.students.map((s) => [
      s.number,
      s.name,
      s.round1,
      s.round2,
      s.round3,
      s.round4,
      s.baseUsedDays,
      s.pendingDays,
      s.approvedDays,
      s.activeUsedDays,
      s.remainingDays,
    ]);
    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `덕신고_3학년1반_체험학습_개인별현황_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportByDateCsv = () => {
    if (!data) return;
    const headers = ['날짜', '요일', '신청인원', '신청별칭목록'];
    const rows = data.byDate.map((g) => [
      g.date,
      getDayOfWeekKo(g.date),
      g.entries.length,
      `"${g.entries
        .map(
          (e) =>
            `${e.aliasName}${e.studentNumber ? `(${e.studentNumber}번)` : ''}-${
              e.status === 'approved' ? '승인' : '대기'
            }`
        )
        .join(', ')}"`,
    ]);
    const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `덕신고_3학년1반_체험학습_날짜별현황_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!authenticated) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex items-start gap-3 border-b border-[#ECEFEA] pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F2F5F2] text-[#132A2C]">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#526061]">교사 전용 확인</p>
            <h1 className="mt-0.5 text-lg font-bold text-[#111C1D]">교사 관리 로그인</h1>
          </div>
        </div>

        <form onSubmit={handleTeacherLogin} className="mt-5 space-y-4">
          <p className="text-xs leading-relaxed text-[#526061]">
            서버에 설정된 교사 비밀번호(<span className="font-mono">TEACHER_PASSWORD</span>)를 입력하면
            보호된 쿠키 세션으로 학생 응답을 확인할 수 있습니다.
          </p>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#334243]">
              교사 비밀번호
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="교사 비밀번호를 입력하세요"
              className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3.5 py-2.5 text-sm text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
            />
          </div>

          {loginError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
              {loginError}
            </div>
          )}

          <button
            type="submit"
            disabled={loginBusy}
            className="w-full whitespace-nowrap rounded-lg bg-[#132A2C] py-2.5 text-sm font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
          >
            {loginBusy ? '인증 확인 중...' : '로그인'}
          </button>
        </form>
      </div>
    );
  }

  const pendingCount =
    data?.responses.filter((r) => r.status === 'pending').length ?? 0;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              Cloudflare D1 교사 관리 세션 활성화됨
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              3학년 1반 현장체험학습 응답 확인
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-[#F2F5F2] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('responses')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'responses'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                개인별 응답
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('students')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'students'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                학급 25명 현황
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('by_date')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'by_date'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                날짜별 현황
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pins')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'pins'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                비밀번호 관리
              </button>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3 py-2 text-xs font-medium text-[#111C1D] hover:bg-[#F4F6F3] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              응답 새로고침
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3 py-2 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
            >
              <LogOut className="h-3.5 w-3.5" />
              로그아웃
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-[#ECEFEA] pt-5 md:grid-cols-4">
          <div>
            <p className="text-xs text-[#6E7D7E]">전체 제출 응답</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {data?.responses.length ?? 0}건
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">확인 대기 응답</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">
              {pendingCount}건
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">등록 학생 수</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {data?.students.length ?? 0}명
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">신청 집중 날짜 수</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#132A2C]">
              {data?.byDate.length ?? 0}일
            </p>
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

      {/* TAB 1: 개인별 응답 목록 */}
      {activeTab === 'responses' && data && (
        <section className="rounded-xl border border-[#DCE2DE] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEFEA] pb-4">
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7A898A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="별칭, 번호 또는 장소 검색..."
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] py-2 pr-3 pl-9 text-xs text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#F2F5F2] p-1">
              {(
                [
                  ['all', '전체'],
                  ['pending', '확인 대기'],
                  ['approved', '승인됨'],
                  ['rejected', '반려됨'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    statusFilter === k
                      ? 'bg-white text-[#111C1D] shadow-xs'
                      : 'text-[#526061] hover:text-[#111C1D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredResponses.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#DCE2DE] bg-[#FAFBF9] p-8 text-center text-sm text-[#6E7D7E]">
              조건에 맞는 학생 응답이 없습니다.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredResponses.map((r) => (
                <article
                  key={r.id}
                  className="rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] p-4 space-y-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#526061]">
                        <span className="font-mono">#{r.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#111C1D]">{r.aliasName}</span>
                        {r.studentNumber !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{r.studentNumber}번</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            r.status === 'approved'
                              ? 'text-emerald-700'
                              : r.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {r.status === 'approved'
                            ? '승인됨'
                            : r.status === 'rejected'
                            ? '반려됨'
                            : '확인 대기'}
                        </span>
                      </div>
                      <h3 className="mt-1 font-mono text-base font-bold tabular-nums text-[#111C1D]">
                        {formatKoreanDate(r.startDate)} ~ {formatKoreanDate(r.endDate)} (주말 제외{' '}
                        {r.totalDays}일 · 신청서 {r.sheetCount}장)
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      className="inline-flex items-center gap-1 self-start whitespace-nowrap rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      삭제
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 rounded-md border border-[#ECEFEA] bg-white p-3.5 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-[#6E7D7E]">체험학습 장소</span>
                      <p className="mt-0.5 font-medium text-[#111C1D]">{r.destination}</p>
                    </div>
                    <div>
                      <span className="text-[#6E7D7E]">활동 계획</span>
                      <p className="mt-0.5 text-[#334243]">{r.planSummary}</p>
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-3 border-t border-[#ECEFEA] pt-2 text-[11px] text-[#526061]">
                      <span>
                        서류 준비 체크:{' '}
                        {r.docsChecked.length > 0
                          ? r.docsChecked.map((d) => DOC_TYPE_LABELS[d].title).join(', ')
                          : '없음'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">제출일시 {r.createdAt}</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={200}
                      value={noteDrafts[r.id] ?? r.teacherNote}
                      onChange={(e) =>
                        setNoteDrafts((d) => ({ ...d, [r.id]: e.target.value }))
                      }
                      placeholder="교사 확인 메모 (선택, 200자 이하)"
                      className="flex-1 rounded-md border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs text-[#111C1D] focus:border-[#132A2C] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleStatusUpdate(r.id, 'approved')}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#132A2C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        승인
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleStatusUpdate(r.id, 'rejected')}
                        className="whitespace-nowrap rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        반려
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => handleStatusUpdate(r.id, 'pending')}
                        className="whitespace-nowrap rounded-md border border-[#DCE2DE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#526061] hover:bg-[#F4F6F3] disabled:opacity-50"
                      >
                        대기
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: 학급 25명 현황 */}
      {activeTab === 'students' && data && (
        <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEFEA] pb-4">
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7A898A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="번호 또는 이름 검색..."
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] py-2 pr-3 pl-9 text-xs text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleExportStudentsCsv}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs font-medium text-[#111C1D] hover:bg-[#F4F6F3]"
            >
              <Download className="h-3.5 w-3.5" />
              CSV 내보내기
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE2DE] text-[#526061]">
                  <th className="py-2.5 pr-2 font-semibold">#</th>
                  <th className="py-2.5 px-2 font-semibold">이름</th>
                  <th className="py-2.5 px-2 text-right font-semibold">1차</th>
                  <th className="py-2.5 px-2 text-right font-semibold">2차</th>
                  <th className="py-2.5 px-2 text-right font-semibold">3차</th>
                  <th className="py-2.5 px-2 text-right font-semibold">4차</th>
                  <th className="py-2.5 px-2 text-right font-semibold">기누적</th>
                  <th className="py-2.5 px-2 text-right font-semibold">금회신청</th>
                  <th className="py-2.5 pl-2 text-right font-semibold">잔여가능</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFEA]">
                {filteredStudents.map((s) => (
                  <tr key={s.number} className="hover:bg-[#FAFBF9]">
                    <td className="py-2.5 pr-2 font-mono tabular-nums text-[#526061]">
                      {s.number}
                    </td>
                    <td className="py-2.5 px-2 font-semibold text-[#111C1D]">{s.name}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#526061]">
                      {s.round1}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#526061]">
                      {s.round2}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#526061]">
                      {s.round3}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#526061]">
                      {s.round4}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-medium tabular-nums text-[#111C1D]">
                      {s.baseUsedDays}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#132A2C]">
                      {s.pendingDays + s.approvedDays > 0
                        ? `+${s.pendingDays + s.approvedDays}`
                        : '0'}
                    </td>
                    <td
                      className={`py-2.5 pl-2 text-right font-mono font-semibold tabular-nums ${
                        s.remainingDays <= 6 ? 'text-amber-700' : 'text-[#111C1D]'
                      }`}
                    >
                      {s.remainingDays} / {MAX_EXPERIENTIAL_DAYS}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: 날짜별 현황 */}
      {activeTab === 'by_date' && data && (
        <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEFEA] pb-4">
            <div>
              <h2 className="text-base font-semibold text-[#111C1D]">
                날짜별 체험학습 신청 현황
              </h2>
              <p className="mt-0.5 text-xs text-[#526061]">
                날짜를 선택하면 해당 일자의 신청 인원과 별칭 목록을 필터링할 수 있습니다.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedDateFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedDateFilter(null)}
                  className="whitespace-nowrap rounded-lg border border-[#DCE2DE] px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
                >
                  전체 날짜 보기
                </button>
              )}
              <button
                type="button"
                onClick={handleExportByDateCsv}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs font-medium text-[#111C1D] hover:bg-[#F4F6F3]"
              >
                <Download className="h-3.5 w-3.5" />
                날짜별 CSV 내보내기
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
            {allSchoolDays.map((dateStr) => {
              const group = data.byDate.find((g) => g.date === dateStr);
              const count = group?.entries.length || 0;
              const isSelected = selectedDateFilter === dateStr;
              const [, m, d] = dateStr.split('-').map(Number);

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setSelectedDateFilter(isSelected ? null : dateStr)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-[#132A2C] bg-[#132A2C] text-white'
                      : count > 0
                      ? 'border-[#9FB6B4] bg-[#F3F7F6] text-[#111C1D] hover:border-[#132A2C]'
                      : 'border-[#DCE2DE] bg-[#FAFBF9] text-[#526061] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {m}/{d} ({getDayOfWeekKo(dateStr)})
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        isSelected
                          ? 'text-white'
                          : count > 0
                          ? 'text-[#132A2C]'
                          : 'text-[#8E9B9C]'
                      }`}
                    >
                      {count}명
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 truncate text-[11px] ${
                      isSelected ? 'text-white/85' : 'text-[#526061]'
                    }`}
                  >
                    {count > 0
                      ? group!.entries.map((e) => e.aliasName).join(', ')
                      : '신청 없음'}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE2DE] text-[#526061]">
                  <th className="py-2.5 pr-3 font-semibold">날짜</th>
                  <th className="py-2.5 px-3 font-semibold">신청 인원</th>
                  <th className="py-2.5 pl-3 font-semibold">신청 별칭 목록</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFEA]">
                {data.byDate
                  .filter((g) => !selectedDateFilter || g.date === selectedDateFilter)
                  .map((group) => (
                    <tr key={group.date} className="hover:bg-[#FAFBF9]">
                      <td className="whitespace-nowrap py-3 pr-3 font-mono font-semibold tabular-nums text-[#111C1D]">
                        {formatKoreanDate(group.date)}
                      </td>
                      <td className="whitespace-nowrap py-3 px-3 font-mono font-semibold tabular-nums text-[#132A2C]">
                        {group.entries.length}명
                      </td>
                      <td className="py-3 pl-3">
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                          {group.entries.map((entry) => (
                            <span
                              key={`${group.date}_${entry.responseId}`}
                              className="text-xs text-[#111C1D]"
                            >
                              <span className="font-semibold">{entry.aliasName}</span>
                              {entry.studentNumber && (
                                <span className="ml-1 font-mono text-[#526061]">
                                  ({entry.studentNumber}번)
                                </span>
                              )}
                              <span
                                className={`ml-1 text-[11px] ${
                                  entry.status === 'approved'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {entry.status === 'approved' ? '[승인]' : '[대기]'}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                {data.byDate.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-[#6E7D7E]">
                      아직 접수된 날짜별 체험학습 응답이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: 학생 비밀번호 관리 */}
      {activeTab === 'pins' && data && (
        <section className="rounded-xl border border-[#DCE2DE] bg-white p-6 space-y-5">
          <div className="flex flex-col gap-4 border-b border-[#ECEFEA] pb-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#111C1D]">
                학급 학생(1번~25번) 비밀번호 관리
              </h2>
              <p className="mt-1 text-xs text-[#526061]">
                학생이 6자리 비밀번호를 잊어버렸을 때 초기 상태로 리셋하거나, 임시 숫자 비밀번호(4~6자리)를
                직접 발급할 수 있습니다. 초기화된 학생은 다음 로그인 시 6자리 새 비밀번호 설정 화면이 열립니다.
              </p>
            </div>

            <button
              type="button"
              disabled={pinBusyNumber === 'all'}
              onClick={() => setResetAllModalOpen(true)}
              className="inline-flex items-center gap-1.5 self-start whitespace-nowrap shrink-0 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              전체 학생 비밀번호 초기화
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#ECEFEA] bg-[#FAFBF9] p-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-[#6E7D7E]">6자리 개인 비번 설정 완료</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700">
                {pinStats.configured}명
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6E7D7E]">임시 비번 발급 (변경 대기)</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-700">
                {pinStats.tempIssued}명
              </p>
            </div>
            <div>
              <p className="text-xs text-[#6E7D7E]">초기 비번 상태 (미변경)</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#334243]">
                {pinStats.initialOnly}명
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7A898A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="번호 또는 이름 검색..."
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] py-2 pr-3 pl-9 text-xs text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[#F2F5F2] p-1">
              {(
                [
                  ['all', '전체'],
                  ['configured', '6자리 설정 완료'],
                  ['needs_setup', '초기/임시 상태'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPinFilter(k)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    pinFilter === k
                      ? 'bg-white text-[#111C1D] shadow-xs'
                      : 'text-[#526061] hover:text-[#111C1D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE2DE] text-[#526061]">
                  <th className="py-2.5 pr-2 font-semibold">#</th>
                  <th className="py-2.5 px-2 font-semibold">이름</th>
                  <th className="py-2.5 px-2 font-semibold">비밀번호 상태</th>
                  <th className="py-2.5 px-2 font-semibold">최근 변경 일시</th>
                  <th className="py-2.5 pl-2 font-semibold">교사 관리 (초기화 / 임시 비번 발급)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFEA]">
                {filteredPinStudents.map((s) => {
                  const isConfigured = s.hasCustomPin && !s.mustChangePin;
                  const isTempIssued = s.hasCustomPin && s.mustChangePin;
                  const isBusy = pinBusyNumber === s.number || pinBusyNumber === 'all';
                  const draftVal = tempPinDrafts[s.number] ?? '';

                  return (
                    <tr key={s.number} className="hover:bg-[#FAFBF9]">
                      <td className="py-3 pr-2 font-mono tabular-nums text-[#526061]">
                        {s.number}
                      </td>
                      <td className="py-3 px-2 font-semibold text-[#111C1D] whitespace-nowrap">
                        {s.name}
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        {isConfigured ? (
                          <span className="font-semibold text-emerald-700">6자리 설정 완료</span>
                        ) : isTempIssued ? (
                          <span className="font-semibold text-amber-700">
                            임시 비번 발급 (6자리 변경 대기)
                          </span>
                        ) : (
                          <span className="text-[#6E7D7E]">초기 비밀번호 상태 (변경 전)</span>
                        )}
                      </td>
                      <td className="py-3 px-2 font-mono text-[11px] tabular-nums text-[#526061] whitespace-nowrap">
                        {s.pinUpdatedAt ? s.pinUpdatedAt : '-'}
                      </td>
                      <td className="py-2.5 pl-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={draftVal}
                              onChange={(e) =>
                                setTempPinDrafts((prev) => ({
                                  ...prev,
                                  [s.number]: e.target.value.replace(/\D/g, '').slice(0, 6),
                                }))
                              }
                              placeholder="임시 숫자 4~6자리"
                              className="w-32 rounded-md border border-[#DCE2DE] bg-white px-2.5 py-1.5 font-mono text-xs text-[#111C1D] focus:border-[#132A2C] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={isBusy || draftVal.length < 4}
                              onClick={() => handleResetStudentPin(s, true)}
                              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md bg-[#132A2C] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3D40] disabled:opacity-40"
                            >
                              <KeyRound className="h-3 w-3" />
                              임시 지정
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResetStudentPin(s, false)}
                            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-[#DCE2DE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3] disabled:opacity-40"
                          >
                            <RotateCcw className="h-3 w-3" />
                            초기값 리셋
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredPinStudents.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#6E7D7E]">
                      조건에 해당하는 학생이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="학생 응답을 삭제할까요?"
        description={
          deleteTarget
            ? `${deleteTarget.aliasName} (${deleteTarget.startDate} ~ ${deleteTarget.endDate}) 응답을 데이터베이스에서 삭제합니다.`
            : ''
        }
        confirmLabel="삭제"
        variant="danger"
        loading={busyId === deleteTarget?.id}
        onConfirm={executeDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={resetAllModalOpen}
        title="전체 학생 비밀번호를 초기화할까요?"
        description="1번~25번 모든 학생의 개인 6자리 비밀번호가 초기 상태로 돌아가며, 다음 로그인 시 6자리 새 비밀번호를 다시 설정하도록 안내됩니다. 기존 체험학습 신청 응답은 삭제되지 않습니다."
        confirmLabel="전체 초기화"
        variant="danger"
        loading={pinBusyNumber === 'all'}
        onConfirm={executeResetAllPins}
        onCancel={() => setResetAllModalOpen(false)}
      />
    </div>
  );
};
