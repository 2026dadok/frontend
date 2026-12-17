// 감상문 화면들(감상문, AI 감상문, 홈, 타이머)이 같이 쓰는 것들.
import { tokenUserId } from "../../api/session";
import { daysSince } from "../bookSearch/bookStore";

// ───────── 일차 계산 ─────────
// 오늘이 몇 일차인지. 일차는 날짜로 센다 (안 쓴 날도 하루로 센다).
//   나의 서재 책: 첫 감상문을 쓴 날이 1일차. 같은 날에는 몇 번이든 쓸 수 있고 모두 같은 일차가 된다.
//   공동서재 책: 함께 읽기 시작한 날(서버 started_at)이 1일차. 백엔드가 하루 한 번만 받는다
//     (POST /shared-readings/{id}/reflections → 409). TODO: 백엔드가 여러 번 받게 바뀌면 canWriteToday 를 바꾼다
export const isJointBook = (book) => Number.isInteger(book?.jointId);
export const countDays = (book, entries) => {
  const lastWritten = Math.max(0, ...entries.map((e) => e.day));
  const start = isJointBook(book) ? book.startedAt : entries.find((e) => e.day === 1)?.date;
  return Math.max(1, lastWritten, start ? daysSince(start) + 1 : 1);
};
export const canWriteToday = (book, entries) => !isJointBook(book) || !entries.some((e) => e.day === countDays(book, entries));

// 책을 구분하는 값 (공동서재는 같은 책이라도 친구마다 다르다)
// 나의 서재 책은 서버 책 번호로 구분한다. book.id 는 담은 직후엔 YES24 번호, 새로고침하면 "server-번호"로 바뀌어서
// id 로 구분하면 같은 책의 쪽수·이어 하기 기록이 새로고침 뒤에 사라진다.
const bookKey = (book) => {
  if (isJointBook(book)) return `joint-${book.jointId}`;
  if (Number.isInteger(book?.serverBookId)) return `server-${book.serverBookId}`;
  return String(book?.id ?? "");
};

// ───────── 감상문별 읽은 쪽수 ─────────
// 백엔드는 날짜별 쪽수를 저장하지 않는다 (읽은 시간만 날짜별로 남긴다).
// 그래서 쪽수를 저장할 때(타이머, 감상문 쓰기 창) "어디부터 어디까지" 읽었는지 sessionStorage 에 남겨 둔다.
// 새로고침해도 남고, 탭을 닫으면 사라진다. 다른 계정 것이 섞이지 않게 로그인 아이디별로 둔다. (localStorage 는 쓰지 않는다)
//
// 읽은 쪽수는 "아직 감상문에 안 붙은 기록(pending)"으로 모아 두었다가, 감상문을 저장할 때 그 감상문에 붙인다.
//   → 감상문을 먼저 쓰고 나중에 책을 읽어도, 이미 쓴 감상문에 나중 쪽수가 붙지 않는다 (다음 감상문의 쪽수가 된다)
// 저장 모양: { [책]: { pending: { from, to } | null, entries: { [감상문]: { from, to } } } }
//   [감상문]: 나의 서재는 같은 일차에 여러 개라서 감상문 번호, 공동서재는 하루 하나라서 일차
// TODO: 백엔드가 감상문(또는 날짜별 기록)에 시작·끝 쪽수를 주면 그 값을 쓴다 → pageRangeOf 의 entry.pages
const rangeKey = () => `dadok.pageRanges.v3.${tokenUserId()}`;
const readRanges = () => {
  try {
    return JSON.parse(sessionStorage.getItem(rangeKey())) ?? {};
  } catch {
    return {};
  }
};
const writeRanges = (all) => {
  try {
    sessionStorage.setItem(rangeKey(), JSON.stringify(all));
  } catch {
    // 저장이 막힌 브라우저에서는 쪽수를 남기지 않는다
  }
};
const rangesOf = (book) => readRanges()[bookKey(book)] ?? { pending: null, entries: {} };
const saveRangesOf = (book, mine) => writeRanges({ ...readRanges(), [bookKey(book)]: mine });

const entryKey = (book, entry) => (isJointBook(book) ? entry?.day : entry?.serverId);

const formatRange = (range) => {
  if (!range?.to) return "";
  return range.from && range.from !== range.to ? `${range.from}-${range.to}쪽` : `${range.to}쪽`;
};

// 새로 쓰는 감상문의 시작 쪽 = 이전 감상문의 마지막 쪽.
// 이전 감상문의 쪽수를 모르면(새 탭 등) 서버에 저장된 마지막 쪽(readPage), 읽은 적이 없으면 1쪽
export const startPageOf = (book) => {
  const reviewed = Object.values(rangesOf(book).entries ?? {}).map((r) => Number(r?.to) || 0);
  return Math.max(0, ...reviewed) || Math.max(1, Number(book?.readPage) || 0);
};

