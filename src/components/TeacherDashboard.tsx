import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_EXPERIENTIAL_DAYS,
  SUBMISSION_DRIVE_FOLDER_ID,
  SUBMISSION_DRIVE_FOLDER_URL,
  formatKoreanDate,
  getAllAvailableDates,
  getDateEligibility,
  getDayOfWeekKo,
} from '../shared/academicCalendar';
import { DOC_TYPE_LABELS } from '../lib/documentGenerator';
import {
  downloadDriveFile,
  getDriveAccessToken,
  listDriveFolderFiles,
  signInWithGoogleDrive,
} from '../lib/googleDrive';
import {
  ApplicationRecord,
  ApplicationStatus,
  AuthUser,
  DriveFileItem,
  StudentSummary,
  TeacherDashboardData,
} from '../types/app';
import { ConfirmModal } from './ConfirmModal';

interface TeacherDashboardProps {
  user: AuthUser | null;
  token: string | null;
  data: TeacherDashboardData | null;
  loading: boolean;
  driveConnected: boolean;
  onDriveConnected: () => void;
  onOpenLogin: () => void;
  onRefresh: () => Promise<void>;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  user,
  token,
  data,
  loading,
  driveConnected,
  onDriveConnected,
  onOpenLogin,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'by_student' | 'by_date' | 'settings'>(
    'by_student'
  );
  const [search, setSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState<
    'all' | 'has_apps' | 'pending' | 'low_remaining'
  >('all');
  const [selectedStudentNum, setSelectedStudentNum] = useState<number | null>(null);
  const [decryptMap, setDecryptMap] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Confirm modals
  const [resetTarget, setResetTarget] = useState<StudentSummary | null>(null);
  const [deleteAppTarget, setDeleteAppTarget] = useState<ApplicationRecord | null>(null);

  // Date view state
  const [selectedDateFilter, setSelectedDateFilter] = useState<string | null>(null);

  // Custom blocked date state
  const [newBlockDate, setNewBlockDate] = useState('');
  const [newBlockReason, setNewBlockReason] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    return data.students.filter((s) => {
      const q = search.trim();
      const matchesQuery =
        !q ||
        s.name.includes(q) ||
        String(s.number) === q ||
        s.email.toLowerCase().includes(q.toLowerCase());

      if (!matchesQuery) return false;

      const sApps = data.applications.filter((a) => a.studentNumber === s.number);
      if (studentFilter === 'has_apps') return sApps.length > 0;
      if (studentFilter === 'pending') return sApps.some((a) => a.status === 'pending');
      if (studentFilter === 'low_remaining') return s.remainingDays <= 7;
      return true;
    });
  }, [data, search, studentFilter]);

  const selectedStudent = useMemo(
    () => data?.students.find((s) => s.number === selectedStudentNum) || null,
    [data, selectedStudentNum]
  );

  const selectedStudentApps = useMemo(
    () =>
      data && selectedStudentNum
        ? data.applications.filter((a) => a.studentNumber === selectedStudentNum)
        : [],
    [data, selectedStudentNum]
  );

  const allSchoolDays = useMemo(() => getAllAvailableDates(), []);

  if (!user || user.role !== 'teacher' || !token) {
    return (
      <div className="rounded-xl border border-[#DCE2DE] bg-white p-10 text-center">
        <Users className="mx-auto h-8 w-8 text-[#7A898A]" />
        <h2 className="mt-3 text-lg font-semibold text-[#111C1D]">
          교사 전용 관리 화면입니다
        </h2>
        <p className="mt-1 text-sm text-[#526061]">
          담임교사 계정(<span className="font-mono">junam2@duckshin.net</span>)으로 로그인하면
          개인별 · 날짜별 체험학습 신청 현황과 제출 서류를 관리할 수 있습니다.
        </p>
        <button
          type="button"
          onClick={onOpenLogin}
          className="mt-5 whitespace-nowrap rounded-lg bg-[#132A2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3D40]"
        >
          교사 로그인하기
        </button>
      </div>
    );
  }

  const handleStatusUpdate = async (appId: string, status: ApplicationStatus) => {
    setBusyId(appId);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/teacher/applications/${appId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status,
          teacherNote: noteDrafts[appId] ?? '',
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setFeedback({ type: 'err', text: json.error || '상태 변경 실패' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `신청서 상태가 '${
          status === 'approved' ? '승인' : status === 'rejected' ? '반려' : '대기'
        }'(으)로 변경되었습니다.`,
      });
      await onRefresh();
    } catch {
      setFeedback({ type: 'err', text: '상태 변경 중 오류가 발생했습니다.' });
    } finally {
      setBusyId(null);
    }
  };

  const executeResetPin = async () => {
    if (!resetTarget) return;
    setBusyId(`pin_${resetTarget.number}`);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/teacher/students/${resetTarget.number}/reset-pin`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json();
      if (!resp.ok) {
        setFeedback({ type: 'err', text: json.error || '초기화 실패' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `${resetTarget.number}번 ${resetTarget.name} 학생의 비밀번호가 임시번호(1128)로 초기화되었습니다.`,
      });
    } catch {
      setFeedback({ type: 'err', text: '초기화 요청 중 오류가 발생했습니다.' });
    } finally {
      setBusyId(null);
      setResetTarget(null);
    }
  };

  const executeDeleteApp = async () => {
    if (!deleteAppTarget) return;
    setBusyId(`del_${deleteAppTarget.id}`);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/applications/${deleteAppTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const json = await resp.json();
        setFeedback({ type: 'err', text: json.error || '삭제 실패' });
        return;
      }
      setFeedback({ type: 'ok', text: '신청 내역이 삭제되었습니다.' });
      await onRefresh();
    } catch {
      setFeedback({ type: 'err', text: '삭제 중 오류가 발생했습니다.' });
    } finally {
      setBusyId(null);
      setDeleteAppTarget(null);
    }
  };

  const handleDownloadFile = async (appId: string, fileId: string, fileName: string) => {
    const resp = await fetch(`/api/applications/${appId}/files/${fileId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      setFeedback({ type: 'err', text: '첨부 파일을 내려받지 못했습니다.' });
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportStudentsCsv = () => {
    if (!data) return;
    const headers = [
      '번호',
      '이름',
      '이메일',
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
      s.email,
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
    const headers = ['날짜', '요일', '신청인원', '학생명단'];
    const rows = data.byDate.map((g) => [
      g.date,
      getDayOfWeekKo(g.date),
      g.entries.length,
      `"${g.entries
        .map(
          (e) =>
            `${e.studentNumber}번 ${e.studentName}(${
              e.status === 'approved' ? '승인' : '대기'
            })`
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

  const handleAddBlockedDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockDate || !newBlockReason.trim()) return;
    const resp = await fetch('/api/teacher/blocked-dates', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ date: newBlockDate, reason: newBlockReason.trim() }),
    });
    if (resp.ok) {
      setNewBlockDate('');
      setNewBlockReason('');
      setFeedback({ type: 'ok', text: '결재 불가 일정이 추가되었습니다.' });
      await onRefresh();
    }
  };

  const handleRemoveBlockedDate = async (date: string) => {
    const resp = await fetch(`/api/teacher/blocked-dates/${date}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.ok) {
      await onRefresh();
    }
  };

  const handleLoadSubmissionDrive = async () => {
    setLoadingDrive(true);
    setFeedback(null);
    try {
      let accessToken = getDriveAccessToken();
      if (!accessToken) {
        const res = await signInWithGoogleDrive();
        accessToken = res.accessToken;
        onDriveConnected();
      }
      const files = await listDriveFolderFiles(SUBMISSION_DRIVE_FOLDER_ID, accessToken);
      setDriveFiles(files);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Google Drive 제출 폴더 조회 실패',
      });
    } finally {
      setLoadingDrive(false);
    }
  };

  const pendingCount =
    data?.applications.filter((a) => a.status === 'pending').length ?? 0;
  const applyingStudentCount = new Set(
    data?.applications.filter((a) => a.status !== 'rejected').map((a) => a.studentNumber) ||
      []
  ).size;

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              교사 관리자 ({user.email})
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              3학년 1반 현장체험학습 통합 관리
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-[#F2F5F2] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('by_student')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'by_student'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                개인별 현황
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('by_date')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'by_date'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                날짜별 현황
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === 'settings'
                    ? 'bg-white text-[#111C1D] shadow-xs'
                    : 'text-[#526061] hover:text-[#111C1D]'
                }`}
              >
                학사일정 · Drive
              </button>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] px-3 py-2 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-[#ECEFEA] pt-5 md:grid-cols-4">
          <div>
            <p className="text-xs text-[#6E7D7E]">학급 전체 인원</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {data?.students.length ?? 25}명
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">추가 신청 학생</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#111C1D]">
              {applyingStudentCount}명
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">승인 대기 신청서</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">
              {pendingCount}건
            </p>
          </div>
          <div>
            <p className="text-xs text-[#6E7D7E]">총 신청서 접수</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#132A2C]">
              {data?.applications.length ?? 0}건
            </p>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: 개인별 현황 */}
      {activeTab === 'by_student' && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section
            className={`rounded-xl border border-[#DCE2DE] bg-white p-5 ${
              selectedStudent ? 'lg:col-span-7' : 'lg:col-span-12'
            }`}
          >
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

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#F2F5F2] p-1">
                  {(
                    [
                      ['all', '전체'],
                      ['has_apps', '신청 있음'],
                      ['pending', '승인 대기'],
                      ['low_remaining', '잔여 7일 이하'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStudentFilter(key)}
                      className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        studentFilter === key
                          ? 'bg-white text-[#111C1D] shadow-xs'
                          : 'text-[#526061] hover:text-[#111C1D]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleExportStudentsCsv}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs font-medium text-[#111C1D] hover:bg-[#F4F6F3]"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV 내보내기
                </button>
              </div>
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
                    <th className="py-2.5 px-2 text-right font-semibold">잔여가능</th>
                    <th className="py-2.5 pl-2 text-right font-semibold">접수/서류</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFEA]">
                  {filteredStudents.map((s) => {
                    const sApps = data.applications.filter(
                      (a) => a.studentNumber === s.number
                    );
                    const totalFiles = sApps.reduce((sum, a) => sum + a.files.length, 0);
                    const isSelected = selectedStudentNum === s.number;
                    const hasPending = sApps.some((a) => a.status === 'pending');

                    return (
                      <tr
                        key={s.number}
                        onClick={() =>
                          setSelectedStudentNum(isSelected ? null : s.number)
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#EAF0EF]/80' : 'hover:bg-[#FAFBF9]'
                        }`}
                      >
                        <td className="py-2.5 pr-2 font-mono tabular-nums text-[#526061]">
                          {s.number}
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-[#111C1D]">
                          {s.name}
                          {hasPending && (
                            <span className="ml-1.5 text-[11px] font-medium text-amber-700">
                              (대기)
                            </span>
                          )}
                        </td>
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
                          className={`py-2.5 px-2 text-right font-mono font-semibold tabular-nums ${
                            s.remainingDays <= 6 ? 'text-amber-700' : 'text-[#111C1D]'
                          }`}
                        >
                          {s.remainingDays} / {MAX_EXPERIENTIAL_DAYS}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-[#526061]">
                          {sApps.length > 0
                            ? `${sApps.length}건 · 서류 ${totalFiles}/${sApps.length * 3}`
                            : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Right Student Detail Drawer */}
          {selectedStudent && (
            <section className="rounded-xl border border-[#DCE2DE] bg-white p-6 lg:col-span-5 space-y-5">
              <div className="flex items-start justify-between border-b border-[#ECEFEA] pb-4">
                <div>
                  <p className="font-mono text-xs text-[#526061]">
                    {selectedStudent.number}번 · {selectedStudent.email}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#111C1D]">
                    {selectedStudent.name} 학생 상세 현황
                  </h2>
                  <p className="mt-1 text-xs text-[#526061] tabular-nums">
                    기존 {selectedStudent.baseUsedDays}일 + 금회{' '}
                    {selectedStudent.pendingDays + selectedStudent.approvedDays}일 = 총{' '}
                    {selectedStudent.activeUsedDays}일 (잔여 {selectedStudent.remainingDays}일)
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setResetTarget(selectedStudent)}
                    title="비밀번호를 임시번호 1128로 초기화"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE2DE] px-2.5 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    PIN 초기화
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStudentNum(null)}
                    className="rounded-lg p-1.5 text-[#6E7D7E] hover:bg-[#F4F6F3]"
                    aria-label="닫기"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {selectedStudentApps.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#DCE2DE] bg-[#FAFBF9] p-6 text-center text-xs text-[#6E7D7E]">
                  아직 신규 체험학습 신청 내역이 없습니다.
                </div>
              ) : (
                <div className="space-y-4">
                  {selectedStudentApps.map((app) => {
                    const showPlain = !!decryptMap[app.id];
                    const pii =
                      showPlain && app.piiDecrypted ? app.piiDecrypted : app.piiMasked;

                    return (
                      <div
                        key={app.id}
                        className="rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-medium text-[#526061]">
                              신청서 {app.sheetNumber}/{app.totalSheetsInBatch} ·{' '}
                              <span
                                className={
                                  app.status === 'approved'
                                    ? 'font-semibold text-emerald-700'
                                    : app.status === 'rejected'
                                    ? 'font-semibold text-red-700'
                                    : 'font-semibold text-amber-700'
                                }
                              >
                                {app.status === 'approved'
                                  ? '승인됨'
                                  : app.status === 'rejected'
                                  ? '반려됨'
                                  : '승인 대기'}
                              </span>
                            </p>
                            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#111C1D]">
                              {app.startDate} ~ {app.endDate} ({app.days}일)
                            </p>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setDecryptMap((m) => ({ ...m, [app.id]: !m[app.id] }))
                              }
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#DCE2DE] bg-white px-2 py-1 text-[11px] font-medium text-[#334243] hover:bg-[#F4F6F3]"
                            >
                              {showPlain ? (
                                <>
                                  <EyeOff className="h-3 w-3" />
                                  가리기
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" />
                                  복호화
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteAppTarget(app)}
                              className="rounded-md border border-red-200 bg-white p-1 text-red-700 hover:bg-red-50"
                              aria-label="삭제"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-md border border-[#ECEFEA] bg-white p-3 text-xs">
                          <div>
                            <span className="text-[#6E7D7E]">학생 연락처</span>
                            <p className="font-mono text-[#111C1D]">{pii.studentPhone}</p>
                          </div>
                          <div>
                            <span className="text-[#6E7D7E]">
                              보호자 ({pii.emergencyRelation})
                            </span>
                            <p className="text-[#111C1D]">
                              {pii.parentName} ({pii.parentPhone})
                            </p>
                          </div>
                          <div className="col-span-2">
                            <span className="text-[#6E7D7E]">장소 / 목적</span>
                            <p className="font-medium text-[#111C1D]">{pii.destination}</p>
                            <p className="text-[#526061]">{pii.purpose}</p>
                          </div>
                        </div>

                        {/* Attached 3 docs */}
                        <div className="space-y-1.5 text-xs">
                          <p className="font-semibold text-[#334243]">
                            첨부 서류 ({app.files.length}/3종)
                          </p>
                          {(['application', 'pledge', 'report'] as const).map((dt) => {
                            const f = app.files.find((item) => item.docType === dt);
                            return (
                              <div
                                key={dt}
                                className="flex items-center justify-between rounded-md border border-[#ECEFEA] bg-white px-2.5 py-1.5"
                              >
                                <span className="font-medium text-[#334243]">
                                  {DOC_TYPE_LABELS[dt].title}
                                </span>
                                {f ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDownloadFile(app.id, f.id, f.originalName)
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#132A2C] hover:underline"
                                    >
                                      <Download className="h-3 w-3" />
                                      내려받기
                                    </button>
                                    {f.driveWebViewLink && (
                                      <a
                                        href={f.driveWebViewLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-0.5 text-[11px] text-[#526061] hover:underline"
                                      >
                                        Drive
                                        <ExternalLink className="h-2.5 w-2.5" />
                                      </a>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-[#8E9B9C]">미첨부</span>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Approval controls */}
                        <div className="space-y-2 border-t border-[#ECEFEA] pt-2.5">
                          <input
                            type="text"
                            value={noteDrafts[app.id] ?? app.teacherNote ?? ''}
                            onChange={(e) =>
                              setNoteDrafts((d) => ({ ...d, [app.id]: e.target.value }))
                            }
                            placeholder="교사 확인 메모 입력 (선택)"
                            className="w-full rounded-md border border-[#DCE2DE] bg-white px-2.5 py-1.5 text-xs text-[#111C1D] focus:border-[#132A2C] focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => handleStatusUpdate(app.id, 'approved')}
                              className="flex-1 inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md bg-[#132A2C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                              승인
                            </button>
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => handleStatusUpdate(app.id, 'rejected')}
                              className="flex-1 whitespace-nowrap rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              반려
                            </button>
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() => handleStatusUpdate(app.id, 'pending')}
                              className="whitespace-nowrap rounded-md border border-[#DCE2DE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#526061] hover:bg-[#F4F6F3] disabled:opacity-50"
                            >
                              대기
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 2: 날짜별 현황 */}
      {activeTab === 'by_date' && data && (
        <div className="space-y-6">
          <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEFEA] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#111C1D]">
                  날짜별 체험학습 신청 현황 (2026년 12월 가능일 기준)
                </h2>
                <p className="mt-0.5 text-xs text-[#526061]">
                  날짜를 클릭하면 해당 일자에 체험학습을 신청한 학생 명단만 모아볼 수 있습니다.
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

            {/* Available school days compact selector grid */}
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
                    onClick={() =>
                      setSelectedDateFilter(isSelected ? null : dateStr)
                    }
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
                        ? group!.entries.map((e) => e.studentName).join(', ')
                        : '신청 없음'}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Detailed Date-by-Date Table */}
            <div className="mt-6 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE2DE] text-[#526061]">
                    <th className="py-2.5 pr-3 font-semibold">날짜</th>
                    <th className="py-2.5 px-3 font-semibold">신청 인원</th>
                    <th className="py-2.5 pl-3 font-semibold">체험학습 신청 학생 명단 (기간 · 상태)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEFEA]">
                  {data.byDate
                    .filter(
                      (g) => !selectedDateFilter || g.date === selectedDateFilter
                    )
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
                              <button
                                key={`${group.date}_${entry.applicationId}`}
                                type="button"
                                onClick={() => {
                                  setSelectedStudentNum(entry.studentNumber);
                                  setActiveTab('by_student');
                                }}
                                className="inline-flex items-center gap-1 text-xs text-[#111C1D] hover:underline"
                              >
                                <span className="font-mono text-[#526061]">
                                  {entry.studentNumber}번
                                </span>
                                <span className="font-semibold">
                                  {entry.studentName}
                                </span>
                                <span
                                  className={`text-[11px] ${
                                    entry.status === 'approved'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  ({entry.status === 'approved' ? '승인' : '대기'})
                                </span>
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  {data.byDate.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-[#6E7D7E]">
                        아직 접수된 날짜별 체험학습 신청 내역이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: 학사일정 · Drive */}
      {activeTab === 'settings' && data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-[#DCE2DE] bg-white p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#111C1D]">
                추가 결재 불가 일정 관리
              </h2>
              <p className="mt-1 text-xs text-[#526061]">
                기본 학사일정(기말고사, 성적확인, 12.18 수시발표, 12.23 하람제, 12.24 방학식, 1.19~20 졸업식) 외에
                추가 제한일을 등록할 수 있습니다.
              </p>
            </div>

            <form onSubmit={handleAddBlockedDate} className="flex flex-wrap gap-2">
              <input
                type="date"
                required
                value={newBlockDate}
                onChange={(e) => setNewBlockDate(e.target.value)}
                className="rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-xs text-[#111C1D]"
              />
              <input
                type="text"
                required
                value={newBlockReason}
                onChange={(e) => setNewBlockReason(e.target.value)}
                placeholder="사유 입력 (예: 학교 행사)"
                className="flex-1 min-w-[160px] rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 text-xs text-[#111C1D]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-[#132A2C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3D40]"
              >
                <Plus className="h-3.5 w-3.5" />
                추가
              </button>
            </form>

            <div className="divide-y divide-[#ECEFEA] border-t border-[#ECEFEA] pt-2 text-xs">
              {data.customBlockedDates.length === 0 ? (
                <p className="py-4 text-center text-[#6E7D7E]">
                  추가로 등록된 결재 불가 일정이 없습니다.
                </p>
              ) : (
                data.customBlockedDates.map((b) => (
                  <div key={b.date} className="flex items-center justify-between py-2.5">
                    <div>
                      <span className="font-mono font-semibold text-[#111C1D]">
                        {b.date}
                      </span>
                      <span className="mx-2 text-[#8E9B9C]">·</span>
                      <span className="text-[#526061]">{b.reason}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlockedDate(b.date)}
                      className="text-red-700 hover:underline"
                    >
                      삭제
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl border border-[#DCE2DE] bg-white p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#111C1D]">
                  Google Drive 제출 서류 보관함
                </h2>
                <p className="mt-1 text-xs text-[#526061]">
                  학생들이 업로드한 제출 양식을 앱 안에서 바로 확인하거나 내려받을 수 있습니다.
                </p>
              </div>
              <a
                href={SUBMISSION_DRIVE_FOLDER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE2DE] px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Drive 열기
              </a>
            </div>

            <button
              type="button"
              onClick={handleLoadSubmissionDrive}
              disabled={loadingDrive}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-[#132A2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
            >
              <Calendar className="h-3.5 w-3.5" />
              {loadingDrive
                ? '목록 불러오는 중...'
                : driveConnected
                ? '제출 Drive 파일 목록 새로고침'
                : 'Google Drive 연결하고 제출 파일 보기'}
            </button>

            <div className="divide-y divide-[#ECEFEA] border-t border-[#ECEFEA] pt-2 text-xs">
              {driveFiles.length === 0 ? (
                <p className="py-4 text-center text-[#6E7D7E]">
                  버튼을 눌러 Google Drive 제출 폴더의 업로드 현황을 불러오세요.
                </p>
              ) : (
                driveFiles.map((f) => (
                  <div key={f.id} className="flex items-center justify-between py-2.5 gap-2">
                    <span className="truncate font-medium text-[#111C1D]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const tok = getDriveAccessToken();
                        if (tok) downloadDriveFile(f.id, f.name, f.mimeType, tok);
                      }}
                      className="shrink-0 font-semibold text-[#132A2C] hover:underline"
                    >
                      내려받기
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      <ConfirmModal
        open={!!resetTarget}
        title="학생 비밀번호를 초기화할까요?"
        description={
          resetTarget
            ? `${resetTarget.number}번 ${resetTarget.name} 학생의 6자리 비밀번호를 초기 임시번호(1128)로 재설정합니다. 다음 로그인 시 새 6자리 숫자를 다시 설정해야 합니다.`
            : ''
        }
        confirmLabel="1128로 초기화"
        loading={!!busyId?.startsWith('pin_')}
        onConfirm={executeResetPin}
        onCancel={() => setResetTarget(null)}
      />

      <ConfirmModal
        open={!!deleteAppTarget}
        title="학생 신청 내역을 삭제할까요?"
        description={
          deleteAppTarget
            ? `${deleteAppTarget.studentName} 학생의 ${deleteAppTarget.startDate} ~ ${deleteAppTarget.endDate} 신청서와 첨부 파일이 영구 삭제됩니다.`
            : ''
        }
        confirmLabel="삭제"
        variant="danger"
        loading={!!busyId?.startsWith('del_')}
        onConfirm={executeDeleteApp}
        onCancel={() => setDeleteAppTarget(null)}
      />
    </div>
  );
};
