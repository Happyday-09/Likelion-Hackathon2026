import { readdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { frontendPort } from './local-ports.mjs';
import { projectWebStatus } from './project-web.mjs';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const lockDir = new URL('../node_modules/.vite/lock/', import.meta.url);

async function existingWebUrl() {
  // Vite records the actual URL here even when the first terminal selected another port.
  let files;
  try {
    files = await readdir(lockDir);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const file of files.filter((name) => name.endsWith('.json'))) {
    let record;
    try {
      record = JSON.parse(await readFile(new URL(file, lockDir), 'utf8'));
    } catch {
      continue; // The first terminal may have restarted or closed while we were reading.
    }
    if (record?.root !== root || record.command !== 'dev') continue;
    for (const url of record.urls?.local ?? []) {
      if (await projectWebStatus(url) === 'project') return url;
    }
  }
}

async function start() {
  const args = process.argv.slice(2);
  const portArg = args.join(' ').match(/^--port(?:=| )(\d+)$/);
  if (!args.length || portArg) {
    const port = portArg ? Number(portArg[1]) : frontendPort();
    if (port > 0 && port <= 65535) {
      const url = `http://127.0.0.1:${port}/`;
      const status = await projectWebStatus(url);
      if (status === 'occupied') {
        console.error(`웹 포트 ${port}에서 이 프로젝트의 DEVFOLIO를 확인할 수 없습니다. 다른 포트로 실행해 주세요 (npm run dev -- --port <포트>).`);
        process.exitCode = 1;
        return;
      }
      const runningUrl = status === 'project' ? url : await existingWebUrl();
      if (runningUrl) {
        console.log(`DEVFOLIO 프론트엔드가 이미 실행 중입니다. ${runningUrl}`);
        return;
      }
    }
  }

  const cli = new URL('bin/vite.js', import.meta.resolve('vite/package.json'));
  await import(cli);
}

await start();
