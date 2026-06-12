# PRD Agent

아이디어 메모를 입력받아 **리서치 → PRD 작성 → 검토 루프 → 병렬 변환(유저 스토리 / 태스크 분해 / 기술 스펙)** 까지 자동화하는 멀티 에이전트 파이프라인입니다. 최종 산출물은 로컬 마크다운 파일(`output/`)과 Notion 페이지로 저장됩니다.

## 동작 방식

```
아이디어
  └─▶ [1] researchAgent      웹 검색 기반 시장/경쟁사/페르소나 조사
        └─▶ [2] prdWriterAgent   리서치 기반 PRD 초안 작성
              └─▶ [3] reviewAgent ⇄ prdReviserAgent   검토 → 수정 (최대 N회 반복)
                    └─▶ [4] (병렬) userStoryAgent / taskBreakdownAgent / techSpecAgent
                          └─▶ 로컬(output/) + Notion 저장
```

## 디렉토리 구조

```
prd-agent/
├── index.js          # 오케스트레이터 — 파이프라인 전체 제어
├── llm.js            # LLM 공통 클라이언트 (Anthropic API)
├── notion.js         # Notion 저장 핸들러 (마크다운 → 블록 변환)
├── agents/
│   └── index.js      # 에이전트 정의 (research, prdWriter, review, prdReviser, userStory, taskBreakdown, techSpec)
└── output/           # 생성된 마크다운 파일 저장 위치
```

## 설치

```bash
npm install
```

## 환경 변수

`.env.example`을 복사해 `.env`를 생성한 뒤 값을 채워주세요.

```bash
cp .env.example .env
```

| 변수 | 필수 | 설명 |
|------|------|------|
| `ANTHROPIC_API_KEY` | ✅ | Claude API 키 |
| `LLM_MODEL` | ✅ | 사용할 모델 (기본값 `claude-sonnet-4-20250514`) |
| `MAX_REVIEW_LOOPS` | ✅ | PRD 검토 루프 최대 반복 횟수 (기본값 `2`) |
| `NOTION_API_KEY` | ⬜ | 없으면 로컬 저장만 수행 |
| `NOTION_DATABASE_ID` | ⬜ | 결과를 저장할 Notion 데이터베이스 ID |

## 실행

```bash
# 기본 예시 아이디어로 실행
npm start

# 아이디어 직접 입력
node --env-file=.env index.js "구독자 관리 SaaS 아이디어"
```

## 출력물

파이프라인 실행이 끝나면 `output/` 디렉토리에 다음 파일이 생성됩니다.

- `research.md` — 리서치 결과
- `prd.md` — 최종 PRD (검토/수정 루프 반영)
- `user-stories.md` — 에픽 / 유저 스토리 / 인수 조건 / 스토리 포인트
- `tasks.md` — 스프린트 단위 태스크 분해
- `tech-spec.md` — API 설계, 데이터 모델, 기술 스택

`NOTION_API_KEY`와 `NOTION_DATABASE_ID`가 설정되어 있으면 동일한 내용이 Notion 페이지로도 생성됩니다. Notion 저장이 실패해도 파이프라인은 중단되지 않고 로컬 파일로 폴백됩니다.

## PRD 출력 형식

`prdWriterAgent`가 생성하는 PRD는 다음 섹션을 모두 포함해야 합니다 (누락 시 `reviewAgent`가 `passed: false` 반환):

```
# 제품명
## 1. 배경 및 목적
## 2. 타겟 사용자
## 3. 핵심 문제 정의
## 4. 제품 목표 (OKR)
## 5. 범위 (In-scope / Out-of-scope)
## 6. 기능 요구사항 (P0/P1/P2)
## 7. 비기능 요구사항
## 8. 성공 지표 (KPI)
## 9. 출시 기준
## 10. 리스크 및 제약사항
```
