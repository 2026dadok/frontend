// 달성한 업적 이름을 알림 창(AchievementNotice)에 넘긴다
const listeners = new Set();

export const showAchievements = (names) => {
  listeners.forEach((listener) => listener(names));
};

export const subscribeAchievements = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
