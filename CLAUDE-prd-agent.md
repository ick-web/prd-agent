# PRD 멀티 에이전트 시스템

## 프로젝트 개요
아이디어 메모를 입력받아 리서치 → PRD 작성 → 검토 루프 → 병렬 변환(유저 스토리 / 태스크 / 기술 스펙)까지 자동화하는 멀티 에이전트 파이프라인.
최종 산출물은 Notion 페이지 및 로컬 마크다운 파일로 저장된다.

## 디렉토리 구조
```
prd-agent/
├── index.js          # 오케스트레이터 — 파이프라인 전체 제어
├── llm.js            # LLM 공통 클라이언트 (provider 교체는 여기만)
├── notion.js         # Notion 저장 핸들러
├── agents/
│   └── index.js      # 에이전트 6개 정의
├── output/           # 생성된 마크다운 파일 저장
└── .env              # API 키 (절대 커밋하지 말 것)
```

## 에이전트 역할 및 실행 순서
1. **researchAgent** — 웹 검색으로 시장 조사, 경쟁사, 페르소나 수집
2. **prdWriterAgent** — 리서치 결과를 바탕으로 PRD 초안 작성
3. **reviewAgent** — PRD 품질 검토 후 JSON 피드백 반환 `{ passed, score, issues, suggestions }`
4. **prdReviserAgent** — 검토 피드백 반영 수정 (최대 `MAX_REVIEW_LOOPS`회 반복)
5. **userStoryAgent** — 에픽 / 스토리 / 인수 조건 / 스토리 포인트 생성 (병렬)
6. **taskBreakdownAgent** — 스프린트 단위 태스크 분해 (병렬)
7. **techSpecAgent** — API 설계, 데이터 모델, 기술 스택 제안 (병렬)

5·6·7번은 `Promise.all`로 동시 실행한다.

## 코딩 규칙
- 모든 에이전트 함수는 `agents/index.js` 에만 작성한다
- LLM 호출은 반드시 `llm.js`의 `callLLM(system, message, opts)` 를 경유한다
  - provider 교체가 필요하면 `llm.js` 만 수정하고 에이전트 코드는 건드리지 않는다
- 에이전트 추가 시 `index.js`의 `runPRDPipeline` 함수에 단계를 명시적으로 등록한다
- 검토 루프 무한 반복 방지: `MAX_REVIEW_LOOPS` 환경변수로 상한 설정 (기본값 2)
- Notion 저장 실패는 파이프라인을 중단시키지 않는다 — 로컬 파일로 폴백

## 환경변수
| 변수 | 필수 | 설명 |
|------|------|------|
| `ANTHROPIC_API_KEY` | ✅ | Claude API 키 |
| `LLM_MODEL` | ✅ | 기본값 `claude-sonnet-4-20250514` |
| `MAX_REVIEW_LOOPS` | ✅ | 검토 루프 최대 횟수 (기본값 2) |
| `NOTION_API_KEY` | ⬜ | 없으면 로컬 저장만 |
| `NOTION_DATABASE_ID` | ⬜ | Notion 데이터베이스 ID |

## 실행 방법
```bash
# 기본 예시로 실행
npm start

# 아이디어 직접 입력
node --env-file=.env index.js "구독자 관리 SaaS 아이디어"
```

## PRD 출력 형식 (고정 구조)
에이전트가 생성하는 PRD는 반드시 아래 섹션을 포함해야 한다.
빠진 섹션이 있으면 reviewAgent가 `passed: false`를 반환한다.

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

## 작업 시 주의사항
- `.env` 파일은 절대 커밋하지 않는다 — `.gitignore`에 등록 필수
- `output/` 디렉토리는 커밋하지 않는다
- 에이전트 프롬프트 수정 시 `reviewAgent`의 체크리스트도 함께 업데이트한다
- Notion API는 블록 100개 제한이 있다 — `notion.js`의 청크 분할 로직을 유지한다

## 자주 하는 작업
- **에이전트 프롬프트 개선**: `agents/index.js` 해당 함수의 system 프롬프트 수정
- **모델 교체**: `.env`의 `LLM_MODEL` 값 변경
- **Ollama 전환**: `llm.js`의 `callLLM` 함수를 ollama SDK로 교체
- **새 에이전트 추가**: `agents/index.js`에 함수 추가 → `index.js` 파이프라인에 등록
