import { callLLM, WEB_SEARCH_TOOL } from "../llm.js";

// PRD가 반드시 포함해야 하는 섹션 — reviewAgent의 체크리스트와 동기화 유지
export const PRD_SECTIONS = [
  "배경 및 목적",
  "타겟 사용자",
  "핵심 문제 정의",
  "제품 목표 (OKR)",
  "범위 (In-scope / Out-of-scope)",
  "기능 요구사항 (P0/P1/P2)",
  "비기능 요구사항",
  "성공 지표 (KPI)",
  "출시 기준",
  "리스크 및 제약사항",
];

/**
 * 1. 웹 검색으로 시장 조사, 경쟁사, 페르소나 수집
 * @param {string} idea
 * @returns {Promise<string>} 리서치 요약 (마크다운)
 */
export async function researchAgent(idea) {
  const system = `당신은 제품 리서치 전문가입니다. 주어진 아이디어에 대해 웹 검색을 활용해
시장 동향, 경쟁사 분석, 타겟 페르소나를 조사하고 마크다운으로 요약하세요.
출력은 다음 섹션을 포함해야 합니다: ## 시장 동향, ## 경쟁사 분석, ## 타겟 페르소나.`;

  return callLLM(system, `다음 아이디어를 리서치하세요:\n\n${idea}`, {
    maxTokens: 4096,
    tools: [WEB_SEARCH_TOOL],
  });
}

/**
 * 2. 리서치 결과를 바탕으로 PRD 초안 작성
 * @param {string} idea
 * @param {string} research
 * @returns {Promise<string>} PRD 초안 (마크다운)
 */
export async function prdWriterAgent(idea, research) {
  const sectionList = PRD_SECTIONS.map((s, i) => `## ${i + 1}. ${s}`).join("\n");

  const system = `당신은 PRD(제품 요구사항 문서) 작성 전문가입니다.
주어진 아이디어와 리서치 결과를 바탕으로 완전한 PRD를 마크다운으로 작성하세요.

출력은 반드시 다음 구조를 그대로 따라야 합니다 (제목과 순서, 섹션 번호 유지):
# 제품명
${sectionList}

빠진 섹션 없이 모두 작성하고, 각 섹션은 구체적이고 실행 가능한 내용으로 채우세요.`;

  return callLLM(
    system,
    `## 아이디어\n${idea}\n\n## 리서치 결과\n${research}`,
    { maxTokens: 8192 }
  );
}

/**
 * 3. PRD 품질 검토 후 JSON 피드백 반환
 * @param {string} prd
 * @returns {Promise<{ passed: boolean, score: number, issues: string[], suggestions: string[] }>}
 */
export async function reviewAgent(prd) {
  const sectionList = PRD_SECTIONS.map((s, i) => `${i + 1}. ${s}`).join("\n");

  const system = `당신은 PRD 품질 검토자입니다. 아래 체크리스트를 기준으로 PRD를 평가하세요.

체크리스트 (필수 섹션, 빠지면 안 됨):
${sectionList}

각 섹션이 존재하고, 내용이 구체적이며 실행 가능한지 평가하세요.
점수는 0~100점, 80점 이상이고 필수 섹션이 모두 존재해야 passed: true입니다.

반드시 아래 JSON 형식으로만 응답하세요. 마크다운 코드 블록이나 다른 텍스트를 추가하지 마세요:
{
  "passed": boolean,
  "score": number,
  "issues": string[],
  "suggestions": string[]
}`;

  const raw = await callLLM(system, prd, { maxTokens: 2048, temperature: 0 });

  try {
    const jsonText = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    return JSON.parse(jsonText);
  } catch (err) {
    return {
      passed: false,
      score: 0,
      issues: [`reviewAgent 응답을 JSON으로 파싱하지 못했습니다: ${err.message}`],
      suggestions: ["검토 응답 형식을 확인하세요."],
    };
  }
}

/**
 * 4. 검토 피드백을 반영하여 PRD 수정
 * @param {string} prd
 * @param {{ issues: string[], suggestions: string[] }} feedback
 * @returns {Promise<string>} 수정된 PRD (마크다운)
 */
export async function prdReviserAgent(prd, feedback) {
  const system = `당신은 PRD 수정 전문가입니다. 주어진 PRD와 검토 피드백을 바탕으로
PRD를 수정하세요. 원본의 전체 구조(섹션 제목과 순서)는 유지하고,
지적된 문제와 제안을 반영하여 내용을 보강하세요.
최종 결과는 전체 PRD 마크다운 전문을 출력하세요 (일부만 출력하지 마세요).`;

  const message = `## 기존 PRD\n${prd}\n\n## 검토 피드백\n${JSON.stringify(
    feedback,
    null,
    2
  )}`;

  return callLLM(system, message, { maxTokens: 8192 });
}

/**
 * 5. 에픽 / 스토리 / 인수 조건 / 스토리 포인트 생성
 * @param {string} prd
 * @returns {Promise<string>} 유저 스토리 문서 (마크다운)
 */
export async function userStoryAgent(prd) {
  const system = `당신은 프로덕트 오너입니다. 주어진 PRD를 바탕으로 에픽과 유저 스토리를 작성하세요.
출력은 마크다운으로, 각 에픽마다 다음을 포함하세요:
- 에픽 제목과 설명
- 하위 유저 스토리 목록 ("~로서, ~하고 싶다, 그래서 ~한다" 형식)
- 각 스토리별 인수 조건 (Given/When/Then 또는 체크리스트)
- 각 스토리별 스토리 포인트 (피보나치: 1, 2, 3, 5, 8, 13)`;

  return callLLM(system, `## PRD\n${prd}`, { maxTokens: 8192 });
}

/**
 * 6. 스프린트 단위 태스크 분해
 * @param {string} prd
 * @returns {Promise<string>} 태스크 분해 문서 (마크다운)
 */
export async function taskBreakdownAgent(prd) {
  const system = `당신은 엔지니어링 매니저입니다. 주어진 PRD를 바탕으로 구현 태스크를
스프린트 단위로 분해하세요. 출력은 마크다운으로:
- 스프린트별 목표
- 각 스프린트의 태스크 목록 (담당 영역: 프론트엔드/백엔드/인프라/QA 등 명시)
- 각 태스크의 예상 소요 시간 (man-day)
- 태스크 간 의존 관계`;

  return callLLM(system, `## PRD\n${prd}`, { maxTokens: 8192 });
}

/**
 * 7. API 설계, 데이터 모델, 기술 스택 제안
 * @param {string} prd
 * @returns {Promise<string>} 기술 스펙 문서 (마크다운)
 */
export async function techSpecAgent(prd) {
  const system = `당신은 소프트웨어 아키텍트입니다. 주어진 PRD를 바탕으로 기술 스펙을 작성하세요.
출력은 마크다운으로 다음을 포함하세요:
- ## 기술 스택 (프론트엔드/백엔드/DB/인프라 추천 및 근거)
- ## 데이터 모델 (주요 엔티티와 관계, 스키마 예시)
- ## API 설계 (주요 엔드포인트, 메서드, 요청/응답 예시)
- ## 아키텍처 개요`;

  return callLLM(system, `## PRD\n${prd}`, { maxTokens: 8192 });
}
