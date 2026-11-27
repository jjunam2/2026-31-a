import React from 'react';
import { X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d1a1b]/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#DCE2DE] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between border-b border-[#ECEFEA] pb-4">
          <div>
            <p className="text-xs font-medium text-[#526061]">덕신고등학교 3학년 1반</p>
            <h2 className="mt-1 text-lg font-semibold text-[#111C1D]">
              학생 현장체험학습 신청 도우미
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6E7D7E] hover:bg-[#F4F6F3] hover:text-[#111C1D]"
            aria-label="닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm leading-relaxed text-[#334243]">
          <section className="space-y-1.5">
            <h3 className="font-semibold text-[#111C1D]">01. 로그인 및 초기 비밀번호 변경</h3>
            <p>
              본인 번호에 해당하는 학교 이메일(예: 1번 금별{' '}
              <span className="font-mono text-[#111C1D]">hd3101@duckshin.net</span>)과 임시 비밀번호{' '}
              <span className="font-mono font-semibold text-[#111C1D]">1128</span>로 로그인합니다.
              최초 로그인 직후 본인만 알 수 있는 6자리 숫자로 변경해야 신청을 진행할 수 있습니다.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-[#111C1D]">02. 연간 19일 한도 및 결재 불가 일정</h3>
            <p>
              1년 총 신청 가능 일수는 <strong>19일</strong>이며, 기존에 사용한 1~4차 일수를 제외한 잔여 일수만큼만
              신청할 수 있습니다. 주말은 자동 제외되며, 아래 교장선생님 결재 불가 일정과 12월 25일 이후 방학 기간은
              선택할 수 없습니다.
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 rounded-lg border border-[#ECEFEA] bg-[#FAFBF9] p-3.5 text-xs sm:grid-cols-2">
              <li>11월 23일 ~ 11월 27일 · 기말고사</li>
              <li>11월 30일 ~ 12월 2일 · 기말고사 성적확인</li>
              <li>12월 18일 · 수시 최종 발표</li>
              <li>12월 23일 · 하람제</li>
              <li>12월 24일 · 방학식</li>
              <li>12월 25일 ~ · 겨울방학 (해당 없음)</li>
              <li>1월 19일 · 졸업식 예행연습</li>
              <li>1월 20일 · 졸업식</li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-[#111C1D]">03. 2장 이상 신청서 자동 분할 및 일정 공유</h3>
            <p>
              희망 날짜 사이에 결재 불가일(예: 12월 18일 수시 최종 발표)이나 미선택 평일이 끼어 있으면, 시스템이
              자동으로 <strong>신청서 1번, 신청서 2번</strong>으로 나누어 각각의{' '}
              <strong>작성 시작일과 종료일</strong>을 계산해 줍니다. &ldquo;전체 신청 일정 공유 복사&rdquo; 버튼을
              누르면 보호자 및 담임교사와 2장 이상의 일정을 한 번에 공유할 수 있습니다.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-[#111C1D]">04. 필수 서류 3종 작성 및 Google Drive 제출</h3>
            <p>
              <strong>체험학습 신청서</strong>, <strong>서약서</strong>, <strong>체험학습 보고서</strong> 3종류 양식을
              &ldquo;서류 양식 받기&rdquo; 메뉴 또는 자동 채움 양식으로 작성한 뒤, &ldquo;나의 신청 내역&rdquo;에서
              각각 첨부하고 Google Drive 제출 폴더로 업로드합니다. 입력한 연락처와 장소 등 개인정보는 AES-256-GCM
              암호화로 안전하게 보관됩니다.
            </p>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-[#ECEFEA] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded-lg bg-[#132A2C] px-5 py-2 text-sm font-medium text-white hover:bg-[#1E3D40]"
          >
            확인했습니다
          </button>
        </div>
      </div>
    </div>
  );
};
