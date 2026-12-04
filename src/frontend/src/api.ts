export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type RequestOptions = { method?: string; token?: string; body?: unknown };

async function request(path: string, { method = 'GET', token, body }: RequestOptions) {
  if (!path.startsWith('/api/')) throw new Error('API 경로를 확인해 주세요.');
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      redirect: 'error',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, '서버에 연결할 수 없습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof result?.error === 'string' ? result.error : '서버에서 요청을 처리하지 못했습니다.');
  }
  return response;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options);
  return response.status === 204 ? undefined as T : response.json();
}

export async function downloadDocx(path: string, token: string, filename: string) {
  const response = await request(path, { token });
  const blob = await response.blob();
  if (!blob.type.includes('officedocument.wordprocessingml')) throw new Error('Word 리포트를 받지 못했습니다.');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
