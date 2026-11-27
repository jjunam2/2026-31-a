import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  CalendarDays,
  FileText,
  LayoutGrid,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { HelpModal } from './components/HelpModal';
import { LoginModal } from './components/LoginModal';
import { MyApplications } from './components/MyApplications';
import { ScheduleSelector } from './components/ScheduleSelector';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TemplatesView } from './components/TemplatesView';
import { initGoogleAuth, signOutGoogle } from './lib/googleDrive';
import {
  ApplicationRecord,
  AuthUser,
  StudentSummary,
  TeacherDashboardData,
} from './types/app';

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

  // Auth & Session (held strictly in memory)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [student, setStudent] = useState<StudentSummary | null>(null);
  const [myApplications, setMyApplications] = useState<ApplicationRecord[]>([]);

  // Teacher dashboard state
  const [teacherData, setTeacherData] = useState<TeacherDashboardData | null>(null);
  const [teacherLoading, setTeacherLoading] = useState(false);

  // Public calendar overview
  const [customBlockedDates, setCustomBlockedDates] = useState<
    { date: string; reason: string }[]
  >([]);

  // Google Drive connection state
  const [driveConnected, setDriveConnected] = useState(false);

  // Modals
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginMode, setLoginMode] = useState<'login' | 'force_pin'>('login');
  const [helpOpen, setHelpOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const fetchCalendarOverview = useCallback(async () => {
    try {
      const resp = await fetch('/api/calendar/overview');
      if (resp.ok) {
        const json = await resp.json();
        const custom = (json.blockedDates || []).filter(
          (b: { isCustom?: boolean }) => b.isCustom
        );
        setCustomBlockedDates(custom);
      }
    } catch {
      // ignore initial overview failure
    }
  }, []);

  const fetchMyData = useCallback(async (authToken: string) => {
    const resp = await fetch('/api/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (resp.ok) {
      const data = await resp.json();
      setUser(data.user);
      setStudent(data.student || null);
      setMyApplications(data.applications || []);
    }
  }, []);

  const fetchTeacherDashboard = useCallback(async (authToken: string) => {
    setTeacherLoading(true);
    try {
      const resp = await fetch('/api/teacher/dashboard', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as TeacherDashboardData;
        setTeacherData(data);
        setCustomBlockedDates(data.customBlockedDates || []);
      }
    } finally {
      setTeacherLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCalendarOverview();
    const unsub = initGoogleAuth((_fbUser, driveTok) => {
      setDriveConnected(Boolean(driveTok));
    });
    return () => unsub();
  }, [fetchCalendarOverview]);

  const handleLoginSuccess = async (payload: {
    token: string;
    user: AuthUser;
    student: StudentSummary | null;
    driveAccessToken?: string | null;
  }) => {
    setToken(payload.token);
    setUser(payload.user);
    setStudent(payload.student);
    if (payload.driveAccessToken) {
      setDriveConnected(true);
    }

    if (payload.user.role === 'teacher') {
      setActiveView('teacher');
      await fetchTeacherDashboard(payload.token);
    } else {
      await fetchMyData(payload.token);
      if (payload.user.mustChangePassword) {
        setLoginMode('force_pin');
        setLoginModalOpen(true);
      }
    }
  };

  const executeLogout = async () => {
    setToken(null);
    setUser(null);
    setStudent(null);
    setMyApplications([]);
    setTeacherData(null);
    setDriveConnected(false);
    await signOutGoogle().catch(() => undefined);
    setLogoutConfirmOpen(false);
    setActiveView('schedule');
  };

  const openLogin = () => {
    if (user?.mustChangePassword) {
      setLoginMode('force_pin');
    } else {
      setLoginMode('login');
    }
    setLoginModalOpen(true);
  };

  const navigateTo = (view: NavView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#132A2C] text-white">
      <div>
        {/* Brand Block matching screenshot */}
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

        {/* Navigation Links */}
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
                {myApplications.length}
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

      {/* Bottom Authenticated Account Info */}
      <div className="border-t border-[#264042] p-4">
        {user ? (
          <div className="space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-white">
                {user.role === 'student' && user.studentNumber
                  ? `${user.studentNumber}번 ${user.name}`
                  : user.name}
              </p>
              <p className="truncate font-mono text-[11px] text-[#98AEAC]">{user.email}</p>
            </div>
            {user.mustChangePassword && (
              <button
                type="button"
                onClick={openLogin}
                className="w-full rounded-md bg-amber-500/20 px-2.5 py-1.5 text-left text-[11px] font-medium text-amber-200 hover:bg-amber-500/30"
              >
                6자리 비밀번호 설정 필요
              </button>
            )}
            <button
              type="button"
              onClick={() => setLogoutConfirmOpen(true)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#304C4E] px-3 py-1.5 text-xs font-medium text-[#D5E0DE] hover:bg-[#1C3638]"
            >
              <LogOut className="h-3.5 w-3.5" />
              로그아웃
            </button>
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed text-[#8CA3A1]">
            학교 이메일 또는 Google 계정으로 로그인하여 신청 일정을 등록하세요.
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8F9F7] text-[#111C1D]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[248px] shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Sidebar Drawer */}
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

      {/* Right Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Top Header Bar */}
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

            {user ? (
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111C1D] hover:bg-[#F4F6F3]"
              >
                {user.name} · 로그아웃
              </button>
            ) : (
              <button
                type="button"
                onClick={openLogin}
                className="whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-4 py-1.5 text-xs font-semibold text-[#111C1D] hover:bg-[#F4F6F3]"
              >
                로그인
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1220px] flex-1 p-5 lg:p-8">
          {activeView === 'schedule' && (
            <ScheduleSelector
              user={user}
              student={student}
              token={token}
              customBlockedDates={customBlockedDates}
              onOpenLogin={openLogin}
              onSubmitted={async (updatedStudent) => {
                if (updatedStudent) setStudent(updatedStudent);
                if (token) await fetchMyData(token);
                setActiveView('applications');
              }}
            />
          )}

          {activeView === 'applications' && (
            <MyApplications
              user={user}
              student={student}
              token={token}
              applications={myApplications}
              driveConnected={driveConnected}
              onDriveConnected={() => setDriveConnected(true)}
              onOpenLogin={openLogin}
              onGoToSelector={() => setActiveView('schedule')}
              onRefreshData={async () => {
                if (token) await fetchMyData(token);
              }}
            />
          )}

          {activeView === 'templates' && (
            <TemplatesView
              driveConnected={driveConnected}
              onDriveConnected={() => setDriveConnected(true)}
            />
          )}

          {activeView === 'teacher' && (
            <TeacherDashboard
              user={user}
              token={token}
              data={teacherData}
              loading={teacherLoading}
              driveConnected={driveConnected}
              onDriveConnected={() => setDriveConnected(true)}
              onOpenLogin={openLogin}
              onRefresh={async () => {
                if (token) await fetchTeacherDashboard(token);
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <LoginModal
        open={loginModalOpen}
        initialMode={loginMode}
        activeToken={token}
        activeUser={user}
        onClose={() => setLoginModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        onPinUpdated={async () => {
          if (token) await fetchMyData(token);
        }}
      />

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <ConfirmModal
        open={logoutConfirmOpen}
        title="로그아웃 하시겠습니까?"
        description="현재 세션을 종료하고 로그아웃합니다. 작성 중인 선택 내역은 초기화될 수 있습니다."
        confirmLabel="로그아웃"
        onConfirm={executeLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
}
