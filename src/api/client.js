// 백엔드를 부를 때 공통으로 쓰는 것들.
import {
  canRestoreLogin,
  endSession,
  fillUserFromToken,
  getToken,
  isTokenExpired,
  renewAutoLogin,
  tokenUserId,
  updateToken,
} from "./session";
import { PATHS } from "../routes";
import { showAchievements } from "../components/achievement/achievementBus";
import { reportServerDown } from "../components/serverNotice/serverNoticeBus";

// 서버가 이 시간 안에 답하지 않으면 포기한다 (안 그러면 화면이 "불러오는 중"에서 멈춘다)
const TIMEOUT_MS = 10000;
const UNAVAILABLE_MESSAGE = "서버에 연결하지 못했어요.";

// 로그인이 만료됐을 때: 로그인 정보를 지우고 로그인 화면으로 보낸다. 로그인 화면은 ?expired=1 을 보고 안내를 띄운다.
// 로그아웃 요청의 401 은 어차피 로그아웃하는 중이라 넘긴다.
const expireSession = (url) => {
  if (url.startsWith("/auth/logout")) return;
  endSession();
  window.location.replace(`${PATHS.login}?expired=1`);
};

// access 토큰 재발급. refresh 토큰은 httpOnly 쿠키라서 같이 보내기만 하면 된다.
// 동시에 여러 요청이 401 을 받아도 재발급은 한 번만 한다. 돌려주는 값:
//   "ok"          새 토큰을 받았다
//   "expired"     서버가 거절했다(401) → 다시 로그인해야 한다
//   "unavailable" 네트워크 오류·시간 초과·서버 오류 → 로그인이 끝난 게 아니므로 로그인 정보는 그대로 둔다
let refreshing = null;
const refreshToken = () => {
  if (!refreshing) {
    refreshing = fetch("/auth/refresh", { method: "POST", credentials: "include", signal: AbortSignal.timeout(TIMEOUT_MS) })
      .then(async (res) => {
        if (res.status === 401) return "expired";
        if (!res.ok) return "unavailable";
        const data = await res.json().catch(() => null);
        if (!data?.accessToken) return "unavailable";
        // refresh 쿠키는 브라우저에 하나라서, 다른 탭에서 다른 계정으로 로그인하면 그 계정 토큰이 온다.
        // 지금 탭의 계정과 다르면 받지 않고 로그인 만료로 처리한다
        const before = tokenUserId();
        if (before && tokenUserId(data.accessToken) !== before) return "expired";
        updateToken(data.accessToken);
        renewAutoLogin();
        return "ok";
      })
      .catch(() => "unavailable")
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
};

// 앱을 열 때 한 번: 이 탭에 로그인 정보가 없으면 refresh 쿠키로 로그인을 이어 간다.
//   - 자동 로그인을 골랐으면: 브라우저를 껐다 켜도 14일 안에는 다시 로그인하지 않아도 된다
//   - 고르지 않았으면: 브라우저가 켜져 있는 동안만 이어 간다. 껐다 켠 뒤에는 남은 refresh 쿠키를
//     로그아웃으로 지운다 (서버의 refresh 토큰도 함께 지워진다)
// 쿠키가 없거나 만료됐으면 로그인하지 않은 상태
// 앱을 열 때 보낸 로그아웃 요청. 화면은 기다리지 않고 그리고, 로그인만 이 요청이 끝난 뒤에 보낸다
// (응답이 늦게 와서 새로 로그인한 쿠키를 지우지 않도록)
let openingLogout = Promise.resolve();
export const whenOpeningLogoutDone = () => openingLogout;

export const restoreSession = async () => {
  if (getToken()) return false;
  if (!canRestoreLogin()) {
    openingLogout = fetch("/auth/logout", { method: "POST", credentials: "include", signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {});
    return false;
  }
  const ok = (await refreshToken()) === "ok";
  if (ok) fillUserFromToken();
  return ok;
};

// 헤더의 Authorization 을 지금 토큰으로 바꾼다 (재발급 뒤 다시 보낼 때)
const withCurrentToken = (options) => {
  const headers = new Headers(options.headers ?? {});
  if (headers.has("Authorization")) headers.set("Authorization", `Bearer ${getToken()}`);
  return { ...options, headers };
};

// 백엔드에 보내는 모든 요청은 이 함수를 쓴다. fetch 와 같은데 세 가지를 더 한다.
//   1) 시간 제한: timeout(기본 10초) 안에 답이 없으면 실패로 끝낸다.
//   2) 토큰 재발급: 토큰이 만료됐거나 401 이 오면 /auth/refresh 로 한 번 재발급받고 다시 보낸다.
//   3) 로그인 만료: 서버가 재발급을 거절하면 로그인 화면으로 보낸다.
//      서버에 닿지 못해서 재발급을 못 한 것이면 로그인은 그대로 두고 이번 요청만 실패로 끝낸다.
export const apiFetch = async (url, { timeout = TIMEOUT_MS, ...options } = {}) => {
  // 이 요청에 로그인 토큰을 실어 보내는지. 토큰을 안 보내는 요청(로그인·회원가입 등)의 401 은 만료가 아니다
  // (예: 로그인 비밀번호가 틀리면 백엔드는 401 을 준다)
  const sentToken = Boolean(getToken()) && new Headers(options.headers).has("authorization");
  const isAuthCall = url.startsWith("/auth/logout") || url.startsWith("/auth/refresh");
  // 이미 만료된 토큰이면 먼저 재발급받는다
  if (sentToken && isTokenExpired() && !isAuthCall) {
    const result = await refreshToken();
    if (result === "unavailable") throw new Error(UNAVAILABLE_MESSAGE);
    if (result === "expired") {
      expireSession(url);
      throw new Error("로그인이 만료됐어요.");
    }
    options = withCurrentToken(options);
  }
  let res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) });
  if (res.status === 401 && sentToken && !isAuthCall) {
    const result = await refreshToken();
    if (result === "unavailable") throw new Error(UNAVAILABLE_MESSAGE);
    if (result === "ok") {
      res = await fetch(url, { ...withCurrentToken(options), signal: AbortSignal.timeout(timeout) });
    }
    if (res.status === 401) expireSession(url);
  }
  return res;
};

