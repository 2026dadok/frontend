import { useEffect } from "react";

// 뒤로 가기로 나가면 사라지는 것(읽던 시간, 쓰던 글)이 있을 때 먼저 묻는다.
// 지금 화면의 방문 기록을 하나 더 쌓아 두면, 뒤로 가기를 눌러도 같은 화면에 머물러서 그때 물어볼 수 있다.
// (BrowserRouter 에는 이동을 막는 기능이 없다)
let message = ""; // 지금 물어볼 말. 비어 있으면 지킬 것이 없다
const guards = new Map(); // 쌓아 둔 기록: idx → key (타이머에서 감상문으로 넘어가면 두 개가 된다)

const push = () => {
  const state = window.history.state;
  if (!state?.guard) window.history.pushState({ ...state, idx: (state?.idx ?? 0) + 1, guard: true }, "");
  guards.set(window.history.state.idx, window.history.state.key);
};

const onPop = (event) => {
  const state = event.state;
  // 쌓아 둔 기록에서 한 칸 뒤(원래 화면)로 온 경우만
  if (!state?.key || state.guard || guards.get(state.idx + 1) !== state.key) return;
  if (!message || window.confirm(message)) {
    guards.delete(state.idx + 1);
    window.history.back(); // 쌓아 둔 기록만큼 한 번 더 뒤로
  } else push();
};

window.addEventListener("popstate", onPop);

// text: 지킬 것이 있으면 물어볼 말, 없으면 "". unload: 새로고침·탭 닫기 때도 브라우저의 확인 창을 띄운다
const useLeaveGuard = (text, { unload = false } = {}) => {
  useEffect(() => {
    if (!text) return undefined;
    message = text;
    push();
    const onUnload = (event) => event.preventDefault();
    if (unload) window.addEventListener("beforeunload", onUnload);
    return () => {
      message = "";
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [text, unload]);
};

export default useLeaveGuard;
