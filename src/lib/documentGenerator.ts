import { formatKoreanDate } from '../shared/academicCalendar';
import { DocType, FieldtripResponse } from '../types/app';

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

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrefilledDocHtml(
  response: FieldtripResponse,
  docType: DocType
): string {
  const docTitle =
    docType === 'application'
      ? '교외체험학습 신청서'
      : docType === 'pledge'
      ? '교외체험학습 서약서'
      : '교외체험학습 보고서';

  const startKo = formatKoreanDate(response.startDate);
  const endKo = formatKoreanDate(response.endDate);

  const periodRows = response.periods
    .map(
      (p) =>
        `<li>${p.sheetNumber}번 신청서: ${escapeHtml(
          formatKoreanDate(p.startDate)
        )} ~ ${escapeHtml(formatKoreanDate(p.endDate))} (주말 제외 ${p.days}일)</li>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(docTitle)} - ${escapeHtml(response.aliasName)}</title>
<style>
  body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; margin: 32px; color: #111; line-height: 1.6; }
  h1 { text-align: center; font-size: 20pt; margin-bottom: 6px; letter-spacing: 2px; }
  .sub { text-align: center; font-size: 10pt; color: #555; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  th, td { border: 1px solid #333; padding: 8px 10px; font-size: 10.5pt; text-align: left; }
  th { background: #f3f4f6; width: 24%; font-weight: 600; text-align: center; }
  .sign { margin-top: 32px; text-align: right; font-size: 11pt; }
  .box { min-height: 100px; vertical-align: top; }
  ul { margin: 4px 0; padding-left: 18px; }
</style>
</head>
<body>
  <h1>${escapeHtml(docTitle)}</h1>
  <div class="sub">덕신고등학교 3학년 1반 · 신청서 매수 ${response.sheetCount}장</div>

  <table>
    <tr>
      <th>별칭 / 번호</th>
      <td>${escapeHtml(response.aliasName)}${
        response.studentNumber ? ` (${response.studentNumber}번)` : ''
      }</td>
      <th>총 신청 일수</th>
      <td>주말 제외 <strong>${response.totalDays}일</strong></td>
    </tr>
    <tr>
      <th>전체 기간</th>
      <td colspan="3"><strong>${escapeHtml(startKo)} ~ ${escapeHtml(endKo)}</strong></td>
    </tr>
    <tr>
      <th>신청서별 일정</th>
      <td colspan="3"><ul>${periodRows}</ul></td>
    </tr>
    <tr>
      <th>체험학습 장소</th>
      <td colspan="3">${escapeHtml(response.destination)}</td>
    </tr>
    <tr>
      <th>목적 및 활동 계획</th>
      <td colspan="3" class="box">${escapeHtml(response.planSummary)}</td>
    </tr>
    ${
      docType === 'pledge'
        ? `<tr><th>서약 내용</th><td colspan="3" class="box">위 학생은 교외체험학습 기간 중 안전 수칙과 학교 규정을 성실히 준수하며, 보호자의 책임하에 건전하고 안전한 체험학습을 실시할 것을 서약합니다.</td></tr>`
        : ''
    }
    ${
      docType === 'report'
        ? `<tr><th>체험학습 결과 및 소감</th><td colspan="3" class="box">（체험학습 종료 후 활동 내용 및 느낀 점을 작성해 주세요）</td></tr>`
        : ''
    }
  </table>

  <div class="sign">
    <p>위와 같이 ${escapeHtml(docTitle)}를 제출합니다.</p>
    <p style="margin-top: 18px;">2026년 &nbsp;&nbsp;&nbsp;월 &nbsp;&nbsp;&nbsp;일</p>
    <p style="margin-top: 12px;">신청자: ${escapeHtml(response.aliasName)} (인) &nbsp;&nbsp;&nbsp;&nbsp; 보호자: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; (인)</p>
    <p style="margin-top: 18px;"><strong>덕신고등학교장 귀하</strong></p>
  </div>
</body>
</html>`;
}

export function downloadPrefilledWordDoc(
  response: FieldtripResponse,
  docType: DocType
): void {
  const html = buildPrefilledDocHtml(response, docType);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const label = DOC_TYPE_LABELS[docType].title;
  a.href = url;
  a.download = `${response.aliasName}_${label}_${response.startDate}_${response.endDate}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
