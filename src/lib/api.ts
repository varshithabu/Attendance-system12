let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

function buildHeaders(hasJsonBody: boolean): HeadersInit {
  const headers: Record<string, string> = {
    'X-Requested-With': 'StudentAttendanceApp',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  return headers;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const hasBody = options.body !== undefined;
  const response = await fetch(path, {
    method,
    headers: buildHeaders(hasBody),
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(
      typeof data?.error === 'string' ? data.error : 'Request failed. Please try again.'
    ) as Error & { status?: number; data?: Record<string, unknown> };
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export async function downloadCsv(path: string, filename: string): Promise<void> {
  const response = await fetch(path, {
    method: 'GET',
    headers: buildHeaders(false),
  });
  if (!response.ok) {
    throw new Error('Could not export CSV report. Please try again.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
