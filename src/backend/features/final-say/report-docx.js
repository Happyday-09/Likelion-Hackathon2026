import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';

const font = { ascii: 'Arial', hAnsi: 'Arial', eastAsia: 'Arial Unicode MS' };

function paragraph(text, heading) {
  const lines = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').split(/\r\n|\r|\n/);
  const children = lines.map((line, index) => new TextRun({ text: line, font, break: index ? 1 : undefined }));
  return new Paragraph({ heading, children });
}

function projectSections({ project, members = [], cases = [], publications = [] }) {
  if (!project) return [];
  const count = (value) => value == null ? '집계 전' : `${value}건`;
  const names = new Map(members.map((member) => [member.id, member.displayName]));
  const contribution = members.flatMap((member) => {
    const change = member.codeChangeRate == null
      ? '집계 전' : `${member.codeChangeRate}% (${member.codeChangeSamples}건)`;
    const prompts = member.promptCriteriaAdded == null
      ? '집계 전' : `${member.promptCriteriaAdded}개 (${member.promptImprovementSamples}건)`;
    return [
      paragraph(member.displayName, HeadingLevel.HEADING_2),
      paragraph(`확정 판단 ${member.reviewed}건, 커밋 ${count(member.commits)}, PR ${count(member.pulls)}`),
      paragraph(`핵심 버그 ${count(member.coreBugs)}, 평균 코드 수정률 ${change}, 질문에 추가된 기준 평균 ${prompts}`),
    ];
  });
  const decisions = cases.flatMap(({ authorId, review, link }, index) => [
    paragraph(`사례 ${index + 1} ${names.get(authorId) ?? ''}`.trim(), HeadingLevel.HEADING_2),
    paragraph(`${review.decision}, ${review.category}\n${review.reason}`),
    ...(link ? [paragraph(`GitHub ${link.type} ${link.id}`)] : []),
  ]);
  const links = [...new Set(publications.flatMap((publication) => publication.links ?? []))];
  return [
    paragraph('팀원별 활동과 검토', HeadingLevel.HEADING_1),
    ...contribution,
    paragraph('공유한 판단과 근거', HeadingLevel.HEADING_1),
    ...(decisions.length ? decisions : [paragraph('공유된 판단이 없습니다.')]),
    ...(links.length ? [paragraph('공유 링크', HeadingLevel.HEADING_1), ...links.map((link) => paragraph(link))] : []),
  ];
}

export function createReportDocx(report) {
  const { reviewed, pending, decisions, revisedOrDiscardedPercent, usageTypes, errorCases } = report;
  const rate = revisedOrDiscardedPercent === null ? '집계 전' : `${revisedOrDiscardedPercent}%`;
  const usage = Object.entries(usageTypes).map(([category, count]) => paragraph(`${category} ${count}건`));
  const errors = errorCases.flatMap(({ description, evidence }, index) => [
    paragraph(`오류 사례 ${index + 1}`, HeadingLevel.HEADING_2),
    paragraph(`오류 설명\n${description}`),
    paragraph(`판단 근거\n${evidence}`),
  ]);
  const selfExplanation = reviewed
    ? `AI 답변 ${reviewed}건을 검토해 ${decisions.사용}건을 사용했습니다. ` +
      `${decisions.수정}건은 수정했고 ${decisions.삭제}건은 적용 대상에서 제외했습니다.`
    : '자기 설명에 반영할 확정 판단이 없습니다.';

  const children = [
    paragraph('Final Say AI 활용 리포트', HeadingLevel.TITLE),
    ...(report.project ? [paragraph(report.project.name)] : []),
    paragraph('판단 요약', HeadingLevel.HEADING_1),
    paragraph(`확정 ${reviewed}건, 미확정 ${pending}건`),
    paragraph(`수정 ${decisions.수정}건, 사용 ${decisions.사용}건, 삭제 ${decisions.삭제}건`),
    paragraph(`확정 판단 중 수정·삭제 비율 ${rate}`),
    paragraph('활용 유형', HeadingLevel.HEADING_1),
    ...(usage.length ? usage : [paragraph('확정된 활용 유형이 없습니다.')]),
    paragraph('오류 사례와 근거', HeadingLevel.HEADING_1),
    ...(errors.length ? errors : [paragraph('기록된 오류 사례가 없습니다.')]),
    ...projectSections(report),
    paragraph('자기 설명', HeadingLevel.HEADING_1),
    paragraph(selfExplanation),
  ];
  const document = new Document({
    title: 'Final Say AI 활용 리포트',
    styles: { default: { document: { paragraph: { spacing: { after: 120 } } } } },
    sections: [{ children }],
  });
  return Packer.toBuffer(document);
}
