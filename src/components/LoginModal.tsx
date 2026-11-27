import React, { useState } from 'react';
import { Lock, Mail, ShieldCheck, X } from 'lucide-react';
import { AuthUser, StudentSummary } from '../types/app';
import { signInWithGoogleDrive } from '../lib/googleDrive';

interface LoginModalProps {
  open: boolean;
  initialMode?: 'login' | 'force_pin';
  activeToken?: string | null;
  activeUser?: AuthUser | null;
  onClose: () => void;
  onLoginSuccess: (payload: {
    token: string;
    user: AuthUser;
    student: StudentSummary | null;
    driveAccessToken?: string | null;
  }) => void;
  onPinUpdated: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  initialMode = 'login',
  activeToken,
  activeUser,
  onClose,
  onLoginSuccess,
  onPinUpdated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'login' | 'force_pin'>(initialMode);
  const [pendingToken, setPendingToken] = useState<string | null>(activeToken || null);
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(activeUser || null);
  const [pendingStudent, setPendingStudent] = useState<StudentSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setStep(initialMode);
      setPendingToken(activeToken || null);
      setPendingUser(activeUser || null);
      setError(null);
      setNewPin('');
      setConfirmPin('');
    }
  }, [open, initialMode, activeToken, activeUser]);

  if (!open) return null;

  const handleSchoolLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password: password.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || '로그인에 실패했습니다.');
        return;
      }

      if (data.user.mustChangePassword) {
        setPendingToken(data.token);
        setPendingUser(data.user);
        setPendingStudent(data.student);
        onLoginSuccess({
          token: data.token,
          user: data.user,
          student: data.student,
        });
        setStep('force_pin');
      } else {
        onLoginSuccess({
          token: data.token,
          user: data.user,
          student: data.student,
        });
        onClose();
      }
    } catch {
      setError('서버와 연결할 수 없습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const { accessToken, idToken } = await signInWithGoogleDrive();
      const resp = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Google 계정 로그인에 실패했습니다.');
        return;
      }

      onLoginSuccess({
        token: data.token,
        user: data.user,
        student: data.student,
        driveAccessToken: accessToken,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google 로그인 창이 닫혔거나 실패했습니다.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{6}$/.test(newPin)) {
      setError('새 비밀번호는 반드시 6자리 숫자(예: 482910)로 입력해 주세요.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('입력한 6자리 숫자가 서로 일치하지 않습니다.');
      return;
    }

    const tokenToUse = pendingToken || activeToken;
    if (!tokenToUse) {
      setError('세션 정보가 없습니다. 다시 로그인해 주세요.');
      return;
    }

    setLoading(true);
    try {
      const resp = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenToUse}`,
        },
        body: JSON.stringify({ newPassword: newPin }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || '비밀번호 변경에 실패했습니다.');
        return;
      }

      if (pendingUser) {
        onLoginSuccess({
          token: tokenToUse,
          user: { ...pendingUser, mustChangePassword: false },
          student: pendingStudent,
        });
      }
      onPinUpdated();
      onClose();
    } catch {
      setError('비밀번호 변경 요청 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1a1b]/55 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl border border-[#DCE2DE] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between border-b border-[#ECEFEA] pb-4">
          <div>
            <p className="text-xs font-medium text-[#526061]">덕신고등학교 · 3학년 1반</p>
            <h2 className="mt-1 text-lg font-semibold text-[#111C1D]">
              {step === 'force_pin' ? '개인 6자리 비밀번호 설정' : '체험학습 길잡이 로그인'}
            </h2>
          </div>
          {step === 'login' && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#6E7D7E] hover:bg-[#F4F6F3] hover:text-[#111C1D]"
              aria-label="닫기"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {step === 'login' ? (
          <div className="mt-5 space-y-5">
            <form onSubmit={handleSchoolLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#334243]">
                  학교 계정 이메일
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7A898A]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="hd3101@duckshin.net 또는 교사 이메일"
                    className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] py-2.5 pr-3 pl-9 text-sm text-[#111C1D] placeholder:text-[#94A1A2] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#334243]">
                  비밀번호
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7A898A]" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="초기 임시번호 1128 (또는 설정한 6자리 숫자)"
                    className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] py-2.5 pr-3 pl-9 text-sm text-[#111C1D] placeholder:text-[#94A1A2] focus:border-[#132A2C] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full whitespace-nowrap rounded-lg bg-[#132A2C] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3D40] disabled:opacity-50"
              >
                {loading ? '로그인 확인 중...' : '학교 계정으로 로그인'}
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#ECEFEA]" />
              <span className="mx-3 shrink-0 text-xs text-[#7A898A]">또는 Google 계정으로 로그인</span>
              <div className="flex-grow border-t border-[#ECEFEA]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="flex w-full items-center justify-center gap-3 rounded-lg border border-[#747775]/40 bg-white px-4 py-2.5 text-sm font-medium text-[#1F1F1F] transition-colors hover:bg-[#F8F9FA] disabled:opacity-50"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>Sign in with Google</span>
            </button>

            <div className="rounded-lg border border-[#ECEFEA] bg-[#FAFBF9] p-3.5 text-xs leading-relaxed text-[#526061]">
              <p className="font-medium text-[#111C1D]">로그인 안내</p>
              <p className="mt-1">
                학생 계정은 <span className="font-mono text-[#111C1D]">hd3101@duckshin.net</span> ~{' '}
                <span className="font-mono text-[#111C1D]">hd3125@duckshin.net</span>이며 최초 임시 비밀번호는{' '}
                <span className="font-mono font-semibold text-[#111C1D]">1128</span>입니다. 첫 로그인 후 본인만의{' '}
                6자리 숫자로 변경하여 사용합니다.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePinSubmit} className="mt-5 space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-[#DCE2DE] bg-[#F4F6F3] p-3.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#132A2C]" />
              <div className="text-xs leading-relaxed text-[#334243]">
                <p className="font-semibold text-[#111C1D]">최초 로그인 보안 설정</p>
                <p className="mt-0.5">
                  임시 비밀번호(1128)로 로그인하셨습니다. 개인정보 보호를 위해 앞으로 사용할{' '}
                  <strong>6자리 숫자 비밀번호</strong>를 설정해 주세요.
                </p>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#334243]">
                새 6자리 숫자 비밀번호
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="숫자 6자리 입력"
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3.5 py-2.5 font-mono text-base tracking-[0.25em] text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#334243]">
                6자리 숫자 확인
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="한 번 더 입력"
                className="w-full rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] px-3.5 py-2.5 font-mono text-base tracking-[0.25em] text-[#111C1D] focus:border-[#132A2C] focus:bg-white focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full whitespace-nowrap rounded-lg bg-[#132A2C] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3D40] disabled:opacity-50"
            >
              {loading ? '저장 중...' : '6자리 비밀번호 저장 및 시작하기'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
