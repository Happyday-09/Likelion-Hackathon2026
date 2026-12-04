import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { createOpenAIGenerator } from './integrations/openai.js';
import { isDevfolioApi } from './scripts/is-devfolio-api.mjs';

export { createApp };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = '127.0.0.1';
  const port = Number(process.env.PORT ?? 8787);
  const demo = process.argv.includes('--demo') && process.send;
  if (demo) process.once('disconnect', () => process.exit());
  const generate = createOpenAIGenerator(process.env.TIMELYGPT_API_KEY
    ? { provider: 'timely', key: process.env.TIMELYGPT_API_KEY, model: process.env.TIMELYGPT_MODEL || 'gpt-4.1-mini' }
    : { key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL });
  const app = createApp({
    generate,
    frontendOrigin: process.env.FRONTEND_ORIGIN,
    githubToken: process.env.GITHUB_TOKEN,
  });
  const server = app.listen(port, host);
  server.once('error', async (error) => {
    if (demo && error.code === 'EADDRINUSE') process.exit(98);
    const origin = `http://${host}:${port}`;
    let code = 1;
    if (error.code === 'EADDRINUSE' && await isDevfolioApi(origin)) {
      console.log(`Final Say API가 이미 실행 중입니다. ${origin}/api/final-say`);
      code = 0;
    } else {
      console.error(error.code === 'EADDRINUSE'
        ? `API 포트 ${port}이 이미 사용 중이며 DEVFOLIO API를 확인할 수 없습니다. 다른 PORT를 지정해 주세요.`
        : error.message);
    }
    if (process.argv.includes('--dev') && process.send) {
      // The watch supervisor must exit too when this invocation cannot serve.
      process.once('disconnect', () => process.exit(code));
      process.send({ type: 'startup-exit', code });
    } else {
      process.exitCode = code;
    }
  });
  server.once('listening', () => {
    console.log(`Final Say API http://${host}:${server.address().port}/api/final-say`);
    if (demo) {
      process.once('message', async (message) => {
        if (message !== 'seed') return;
        try {
          const { seedDemo } = await import('./scripts/demo-seed.js');
          await seedDemo({ verbose: false });
          process.send('seeded');
        } catch (error) {
          console.error('데모 시드 실패 —', error.message);
          process.exit(1);
        }
      });
      process.send('listening');
    }
  });
}
