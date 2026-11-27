import { ApplicationRecord, DocType } from '../types/app';
import { formatKoreanDate } from '../shared/academicCalendar';

export const DOC_TYPE_LABELS: Record<DocType, { title: string; subtitle: string }> = {
  application: {
    title: '체험학습 신청서',
    subtitle: '실시 예정 3일 전까지 담임교사 경유 학교장 승인 제출',
  },
  pledge: {
    title: '서약서',
    subtitle: '학생 및 보호자 자필 서명 또는 날인 필수',
  },
  report: {
    title: '체험학습 보고서',
    subtitle: '체험학습 종료 후 등교일 기준 7일 이내 작성 제출',
  },
};

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('파일을 읽을 수 없습니다.'));
      }
    };
    reader.onerror = () => reject(new Error('파일 읽기 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrefilledDocHtml(
  app: ApplicationRecord,
  docType: DocType,
  priorUsedDays: number
): string {
  const pii = app.piiDecrypted || app.piiMasked;
  const studentIdCode = `31${String(app.studentNumber).padStart(2, '0')}`;
  const docTitle =
    docType === 'application'
      ? '교외체험학습 신청서'
      : docType === 'pledge'
      ? '교외체험학습 서약서'
      : '교외체험학습 보고서';

  const startKo = formatKoreanDate(app.startDate);
  const endKo = formatKoreanDate(app.endDate);
  const cumulativeTotal = priorUsedDays + app.days;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(docTitle)} - ${escapeHtml(app.studentName)}</title>
<style>
  body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; margin: 32px; color: #111; line-height: 1.6; }
  h1 { text-align: center; font-size: 20pt; margin-bottom: 6px; letter-spacing: 2px; }
  .sub { text-align: center; font-size: 10pt; color: #555; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  th, td { border: 1px solid #333; padding: 8px 10px; font-size: 10.5pt; text-align: left; }
  th { background: #f3f4f6; width: 22%; font-weight: 600; text-align: center; }
  .sign { margin-top: 32px; text-align: right; font-size: 11pt; }
  .box { min-height: 110px; vertical-align: top; }
</style>
</head>
<body>
  <h1>${escapeHtml(docTitle)}</h1>
  <div class="sub">덕신고등학교 3학년 1반 · 학번 ${studentIdCode} · 신청서 ${app.sheetNumber}/${app.totalSheetsInBatch}</div>

  <table>
    <tr>
      <th>학년 / 반 / 번호</th>
      <td>3학년 1반 ${app.studentNumber}번</td>
      <th>성명</th>
      <td>${escapeHtml(app.studentName)}</td>
    </tr>
    <tr>
      <th>학생 연락처</th>
      <td>${escapeHtml(pii.studentPhone)}</td>
      <th>보호자 (${escapeHtml(pii.emergencyRelation)})</th>
      <td>${escapeHtml(pii.parentName)} / ${escapeHtml(pii.parentPhone)}</td>
    </tr>
    <tr>
      <th>체험학습 기간</th>
      <td colspan="3"><strong>${escapeHtml(startKo)} ~ ${escapeHtml(endKo)}</strong> (주말 제외 <strong>${app.days}일</strong>)</td>
    </tr>
    <tr>
      <th>누적 일수 현황</th>
      <td colspan="3">기존 사용 ${priorUsedDays}일 + 금회 신청 ${app.days}일 = 총 ${cumulativeTotal}일 (연간 한도 19일 중 잔여 ${Math.max(0, 19 - cumulativeTotal)}일)</td>
    </tr>
    <tr>
      <th>체험학습 장소</th>
      <td colspan="3">${escapeHtml(pii.destination)}</td>
    </tr>
    <tr>
      <th>목적 및 계획</th>
      <td colspan="3" class="box">${escapeHtml(pii.purpose)}</td>
    </tr>
    ${
      docType === 'pledge'
        ? `<tr><th>서약 내용</th><td colspan="3" class="box">위 학생은 교외체험학습 기간 중 안전 수칙과 학교 규정을 성실히 준수하며, 보호자의 책임하에 건전하고 안전한 체험학습을 실시할 것을 서약합니다.</td></tr>`
        : ''
    }
    ${
      docType === 'report'
        ? `<tr><th>체험학습 소감 및 결과</th><td colspan="3" class="box">（체험학습 종료 후 구체적인 활동 내용 및 느낀 점을 작성해 주세요）</td></tr>`
        : ''
    }
  </table>

  <div class="sign">
    <p>위와 같이 ${escapeHtml(docTitle)}를 제출합니다.</p>
    <p style="margin-top: 18px;">2026년 &nbsp;&nbsp;&nbsp;월 &nbsp;&nbsp;&nbsp;일</p>
    <p style="margin-top: 12px;">학생: ${escapeHtml(app.studentName)} (인) &nbsp;&nbsp;&nbsp;&nbsp; 보호자: ${escapeHtml(pii.parentName)} (인)</p>
    <p style="margin-top: 18px;"><strong>덕신고등학교장 귀하</strong></p>
  </div>
</body>
</html>`;
}

export function downloadPrefilledWordDoc(
  app: ApplicationRecord,
  docType: DocType,
  priorUsedDays: number
): void {
  const html = buildPrefilledDocHtml(app, docType, priorUsedDays);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const label = DOC_TYPE_LABELS[docType].title;
  a.href = url;
  a.download = `31${String(app.studentNumber).padStart(2, '0')}_${app.studentName}_${label}_${app.startDate}_${app.endDate}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
