import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { createOpenAIGenerator } from './integrations/openai.js';

export { createApp };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = '127.0.0.1';
  const port = Number(process.env.PORT ?? 8787);
  const generate = createOpenAIGenerator({ key: process.env.OPENAI_API_KEY, model: process.env.OPENAI_MODEL });
  const app = createApp({ generate, frontendOrigin: process.env.FRONTEND_ORIGIN });
  const server = app.listen(port, host, () => {
    console.log(`Final Say API http://${host}:${server.address().port}/api/final-say`);
  });
}
