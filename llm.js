// LLM 공통 클라이언트 — provider 교체는 이 파일만 수정한다
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.LLM_MODEL || "claude-sonnet-4-20250514";

// Anthropic 서버사이드 웹 검색 도구 — researchAgent에서 사용
export const WEB_SEARCH_TOOL = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: 5,
};

/**
 * @param {string} system - 시스템 프롬프트
 * @param {string} message - 사용자 메시지
 * @param {{ maxTokens?: number, tools?: object[], temperature?: number }} opts
 * @returns {Promise<string>} 모델의 텍스트 응답 (텍스트 블록만 합쳐서 반환)
 */
const MAX_RATE_LIMIT_RETRIES = 5;

export async function callLLM(system, message, opts = {}) {
  const { maxTokens = 4096, tools, temperature } = opts;

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: message }],
        ...(tools ? { tools } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
      });

      return response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();
    } catch (err) {
      if (err?.status !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) throw err;

      const retryAfter = Number.parseInt(err.headers?.["retry-after"] ?? "", 10);
      const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 30) * 1000;
      console.log(`  [rate limit] ${waitMs / 1000}초 대기 후 재시도 (${attempt + 1}/${MAX_RATE_LIMIT_RETRIES})...`);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}
