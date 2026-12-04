# Final Say 백엔드

Final Say의 Node.js + Express API입니다. 대학 캡스톤·부트캠프 팀원이 ChatGPT·Claude Code·Codex 기록을 검토하고, 평가자가 팀에서 공개한 근거와 리포트를 열람할 수 있습니다. 연결된 React 화면은 [DEVFOLIO 실행 안내](../frontend/README.md)에서 확인할 수 있습니다.

## 폴더 구조

| 위치 | 담당 기능 |
| --- | --- |
| `index.js` | 서버 실행과 환경변수 읽기 |
| `app.js` | Express 앱과 API 라우트 연결 |
| `features/final-say/` | 대화 세션, AI 판단 초안, 작성자 검토, 리포트, Agent 코칭 |
| `features/projects/` | 팀 프로젝트·초대·평가 권한, GitHub 활동 연결, 팀 타임라인·지표 |
| `features/accounts/` | 팀원·평가자 계정, 로그인, 프로젝트 목록과 폴더 |
| `features/github/` | 저장소 조회와 활동 통계 |
| `integrations/` | Timely Claude Messages API와 Timely·OpenAI Responses API 연결 |
| `middleware/` | CORS 및 HTTP 오류 응답 |
| `shared/` | 기능 간에 공유하는 오류 타입 |

## 실행

Node.js 22.12 이상에서 저장소 루트로 이동해 실행하면 웹 화면과 API 서버가 함께 시작됩니다.

```sh
npm install
npm start
```

API 서버만 개발할 때는 `src/backend`에서 `npm install`과 `npm start`를 실행합니다.

기본 주소는 `http://127.0.0.1:8787`입니다. 프론트를 다른 로컬 주소에서 실행할 때는 서버 환경변수 `FRONTEND_ORIGIN`을 브라우저 주소의 origin과 동일하게 맞춥니다.

```sh
FRONTEND_ORIGIN=http://localhost:5173 npm --prefix src/backend start
```

| 환경변수 | 용도 |
| --- | --- |
| `PORT` | API 포트. 기본값 `8787` |
| `FRONTEND_ORIGIN` | 별도 프론트 개발 서버에 허용할 origin 한 개 |
| `GITHUB_TOKEN` | GitHub REST API 인증에 사용하는 서버 측 Personal Access Token. 미설정 시 공개 저장소 조회 |
| `ANTHROPIC_API_KEY` | Timely 발급 키. 설정하면 Claude를 우선 사용 |
| `CLAUDE_MODEL` | Timely Claude 모델 ID. 기본값 `claude-haiku-5-5` |
| `CLAUDE_EFFORT` | Claude 응답의 노력 수준. 기본값 `low` |
| `CHAT_DAILY_TOKEN_BUDGET` | 서버 전체의 Claude 일일 입출력 토큰 예산. 기본값 `450000` |
| `OPENAI_API_KEY` | AI 판단 초안과 Agent 코칭에 사용하는 서버 측 키 |
| `OPENAI_MODEL` | Structured Outputs를 지원하는 모델 ID |
| `TIMELYGPT_API_KEY` | Timely AI 발급 키. 설정 시 Timely Direct API 사용 |
| `TIMELYGPT_MODEL` | Timely의 OpenAI 모델 ID. 기본값 `gpt-4.1-mini` |

Claude 예산은 한국 시간 자정에 갱신됩니다. 단일 백엔드 프로세스가 요청 전 예상 입력 상한과 최대 출력 토큰을 예약하고, 응답의 사용량으로 정산합니다. 필요한 예산이 부족하면 HTTP 429를 반환합니다. 타임아웃 등으로 사용량을 확인할 수 없으면 예약량을 유지합니다. 원장 `.usage/claude-tokens.json`은 재시작 후에도 유지되며 날짜와 토큰 합계만 저장합니다.

모델 설정 없이도 팀 구성, 로그 등록, 수동 판단 저장, 리포트와 공개 GitHub 조회를 사용할 수 있습니다. 계정, 프로젝트, 세션, 팀원 초대 코드와 접근 토큰은 서버 메모리에 저장되며 재시작 시 초기화됩니다.

## 계정과 프로젝트 목록

