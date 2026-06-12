// 오케스트레이터 — PRD 멀티 에이전트 파이프라인 전체 제어
import { mkdir, writeFile } from "node:fs/promises";
import {
  researchAgent,
  prdWriterAgent,
  reviewAgent,
  prdReviserAgent,
  userStoryAgent,
  taskBreakdownAgent,
  techSpecAgent,
} from "./agents/index.js";
import { saveToNotion } from "./notion.js";

const DEFAULT_IDEA = "구독자 관리 SaaS 아이디어";
const OUTPUT_DIR = new URL("./output/", import.meta.url);
const MAX_REVIEW_LOOPS = Number.parseInt(process.env.MAX_REVIEW_LOOPS ?? "2", 10);

/**
 * 아이디어를 입력받아 리서치 → PRD 작성 → 검토 루프 → 병렬 변환까지 실행한다.
 * @param {string} idea
 */
export async function runPRDPipeline(idea) {
  console.log(`\n[1/4] 리서치 진행 중...`);
  const research = await researchAgent(idea);

  console.log(`[2/4] PRD 초안 작성 중...`);
  let prd = await prdWriterAgent(idea, research);

  console.log(`[3/4] 검토 루프 시작 (최대 ${MAX_REVIEW_LOOPS}회)`);
  for (let i = 0; i < MAX_REVIEW_LOOPS; i++) {
    const feedback = await reviewAgent(prd);
    console.log(
      `  - 검토 ${i + 1}/${MAX_REVIEW_LOOPS}: score=${feedback.score}, passed=${feedback.passed}`
    );

    if (feedback.passed) break;

    prd = await prdReviserAgent(prd, feedback);
  }

  console.log(`[4/4] 유저 스토리 / 태스크 분해 / 기술 스펙 병렬 생성 중...`);
  const [userStories, tasks, techSpec] = await Promise.all([
    userStoryAgent(prd),
    taskBreakdownAgent(prd),
    techSpecAgent(prd),
  ]);

  const title = extractTitle(prd, idea);

  await saveLocal({ research, prd, userStories, tasks, techSpec });

  try {
    const url = await saveToNotion({ title, prd, userStories, tasks, techSpec });
    console.log(`\nNotion 페이지 저장 완료: ${url}`);
  } catch (err) {
    console.warn(`\nNotion 저장 실패 (로컬 파일로 대체됨): ${err.message}`);
  }

  return { idea, research, prd, userStories, tasks, techSpec };
}

/** PRD 첫 줄("# 제품명")에서 제목을 추출, 없으면 idea를 사용 */
function extractTitle(prd, idea) {
  const match = prd.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : idea;
}

/** 파이프라인 결과를 output/ 디렉토리에 마크다운으로 저장 */
async function saveLocal({ research, prd, userStories, tasks, techSpec }) {
  await mkdir(OUTPUT_DIR, { recursive: true });

  await Promise.all([
    writeFile(new URL("research.md", OUTPUT_DIR), research),
    writeFile(new URL("prd.md", OUTPUT_DIR), prd),
    writeFile(new URL("user-stories.md", OUTPUT_DIR), userStories),
    writeFile(new URL("tasks.md", OUTPUT_DIR), tasks),
    writeFile(new URL("tech-spec.md", OUTPUT_DIR), techSpec),
  ]);

  console.log(`\n로컬 저장 완료: output/`);
}

const idea = process.argv[2] || DEFAULT_IDEA;

runPRDPipeline(idea).catch((err) => {
  console.error("파이프라인 실행 중 오류 발생:", err);
  process.exitCode = 1;
});
