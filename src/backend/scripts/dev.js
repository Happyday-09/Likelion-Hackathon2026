import { fork } from 'node:child_process';

const watcher = fork(new URL('../index.js', import.meta.url), ['--dev'], {
  execArgv: ['--env-file-if-exists=.env', '--watch'],
});
watcher.on('message', (message) => {
  if (message?.type !== 'startup-exit') return;
  process.exitCode = message.code;
  watcher.kill();
});
watcher.once('exit', (code) => {
  process.exitCode ??= code ?? 0;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => watcher.kill(signal));
}
