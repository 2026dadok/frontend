// 로그인 정보(토큰·내 정보)와 화면용 임시 데이터를 두는 곳. localStorage 는 쓰지 않는다.
//
// 로그인 정보: sessionStorage
//   - 브라우저 탭을 닫으면 지워진다 (localStorage 처럼 컴퓨터에 계속 남지 않는다).
//   - 새로고침해도 로그인이 유지된다.
//   - 탭을 닫았다 다시 열면: 앱을 열 때 access 토큰이 없으면 refresh 쿠키(14일)로 새 토큰을 받는다
//     (api/client.js 의 restoreSession, main.jsx 에서 부른다). 로그아웃하면 쿠키도 지워진다.
//   - 브라우저를 껐다 켜도 이어지는 것은 로그인할 때 "자동 로그인"을 고른 경우만이다 (아래 자동 로그인 표시).
//   - TODO: 가장 안전한 방법은 백엔드가 토큰을 httpOnly 쿠키로 주는 것이다 (자바스크립트로 읽을 수 없어서 XSS 에도 안전).
//           백엔드가 쿠키로 바꾸면 여기서 토큰을 저장하지 않고, 요청에 credentials: "include" 만 붙이면 된다.
//
// 화면용 데이터(서재·인용구 등): 메모리 + sessionStorage
//   - 기준은 백엔드다. 화면을 열 때마다 서버에서 다시 받는다.
//   - 새로고침 직후 빈 화면이 나오지 않게, 목록(KEPT)은 이 탭에만 남겨 두고 먼저 보여준다. 로그아웃하면 지운다.

const SESSION_KEY = "dadok.session";

const readSession = () => {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY)) ?? {};
  } catch {
    return {};
  }
};

let session = readSession(); // { token, user }

const saveSession = () => {
  try {
    if (session.token) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // 저장이 막힌 브라우저에서는 이 탭이 열려 있는 동안만 로그인이 유지된다
  }
};

export const getToken = () => session.token ?? "";

// 토큰(JWT) 가운데 부분(payload)을 읽는다. 읽을 수 없으면 null
const readPayload = (token) => {
  try {
    const payload = token?.split(".")[1];
    if (!payload) return null;
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
};

// 토큰의 주인(로그인 아이디, JWT sub). 읽을 수 없으면 ""
export const tokenUserId = (token = session.token) => String(readPayload(token)?.sub ?? "");

// 토큰(JWT) 안의 만료 시각(exp)이 지났는지. 읽을 수 없는 토큰이면 만료로 보지 않는다 (서버가 판단).
// 만료되면 api/client.js 가 /auth/refresh 로 먼저 재발급을 시도한다.
export const isTokenExpired = () => {
  const exp = readPayload(session.token)?.exp;
  return typeof exp === "number" && exp * 1000 <= Date.now();
};
export const getSessionUser = () => session.user ?? {};

// ───────── 자동 로그인 표시 (쿠키) ─────────
// refresh 쿠키는 httpOnly 라 화면에서 읽거나 바꿀 수 없어서, "다시 열었을 때 로그인을 이어 가도 되는지"를
// 따로 적어 둔다. 토큰 같은 비밀 값은 담지 않는다.
//   1: 자동 로그인      → 14일짜리 쿠키 (브라우저를 껐다 켜도 남는다)
//   0: 자동 로그인 안 함 → 세션 쿠키 (브라우저를 끄면 지워진다)
//   없음: 이어 가지 않는다
const AUTO_LOGIN_COOKIE = "dadokAutoLogin";
const AUTO_LOGIN_SECONDS = 14 * 24 * 60 * 60; // 백엔드 refresh 쿠키 유효 기간과 같게

const readAutoLogin = () => document.cookie.match(new RegExp(`(?:^|;\\s*)${AUTO_LOGIN_COOKIE}=([01])`))?.[1] ?? null;

const setAutoLogin = (on) => {
  const maxAge = on ? `; Max-Age=${AUTO_LOGIN_SECONDS}` : "";
  document.cookie = `${AUTO_LOGIN_COOKIE}=${on ? 1 : 0}; Path=/; SameSite=Lax${maxAge}`;
};

export const canRestoreLogin = () => readAutoLogin() !== null;

// 토큰을 재발급받으면 refresh 쿠키가 다시 14일이 되므로 자동 로그인 표시도 같이 늘린다
export const renewAutoLogin = () => {
  if (readAutoLogin() === "1") setAutoLogin(true);
};

// 로그인 성공 시
// refresh 토큰은 백엔드가 httpOnly 쿠키로 관리하므로 브라우저 저장소에 두지 않는다.
// 다른 계정의 화면 데이터가 남지 않게 메모리 사본도 비운다.
export const startSession = ({ token, user, autoLogin = false }) => {
  clearData();
  setAutoLogin(autoLogin);
  session = { token, user: user ?? {} };
  saveSession();
};

// 토큰 재발급(POST /auth/refresh) 후 새 access 토큰으로 바꾼다
export const updateToken = (token) => {
  session = { ...session, token };
  saveSession();
};

// 탭을 새로 열어 refresh 쿠키로 토큰만 받았을 때: 로그인 응답 대신 토큰 주인(아이디)으로 내 정보를 채운다
export const fillUserFromToken = () => {
  if (session.user?.ID) return;
  session = { ...session, user: { ...session.user, ID: tokenUserId() } };
  saveSession();
};

// 내 이름(user_name)을 로그인 정보에 넣는다. 로그인 응답에는 이름이 없어서 내 정보 API 로 받은 뒤 부른다
export const setSessionUserName = (name) => {
  if (!session.token || !name || session.user?.name === name) return;
  session = { ...session, user: { ...session.user, name } };
  saveSession();
};

// 로그아웃·탈퇴 시: 로그인 정보와 메모리의 화면 데이터를 모두 지운다
export const endSession = () => {
  session = {};
  saveSession();
  clearData();
};

// ───────── 화면용 데이터 ─────────
// 새로고침해도 남길 것. 여기 없는 값(프로필 사진 등)은 메모리에만 둔다
const CACHE_KEY = "dadok.cache";
const KEPT = ["myLibraryBooks", "sharedLibraryBooks", "bookReviews", "bookCommentaries", "quotes", "attendanceDate"];

// 남겨 둔 값은 지금 로그인한 사람의 것일 때만 되살린다
const readKept = () => {
  try {
    const kept = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    return kept && session.token && kept.owner === tokenUserId() ? Object.entries(kept.data) : [];
  } catch {
    return [];
  }
};

const memory = new Map(readKept());

const saveKept = () => {
  try {
    const data = Object.fromEntries(KEPT.filter((key) => memory.has(key)).map((key) => [key, memory.get(key)]));
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ owner: tokenUserId(), data }));
  } catch {
    // 저장이 막혔거나 가득 차면 옛날 값이 남지 않게 지운다 (메모리에는 그대로 있다)
    sessionStorage.removeItem(CACHE_KEY);
  }
};

function clearData() {
  memory.clear();
  try {
    sessionStorage.removeItem(CACHE_KEY);
  } catch {
    // 저장이 막힌 브라우저에는 남긴 것도 없다
  }
}

export const memRead = (key, fallback) => (memory.has(key) ? memory.get(key) : fallback);
export const memWrite = (key, value) => {
  memory.set(key, value);
  if (KEPT.includes(key) && session.token) saveKept();
  return true;
};
