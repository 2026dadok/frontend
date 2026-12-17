// 읽는 중인 타이머를 새로고침 뒤에도 이어 가게 sessionStorage 에 둔다 (탭을 닫으면 사라진다).
// 같은 계정이 같은 화면(history 의 key)을 다시 열었을 때만 돌려준다.
//   → 새로고침이면 key 가 그대로라 이어지고, 다른 책의 '바로 읽기'처럼 새로 들어오면 처음부터 시작한다
import { tokenUserId } from "../../api/session";

const KEY = "dadok.timer";

export const loadTimer = (key) => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    if (!saved || saved.key !== key || saved.owner !== tokenUserId()) return null;
    // 재고 있던 중이면 새로고침하는 동안 흐른 시간도 더한다
    const away = saved.running ? Math.max(0, Math.floor((Date.now() - saved.savedAt) / 1000)) : 0;
    return { ...saved, elapsed: saved.elapsed + away };
  } catch {
    return null;
  }
};

export const saveTimer = (record) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...record, owner: tokenUserId(), savedAt: Date.now() }));
  } catch {
    // 저장이 막힌 브라우저에서는 새로고침하면 처음부터 시작한다
  }
};

export const clearTimer = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // 지울 것이 없다
  }
};
