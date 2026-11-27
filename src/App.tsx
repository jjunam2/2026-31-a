import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  CalendarDays,
  FileText,
  LayoutGrid,
  Menu,
  X,
} from 'lucide-react';
import { HelpModal } from './components/HelpModal';
import { MyApplications } from './components/MyApplications';
import { ScheduleSelector } from './components/ScheduleSelector';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TemplatesView } from './components/TemplatesView';
import { FieldtripResponse, StudentSessionInfo, TeacherResponsesPayload } from './types/app';

type NavView = 'schedule' | 'applications' | 'templates' | 'teacher';

const VIEW_LABELS: Record<NavView, string> = {
  schedule: '일정 선택하기',
  applications: '나의 신청 내역',
  templates: '서류 양식 받기',
  teacher: '교사 관리',
};

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('schedule');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Logged-in student session (selected student number + 6-digit PIN status)
  const [studentSession, setStudentSession] = useState<StudentSessionInfo | null>(null);

  // Student's own session responses (loaded from /api/responses/mine via HttpOnly cookie)
  const [myResponses, setMyResponses] = useState<FieldtripResponse[]>([]);
  const [myLoading, setMyLoading] = useState(false);
  const [myError, setMyError] = useState<string | null>(null);

  // Teacher session state (protected HttpOnly cookie backed by TEACHER_PASSWORD Secret)
  const [teacherAuthenticated, setTeacherAuthenticated] = useState(false);
  const [teacherData, setTeacherData] = useState<TeacherResponsesPayload | null>(null);
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [teacherError, setTeacherError] = useState<string | null>(null);

  const fetchStudentSession = useCallback(async () => {
    try {
      const resp = await fetch('/api/student/session', { credentials: 'same-origin' });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('application/json')) return;
      const json = (await resp.json()) as {
        authenticated?: boolean;
        student?: StudentSessionInfo | null;
      };
      setStudentSession(json.authenticated && json.student ? json.student : null);
    } catch {
      // ignore initial check failure
    }
  }, []);

  const fetchMyResponses = useCallback(async () => {
    setMyLoading(true);
    setMyError(null);
    try {
      const resp = await fetch('/api/responses/mine', { credentials: 'same-origin' });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setMyError(
          '데이터베이스(Cloudflare D1)와 연결된 Worker API에 접속할 수 없습니다.'
        );
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        responses?: FieldtripResponse[];
      };
      if (!resp.ok) {
        setMyError(data.error || '내 응답을 불러오지 못했습니다.');
        return;
      }
      setMyResponses(data.responses || []);
    } catch {
      setMyError('서버 연결 오류로 내 신청 내역을 불러오지 못했습니다.');
    } finally {
      setMyLoading(false);
    }
  }, []);

  const fetchTeacherResponses = useCallback(async () => {
    setTeacherLoading(true);
    setTeacherError(null);
    try {
      const resp = await fetch('/api/teacher/responses', { credentials: 'same-origin' });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setTeacherError('Worker API와 연결되지 않았습니다.');
        return;
      }
      const data = (await resp.json()) as { error?: string } & TeacherResponsesPayload;
      if (resp.status === 401) {
        setTeacherAuthenticated(false);
        setTeacherData(null);
        return;
      }
      if (!resp.ok) {
        setTeacherError(data.error || '교사 데이터를 불러오지 못했습니다.');
        return;
      }
      setTeacherAuthenticated(true);
      setTeacherData(data as TeacherResponsesPayload);
    } catch {
      setTeacherError('교사 데이터 조회 중 네트워크 오류가 발생했습니다.');
    } finally {
      setTeacherLoading(false);
    }
  }, []);

  const checkTeacherSession = useCallback(async () => {
    try {
      const resp = await fetch('/api/teacher/session', { credentials: 'same-origin' });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('application/json')) return;
      const json = (await resp.json()) as { authenticated?: boolean };
      if (json.authenticated) {
        setTeacherAuthenticated(true);
        await fetchTeacherResponses();
      }
    } catch {
      // ignore initial check failure
    }
  }, [fetchTeacherResponses]);

  useEffect(() => {
    fetchStudentSession();
    fetchMyResponses();
    checkTeacherSession();
  }, [fetchStudentSession, fetchMyResponses, checkTeacherSession]);

  const handleStudentSessionUpdated = useCallback(
    async (student: StudentSessionInfo | null) => {
      setStudentSession(student);
      await fetchMyResponses();
    },
    [fetchMyResponses]
  );

  const handleTeacherLogout = async () => {
    try {
      await fetch('/api/teacher/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } finally {
      setTeacherAuthenticated(false);
      setTeacherData(null);
      setTeacherError(null);
    }
  };

  const navigateTo = (view: NavView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#132A2C] text-white">
      <div>
        <div className="px-5 pt-6 pb-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F3F5EC] text-[#132A2C]">
              <ArrowUpRight className="h-5 w-5 stroke-[2.25]" />
            </div>
            <div className="leading-tight">
              <div className="text-[13px] font-medium text-[#D5E0DE]">체험학습</div>
              <div className="text-xl font-bold tracking-tight text-white">길잡이</div>
            </div>
          </div>
          <p className="mt-4 text-xs font-medium text-[#A4B7B5]">
            덕신고등학교 · 3학년 1반
          </p>
        </div>

        <div className="px-3 pt-2">
          <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-[#6F8785]">
            MY SCHOOL LIFE
          </p>
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => navigateTo('schedule')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'schedule'
                  ? 'bg-[#2C4446] text-white'
                  : 'text-[#C8D5D4] hover:bg-[#1C3638] hover:text-white'
              }`}
            >
              <CalendarDays className="h-4 w-4 shrink-0" />
              <span>일정 선택하기</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('applications')}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'applications'
                  ? 'bg-[#2C4446] text-white'
                  : 'text-[#C8D5D4] hover:bg-[#1C3638] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <FileText className="h-4 w-4 shrink-0" />
                <span>나의 신청 내역</span>
              </span>
              <span className="flex h-5 min-w-5 items-center justify-center rounded-md bg-[#2A4244] px-1.5 font-mono text-xs tabular-nums text-[#E2ECEB]">
                {myResponses.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo('templates')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'templates'
                  ? 'bg-[#2C4446] text-white'
                  : 'text-[#C8D5D4] hover:bg-[#1C3638] hover:text-white'
              }`}
            >
              <ArrowDown className="h-4 w-4 shrink-0" />
              <span>서류 양식 받기</span>
            </button>
          </nav>

          <div className="my-5 border-t border-[#264042]" />

          <button
            type="button"
            onClick={() => navigateTo('teacher')}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              activeView === 'teacher'
                ? 'bg-[#2C4446] text-white'
                : 'text-[#C8D5D4] hover:bg-[#1C3638] hover:text-white'
            }`}
          >
            <LayoutGrid className="h-4 w-4 shrink-0" />
            <span>교사 관리</span>
          </button>
        </div>
      </div>

      <div className="border-t border-[#264042] p-4">
        <p className="text-[11px] leading-relaxed text-[#8CA3A1]">
          {teacherAuthenticated
            ? '교사 관리 세션이 연결되어 있습니다.'
            : studentSession
            ? `3학년 1반 ${studentSession.number}번 로그인 중 (잔여 ${studentSession.remainingDays}일)`
            : '학급 번호를 선택해 로그인한 뒤 일정을 제출하고, 교사 관리에서 응답을 확인할 수 있습니다.'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8F9F7] text-[#111C1D]">
      <aside className="hidden w-[248px] shrink-0 lg:block">{sidebarContent}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-[260px] max-w-[80vw]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-4 rounded-lg p-1.5 text-white/80 hover:bg-white/10"
              aria-label="메뉴 닫기"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-[#ECEFEA] bg-white px-5 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#DCE2DE] p-2 text-[#334243] lg:hidden"
              aria-label="메뉴 열기"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav className="flex items-center gap-2.5 text-xs text-[#6E7D7E] truncate">
              <span className="whitespace-nowrap">학교생활</span>
              <span aria-hidden="true">/</span>
              <span className="whitespace-nowrap">체험학습</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-[#111C1D] whitespace-nowrap">
                {VIEW_LABELS[activeView]}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="whitespace-nowrap shrink-0 text-xs font-medium text-[#526061] hover:text-[#111C1D] hover:underline"
            >
              학생 신청 도우미
            </button>

            <button
              type="button"
              onClick={() => navigateTo('teacher')}
              className="whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-4 py-1.5 text-xs font-semibold text-[#111C1D] hover:bg-[#F4F6F3]"
            >
              {teacherAuthenticated ? '교사 관리 중' : '교사 로그인'}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1220px] flex-1 p-5 lg:p-8">
          {activeView === 'schedule' && (
            <ScheduleSelector
              studentSession={studentSession}
              onSessionUpdated={handleStudentSessionUpdated}
              onSubmitted={async (_saved, updatedStudent) => {
                if (updatedStudent) {
                  setStudentSession(updatedStudent);
                }
                await fetchMyResponses();
                setActiveView('applications');
              }}
            />
          )}

          {activeView === 'applications' && (
            <MyApplications
              studentSession={studentSession}
              responses={myResponses}
              loading={myLoading}
              error={myError}
              onGoToSelector={() => setActiveView('schedule')}
              onRefresh={async () => {
                await fetchStudentSession();
                await fetchMyResponses();
              }}
              onStudentUpdated={(updated) => setStudentSession(updated)}
            />
          )}

          {activeView === 'templates' && <TemplatesView />}

          {activeView === 'teacher' && (
            <TeacherDashboard
              authenticated={teacherAuthenticated}
              data={teacherData}
              loading={teacherLoading}
              error={teacherError}
              onLoginSuccess={async () => {
                setTeacherAuthenticated(true);
                await fetchTeacherResponses();
              }}
              onLogout={handleTeacherLogout}
              onRefresh={fetchTeacherResponses}
            />
          )}
        </main>
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
