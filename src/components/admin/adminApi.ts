/** 관리자 API 공용 fetch. 401 이면 저장된 비밀번호를 지우고 AuthError 를 던진다 */
export const SESSION_EXPIRED = '로그인이 만료됐습니다. 비밀번호를 다시 넣어 주세요';

export class AuthError extends Error {
  constructor() {
    super(SESSION_EXPIRED);
  }
}

/** 비밀번호 문제가 아닌 실패(서버 오류 등). 화면은 로그인 폼 대신 다시 불러오기를 보여 준다 */
export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** keyName: sessionStorage 에 비밀번호를 둔 이름(publishKey 또는 applicationsKey). body 가 있으면 POST */
export async function adminFetch(keyName: string, pw: string, path: string, body?: unknown): Promise<Response> {
  const auth = { Authorization: `Bearer ${pw}` };
  const res = await fetch(path, body === undefined ? { headers: auth } : { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.status === 401) {
    sessionStorage.removeItem(keyName);
    throw new AuthError();
  }
  if (res.status === 409) throw new HttpError('다른 곳에서 먼저 바뀌었습니다. 새로고침 후 다시 시도해 주세요.', 409);
  if (!res.ok) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    throw new HttpError(msg && /[가-힣]/.test(msg) ? msg : `요청 실패 (${res.status})`, res.status);
  }
  return res;
}

/** 로그인 폼에서 401 은 「만료」가 아니라 「틀린 비밀번호」다 */
export const loginCheck = (open: (pw: string) => Promise<unknown>) => (pw: string) =>
  open(pw).then(
    () => undefined,
    (e: unknown) => {
      throw e instanceof AuthError ? new Error('비밀번호가 맞지 않습니다') : e;
    },
  );
