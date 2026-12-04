import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { isDevfolioApi } from '../../backend/scripts/is-devfolio-api.mjs';
import { projectWebStatus } from './project-web.mjs';

function portNumber(name, fallback) {
  const port = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${name}에는 1~65535 포트를 입력해 주세요.`);
  return port;
}

const host = '127.0.0.1';
const apiPort = portNumber('PORT', 8787);
const webPort = portNumber('FRONTEND_PORT', 5175);
if (webPort === apiPort) throw new Error('웹 포트와 API 포트는 서로 달라야 합니다.');
const webUrl = `http://${host}:${webPort}`;
const apiUrl = `http://${host}:${apiPort}`;
const frontend = fileURLToPath(new URL('../', import.meta.url));
const backend = new URL('../../backend/', import.meta.url);
const api = fork(new URL('index.js', backend), ['--demo'], {
  cwd: backend,
  execArgv: ['--env-file-if-exists=.env'],
  env: { ...process.env, PORT: String(apiPort) },
});
let web;
let stopping = false;

async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (api.exitCode === null && api.signalCode === null) api.kill();
  try {
    await web?.close();
  } finally {
    process.exit(code);
  }
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));
api.once('error', (error) => {
  console.error(error.message);
  stop(1);
});
async function connectWeb(ownsApi) {
  try {
    const status = await projectWebStatus(webUrl);
    if (status === 'occupied') throw new Error('웹 포트를 다른 프로그램이 사용 중입니다.');
    if (status === 'project') {
      if (!await isDevfolioApi(webUrl)) throw new Error('웹 서버의 /api 프록시 연결을 확인해 주세요.');
      if (!ownsApi) {
        console.log(`DEVFOLIO가 이미 실행 중입니다. ${webUrl}`);
        return stop(0);
      }
    } else {
      web = await createServer({
        root: frontend,
        server: { host, port: webPort, strictPort: true, proxy: { '/api': apiUrl } },
      });
      await web.listen();
    }
    if (ownsApi) api.send('seed');
    else console.log(`실행 중인 API에 웹 서버를 연결했습니다. ${webUrl}`);
  } catch (error) {
    console.error(`웹 서버 시작 실패 (${webUrl}) —`, error.message);
    await stop(1);
  }
}

api.once('exit', async (code) => {
  if (stopping) return;
  if (code === 98) {
    if (await isDevfolioApi(apiUrl)) return connectWeb(false);
    console.error(`API 포트 ${apiPort}에서 다른 프로그램이 실행 중입니다. 사용 가능한 PORT를 지정해 주세요.`);
  }
  await stop(1);
});
api.on('message', (message) => {
  if (message === 'listening') void connectWeb(true);
  if (message === 'seeded') console.log(`DEVFOLIO 시연 준비 완료  ${webUrl}`);
});
