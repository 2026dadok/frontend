// 주간 경쟁 화면에서 쓰는 데이터.
// GET /main/week_competition → { tier, competitors_books, my_rank, ranking, reading_book, last_week_result }
//   순위 한 줄: { rank(0분이면 null → 화면에서는 목록 순서를 순위로 쓴다), nickname, title, profile_image, total_seconds, minutes, is_me }
//   지난주 결과: { rank, gained_xp }
// competitors_books·reading_book 은 { book_id, title, author, cover_url, isbn, total_page (+ read_page, percent) }. 표지가 없으면 YES24 에서 찾는다.

import { apiFetch, authHeaders, isLoggedIn, pick } from "../../api/client";
import { searchBooks } from "../bookSearch/bookSearchApi";
import { getMe } from "../bookSearch/bookStore";

const COMPETITOR_BOOKS_MAX = 5;
// 순위 응답은 참가자가 많을수록 느려진다 (11명에 약 6초). 기본 10초보다 오래 기다린다
const TIMEOUT_MS = 30000;

const toNumber = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

// 순위 한 줄: { rank, name, title, minutes, image, me }
// place = 순위 목록에서의 차례(1부터). 안 읽은 사람(rank 없음)도 읽은 사람 다음 번호를 받는다
const toRanker = (raw, place, me = false) => ({
  rank: toNumber(raw?.rank) || place,
  name: raw?.nickname ?? "",
  title: raw?.title ?? "", // 이름 앞에 붙는 업적 (마이페이지에서 사용 중인 업적, 예: 스테디셀러)
  minutes: toNumber(raw?.minutes) ?? 0,
  image: raw?.profile_image ?? "",
  me,
});

// 책: 백엔드는 ISBN 만 주고 표지·제목은 YES24 에서 찾는다. 백엔드가 표지를 같이 주면 그대로 쓴다.
const isbnOf = (raw) => String(typeof raw === "object" ? pick(raw, "isbn", "ISBN") ?? "" : raw ?? "").trim();

const findBookByIsbn = async (isbn) => {
  if (!isbn) return null;
  try {
    const { books } = await searchBooks(isbn, 1);
    return books[0] ?? null;
  } catch {
    return null;
  }
};

const withCover = async (raw) => {
  const cover = pick(raw, "cover_url", "cover");
  if (cover) return { ...raw, cover, title: pick(raw, "title") ?? "" };
  const found = await findBookByIsbn(isbnOf(raw));
  return found ? { ...found, ...(typeof raw === "object" ? raw : {}), cover: found.cover, title: found.title } : null;
};

const loadCompetitorBooks = async (list) => {
  const items = Array.isArray(list) ? list.slice(0, COMPETITOR_BOOKS_MAX) : [];
  const books = await Promise.all(items.map(withCover));
  return books.filter((b) => b?.cover);
};

// 오른쪽 카드: 나의 서재(없으면 공동서재)에서 최근에 읽고 있는 책. { id, title, cover, readPage, totalPage, percent }
const loadReadingBook = async (raw) => {
  if (!raw) return null;
  const book = await withCover(raw);
  if (!book) return null;
  const readPage = toNumber(pick(raw, "read_page", "read_pages", "readPage")) ?? 0;
  const totalPage = toNumber(pick(raw, "total_page", "total_pages", "pages", "totalPage")) ?? toNumber(book.pages) ?? 0;
  const percent = toNumber(pick(raw, "percent")) ?? (totalPage ? Math.round((readPage / totalPage) * 100) : 0);
  return {
    ...book,
    id: String(pick(raw, "book_id", "bookID", "id") ?? book.id ?? ""),
    serverBookId: toNumber(pick(raw, "book_id", "bookID")), // 타이머가 읽은 시간·쪽수를 서버에 보낼 때 쓴다
    jointId: toNumber(pick(raw, "shared_reading_id")) ?? undefined, // 공동서재 책이면 쪽수를 공동서재로 보낸다
    readPage,
    totalPage,
    percent: Math.max(0, Math.min(100, percent)),
  };
};

// 순위 한 줄의 사람이 이번 주에 책을 읽었는지
const hasRead = (raw) => Number(raw?.total_seconds ?? raw?.minutes) > 0;

// 지난주 결과: { rank, xp } 또는 null
const toLastWeek = (raw) => {
  const rank = toNumber(raw?.rank);
  return rank ? { rank, xp: toNumber(raw.gained_xp) ?? 0 } : null;
};

// 서버가 없거나 실패하면 null (화면은 "불러오지 못했어요"를 보여준다)
const requestCompetition = async () => {
  try {
    const res = await apiFetch("/main/week_competition", { headers: authHeaders(), timeout: TIMEOUT_MS });
    if (!res.ok) return null;
    return (await res.json()) ?? null;
  } catch {
    return null; // 서버가 없거나 응답이 JSON 이 아닐 때
  }
};

// 로그인하지 않았으면 서버에 묻지 않고 { needLogin: true } 만 돌려준다. 화면은 "로그인이 필요해요"를 보여준다.
export const fetchWeekCompetition = async () => {
  if (!isLoggedIn()) return { needLogin: true, tier: "", competitorBooks: [], ranking: [], readingBook: null, lastWeek: null };
  const data = await requestCompetition();
  if (!data) return { failed: true, tier: "", competitorBooks: [], ranking: [], readingBook: null, lastWeek: null };
  const [competitorBooks, readingBook] = await Promise.all([
    loadCompetitorBooks(data.competitors_books),
    loadReadingBook(data.reading_book),
  ]);
  const ranking = Array.isArray(data.ranking) ? data.ranking : [];
  const myIndex = ranking.findIndex((r) => r.is_me);
  const myPlace = myIndex >= 0 ? myIndex + 1 : ranking.length + 1;
  return {
    tier: data.tier ?? "",
    competitorBooks,
    // 보여줄 책이 없을 때 어떤 안내를 띄울지 고르는 값. 서버가 책은 줬는데 표지를 못 찾은 것도 "읽은 사람 있음"이다
    rivalsRead: Boolean(data.competitors_books?.length) || ranking.some((r) => !r.is_me && hasRead(r)),
    iRead: hasRead(data.my_rank),
    // 서버가 준 닉네임을 먼저 쓰고, 없으면 로그인한 아이디
    me: toRanker({ ...data.my_rank, nickname: data.my_rank?.nickname ?? getMe().displayName }, myPlace, true),
    ranking: ranking.map((r, i) => toRanker(r, i + 1)),
    readingBook,
    lastWeek: toLastWeek(data.last_week_result),
  };
};

// 이번 주(월요일 0시 시작)를 나타내는 값. 지난주 결과 알림을 한 주에 한 번만 띄우는 데 쓴다.
export const currentWeekKey = () => {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return monday.toLocaleDateString("sv-SE"); // yyyy-MM-dd
};

export const formatMinutes = (minutes) => `${Math.floor(minutes / 60)}시간 ${Math.round(minutes % 60)}분`;