// 로그인했는지: 로그인할 때 받은 토큰이 있으면 로그인한 것으로 본다. (토큰은 api/session.js 가 관리)
export const isLoggedIn = () => Boolean(getToken());

// 로그인할 때 받은 토큰을 헤더에 넣는다. 백엔드는 이 값으로 누가 보낸 요청인지 안다.
export const authHeaders = () => ({
  Authorization: `Bearer ${getToken()}`,
});

// 서버에 요청하고 { ok, data } 를 돌려준다. 서버가 없거나 응답이 JSON 이 아니어도 예외를 던지지 않는다.
// 그래서 부르는 쪽은 try/catch 없이 ok 만 확인하면 된다.
export const requestServer = async (method, url, body) => {
  try {
    const res = await apiFetch(url, {
      method,
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (method === "GET" && res.status >= 500) reportServerDown();
    return { ok: res.ok, status: res.status, data };
  } catch {
    if (method === "GET") reportServerDown(); // 저장 실패는 각 화면이 알린다
    return { ok: false, status: 0, data: null };
  }
};

// 응답 필드 이름이 아직 정해지지 않은 곳에서 쓴다. 후보 이름 중 값이 있는 첫 번째를 돌려준다.
// 예: pick(raw, "name", "user_name")
export const pick = (obj, ...names) => names.map((n) => obj?.[n]).find((v) => v != null && v !== "");

// 응답의 new_achievements(이번에 달성한 업적 이름 목록)가 있으면 알린다.
// 화면 안의 창으로 띄운다 (components/achievement/AchievementNotice.jsx)
export const notifyAchievements = (list) => {
  const names = Array.isArray(list) ? list.filter((n) => typeof n === "string" && n) : [];
  if (names.length) showAchievements(names);
};