`POST /api/accounts/signup`에 `{name,email,password,role}`을 전달합니다. 팀원은 `student`, 평가자는 `manager`입니다. 가입 또는 로그인(`POST /api/accounts/login`)이 반환한 `token`은 이후 요청의 Bearer 토큰입니다. 프로필은 `GET/PATCH /api/accounts/me`, 로그아웃은 `POST /api/accounts/logout`을 사용합니다.

프로젝트 코드에는 생성 시 반환된 `project.id`(UUID)를 사용합니다. 로그인한 기업·교수 계정은 `PUT /api/accounts/projects/:projectId`에 빈 객체 `{}`를 보내 프로젝트를 등록합니다. 팀원 계정은 생성 또는 초대 수락 시 받은 토큰을 `{projectToken}`으로 전달합니다. 두 계정 모두 `category`, `folderId`, `favorite`를 함께 보낼 수 있습니다. 등록 응답은 HTTP 200과 `{entry}`이며, 기업·교수의 `entry.role`은 `evaluator`, `memberId`는 `null`입니다.

등록한 프로젝트는 계정 토큰으로 접근합니다. `GET /api/accounts/workspace`는 내 프로젝트와 폴더를 반환합니다. `PATCH /api/accounts/projects/:projectId`는 분류·폴더·즐겨찾기를 수정합니다. 폴더·평가자 그룹은 `POST /api/accounts/folders`와 `PATCH/DELETE /api/accounts/folders/:id`로 관리합니다.

평가자는 `PUT /api/accounts/projects/:projectId/members/:memberId/favorite`에 `{favorite:true}` 또는 `{favorite:false}`를 보내 팀원을 즐겨찾기할 수 있습니다. `PATCH /api/accounts/me`의 `avatar`는 PNG·JPEG·WebP 형식의 128KiB 이하 이미지 데이터 URL 또는 `null`입니다.

## 팀 프로젝트 API

프로젝트를 등록한 계정의 로그인 토큰 또는 프로젝트 생성·초대 수락 응답의 `token`을 이후 요청의 `Authorization: Bearer <token>`로 전달합니다. 팀장(`owner`)과 팀원(`member`)은 본인 세션을 관리합니다. 평가자(`evaluator`)는 팀원이 발행한 항목을 읽고 평가용 질문을 요청할 수 있습니다. 팀장만 멤버를 초대하고 저장소를 연결할 수 있습니다.

아래 경로는 `/api/projects` 기준입니다. `:id`는 프로젝트 ID입니다.

| 요청 | 입력 및 결과 |
| --- | --- |
| `POST /` | `{ name, displayName, githubLogin? }`로 프로젝트와 팀장 접근 토큰 생성 |
| `GET /:id` | 역할, 프로젝트와 팀원 정보 조회 |
| `POST /:id/invites` | `{ expiresInSeconds? }`로 일회용 초대 코드 발급 |
| `POST /:id/join` | `{ code, displayName, githubLogin? }`로 팀원 가입 및 접근 토큰 발급 |
| `PUT /:id/repository` | `{ repo, repositoryToken? }`로 GitHub 저장소 연결 또는 새로고침 |
| `GET /:id/repository` | 저장소 상세, README, 활동 반환. 평가자는 공개 저장소만 열람 |
| `POST /:id/sessions` | `{ tool, entries: [{ prompt, answer }] }`로 본인 세션 등록 |
| `POST /:id/sessions/import` | `{ tool, format, content }`로 업로드 또는 붙여넣은 대화 파싱 및 등록 |
| `GET /:id/sessions` | 본인 세션 목록 조회 |
| `GET /:id/sessions/:sid` · `DELETE /:id/sessions/:sid` | 본인 세션 조회·삭제 |
| `POST /:id/sessions/:sid/analyze` | 본인 세션의 AI 판단 초안 생성 |
| `GET /:id/sessions/:sid/link-suggestions` | 대화의 `#이슈·PR 번호`, GitHub URL, 커밋 SHA에서 연결 후보 찾기 |
| `PATCH /:id/sessions/:sid/answers/:answerId` | `수정 / 사용 / 삭제` 결정과 작업 유형, 이유, 오류 근거 저장 |
| `PATCH /:id/sessions/:sid/answers/:answerId/evidence` | GitHub 활동 링크, 코드 비교, 프롬프트 변화 근거 등록 |
| `PUT /:id/sessions/:sid/publication` | `{ answerIds?, links? }`로 확정한 사례를 발행. `answerIds` 생략 시 확정 사례 전체 발행 |
| `DELETE /:id/sessions/:sid/publication` | 해당 세션의 발행 취소 |
| `GET /:id/sessions/:sid/report` · `GET /:id/sessions/:sid/report.docx` | 본인 세션의 JSON·Word 리포트 |
| `POST /:id/sessions/:sid/agent` | `{ message, history? }`로 본인 AI 활용 코칭 |
| `POST /:id/sessions/:sid/interview` | `{ message, history? }`로 본인의 확정 판단을 바탕으로 모의 면접 진행 |
| `GET /:id/report` · `GET /:id/timeline` · `GET /:id/report.docx` | 팀 리포트, 개발 활동과 AI 사례 타임라인, Word 다운로드 |
| `POST /:id/agent` | 평가자가 공유된 사례를 바탕으로 평가 질문 요청 |

