# Final Say 백엔드

Final Say의 Node.js + Express API입니다. 프론트에서 선택한 Claude Code·Codex 질문과 답변으로 세션을 만들고, 사용자가 확정한 판단을 리포트에 반영합니다.

## 폴더 구조

| 위치 | 담당 기능 |
| --- | --- |
| `index.js` | 서버 실행과 환경변수 읽기 |
| `app.js` | Express 앱과 API 라우트 연결 |
| `features/final-say/` | 대화 세션, AI 판단 초안, 작성자 검토, 리포트, Agent 코칭 |
| `features/github/` | 공개 저장소 조회와 활동 통계 |
| `integrations/` | OpenAI API 연결 |
| `middleware/` | CORS 및 HTTP 오류 응답 |
| `shared/` | 기능 간에 공유하는 오류 타입 |

## 실행

Node.js 22 환경에서 저장소 루트를 기준으로 실행합니다.

```sh
npm --prefix src/backend ci
npm --prefix src/backend start
```

기본 주소는 `http://127.0.0.1:8787`입니다. 프론트를 다른 로컬 주소에서 실행할 때는 서버 환경변수 `FRONTEND_ORIGIN`을 브라우저 주소의 origin과 동일하게 맞춥니다.

```sh
FRONTEND_ORIGIN=http://localhost:5173 npm --prefix src/backend start
```

| 환경변수 | 용도 |
| --- | --- |
| `PORT` | API 포트. 기본값 `8787` |
| `FRONTEND_ORIGIN` | 별도 프론트 개발 서버에 허용할 origin 한 개 |
| `OPENAI_API_KEY` | AI 판단 초안과 Agent 코칭에 사용하는 서버 측 키 |
| `OPENAI_MODEL` | Structured Outputs를 지원하는 모델 ID |

모델 설정 없이도 세션 등록, 수동 판단 저장, JSON 리포트와 공개 GitHub 저장소 조회를 사용할 수 있습니다. 세션은 서버 메모리에 저장되며 재시작 시 초기화됩니다.

## API

| 요청 | 입력 및 결과 |
| --- | --- |
| `POST /api/final-say/sessions` | `{ tool, entries: [{ prompt, answer }] }`로 등록. 응답의 `id`는 세션 ID, `entries[].id`는 답변 ID |
| `POST /api/final-say/sessions/:sessionId/analyze` | AI 판단 초안을 추가한 답변 배열 반환. 근거가 부족한 답변의 `draft`는 `null` |
| `PATCH /api/final-say/sessions/:sessionId/answers/:answerId` | `{ decision, category, reason, error? }`로 작성자 판단 저장. `error`에는 `{ description, evidence }` 전달 가능 |
| `GET /api/final-say/sessions/:sessionId/report` | 검토·미확정 건수, 판단별 건수, 수정·삭제 비율, 활용 유형, 오류 근거 반환 |
| `GET /api/final-say/sessions/:sessionId/report.docx` | 같은 집계를 담은 Word 파일 다운로드 |
| `POST /api/final-say/sessions/:sessionId/agent` | `{ message }`를 받아 확인된 기록을 바탕으로 코칭 응답 `{ reply }` 반환 |
| `GET /api/github?repo=owner/name` | 공개 저장소의 설명, README, 커밋, PR, 이슈 조회. GitHub 저장소 URL도 허용 |

`tool`은 `claude-code` 또는 `codex`입니다. `decision`은 `수정`, `사용`, `삭제` 중 하나이고 `category`는 `코드 생성`, `디버깅`, `아키텍처 설계`, `기타` 중 하나입니다. `삭제`는 제안을 반영하지 않았다는 판단이며 원문과 검토 기록은 유지됩니다. 수정·삭제 비율의 분모는 작성자가 판단을 확정한 답변 수입니다.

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

### Word 다운로드

세션 등록 응답의 `id`로 바꿔 실행합니다.

```sh
curl --fail --output final-say-report.docx \
  'http://127.0.0.1:8787/api/final-say/sessions/SESSION_ID/report.docx'
```

Word와 JSON 리포트는 같은 집계 함수를 사용합니다. 오류 사례에는 작성자가 입력한 설명과 근거가 포함됩니다.
