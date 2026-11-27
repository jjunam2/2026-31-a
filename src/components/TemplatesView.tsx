import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
} from 'lucide-react';
import {
  SUBMISSION_DRIVE_FOLDER_URL,
  TEMPLATE_DRIVE_FOLDER_ID,
  TEMPLATE_DRIVE_FOLDER_URL,
} from '../shared/academicCalendar';
import { DOC_TYPE_LABELS } from '../lib/documentGenerator';
import {
  downloadDriveFile,
  getDriveAccessToken,
  listDriveFolderFiles,
  signInWithGoogleDrive,
} from '../lib/googleDrive';
import { DocType, DriveFileItem } from '../types/app';

interface TemplatesViewProps {
  driveConnected: boolean;
  onDriveConnected: () => void;
}

const DOC_LIST: DocType[] = ['application', 'pledge', 'report'];

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  driveConnected,
  onDriveConnected,
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLoadDriveTemplates = async () => {
    setError(null);
    setLoading(true);
    try {
      let accessToken = getDriveAccessToken();
      if (!accessToken) {
        const res = await signInWithGoogleDrive();
        accessToken = res.accessToken;
        onDriveConnected();
      }
      const files = await listDriveFolderFiles(TEMPLATE_DRIVE_FOLDER_ID, accessToken);
      setDriveFiles(files);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google Drive 양식 폴더 목록을 불러오지 못했습니다. 상단 드라이브 폴더 바로가기를 이용해 주세요.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadDriveFile = async (file: DriveFileItem) => {
    const accessToken = getDriveAccessToken();
    if (!accessToken) {
      await handleLoadDriveTemplates();
      return;
    }
    setDownloadingId(file.id);
    setError(null);
    try {
      await downloadDriveFile(file.id, file.name, file.mimeType, accessToken);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '파일 다운로드에 실패했습니다.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              덕신고등학교 3학년 1반 공식 한글(HWP) 서식
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              서류 양식 받기 (3종류)
            </h1>
            <p className="mt-1.5 text-sm text-[#526061]">
              체험학습을 신청할 때는 반드시 <strong>체험학습 신청서, 서약서, 체험학습 보고서</strong> 3종류를
              작성해야 합니다. 아래 Google Drive 폴더에서 공식 한글 양식을 내려받을 수 있습니다.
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
              양식 Google Drive 폴더 열기
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleLoadDriveTemplates}
              disabled={loading}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-4 py-2.5 text-sm font-medium text-[#111C1D] hover:bg-[#F4F6F3] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {driveConnected ? '드라이브 파일 새로고침' : '앱 안에서 양식 목록 불러오기'}
            </button>
          </div>
        </div>

        {/* 3 Document Types Overview */}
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

      {/* Google Drive Live File List */}
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEFEA] pb-4">
          <div>
            <h2 className="text-base font-semibold text-[#111C1D]">
              Google Drive 양식 폴더 파일 목록
            </h2>
            <p className="mt-0.5 font-mono text-xs text-[#6E7D7E]">
              폴더 ID: {TEMPLATE_DRIVE_FOLDER_ID}
            </p>
          </div>
          <a
            href={SUBMISSION_DRIVE_FOLDER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[#132A2C] hover:underline"
          >
            제출 완료 서류 저장 폴더 바로가기
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        {driveFiles.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-[#DCE2DE] bg-[#FAFBF9] p-8 text-center">
            <p className="text-sm font-medium text-[#334243]">
              Google 계정을 연결하면 드라이브 폴더 내의 한글(.hwp) 양식 파일을 바로 내려받을 수 있습니다.
            </p>
            <p className="mt-1 text-xs text-[#6E7D7E]">
              또는 상단의 &ldquo;양식 Google Drive 폴더 열기&rdquo; 버튼을 눌러 브라우저에서 직접 다운로드할 수 있습니다.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#ECEFEA]">
            {driveFiles.map((file) => (
              <div
                key={file.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#111C1D]">
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6E7D7E] tabular-nums">
                    {file.size ? `${(Number(file.size) / 1024).toFixed(1)} KB · ` : ''}
                    {file.modifiedTime
                      ? `수정일 ${file.modifiedTime.slice(0, 10)}`
                      : 'Google Drive 파일'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {file.webViewLink && (
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE2DE] px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      열기
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadDriveFile(file)}
                    disabled={downloadingId === file.id}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#132A2C] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E3D40] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingId === file.id ? '다운로드 중...' : '내려받기'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
