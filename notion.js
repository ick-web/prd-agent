// Notion 저장 핸들러 — 저장 실패 시 호출자가 로컬 파일로 폴백할 수 있도록 예외를 던진다
import { Client } from "@notionhq/client";

const NOTION_BLOCK_CHUNK = 100; // Notion API: 페이지 생성/children 추가 시 블록 100개 제한

/**
 * 마크다운 텍스트를 Notion 블록 배열로 변환한다.
 * 지원: #/##/### 헤딩, -/* 불릿, 1. 숫자 목록, 나머지는 문단
 * @param {string} markdown
 * @returns {object[]} Notion block 객체 배열
 */
function markdownToBlocks(markdown) {
  const lines = markdown.split("\n");
  const blocks = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const text = (content) => [{ type: "text", text: { content: content.slice(0, 2000) } }];

    if (line.startsWith("### ")) {
      blocks.push({ type: "heading_3", heading_3: { rich_text: text(line.slice(4)) } });
    } else if (line.startsWith("## ")) {
      blocks.push({ type: "heading_2", heading_2: { rich_text: text(line.slice(3)) } });
    } else if (line.startsWith("# ")) {
      blocks.push({ type: "heading_1", heading_1: { rich_text: text(line.slice(2)) } });
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      blocks.push({
        type: "bulleted_list_item",
        bulleted_list_item: { rich_text: text(line.slice(2)) },
      });
    } else if (/^\d+\.\s/.test(line)) {
      blocks.push({
        type: "numbered_list_item",
        numbered_list_item: { rich_text: text(line.replace(/^\d+\.\s/, "")) },
      });
    } else {
      blocks.push({ type: "paragraph", paragraph: { rich_text: text(line) } });
    }
  }

  return blocks;
}

/**
 * blocks를 100개 단위로 나누어 페이지를 생성하고 이어서 추가한다.
 * @param {Client} client
 * @param {string} title
 * @param {string} databaseId
 * @param {object[]} blocks
 */
async function createPageWithBlocks(client, title, databaseId, blocks) {
  const firstChunk = blocks.slice(0, NOTION_BLOCK_CHUNK);
  const rest = blocks.slice(NOTION_BLOCK_CHUNK);

  const page = await client.pages.create({
    parent: { database_id: databaseId },
    properties: {
      title: { title: [{ type: "text", text: { content: title } }] },
    },
    children: firstChunk,
  });

  for (let i = 0; i < rest.length; i += NOTION_BLOCK_CHUNK) {
    await client.blocks.children.append({
      block_id: page.id,
      children: rest.slice(i, i + NOTION_BLOCK_CHUNK),
    });
  }

  return page;
}

/**
 * PRD 파이프라인 결과를 Notion 페이지로 저장한다.
 * NOTION_API_KEY / NOTION_DATABASE_ID가 없으면 즉시 예외를 던진다 (호출자가 로컬 폴백 처리).
 * @param {{ title: string, prd: string, userStories: string, tasks: string, techSpec: string }} doc
 * @returns {Promise<string>} 생성된 Notion 페이지 URL
 */
export async function saveToNotion({ title, prd, userStories, tasks, techSpec }) {
  const apiKey = process.env.NOTION_API_KEY;
  const databaseId = process.env.NOTION_DATABASE_ID;

  if (!apiKey || !databaseId) {
    throw new Error("NOTION_API_KEY 또는 NOTION_DATABASE_ID가 설정되지 않았습니다.");
  }

  const client = new Client({ auth: apiKey });

  const blocks = [
    ...markdownToBlocks(prd),
    { type: "heading_1", heading_1: { rich_text: [{ type: "text", text: { content: "유저 스토리" } }] } },
    ...markdownToBlocks(userStories),
    { type: "heading_1", heading_1: { rich_text: [{ type: "text", text: { content: "태스크 분해" } }] } },
    ...markdownToBlocks(tasks),
    { type: "heading_1", heading_1: { rich_text: [{ type: "text", text: { content: "기술 스펙" } }] } },
    ...markdownToBlocks(techSpec),
  ];

  const page = await createPageWithBlocks(client, title, databaseId, blocks);
  return page.url;
}
