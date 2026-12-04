function portNumber(name, fallback) {
  const port = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name}에는 1~65535 포트를 입력해 주세요.`);
  }
  return port;
}

export const frontendPort = () => portNumber('FRONTEND_PORT', 5175);
export const apiPort = () => portNumber('PORT', 8787);
