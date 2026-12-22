let authToken: string | null = null;

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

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

function buildApiConfigError(): Error & { status?: number } {
  const err = new Error(
    'Backend API is not connected. Set VITE_API_BASE_URL to your deployed Render backend URL and rebuild.'
  ) as Error & { status?: number };
  err.status = 503;
  return err;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const hasBody = options.body !== undefined;
  let response: Response;

  try {
    response = await fetch(resolveApiUrl(path), {
      method,
      headers: buildHeaders(hasBody),
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error(
      API_BASE_URL
        ? 'Could not reach the backend server. It may be starting up—please try again in a moment.'
        : 'Network error. Check that the backend server is running.'
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!API_BASE_URL && (response.status === 404 || response.status === 405)) {
      throw buildApiConfigError();
    }
    const err = new Error(
      response.ok
        ? 'Unexpected response from server.'
        : 'Request failed. Please check the backend server URL and try again.'
    ) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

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
  const response = await fetch(resolveApiUrl(path), {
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
