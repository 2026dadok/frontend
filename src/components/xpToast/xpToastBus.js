const listeners = new Set();

const emit = (event) => listeners.forEach((listener) => listener(event));

let lastKey = 0;
const nextKey = () => (lastKey = Math.max(lastKey + 1, Date.now()));

export const showXpToast = ({ title, xp }) => {
  emit({ title, xp, key: nextKey() });
};

// 오래 걸리는 일(책을 서재에 담기 등)을 하는 동안 같은 팝업에 띄운다. 저절로 사라지지 않는다.
// 돌려주는 함수를 부르면 닫힌다. 너무 빨리 끝나도 깜빡이지 않게 MIN_LOADING_MS 동안은 보여준 뒤 닫는다
// const done = showLoadingToast("책을 나의 서재로 옮기는 중..."); await 일(); await done();
const MIN_LOADING_MS = 600;
export const showLoadingToast = (title) => {
  const key = nextKey();
  const shownAt = Date.now();
  emit({ title, xp: null, key, loading: true });
  return async () => {
    const left = MIN_LOADING_MS - (Date.now() - shownAt);
    if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
    emit({ hide: key });
  };
};

export const subscribeXpToast = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