`tool`은 `claude-code`, `codex`, `chatgpt` 중 하나입니다. Claude Code와 Codex 대화 파일은 프론트에서 텍스트로 읽어 `content`에 전달합니다. `format`은 `txt`, `md`, `jsonl`을 사용합니다. 한 세션에 질문·답변 쌍을 최대 30개, 질문과 답변을 각각 최대 12,000자까지 등록할 수 있습니다.

### ChatGPT 대화 붙여넣기

프론트에서 질문과 답변 입력란을 제공하고 `POST /api/projects/:projectId/sessions`로 보내면 됩니다. 팀원 토큰은 `Authorization` 헤더로 전달합니다.

```json
{
  "tool": "chatgpt",
  "entries": [
    {
      "prompt": "오류를 재현하려면 어떤 조건이 필요한가요?",
      "answer": "만료된 세션에서 다시 로그인하는 테스트를 추가하세요."
    }
  ]
}
```

한 입력란에서 여러 질문과 답변을 가져올 때는 각 메시지 앞에 `사용자:`와 `ChatGPT:` 또는 `User:`와 `Assistant:`를 붙입니다. `POST /api/projects/:projectId/sessions/import`에 `tool: "chatgpt"`, `format: "txt"` 또는 `"md"`, 대화 `content`를 전달합니다. 이후 판단 확정, 공유 사례 발행, JSON·Word 리포트는 다른 도구와 같은 API를 사용합니다.

### 링크와 지표 입력

```json
{
  "link": { "type": "pull", "id": 42 },
  "codeComparison": { "original": "return value", "final": "return normalize(value)" },
  "promptComparison": {
    "firstPrompt": "오류를 고쳐줘",
    "followupPrompt": "오류를 고쳐줘. 만료된 세션으로 다시 로그인한다.",
    "criteria": [{ "type": "reproduction", "evidence": "만료된 세션으로 다시 로그인한다" }]
  }
}
```

링크는 `commit`, `pull`, `issue`를 지원합니다. 연결한 저장소의 최근 활동에서 선택하거나 연결 후보를 확인한 뒤 저장합니다. 코드 수정률은 줄 단위 추가·삭제·교체의 최소 횟수를 더 긴 코드의 줄 수로 나눠 계산합니다. 프롬프트 지표는 `reproduction`, `constraints`, `testCriteria` 중 최초 질문에 없고 후속 질문에 추가된 것으로 작성자가 확인한 기준 수를 보여줍니다. 팀 리포트의 평균은 비교에 필요한 입력이 있는 사례를 기준으로 집계합니다.

팀 리포트, 타임라인, Word API에 `?memberId=...`를 전달하면 개인 범위로 조회합니다. GitHub 집계는 등록된 GitHub 계정명과 API가 가져온 최근 활동을 기준으로 합니다. 팀의 AI 기록 연결 비율은 조회한 PR 중 확정 AI 사례가 연결된 PR 비율입니다. GitHub 계정명은 팀원이 입력합니다.

평가자 화면에는 발행 당시 선택한 확정 판단, 이유, 오류 근거와 공유 링크가 보입니다. 이후 수정은 다시 발행할 때 반영됩니다. 원본 대화와 비교 코드, 비공개 GitHub 저장소의 README 및 활동은 팀의 작성·검토 단계에서 사용합니다. Word 리포트와 평가 질문은 같은 공유 범위를 따릅니다.