// 쪽수를 저장했을 때: startPage(지난번에 멈춘 쪽)부터 toPage 까지 읽었다고 남긴다.
// 감상문을 쓰기 전에 여러 번 읽으면 처음 시작한 쪽 ~ 마지막 쪽으로 합친다
export const recordReadPages = (book, startPage, toPage) => {
  const to = Number(toPage);
  if (!Number.isInteger(to) || to < 1) return;
  const from = Math.min(to, Math.max(1, Number(startPage) || 0));
  const mine = rangesOf(book);
  const before = mine.pending;
  mine.pending = { from: before ? Math.min(before.from, from) : from, to: Math.max(before?.to ?? 0, to) };
  saveRangesOf(book, mine);
};

// 감상문을 저장했을 때: 모아 둔 쪽수를 그 감상문에 붙인다. entry: { day, serverId }
export const attachReadPages = (book, entry) => {
  const mine = rangesOf(book);
  const key = entryKey(book, entry);
  if (!mine.pending || !Number.isInteger(key)) return;
  mine.entries = { ...mine.entries, [key]: mine.pending };
  mine.pending = null;
  saveRangesOf(book, mine);
};

// 감상문을 지웠을 때(AI 다시 만들기): 붙여 둔 쪽수를 떼어 다음에 만들 감상문에 붙게 한다
export const detachReadPages = (book, entry) => {
  const mine = rangesOf(book);
  const { [entryKey(book, entry)]: range, ...rest } = mine.entries;
  if (!range) return;
  saveRangesOf(book, { pending: mine.pending ?? range, entries: rest });
};

// "150-182쪽" (모르면 "")
//   entry(감상문)를 주면 그 감상문의 쪽수, 안 주면 아직 감상문에 안 붙은 쪽수(쓰기 창·빈 카드용)
export const pageRangeOf = (book, entry) => {
  if (entry?.pages) return formatRange(entry.pages); // TODO: 백엔드 필드 이름이 정해지면 bookStore 에서 { from, to } 로 넣는다
  const mine = rangesOf(book);
  return formatRange(entry ? mine.entries[entryKey(book, entry)] : mine.pending);
};

// ───────── 하다 만 AI 감상문 (이어 하기) ─────────
// AI 감상문 채팅을 하다가 나가면 나눈 말을 남겨 두었다가, 홈 말풍선의 [AI감상문 바로 가기] 로 이어서 하게 한다.
// 일반 감상문(스스로 쓰기)은 이어 쓰기가 없다: 쓰기 창은 [나가기] 로만 닫히고, 닫으면 쓰던 글은 버린다 (디자이너).
// localStorage 는 쓰지 않는다 → sessionStorage (새로고침해도 남고, 탭을 닫으면 사라진다)
const DRAFT_KEY = "dadok.reviewDraft";

const readDraft = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY));
  } catch {
    return null;
  }
};
const writeDraft = (draft) => {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ owner: tokenUserId(), ...draft }));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // 저장이 막힌 브라우저에서는 이어 하기를 하지 않는다
  }
};

// 같은 탭에서 다른 계정으로 로그인하면 이전 계정의 것은 보여주지 않는다 (owner = 로그인 아이디)
export const getDraft = () => {
  const draft = readDraft();
  if (!draft?.book || draft.owner !== tokenUserId() || draft.kind !== "ai") return null;
  return Array.isArray(draft.messages) && draft.messages.length ? draft : null;
};

// 화면에 필요한 책 정보만 남긴다
const slimBook = (b) => ({
  id: b.id, title: b.title, author: b.author, cover: b.cover, intro: b.intro,
  serverBookId: b.serverBookId, libBookId: b.libBookId, jointId: b.jointId, startedAt: b.startedAt, friendName: b.friendName, completed: b.completed,
});

// AI 감상문 채팅 (내가 한 번이라도 답했을 때만 남긴다)
export const saveAiDraft = (book, day, messages, ready) => {
  if (!messages.some((m) => m.role === "user")) return;
  writeDraft({ kind: "ai", book: slimBook(book), day, messages, ready });
};

// 이 책의 AI 채팅 기록 (없으면 null)
export const aiDraftFor = (book) => {
  const draft = getDraft();
  return draft && bookKey(draft.book) === bookKey(book) ? draft : null;
};

// 감상문을 저장했으면 지운다. book 을 주면 그 책의 것일 때만 지운다
export const clearDraft = (book) => {
  if (!book || aiDraftFor(book)) writeDraft(null);
};
