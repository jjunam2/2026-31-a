import React, { useState } from 'react';
import {
  Check,
  CloudUpload,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  SUBMISSION_DRIVE_FOLDER_ID,
  SUBMISSION_DRIVE_FOLDER_URL,
  formatKoreanDate,
} from '../shared/academicCalendar';
import {
  DOC_TYPE_LABELS,
  downloadPrefilledWordDoc,
  readFileAsBase64,
} from '../lib/documentGenerator';
import {
  getDriveAccessToken,
  signInWithGoogleDrive,
  uploadFileToDriveFolder,
} from '../lib/googleDrive';
import { ApplicationRecord, AuthUser, DocType, StudentSummary } from '../types/app';
import { ConfirmModal } from './ConfirmModal';

interface MyApplicationsProps {
  user: AuthUser | null;
  student: StudentSummary | null;
  token: string | null;
  applications: ApplicationRecord[];
  driveConnected: boolean;
  onDriveConnected: () => void;
  onOpenLogin: () => void;
  onGoToSelector: () => void;
  onRefreshData: () => Promise<void>;
}

const DOC_TYPES: DocType[] = ['application', 'pledge', 'report'];

export const MyApplications: React.FC<MyApplicationsProps> = ({
  user,
  student,
  token,
  applications,
  driveConnected,
  onDriveConnected,
  onOpenLogin,
  onGoToSelector,
  onRefreshData,
}) => {
  const [decryptedIds, setDecryptedIds] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [copiedBatch, setCopiedBatch] = useState<string | null>(null);

  // Confirmation modal states
  const [deleteTarget, setDeleteTarget] = useState<ApplicationRecord | null>(null);
  const [driveUploadTarget, setDriveUploadTarget] = useState<{
    app: ApplicationRecord;
    fileId: string;
    docType: DocType;
    originalName: string;
  } | null>(null);

  if (!user || !token) {
    return (
      <div className="rounded-xl border border-[#DCE2DE] bg-white p-10 text-center">
        <FileText className="mx-auto h-8 w-8 text-[#7A898A]" />
        <h2 className="mt-3 text-lg font-semibold text-[#111C1D]">
          로그인 후 나의 신청 내역을 확인할 수 있습니다
        </h2>
        <p className="mt-1 text-sm text-[#526061]">
          신청한 체험학습 일정과 3종 서류(신청서 · 서약서 · 보고서) 첨부 상태를 관리하세요.
        </p>
        <button
          type="button"
          onClick={onOpenLogin}
          className="mt-5 whitespace-nowrap rounded-lg bg-[#132A2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E3D40]"
        >
          로그인하기
        </button>
      </div>
    );
  }

  const toggleDecrypt = (id: string) => {
    setDecryptedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleFileUpload = async (
    appId: string,
    docType: DocType,
    file: File | undefined
  ) => {
    if (!file) return;
    setFeedback(null);
    setBusyKey(`${appId}_${docType}`);
    try {
      const base64Data = await readFileAsBase64(file);
      const resp = await fetch(`/api/applications/${appId}/files`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          docType,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || '파일 첨부에 실패했습니다.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `${DOC_TYPE_LABELS[docType].title} (${file.name}) 첨부가 완료되었습니다.`,
      });
      await onRefreshData();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '파일 첨부 중 오류가 발생했습니다.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleServerDownload = async (appId: string, fileId: string, fileName: string) => {
    try {
      const resp = await fetch(`/api/applications/${appId}/files/${fileId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error('파일을 다운로드할 수 없습니다.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : '다운로드 실패',
      });
    }
  };

  const handleConnectDrive = async () => {
    setFeedback(null);
    try {
      await signInWithGoogleDrive();
      onDriveConnected();
      setFeedback({
        type: 'ok',
        text: 'Google Drive 계정이 연결되었습니다. 이제 첨부한 서류를 제출 폴더로 바로 업로드할 수 있습니다.',
      });
    } catch {
      setFeedback({ type: 'err', text: 'Google Drive 연결이 취소되었습니다.' });
    }
  };

  const executeDriveUpload = async () => {
    if (!driveUploadTarget) return;
    const { app, fileId, docType, originalName } = driveUploadTarget;
    setBusyKey(`drive_${app.id}_${fileId}`);
    setFeedback(null);

    try {
      let accessToken = getDriveAccessToken();
      if (!accessToken) {
        const res = await signInWithGoogleDrive();
        accessToken = res.accessToken;
        onDriveConnected();
      }

      const fileResp = await fetch(`/api/applications/${app.id}/files/${fileId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!fileResp.ok) throw new Error('첨부된 원본 파일을 불러오지 못했습니다.');
      const blob = await fileResp.blob();

      const ext = originalName.includes('.') ? originalName.slice(originalName.lastIndexOf('.')) : '';
      const studentCode = `31${String(app.studentNumber).padStart(2, '0')}`;
      const uploadName = `${studentCode}_${app.studentName}_${DOC_TYPE_LABELS[docType].title}_${app.startDate}_${app.endDate}${ext}`;

      const uploaded = await uploadFileToDriveFolder(
        SUBMISSION_DRIVE_FOLDER_ID,
        uploadName,
        blob.type || 'application/octet-stream',
        blob,
        accessToken
      );

      await fetch(`/api/applications/${app.id}/files/${fileId}/drive`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          driveFileId: uploaded.id,
          driveWebViewLink: uploaded.webViewLink,
        }),
      });

      setFeedback({
        type: 'ok',
        text: `Google Drive 제출 폴더에 "${uploaded.name}" 파일이 업로드되었습니다.`,
      });
      await onRefreshData();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Google Drive 업로드에 실패했습니다. 폴더 쓰기 권한을 확인해 주세요.',
      });
    } finally {
      setBusyKey(null);
      setDriveUploadTarget(null);
    }
  };

  const executeDeleteApplication = async () => {
    if (!deleteTarget) return;
    setBusyKey(`del_${deleteTarget.id}`);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/applications/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || '삭제에 실패했습니다.' });
        return;
      }
      setFeedback({ type: 'ok', text: '신청 내역이 취소되었습니다.' });
      await onRefreshData();
    } catch {
      setFeedback({ type: 'err', text: '삭제 중 오류가 발생했습니다.' });
    } finally {
      setBusyKey(null);
      setDeleteTarget(null);
    }
  };

  const handleCopyBatch = async (batchId: string) => {
    const batchApps = applications
      .filter((a) => a.batchId === batchId)
      .sort((a, b) => a.sheetNumber - b.sheetNumber);
    const lines = [
      `[덕신고 3-1 ${user.studentNumber}번 ${user.name} 체험학습 신청 일정]`,
      ...batchApps.map(
        (a) =>
          `- ${a.sheetNumber}번 신청서: ${formatKoreanDate(a.startDate)} ~ ${formatKoreanDate(
            a.endDate
          )} (주말 제외 ${a.days}일)`
      ),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopiedBatch(batchId);
    setTimeout(() => setCopiedBatch(null), 2000);
  };

  const statusLabel = (status: ApplicationRecord['status']) => {
    if (status === 'approved') return '교사 승인 완료';
    if (status === 'rejected') return '반려됨';
    return '승인 대기 중';
  };

  const statusColor = (status: ApplicationRecord['status']) => {
    if (status === 'approved') return 'text-emerald-700';
    if (status === 'rejected') return 'text-red-700';
    return 'text-amber-700';
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#DCE2DE] bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#526061]">
              {student
                ? `3학년 1반 ${student.number}번 ${student.name} · 잔여 가능일 ${student.remainingDays}일`
                : user.name}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111C1D]">
              나의 신청 내역 및 3종 서류 첨부
            </h1>
            <p className="mt-1 text-sm text-[#526061]">
              각 신청서마다 <strong>체험학습 신청서 · 서약서 · 체험학습 보고서</strong> 3가지 파일을 첨부하고
              Google Drive 제출 폴더에 저장하세요.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!driveConnected && (
              <button
                type="button"
                onClick={handleConnectDrive}
                className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3.5 py-2 text-xs font-semibold text-[#111C1D] hover:bg-[#F4F6F3]"
              >
                <CloudUpload className="h-4 w-4 text-[#132A2C]" />
                Google Drive 연결
              </button>
            )}
            <a
              href={SUBMISSION_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] bg-white px-3.5 py-2 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              제출 Google Drive 폴더 열기
            </a>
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

      {applications.length === 0 ? (
        <div className="rounded-xl border border-[#DCE2DE] bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-[#7A898A]" />
          <h2 className="mt-3 text-base font-semibold text-[#111C1D]">
            아직 신청한 현장체험학습 내역이 없습니다
          </h2>
          <p className="mt-1 text-sm text-[#526061]">
            일정 선택하기 화면에서 희망 날짜를 선택해 신청 일정을 먼저 등록해 주세요.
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
          {applications.map((app) => {
            const showPlain = !!decryptedIds[app.id];
            const pii = showPlain && app.piiDecrypted ? app.piiDecrypted : app.piiMasked;

            return (
              <article
                key={app.id}
                className="rounded-xl border border-[#DCE2DE] bg-white p-6"
              >
                {/* Header Row */}
                <div className="flex flex-col gap-3 border-b border-[#ECEFEA] pb-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#526061]">
                      <span className="font-mono font-semibold text-[#132A2C]">
                        신청서 {app.sheetNumber}/{app.totalSheetsInBatch}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${statusColor(app.status)}`}>
                        {statusLabel(app.status)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>첨부 {app.files.length}/3종</span>
                    </div>
                    <h2 className="mt-1 font-mono text-lg font-bold tabular-nums text-[#111C1D]">
                      {formatKoreanDate(app.startDate)} ~ {formatKoreanDate(app.endDate)}{' '}
                      <span className="text-sm font-semibold text-[#132A2C]">
                        (주말 제외 {app.days}일)
                      </span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {app.totalSheetsInBatch >= 2 && (
                      <button
                        type="button"
                        onClick={() => handleCopyBatch(app.batchId)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
                      >
                        {copiedBatch === app.batchId ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700" />
                            일정 복사됨
                          </>
                        ) : (
                          <>
                            <Share2 className="h-3.5 w-3.5" />
                            전체 묶음 일정 공유
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleDecrypt(app.id)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE2DE] px-3 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F4F6F3]"
                    >
                      {showPlain ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          개인정보 가리기
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          개인정보 복호화 보기
                        </>
                      )}
                    </button>

                    {app.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(app)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        신청 취소
                      </button>
                    )}
                  </div>
                </div>

                {/* Encrypted PII Display */}
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-[#FAFBF9] p-4 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-[#6E7D7E]">학생 연락처</span>
                    <p className="mt-0.5 font-mono font-medium text-[#111C1D]">
                      {pii.studentPhone}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6E7D7E]">보호자 ({pii.emergencyRelation})</span>
                    <p className="mt-0.5 font-medium text-[#111C1D]">
                      {pii.parentName} · <span className="font-mono">{pii.parentPhone}</span>
                    </p>
                  </div>
                  <div>
                    <span className="text-[#6E7D7E]">장소 · 목적</span>
                    <p className="mt-0.5 font-medium text-[#111C1D]">{pii.destination}</p>
                    <p className="mt-0.5 text-[#526061]">{pii.purpose}</p>
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-1.5 border-t border-[#ECEFEA] pt-2 text-[11px] text-[#6E7D7E]">
                    <Lock className="h-3 w-3" />
                    <span>{app.encryptionAlgorithm} 암호화 저장 적용됨</span>
                    {app.teacherNote && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#132A2C]">
                          교사 메모: {app.teacherNote}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* 3 Required Document Attachments */}
                <div className="mt-5">
                  <h3 className="text-xs font-semibold text-[#334243]">
                    필수 제출 서류 3종 첨부 (한글 .hwp/.hwpx 또는 PDF · 자동 채움 양식 지원)
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                    {DOC_TYPES.map((docType) => {
                      const meta = DOC_TYPE_LABELS[docType];
                      const attached = app.files.find((f) => f.docType === docType);
                      const isBusy = busyKey === `${app.id}_${docType}`;

                      return (
                        <div
                          key={docType}
                          className="flex flex-col justify-between rounded-lg border border-[#DCE2DE] bg-white p-4"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[#111C1D]">
                                {meta.title}
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  attached ? 'text-emerald-700' : 'text-[#7A898A]'
                                }`}
                              >
                                {attached ? '첨부 완료' : '미첨부'}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-[#6E7D7E]">
                              {meta.subtitle}
                            </p>

                            {attached && (
                              <div className="mt-2.5 rounded-md bg-[#F4F6F3] p-2.5 text-xs">
                                <p className="truncate font-medium text-[#111C1D]">
                                  {attached.originalName}
                                </p>
                                <p className="mt-0.5 font-mono text-[11px] text-[#526061] tabular-nums">
                                  {(attached.sizeBytes / 1024).toFixed(1)} KB
                                </p>
                                {attached.driveWebViewLink && (
                                  <a
                                    href={attached.driveWebViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#132A2C] hover:underline"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    Drive 저장 완료 보기
                                  </a>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="mt-3.5 space-y-2 border-t border-[#ECEFEA] pt-3">
                            <button
                              type="button"
                              onClick={() =>
                                downloadPrefilledWordDoc(
                                  app,
                                  docType,
                                  student?.baseUsedDays ?? 0
                                )
                              }
                              className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-[#DCE2DE] bg-[#FAFBF9] px-2.5 py-1.5 text-xs font-medium text-[#334243] hover:bg-[#F2F5F2]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              자동 채움 서식 받기 (.doc)
                            </button>

                            <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#132A2C] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E3D40]">
                              <Upload className="h-3.5 w-3.5" />
                              <span>
                                {isBusy
                                  ? '업로드 중...'
                                  : attached
                                  ? '다른 파일로 교체'
                                  : '작성 파일 첨부하기'}
                              </span>
                              <input
                                type="file"
                                accept=".hwp,.hwpx,.pdf,.doc,.docx,.png,.jpg,.jpeg"
                                disabled={isBusy}
                                className="hidden"
                                onChange={(e) => {
                                  handleFileUpload(app.id, docType, e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                            </label>

                            {attached && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleServerDownload(
                                      app.id,
                                      attached.id,
                                      attached.originalName
                                    )
                                  }
                                  className="flex-1 whitespace-nowrap rounded-md border border-[#DCE2DE] px-2 py-1 text-[11px] font-medium text-[#334243] hover:bg-[#F4F6F3]"
                                >
                                  다운로드
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDriveUploadTarget({
                                      app,
                                      fileId: attached.id,
                                      docType,
                                      originalName: attached.originalName,
                                    })
                                  }
                                  className="flex-1 whitespace-nowrap rounded-md border border-[#132A2C]/30 bg-[#F3F7F6] px-2 py-1 text-[11px] font-semibold text-[#132A2C] hover:bg-[#E6EFEA]"
                                >
                                  Drive 제출
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="체험학습 신청을 취소하시겠습니까?"
        description={
          deleteTarget
            ? `${formatKoreanDate(deleteTarget.startDate)} ~ ${formatKoreanDate(
                deleteTarget.endDate
              )} (${deleteTarget.days}일) 신청 내역과 첨부된 파일이 삭제됩니다.`
            : ''
        }
        confirmLabel="신청 취소"
        variant="danger"
        loading={!!busyKey?.startsWith('del_')}
        onConfirm={executeDeleteApplication}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={!!driveUploadTarget}
        title="Google Drive 제출 폴더에 업로드할까요?"
        description={
          driveUploadTarget
            ? `첨부하신 "${driveUploadTarget.originalName}" 파일을 학급 제출 Google Drive 폴더에 업로드합니다. 업로드 후 담임선생님이 확인할 수 있습니다.`
            : ''
        }
        confirmLabel="Google Drive에 업로드"
        loading={!!busyKey?.startsWith('drive_')}
        onConfirm={executeDriveUpload}
        onCancel={() => setDriveUploadTarget(null)}
      />
    </div>
  );
};
