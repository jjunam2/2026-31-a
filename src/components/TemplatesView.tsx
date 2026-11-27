import React from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';
import {
  SUBMISSION_DRIVE_FOLDER_URL,
  TEMPLATE_DRIVE_FOLDER_URL,
} from '../shared/academicCalendar';
import { DOC_TYPE_LABELS } from '../lib/documentGenerator';
import { DocType } from '../types/app';

const DOC_LIST: DocType[] = ['application', 'pledge', 'report'];

export const TemplatesView: React.FC = () => {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              덕신고등학교 3학년 1반 공식 한글(HWP) 서식
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              서류 양식 받기 및 제출 안내 (3종류)
            </h1>
            <p className="mt-1.5 text-sm text-[#526061]">
              체험학습을 신청할 때는 반드시 <strong>체험학습 신청서, 서약서, 체험학습 보고서</strong> 3종류를
              작성해야 합니다. 아래 교사 공유 Google Drive 폴더에서 공식 양식을 내려받고 제출 폴더에 올려주세요.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={TEMPLATE_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#132A2C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3D40]"
            >
              <FolderOpen className="h-4 w-4" />
              양식 Google Drive 열기
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={SUBMISSION_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-4 py-2.5 text-sm font-medium text-[#111C1D] hover:bg-[#F4F6F3]"
            >
              제출 폴더 열기
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#ECEFEA] pt-5 md:grid-cols-3">
          {DOC_LIST.map((docType, idx) => {
            const info = DOC_TYPE_LABELS[docType];
            return (
              <div
                key={docType}
                className="rounded-lg border border-[#DCE2DE] bg-[#FAFBF9] p-4"
              >
                <p className="font-mono text-xs font-semibold text-[#526061]">
                  0{idx + 1}. 필수 서류
                </p>
                <h2 className="mt-1 text-base font-semibold text-[#111C1D]">
                  {info.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526061]">
                  {info.subtitle}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
