// 서버에서 정보를 못 받아 왔다고 알린다. (api/client.js → ServerNotice)
const listeners = new Set();

export const reportServerDown = () => listeners.forEach((listener) => listener());

export const subscribeServerDown = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
