"use client";

/**
 * 클라이언트 API 클라이언트.
 *
 * 토큰은 HttpOnly 쿠키에 있어 JS 가 만지지 않는다. 모든 호출은 같은 오리진의
 * BFF 프록시(/api/proxy)를 거치며, 프록시가 쿠키의 액세스 토큰을 붙이고
 * 401 시 리프레시까지 처리한다. 여기서는 프록시가 돌려준 { expired } 401 을
 * 받아 로그인 화면으로 보낸다.
 */

export class ApiError extends Error {
  status: number;
  expired: boolean;
  constructor(message: string, status: number, expired = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.expired = expired;
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
};

/** ApiResponse<T> 봉투를 벗겨 data 를 반환. path 는 백엔드 경로(예: "/api/organizations"). */
export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const { method = "GET", body } = opts;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`/api/proxy${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("서버에 연결할 수 없습니다.", 0);
  }

  let payload: { statusCode?: number; message?: string; data?: T; expired?: boolean } | null =
    null;
  try {
    payload = await res.json();
  } catch {}

  if (res.status === 401) {
    // 세션 만료/미인증 → 로그인으로. 프록시가 쿠키는 이미 정리했다.
    if (typeof window !== "undefined") {
      window.location.href = "/login?expired=1";
    }
    throw new ApiError(payload?.message || "인증이 필요합니다.", 401, true);
  }
  if (!res.ok || (payload && (payload.statusCode ?? 0) >= 400)) {
    throw new ApiError(payload?.message || `요청 실패 (${res.status})`, res.status);
  }
  return (payload ? (payload.data as T) : (undefined as T));
}