코칭·평가 질문의 `history`는 최근 사용자·Agent 메시지 최대 12개를 `{ role: "user" | "assistant", content }` 배열로 전달합니다.

## 개별 세션 API

| 요청 | 입력 및 결과 |
| --- | --- |
| `POST /api/final-say/sessions` | `{ tool, entries: [{ prompt, answer }] }`로 등록. 응답의 `id`는 세션 ID, `entries[].id`는 답변 ID |
| `POST /api/final-say/sessions/:sessionId/analyze` | AI 판단 초안을 추가한 답변 배열 반환. 근거가 부족한 답변의 `draft`는 `null` |
| `PATCH /api/final-say/sessions/:sessionId/answers/:answerId` | `{ decision, category, reason, error? }`로 작성자 판단 저장. `error`에는 `{ description, evidence }` 전달 가능 |
| `GET /api/final-say/sessions/:sessionId/report` | 검토·미확정 건수, 판단별 건수, 수정·삭제 비율, 활용 유형, 오류 근거 반환 |
| `GET /api/final-say/sessions/:sessionId/report.docx` | 같은 집계를 담은 Word 파일 다운로드 |
| `POST /api/final-say/sessions/:sessionId/agent` | `{ message }`를 받아 확인된 기록을 바탕으로 코칭 응답 `{ reply }` 반환 |
| `GET /api/github?repo=owner/name` | 저장소 설명, README, 커밋, PR, 이슈 조회. GitHub 저장소 URL도 허용 |

`tool`은 `claude-code`, `codex`, `chatgpt` 중 하나입니다. `decision`은 `수정`, `사용`, `삭제` 중 하나이고 `category`는 `코드 생성`, `디버깅`, `아키텍처 설계`, `기타` 중 하나입니다. `삭제`는 제안을 반영하지 않았다는 판단이며 원문과 검토 기록은 유지됩니다. 수정·삭제 비율의 분모는 작성자가 판단을 확정한 답변 수입니다.

세션 등록 예시

```json
{
  "tool": "codex",
  "entries": [
    {
      "prompt": "로그인 오류를 재현하려면 어떤 조건이 필요한가요?",
      "answer": "만료된 토큰으로 로그인 후 새로고침하는 테스트를 추가하세요."
    }
  ]
}
```

### GitHub 토큰과 README 더보기

GitHub에서 조회할 저장소로 범위를 제한한 Fine-grained Personal Access Token을 발급합니다. `Metadata`, `Contents`, `Pull requests`, `Issues`에 읽기 권한을 설정합니다. [GitHub 토큰 권한 문서](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens)

`src/backend/.env`에 `GITHUB_TOKEN=발급받은_토큰`을 설정하고, 저장소 루트에서 실행합니다. 이 파일은 Git에서 제외됩니다.

```sh
node --env-file=src/backend/.env src/backend/index.js
```

공용 `GITHUB_TOKEN`은 공개 저장소를 조회합니다. 비공개 저장소를 연결하거나 새로고침할 때 팀장이 해당 저장소에 접근 가능한 개인 토큰을 `repositoryToken`에 전달합니다. 이 토큰은 해당 요청에만 사용합니다. 팀원은 연결 시 수집한 저장소 정보를 열람할 수 있습니다.

프론트는 `project.readme`에서 처음 몇 줄을 보여주고, `더보기`를 누르면 같은 본문을 펼칠 수 있습니다. `project.readmeTruncated`가 `true`면 서버가 30,000자까지만 가져온 상태이며, `project.url`로 GitHub 원문을 열 수 있습니다.

### Word 다운로드

세션 등록 응답의 `id`로 바꿔 실행합니다.

```sh
curl --fail --output final-say-report.docx \
  'http://127.0.0.1:8787/api/final-say/sessions/SESSION_ID/report.docx'
```

Word와 JSON 리포트는 같은 집계 함수를 사용합니다. 오류 사례에는 작성자가 입력한 설명과 근거가 포함됩니다.

## 검증

```sh
node --test src/backend/test/*.test.js
```
