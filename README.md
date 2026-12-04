# Likelion-Hackathon2026

## 로컬 실행

Node.js 22.12 이상에서 저장소 루트로 이동해 실행합니다.

```sh
npm install
npm start
```

`npm start`가 프론트엔드와 API 서버를 함께 실행하고 시연 계정과 프로젝트를 준비합니다. [DEVFOLIO 열기](http://127.0.0.1:5175)

시연 계정과 화면 사용 순서는 [프론트엔드 안내](src/frontend/README.md), GitHub·AI 키 설정은 [백엔드 안내](src/backend/README.md)에서 확인할 수 있습니다.

## 웹 서비스 배포

Node.js 22.12 이상인 호스트에서 저장소 루트를 작업 디렉터리로 사용합니다. 빌드 명령은 `npm ci && npm run build`, 시작 명령은 `npm run serve`입니다. Express가 호스트의 `PORT`에서 빌드한 화면과 `/api`를 함께 제공합니다. GitHub·AI 키는 호스팅 서비스의 서버 환경변수에 설정합니다.

계정과 프로젝트는 단일 프로세스의 메모리에 저장되어 재시작하면 초기화됩니다. 시연용 데이터를 채우려면 실행 중인 서버와 같은 `PORT`로 `npm --prefix src/backend run seed:demo`를 실행합니다.

Render Blueprint(`render.yaml`)는 싱가포르의 무료 웹 서비스 한 개를 생성합니다. `SEED_DEMO=true` 설정으로 시작할 때마다 시연 계정과 예시 프로젝트를 준비합니다. 새 프로젝트가 생성될 때마다 프로젝트 코드도 새로 부여됩니다.

팀원	lead@demo.example

팀원	member@demo.example

평가자	review@demo.example

 DevfolioDemo26!
