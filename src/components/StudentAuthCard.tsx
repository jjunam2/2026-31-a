import React, { useState } from 'react';
import { CheckCircle2, KeyRound, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { StudentSessionInfo } from '../types/app';

interface StudentAuthCardProps {
  student: StudentSessionInfo | null;
  onSessionUpdated: (student: StudentSessionInfo | null) => Promise<void>;
}

export const StudentAuthCard: React.FC<StudentAuthCardProps> = ({
  student,
  onSessionUpdated,
}) => {
  const [selectedNumber, setSelectedNumber] = useState('1');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [showChangeForm, setShowChangeForm] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setPinSuccess(null);

    if (!selectedNumber) {
      setLoginError('먼저 본인의 학급 번호(1번~25번)를 선택해 주세요.');
      return;
    }
    if (!password.trim()) {
      setLoginError('비밀번호를 입력해 주세요.');
      return;
    }

    setLoginBusy(true);
    try {
      const resp = await fetch('/api/student/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentNumber: Number(selectedNumber),
          password: password.trim(),
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setLoginError(
          'Worker/D1 서버가 연결되지 않아 로그인할 수 없습니다. Cloudflare Worker 환경에서 실행해 주세요.'
        );
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        authenticated?: boolean;
        student?: StudentSessionInfo;
      };
      if (!resp.ok || !data.authenticated || !data.student) {
        setLoginError(data.error || '로그인에 실패했습니다.');
        return;
      }
      setPassword('');
      await onSessionUpdated(data.student);
    } catch {
      setLoginError('서버 연결 오류로 로그인에 실패했습니다.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinSuccess(null);

    if (!/^\d{6}$/.test(newPin)) {
      setPinError('새 비밀번호는 반드시 숫자 6자리로 입력해 주세요.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('입력한 6자리 비밀번호가 서로 일치하지 않습니다.');
      return;
    }

    setPinBusy(true);
    try {
      const resp = await fetch('/api/student/change-pin', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPin: student?.mustChangePin ? '' : currentPin.trim(),
          newPin,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setPinError('Worker/D1 서버와 연결되지 않았습니다.');
        return;
      }
      const data = (await resp.json()) as {
        error?: string;
        ok?: boolean;
        student?: StudentSessionInfo;
      };
      if (!resp.ok || !data.ok || !data.student) {
        setPinError(data.error || '비밀번호 설정에 실패했습니다.');
        return;
      }
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setShowChangeForm(false);
      setPinSuccess('개인 6자리 숫자 비밀번호가 안전하게 저장되었습니다.');
      await onSessionUpdated(data.student);
    } catch {
      setPinError('비밀번호 저장 중 오류가 발생했습니다.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/student/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => undefined);
    setPinSuccess(null);
    setShowChangeForm(false);
    await onSessionUpdated(null);
  };

  // Not logged in: show student number selector + login guide
  if (!student) {
    return (
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-2.5">
            <p className="text-xs font-medium text-[#526061]">
              1단계 · 학생 본인 확인
            </p>
            <h2 className="text-lg font-bold text-[#111C1D]">
              학생 번호 선택 및 로그인 안내
            </h2>
            <ol className="space-y-1.5 text-xs leading-relaxed text-[#526061]">
              <li>
                <strong className="text-[#111C1D]">1) 번호 선택:</strong> 아래 목록에서 본인 학급 번호(1번~25번)를 선택합니다.
              </li>
              <li>
                <strong className="text-[#111C1D]">2) 비밀번호 입력:</strong> 처음 로그인할 때는 담임선생님이 안내한 초기 비밀번호를 입력하고, 이후에는 본인이 정한 6자리 숫자를 입력합니다.
              </li>
              <li>
                <strong className="text-[#111C1D]">3) 6자리 비밀번호 설정:</strong> 첫 로그인 직후 본인만 아는 숫자 6자리로 변경해야 신청 일정을 제출할 수 있습니다.
              </li>
            </ol>
          </div>

          <form
            onSubmit={handleLogin}
            className="lg:col-span-6 flex flex-col justify-center space-y-3 rounded-lg border border-[#ECEFEA] bg-[#FAFBF9] p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  학급 번호 선택
                </label>
                <select
                  required
                  value={selectedNumber}
                  onChange={(e) => setSelectedNumber(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE2DE] bg-white px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:outline-none"
                >
                  <option value="">번호 선택 (1~25번)</option>
                  {Array.from({ length: 25 }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={String(num)}>
                      3학년 1반 {num}번
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#334243]">
                  비밀번호
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="초기 비번 또는 6자리 숫자"
                  className="w-full rounded-lg border border-[#DCE2DE] bg-white px-3 py-2 text-sm text-[#111C1D] focus:border-[#132A2C] focus:outline-none"
                />
              </div>
            </div>

            {loginError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#132A2C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {loginBusy ? '로그인 확인 중...' : '선택한 번호로 로그인'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  // Logged in & MUST set 6-digit PIN
  if (student.mustChangePin) {
    return (
      <section className="rounded-xl border border-amber-300 bg-white p-6">
        <div className="flex items-start gap-3 border-b border-[#ECEFEA] pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-800">
                3학년 1반 {student.number}번 로그인됨 · 필수 보안 절차
              </p>
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-medium text-[#526061] hover:underline"
              >
                다른 번호로 로그인
              </button>
            </div>
            <h2 className="mt-1 text-lg font-bold text-[#111C1D]">
              본인의 6자리 숫자 비밀번호를 설정해 주세요
            </h2>
            <p className="mt-1 text-xs text-[#526061]">
              초기 비밀번호(또는 교사가 초기화한 임시 번호)로 로그인하셨습니다. 다른 사람이 내 일정을 보지
              못하도록 <strong>숫자 6자리</strong> 비밀번호를 새로 지정한 뒤 체험학습을 신청할 수 있습니다.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePin} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334243]">
              새 비밀번호 (숫자 6자리)
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="예: 482910"
              className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 font-mono text-sm tracking-[0.2em] text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#334243]">
              6자리 비밀번호 확인
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="한 번 더 입력"
              className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 font-mono text-sm tracking-[0.2em] text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={pinBusy}
            className="whitespace-nowrap rounded-lg bg-[#132A2C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
          >
            {pinBusy ? '저장 중...' : '6자리 비번 저장하고 시작'}
          </button>
        </form>

        {pinError && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
            {pinError}
          </div>
        )}
      </section>
    );
  }

  // Logged in & 6-digit PIN configured
  return (
    <section className="rounded-xl border border-[#DCE2DE] bg-white p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <p className="text-sm font-semibold text-[#111C1D]">
              3학년 1반 {student.number}번 로그인 완료
            </p>
            <p className="text-xs text-[#526061] tabular-nums">
              6자리 개인 비밀번호 설정됨 · 기존 사용 {student.baseUsedDays}일 · 금회 신청{' '}
              {student.submittedDays}일 · 잔여 가능 {student.remainingDays}일
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowChangeForm((v) => !v);
              setPinError(null);
              setPinSuccess(null);
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            6자리 비번 변경
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE2DE] bg-white px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
          >
            <LogOut className="h-3.5 w-3.5" />
            로그아웃
          </button>
        </div>
      </div>

      {pinSuccess && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
          {pinSuccess}
        </div>
      )}

      {showChangeForm && (
        <form
          onSubmit={handleChangePin}
          className="mt-4 grid grid-cols-1 gap-3 border-t border-[#ECEFEA] pt-4 sm:grid-cols-4 sm:items-end"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334243]">
              현재 6자리 비번
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 font-mono text-xs text-[#111C1D]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334243]">
              새 6자리 숫자
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 font-mono text-xs text-[#111C1D]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334243]">
              새 6자리 확인
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3 py-2 font-mono text-xs text-[#111C1D]"
            />
          </div>
          <button
            type="submit"
            disabled={pinBusy}
            className="whitespace-nowrap rounded-lg bg-[#132A2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3D40] disabled:opacity-50"
          >
            {pinBusy ? '변경 중...' : '비밀번호 변경 저장'}
          </button>

          {pinError && (
            <div className="sm:col-span-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {pinError}
            </div>
          )}
        </form>
      )}
    </section>
  );
};
