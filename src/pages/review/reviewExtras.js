// 감상문 화면들(감상문, AI 감상문, 홈, 타이머)이 같이 쓰는 것들.
import { tokenUserId } from "../../api/session";
import { daysSince } from "../bookSearch/bookStore";

const isToday = (date) => new Date(date).toDateString() === new Date().toDateString();

// ───────── 일차 계산 ─────────
// 일차: 공동서재는 백엔드가 정하고, 나의 서재는 감상문 날짜로 프론트가 센다 (bookStore.syncCommentaries).
//   공동서재 책: 함께 읽기 시작한 날부터 센 날짜 (서버가 시작일 started_at 을 준다)
//   나의 서재 책: 감상문을 쓴 날짜 순서 (첫째 날, 둘째 날 …). 날짜가 바뀌어야 다음 일차가 생긴다.
//     화면에서는 하루에 한 번만 새로 쓴다 (공동서재와 같다).
// 돌려주는 값 = 오늘의 일차 (감상문 화면의 맨 마지막 칸)
export const countDays = (book, entries) => {
  const lastWritten = Math.max(0, ...entries.map((e) => e.day));
  if (!Number.isInteger(book?.jointId)) return entries.some((e) => isToday(e.date)) ? lastWritten : lastWritten + 1;
  return Math.max(1, lastWritten, book.startedAt ? daysSince(book.startedAt) + 1 : 1);
};

// 책을 구분하는 값 (공동서재는 같은 책이라도 친구마다 다르다)
const bookKey = (book) => (Number.isInteger(book?.jointId) ? `joint-${book.jointId}` : String(book?.id ?? ""));

// ───────── 일차별 읽은 쪽수 ─────────
// 백엔드는 날짜별 쪽수를 저장하지 않는다 (읽은 시간만 날짜별로 남긴다).
// 그래서 쪽수를 저장할 때(타이머, 감상문 쓰기 창) "어디부터 어디까지" 읽었는지 sessionStorage 에 남겨 둔다.
// 새로고침해도 남고, 탭을 닫으면 사라진다. 다른 계정 것이 섞이지 않게 로그인 아이디별로 둔다. (localStorage 는 쓰지 않는다)
//
// 읽은 쪽수는 "아직 감상문에 안 붙은 기록(pending)"으로 모아 두었다가, 감상문을 저장할 때 그 일차에 붙인다.
//   → 감상문을 먼저 쓰고 나중에 책을 읽어도, 이미 쓴 감상문에 나중 쪽수가 붙지 않는다 (다음 감상문의 쪽수가 된다)
// 저장 모양: { [책]: { pending: { from, to } | null, days: { [일차]: { from, to } } } }
// TODO: 백엔드가 감상문(또는 날짜별 기록)에 시작·끝 쪽수를 주면 그 값을 쓴다 → pageRangeOf 의 entry.pages
const rangeKey = () => `dadok.pageRanges.v2.${tokenUserId()}`;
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
const rangesOf = (book) => readRanges()[bookKey(book)] ?? { pending: null, days: {} };
const saveRangesOf = (book, mine) => writeRanges({ ...readRanges(), [bookKey(book)]: mine });

const formatRange = (range) => {
  if (!range?.to) return "";
  return range.from && range.from !== range.to ? `${range.from}-${range.to}쪽` : `${range.to}쪽`;
};

// 새로 쓰는 감상문의 시작 쪽 = 이전 감상문의 마지막 쪽.
// 이전 감상문의 쪽수를 모르면(새 탭 등) 서버에 저장된 마지막 쪽(readPage), 읽은 적이 없으면 1쪽
export const startPageOf = (book) => {
  const reviewed = Object.values(rangesOf(book).days ?? {}).map((r) => Number(r?.to) || 0);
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

// 감상문을 저장했을 때: 모아 둔 쪽수를 그 일차에 붙인다
export const attachReadPages = (book, day) => {
  const mine = rangesOf(book);
  if (!mine.pending || !Number.isInteger(day)) return;
  mine.days = { ...mine.days, [day]: mine.pending };
  mine.pending = null;
  saveRangesOf(book, mine);
};

// "150-182쪽" (모르면 "")
//   entry(감상문)를 주면 그 일차의 쪽수, 안 주면 아직 감상문에 안 붙은 쪽수(쓰기 창·빈 카드용)
export const pageRangeOf = (book, entry) => {
  if (entry?.pages) return formatRange(entry.pages); // TODO: 백엔드 필드 이름이 정해지면 bookStore 에서 { from, to } 로 넣는다
  const mine = rangesOf(book);
  return formatRange(entry ? mine.days?.[entry.day] : mine.pending);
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
