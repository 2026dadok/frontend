// 서재·공동서재·감상문·리뷰 데이터. 목록의 기준은 백엔드이고, 메모리에 화면용 사본을 둔다 (브라우저 저장소에는 남기지 않는다).
//   - 나의 서재 목록: GET /library/my_page      → syncMyLibrary() 가 받아서 사본을 바꾼다
//   - 공동서재 목록:  GET /shared-readings      → syncSharedLibrary()
//   - 공동서재 상세:  GET /library/joints/{id}  → fetchJointDetail()
//   - 공동서재 만들기·초대: POST /shared-readings → requestCoReading()
//   - 감상문:        GET /bookstore/feeling_page, POST /bookstore/feelings
//   - 리뷰:          GET /books/{id}/reviews, POST·PUT /books/reviews, DELETE /books/reviews?reviewID=
// 출판사·책 소개는 백엔드 책 데이터에 없어서 사본에 같이 둔다 (표지가 없으면 YES24 에서 찾아 채운다).
// 필드 이름은 백엔드(test 브랜치) 응답 그대로다.

import { isLoggedIn, notifyAchievements, requestServer } from "../../api/client";
import { getSessionUser, memRead, memWrite, setSessionUserName } from "../../api/session";
import { searchBooks } from "./bookSearchApi";

const KEYS = {
  myLibrary: "myLibraryBooks",
  sharedLibrary: "sharedLibraryBooks",
  reviews: "bookReviews",
  commentaries: "bookCommentaries", // { [bookId]: [{ day, content, date }, ...] }
};

// 메모리 사본 (api/session.js). 로그아웃하면 지워지고, 새로 열면 서버에서 다시 받는다.
const read = memRead;
const write = memWrite;

// ───────── 내 정보 ─────────
// 로그인할 때 저장한 내 정보 그대로. 로그인하지 않았으면 빈 객체
export const getSavedUser = () => (isLoggedIn() ? getSessionUser() : {});

// 로그인 응답(token 제외)을 App.jsx 가 "user" 에 저장해 둔다. 필드명은 nickname / name 을 기대한다.
export const getMe = () => {
  const user = getSessionUser();
  return {
    key: String(user.ID ?? user.name ?? user.id ?? "me"), // 리뷰 작성자 구분용 (로그인 아이디)
    displayName: user.name || user.ID || "나", // TODO: 표시 이름은 user_name. 로그인 응답에는 없어서 내 정보 API에서 받아와야 한다
  };
};

// 내 이름을 서버에서 받아 로그인 정보에 넣는다 (GET /users/edit_page 의 name). 이미 알면 묻지 않는다.
// 로그인 응답에 이름이 없어서, 받기 전에는 getMe().displayName 이 아이디다. 받으면 이름을 돌려준다(실패하면 "")
let myNameRequest = null;
export const loadMyName = async () => {
  if (!isLoggedIn()) return "";
  if (getSessionUser().name) return getSessionUser().name;
  myNameRequest ??= requestServer("GET", "/users/edit_page").finally(() => {
    myNameRequest = null;
  });
  const { ok, data } = await myNameRequest;
  if (ok && typeof data?.name === "string") setSessionUserName(data.name.trim());
  return getSessionUser().name ?? "";
};

// ───────── 나의 서재 ─────────
// 홈 화면이 그대로 쓰는 형태: { id, title, cover, completed } (+ 부가 정보)
const toShelfBook = (book) => ({
  id: book.id,
  title: book.title,
  cover: book.cover,
  author: book.author,
  publisher: book.publisher,
  totalPage: book.pages,
  category: book.genre ?? "", // 큰 장르 (서재의 분류 필터)
  intro: book.intro ?? "", // 감상문 화면의 책 소개
  completed: false,
});

// 서재는 로그인한 사용자 것이다. 로그인하지 않았으면 브라우저에 남아 있는 책(예시로 넣어 본 책 등)은 보여주지 않는다.
// 바로 그릴 때 쓰는 사본. 서버 값으로 맞추려면 syncMyLibrary() 를 부른다.
export const getMyLibrary = () => (isLoggedIn() ? read(KEYS.myLibrary, []) : []);

// ───────── 서버 목록 받아서 사본 맞추기 ─────────
const toInt = (v) => (v !== null && v !== "" && Number.isInteger(Number(v)) ? Number(v) : null);
// 응답이 배열이면 그대로, { key: [...] } 이면 그 배열
const listOf = (data, key) => (Array.isArray(data) ? data : Array.isArray(data?.[key]) ? data[key] : []);

// 서버 서재 목록에는 장르·출판사·소개가 없어서(표지가 없을 때도 있다), 비어 있으면 제목으로 YES24 에서 찾아 채운다.
// 장르가 비면 서고의 분류에서 모두 "기타"로 묶인다. 한 번 찾으면 사본에 남아서 다시 찾지 않는다.
// 이미 있는 값(표지 등)은 바꾸지 않는다. 못 찾으면 장르를 "기타"로 두어 같은 책을 계속 찾지 않는다.
const fillFromYes24 = async (book) => {
  if ((book.cover && book.category) || !book.title) return book;
  try {
    const { books } = await searchBooks(book.title, 1);
    // 작가를 알면 작가가 같은 책만, 모르면 제목이 같은 책만 같은 책으로 본다 (첫 결과를 그냥 쓰면 다른 책의 장르·표지가 붙는다)
    const sameTitle = (b) => String(b.title ?? "").replace(/\s+/g, "") === String(book.title).replace(/\s+/g, "");
    const found = book.author
      ? books.find((b) => b.author?.includes(book.author) || book.author.includes(b.mainAuthor || "\u0000"))
      : books.find(sameTitle);
    if (!found) return { ...book, category: book.category || "기타" };
    return {
      ...book,
      id: book.id ?? found.id,
      cover: book.cover || found.cover,
      publisher: book.publisher || found.publisher,
      category: book.category || found.genre || "기타",
      intro: book.intro || found.intro || "",
    };
  } catch {
    return book; // 검색 실패(일시적)는 다음 동기화 때 다시 찾는다
  }
};

// 서버의 책 한 권 + 사본에 있던 같은 책(서버 번호로 찾는다) → 화면용 책
// 나의 서재: { libraryBookId, book_id, book_title, author, cover_url, total_page, read_page, finished }
//   book_id = 책 번호(쪽수·읽은 시간·리뷰에 쓴다), libraryBookId = 내 서재에 담긴 칸의 번호(AI 감상문 lib_book_id 에 쓴다)
// 공동서재도 book_id, book_title, cover_url, total_page, read_page(내 쪽수) 를 같은 이름으로 준다 (author 는 없다)
const mergeServerBook = (raw, cached) => {
  const serverBookId = toInt(raw.book_id);
  const totalPage = toInt(raw.total_page) ?? cached?.totalPage ?? null;
  const readPage = toInt(raw.read_page) ?? cached?.readPage ?? 0;
  return {
    ...cached,
    id: cached?.id ?? `server-${serverBookId}`,
    serverBookId,
    libBookId: toInt(raw.libraryBookId) ?? cached?.libBookId ?? null,
    title: raw.book_title ?? cached?.title ?? "",
    author: raw.author ?? cached?.author ?? "",
    cover: raw.cover_url || cached?.cover || undefined, // 빈 글자 대신 undefined (img src="" 방지)
    totalPage,
    readPage,
    completed: Boolean(raw.finished) || (totalPage ? readPage >= totalPage : false),
    addedAt: raw.created_at ?? raw.started_at ?? cached?.addedAt ?? new Date().toISOString(), // 서재에 담은 날짜 (서버 created_at)
  };
};

// GET /library/my_page 로 나의 서재를 받아 사본을 서버 값으로 바꾼다. 서버가 없거나 실패하면 사본 그대로.
// 장르·표지 채우기(YES24 검색)는 책 수만큼 요청이 나가서 오래 걸린다.
// quick: true 로 부르면 서버 목록을 바로 돌려주고 뒤에서 채운다. 다 채우면 onShelfFilled 로 알린다 ("my" | "shared", 목록)
const fillListeners = new Set();
export const onShelfFilled = (listener) => {
  fillListeners.add(listener);
  return () => fillListeners.delete(listener);
};
const fillLater = async (kind, key, books) => {
  const filled = await Promise.all(books.map(fillFromYes24));
  if (filled.every((b, i) => b === books[i])) return; // 채울 것이 없었다
  // 기다리는 동안 목록이 바뀌었을 수 있으니(삭제·쪽수), 지금 사본에 빈 값만 덧붙인다
  const idOf = (b) => (kind === "shared" ? b.jointId : b.serverBookId);
  const next = read(key, []).map((b) => {
    const found = filled.find((f) => idOf(f) === idOf(b));
    if (!found) return b;
    return {
      ...b,
      cover: b.cover || found.cover,
      category: b.category || found.category,
      publisher: b.publisher || found.publisher,
      intro: b.intro || found.intro,
    };
  });
  write(key, next);
  fillListeners.forEach((listener) => listener(kind, next));
};

export const syncMyLibrary = async ({ quick = false } = {}) => {
  if (!isLoggedIn()) return [];
  const { ok, data } = await requestServer("GET", "/library/my_page");
  if (!ok) return getMyLibrary();
  const cached = getMyLibrary();
  const books = listOf(data, "books").map((raw) => {
    const id = toInt(raw.book_id);
    return mergeServerBook(raw, cached.find((b) => b.serverBookId === id));
  });
  if (quick) {
    write(KEYS.myLibrary, books);
    fillLater("my", KEYS.myLibrary, books);
    return books;
  }
  const merged = await Promise.all(books.map(fillFromYes24));
  write(KEYS.myLibrary, merged);
  return merged;
};

// 나의 서재에서 같은 책을 찾는다.
// 서재에 담은 직후에는 YES24 의 책 id 로 찾을 수 있지만, 새로고침하면 서버에서 다시 받아서 id 가 "server-번호"가 된다.
// 그래서 id → 서버 책 번호 → 제목·저자 순서로 찾는다. (백엔드 서재 응답에는 ISBN 이 없다)
const sameText = (a, b) => String(a ?? "").replace(/\s+/g, "").toLowerCase() === String(b ?? "").replace(/\s+/g, "").toLowerCase();
// 작가 비교: 서버에 YES24 원래 글("무라카미 하루키 저/홍은주 역")로 저장된 책도 있어서, 한쪽이 다른 쪽을 포함하면 같은 작가로 본다
const squash = (v) => String(v ?? "").replace(/\s+/g, "").toLowerCase();
const sameAuthor = (a, b) => squash(a).includes(squash(b)) || squash(b).includes(squash(a));
const findInList = (list, book) => {
  if (!book) return null;
  return (
    list.find((b) => b.id === book.id) ??
    (Number.isInteger(book.serverBookId) ? list.find((b) => b.serverBookId === book.serverBookId) : undefined) ??
    (book.title ? list.find((b) => sameText(b.title, book.title) && (!b.author || !book.author || sameAuthor(b.author, book.author))) : undefined) ??
    null
  );
};
export const findInMyLibrary = (book) => findInList(getMyLibrary(), book);

// 백엔드는 "이미 담은 책"(409) 말고도, DB 에 저장하다 실패한 경우(DataIntegrityViolation)도 409 로 준다.
// 그때 메시지는 "이미 처리된 요청이거나 중복된 값입니다." 라서, 이 메시지면 "이미 있음"이 아니라 저장 실패로 본다.
const isDbConflict = (data) => /처리된 요청|중복된 값/.test(String(data?.message ?? ""));

// 처음 보는 책(검색한 책)은 서재에 담을 때 백엔드가 출판사·장르를 비운 채 새로 등록한다.
// 그런데 실제 DB 의 책 테이블(book_storage)에는 출판사·장르가 "비우면 안 됨"으로 남아 있어서 이 등록이 실패한다 (위 409).
// 베스트셀러 책은 이미 출판사·장르까지 채워져 등록돼 있어서 이 문제가 없다.
// 그래서 실패하면 백엔드 책 검색(GET /books/search, 로그인 없이 된다)에 ISBN 을 넣어 책을 모두 채운 채 등록시키고,
// 그 책 번호(bookId)를 돌려준다. 못 찾으면 null
const registerBookOnServer = async (book) => {
  if (!book?.isbn) return null;
  const { ok, data } = await requestServer("GET", `/books/search?keyword=${encodeURIComponent(book.isbn)}`);
  if (!ok) return null;
  const found = listOf(data, "books").find((b) => String(b.isbn13 ?? "") === String(book.isbn));
  return toInt(found?.bookId);
};

// "added" | "exists" | "login" | "error"
// 로그인하지 않았으면 담지 않고 "login" 을 돌려준다.
// 백엔드(POST /library/books)가 받아줬을 때만 담는다. 표지·출판사는 백엔드 명세에 없어서 메모리 사본에 같이 둔다.
// 백엔드는 isbn → 제목·저자 순으로 같은 책을 찾고, 없으면 새로 등록한다. 응답은 서재 책 한 권 (book_id 포함)
export const addToMyLibrary = async (book) => {
  if (!isLoggedIn()) return "login";
  const list = getMyLibrary();
  if (findInMyLibrary(book)) return "exists";
  let { ok, status, data } = await requestServer("POST", "/library/books", {
    title: book.title,
    author: book.author,
    total_page: book.pages,
    isbn: book.isbn,
    cover_url: book.cover,
  });
  if (status === 409 && isDbConflict(data)) {
    // 새 책 등록 실패 → 책을 채워 등록시킨 뒤 책 번호로 다시 담는다 (위 registerBookOnServer)
    const bookId = await registerBookOnServer(book);
    if (bookId) ({ ok, status, data } = await requestServer("POST", "/library/books", { bookId }));
  }
  if (status === 409 && !isDbConflict(data)) {
    await syncMyLibrary({ quick: true }); // 서버에는 이미 있는데 화면 사본이 오래된 경우
    return "exists";
  }
  if (!ok) return "error"; // 서재는 서버에 저장되어야 한다 (브라우저에만 담지 않는다)
  const serverBookId = toInt(data?.book_id ?? null);
  const libBookId = toInt(data?.libraryBookId ?? null);
  if (!write(KEYS.myLibrary, [{ ...toShelfBook(book), serverBookId, libBookId }, ...list])) return "error";
  return "added";
};

// 서재(나의 서재·공동 서재)에 담긴 책의 일부 값을 고친다. (예: 뒤늦게 가져온 책 소개)
export const updateShelfBook = (bookId, patch) => {
  [KEYS.myLibrary, KEYS.sharedLibrary].forEach((key) => {
    const list = read(key, []);
    if (list.some((b) => b.id === bookId)) {
      write(key, list.map((b) => (b.id === bookId ? { ...b, ...patch } : b)));
    }
  });
};

// 읽은 쪽수를 사본에 고친다. 같은 책이 나의 서재와 공동서재에 같이 있어도 읽은 쪽은 따로라서 해당하는 쪽만 고친다
export const updateReadPage = (book, readPage) => {
  const joint = Number.isInteger(book?.jointId);
  const key = joint ? KEYS.sharedLibrary : KEYS.myLibrary;
  const same = (b) => (joint ? b.jointId === book.jointId : b.id === book.id);
  write(key, read(key, []).map((b) => (same(b) ? { ...b, readPage } : b)));
};

// 이 책의 진행도를 서버에서 새로 받는다 (다른 화면에서 넘겨받은 책은 읽은 쪽이 옛날 값일 수 있다). 못 찾으면 null
export const syncProgress = async (book) => {
  const joint = Number.isInteger(book?.jointId);
  if (!joint && !Number.isInteger(book?.serverBookId)) return null;
  const list = joint ? await syncSharedLibrary({ quick: true }) : await syncMyLibrary({ quick: true });
  const found = list.find((b) => (joint ? b.jointId === book.jointId : b.serverBookId === book.serverBookId));
  return found ? { readPage: found.readPage, totalPage: found.totalPage, completed: found.completed } : null;
};

// 나의 서재에서 책을 삭제한다. "removed" | "error"
// 삭제는 DB에 반영되어야 하므로 백엔드(DELETE /library/books)가 성공했을 때만 지운다.
// 서버가 실패하거나 아직 없으면 책은 그대로 남는다.
// 주소에 넣는 책 번호는 등록할 때 서버가 돌려준 정수 번호(book_id)다.
// 번호를 모르는 책은 서버에 삭제를 요청할 수 없어서 지우지 않는다.
export const removeFromMyLibrary = async (bookId) => {
  const list = getMyLibrary();
  const book = list.find((b) => b.id === bookId);
  if (!book) return "removed";
  if (!Number.isInteger(book.serverBookId)) return "error";
  const { ok } = await requestServer("DELETE", `/library/books/${book.serverBookId}`);
  if (!ok) return "error";
  return write(KEYS.myLibrary, list.filter((b) => b.id !== bookId)) ? "removed" : "error";
};

// ───────── 공동 서재 ─────────
export const getSharedLibrary = () => (isLoggedIn() ? read(KEYS.sharedLibrary, []) : []); // 나의 서재와 같이 로그인해야 보인다
// 공동서재에 이미 있는 책인지 (나의 서재와 같은 방법으로 찾는다. 공동서재 목록에는 작가가 없어서 주로 제목으로 찾는다)
export const findInSharedLibrary = (book) => findInList(getSharedLibrary(), book);

// 공동서재 한 개: { id(책), jointId, title, cover, friendId, friendName, myPercent, friendPercent, startedAt, ... }
// 서버: { shared_reading_id, book_id, book_title, cover_url, total_page, started_at, my_percent, partner_percent, partner: { ID, name } }
const toPercent = (v) => Math.min(100, Math.max(0, Math.round(Number(v) || 0)));
const mergeServerJoint = (raw, cached) => ({
  ...mergeServerBook(raw, cached),
  jointId: toInt(raw.shared_reading_id),
  friendId: raw.partner?.ID ?? cached?.friendId ?? "",
  friendName: raw.partner?.name ?? cached?.friendName ?? "",
  myPercent: toPercent(raw.my_percent),
  friendPercent: toPercent(raw.partner_percent),
  startedAt: raw.started_at ?? cached?.startedAt ?? new Date().toISOString(),
});

// GET /shared-readings 로 공동서재 목록을 받아 사본을 바꾼다. 실패하면 사본 그대로.
export const syncSharedLibrary = async ({ quick = false } = {}) => {
  if (!isLoggedIn()) return [];
  const { ok, data } = await requestServer("GET", "/shared-readings");
  if (!ok) return getSharedLibrary();
  const cached = getSharedLibrary();
  const books = listOf(data).map((raw) => {
    const jointId = toInt(raw.shared_reading_id);
    return mergeServerJoint(raw, cached.find((b) => b.jointId === jointId));
  });
  if (quick) {
    write(KEYS.sharedLibrary, books);
    fillLater("shared", KEYS.sharedLibrary, books);
    return books;
  }
  const merged = await Promise.all(books.map(fillFromYes24));
  write(KEYS.sharedLibrary, merged);
  return merged;
};

// 공동서재 상세: GET /library/joints/{joint_id}. 두 사람의 진행률. 실패하면 null
export const fetchJointDetail = async (record) => {
  if (!Number.isInteger(record?.jointId)) return null;
  const { ok, data } = await requestServer("GET", `/library/joints/${record.jointId}`);
  return ok && data ? mergeServerJoint(data, record) : null;
};

// 함께 읽기 만들기·초대: POST /shared-readings. 친구가 실제 사용자일 때만 서버가 성공을 돌려준다.
// 요청: { partnerUserId(친구 아이디), partnerName(친구 이름), bookId } — bookId 가 없으면 title·author·total_page·isbn 으로 책을 찾는다.
// { ok, status } — status 로 실패 이유를 구분한다 (400 본인, 404 아이디·이름 불일치, 409 이미 함께 읽는 중)
export const requestCoReading = async (friendId, friendName, book) => {
  const body = {
    partnerUserId: friendId,
    partnerName: friendName,
    bookId: book?.serverBookId ?? null,
    title: book?.title,
    author: book?.author,
    total_page: book?.pages ?? book?.totalPage,
    isbn: book?.isbn,
  };
  let { ok, status, data } = await requestServer("POST", "/shared-readings", body);
  if (status === 409 && isDbConflict(data) && !Number.isInteger(body.bookId)) {
    // 나의 서재와 같은 이유(새 책 등록 실패)면 책을 채워 등록시킨 뒤 책 번호로 다시 요청한다
    const bookId = await registerBookOnServer(book);
    if (bookId) ({ ok, status, data } = await requestServer("POST", "/shared-readings", { ...body, bookId }));
  }
  // 409 라도 DB 저장 실패(위 isDbConflict)면 "이미 함께 읽는 중"이 아니다 → status 0(일반 실패)로 돌려준다
  return { ok, status: status === 409 && isDbConflict(data) ? 0 : status };
};

// ───────── 감상문 ─────────
// 감상문: { day, content, date } 목록 (사본). 서버 값으로 맞추려면 syncCommentaries() 를 부른다.
// 나의 서재 책과 공동서재 책은 감상문이 따로라서 사본도 따로 둔다. (같은 책이 양쪽에 있어도 섞이지 않게)
//   나의 서재:  POST /bookstore/feelings { bookId, feeling_content }, GET /bookstore/feeling_page?bookID=
//   공동서재:   POST /shared-readings/{id}/reflections, GET /shared-readings/{id}/reflections?target=me|partner
const isJoint = (book) => Number.isInteger(book?.jointId);
const commentaryKey = (book, who = "me") => (isJoint(book) ? `joint-${book.jointId}-${who}` : book?.id);
export const getCommentaries = (book, who = "me") => (read(KEYS.commentaries, {})[commentaryKey(book, who)] ?? []);

// 공동서재 감상문을 받아 사본을 바꾼다. who: "me" | "partner". 실패하면 사본 그대로.
const syncJointReflections = async (book, who) => {
  if (!isLoggedIn()) return getCommentaries(book, who);
  const { ok, data } = await requestServer("GET", `/shared-readings/${book.jointId}/reflections?target=${who}`);
  if (!ok) return getCommentaries(book, who);
  const list = listOf(data)
    .map((r) => ({
      day: toInt(r.readingDay) ?? 1,
      content: r.content ?? "",
      date: r.createdAt ?? new Date().toISOString(),
      serverId: toInt(r.reflectionId),
    }))
    .sort((a, b) => b.day - a.day);
  write(KEYS.commentaries, { ...read(KEYS.commentaries, {}), [commentaryKey(book, who)]: list });
  return list;
};

// GET /bookstore/feeling_page?bookID= 로 이 책의 내 감상문을 받아 사본을 바꾼다. 실패하면 사본 그대로.
// 응답: { feelings: [{ feeling_id, day, feeling_content, date }] }
// 서버의 day 는 날짜가 아니라 글 순서(1번째, 2번째 …)라서 쓰지 않는다. 첫 감상문을 쓴 날을 1일차로 보고 날짜로 센다
//   (같은 날 쓴 글은 같은 일차, 안 쓴 날은 건너뛴다)
export const syncCommentaries = async (book, who = "me") => {
  if (isJoint(book)) return syncJointReflections(book, who);
  if (who !== "me") return [];
  if (!isLoggedIn() || !Number.isInteger(book?.serverBookId)) return getCommentaries(book);
  const { ok, data } = await requestServer("GET", `/bookstore/feeling_page?bookID=${book.serverBookId}`);
  if (!ok) return getCommentaries(book);
  const rows = listOf(data, "feelings")
    .map((f) => ({
      content: f.feeling_content ?? "",
      date: f.date ?? new Date().toISOString(),
      serverId: toInt(f.feeling_id),
    }))
    .sort((a, b) => new Date(b.date) - new Date(a.date)); // 최근에 쓴 글부터
  const firstDate = rows.at(-1)?.date;
  const list = rows.map((c) => ({ ...c, day: daysSince(firstDate, c.date) + 1 }));
  write(KEYS.commentaries, { ...read(KEYS.commentaries, {}), [commentaryKey(book)]: list });
  return list;
};

// 감상문을 쓴다. 백엔드(POST /bookstore/feelings { bookId, feeling_content } → feeling_id)가 받아줬을 때만 저장한다.
// 서버의 책 번호(serverBookId)를 모르는 책은 보낼 수 없어서 "error".
// → { result: "saved" | "duplicate" | "ended" | "error", entry: 저장한 감상문 }
export const addCommentary = async (book, day, content) => {
  let ok;
  let status;
  let data;
  if (isJoint(book)) {
    ({ ok, status, data } = await requestServer("POST", `/shared-readings/${book.jointId}/reflections`, { content }));
  } else {
    if (!Number.isInteger(book.serverBookId)) return { result: "error" };
    ({ ok, status, data } = await requestServer("POST", "/bookstore/feelings", { bookId: book.serverBookId, feeling_content: content }));
  }
  // 409: 공동서재 감상문은 하루 한 번 / 끝난 공동서재에는 더 쓸 수 없다
  if (status === 409) return { result: /종료/.test(String(data?.message ?? "")) ? "ended" : "duplicate" };
  if (!ok) return { result: "error" };
  notifyAchievements(data?.new_achievements);
  const key = commentaryKey(book);
  const all = read(KEYS.commentaries, {});
  const entry = { day, content, date: new Date().toISOString(), serverId: toInt(data?.feeling_id ?? null) };
  write(KEYS.commentaries, { ...all, [key]: [entry, ...(all[key] ?? [])] }); // 같은 일차에 여러 개 쓸 수 있다
  return { result: "saved", entry };
};

// 내 감상문 고치기: PUT /api/v1/reviews/{feeling_id} { review } (감상문 = 백엔드의 Review, 1000자까지). "saved" | "error"
// 나의 서재 책만 된다. 공동서재 감상문은 고치는 API 가 없다. TODO: 백엔드에 요청
export const canEditCommentary = (book, entry) => !isJoint(book) && Number.isInteger(entry?.serverId);
export const updateCommentary = async (book, entry, content) => {
  if (!canEditCommentary(book, entry)) return "error";
  const { ok } = await requestServer("PUT", `/api/v1/reviews/${entry.serverId}`, { review: content });
  if (!ok) return "error";
  const key = commentaryKey(book);
  const all = read(KEYS.commentaries, {});
  const list = (all[key] ?? []).map((c) => (c.serverId === entry.serverId ? { ...c, content } : c));
  return write(KEYS.commentaries, { ...all, [key]: list }) ? "saved" : "error";
};

// 시작일로부터 지난 날짜 수 (D+N). 자정 기준. until 을 주면 오늘 대신 그날까지 센다
export const daysSince = (iso, until = new Date()) => {
  if (!iso) return 0;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = startOfDay(new Date(until)) - startOfDay(new Date(iso));
  return Math.max(0, Math.round(diff / 86400000));
};

// ───────── 리뷰 / 별점 ─────────
// 책당 1인 1리뷰. 별점 평균은 리뷰가 없으면 0.0.
export const getReviews = (bookId) => (read(KEYS.reviews, {})[bookId] ?? []);

// 이 책의 리뷰 목록을 서버에서 받아 사본을 바꾼다: GET /books/{book_id}/reviews?page=N → { total, reviews: [{ reviewID, userID, content, rating }] }
// 백엔드는 한 번에 5개씩 주므로 total 만큼 모일 때까지 다음 쪽을 받는다 (안 그러면 6번째부터와 평균이 틀어진다).
// 서버 책 번호를 아는 책(서재에 담은 책)만 받을 수 있다. 없거나 실패하면 사본 그대로.
// 응답에 작성 날짜·이름이 없어서 아이디를 이름 자리에 쓰고 날짜는 비워 둔다.
const MAX_REVIEW_PAGES = 50; // 혹시 서버 total 이 이상해도 끝없이 요청하지 않게
export const syncReviews = async (book) => {
  const serverBookId = findInMyLibrary(book)?.serverBookId ?? book?.serverBookId;
  if (!Number.isInteger(serverBookId)) return getReviews(book?.id);
  const raws = [];
  for (let page = 1; page <= MAX_REVIEW_PAGES; page += 1) {
    const { ok, data } = await requestServer("GET", `/books/${serverBookId}/reviews?page=${page}`);
    if (!ok) return getReviews(book.id);
    const rows = Array.isArray(data?.reviews) ? data.reviews : [];
    raws.push(...rows);
    if (!rows.length || raws.length >= (Number(data?.total) || 0)) break;
  }
  const list = raws.map((r) => ({
    userKey: String(r.userID ?? ""),
    nickname: r.userID ?? "",
    reviewId: toInt(r.reviewID),
    rating: Number(r.rating) || 0,
    content: r.content ?? "",
    date: null,
  }));
  write(KEYS.reviews, { ...read(KEYS.reviews, {}), [book.id]: list });
  return list;
};

// 내 리뷰 등록: POST /books/reviews (bookID, content, rating) → review_id. 서버가 받아줬을 때만 저장한다.
// 이미 내 리뷰가 있으면 덮어쓰지 않고 null (수정은 updateMyReview). 실패해도 null. 성공하면 갱신된 목록.
// bookID 는 서버의 책 번호다(필수). 서재에 담지 않아 번호가 없는 책은 요청하지 않고 "need-library".
export const saveMyReview = async (book, { rating, content }) => {
  const bookId = book.id;
  const all = read(KEYS.reviews, {});
  const me = getMe();
  const list = all[bookId] ?? [];
  if (list.some((r) => r.userKey === me.key)) return null;
  const shelf = findInMyLibrary(book);
  // 백엔드는 bookID(서버의 책 번호)가 꼭 있어야 한다. 서재에 담지 않은 책은 번호가 없어서 요청하지 않는다.
  const serverBookId = shelf?.serverBookId ?? book.serverBookId ?? null;
  if (!Number.isInteger(serverBookId)) return "need-library";
  const { ok, data } = await requestServer("POST", "/books/reviews", { bookID: serverBookId, content, rating });
  if (!ok) return null;
  const review = {
    userKey: me.key,
    nickname: me.displayName,
    reviewId: toInt(data?.review_id ?? null),
    rating,
    content,
    date: new Date().toISOString(),
  };
  const next = [review, ...list];
  return write(KEYS.reviews, { ...all, [bookId]: next }) ? next : null;
};

// 내 리뷰 수정은 DB에 저장되어야 하므로 백엔드(PUT /books/reviews)가 성공했을 때만 화면 값을 바꾼다.
// 서버가 받아주지 않으면 null (브라우저에는 아무것도 저장하지 않는다).
// rating: 고친 별점 (1~5). 없으면 원래 별점 그대로
export const updateMyReview = async (bookId, content, rating) => {
  const all = read(KEYS.reviews, {});
  const me = getMe();
  const list = all[bookId] ?? [];
  const mine = list.find((r) => r.userKey === me.key);
  if (!mine) return null;
  const nextRating = rating || mine.rating;
  const { ok } = await requestServer("PUT", "/books/reviews", { reviewID: mine.reviewId, content, rating: nextRating });
  if (!ok) return null;
  const next = list.map((r) => (r.userKey === me.key ? { ...r, content, rating: nextRating } : r));
  return write(KEYS.reviews, { ...all, [bookId]: next }) ? next : null;
};

// 내 리뷰 삭제: DELETE /books/reviews?reviewID= . 서버가 성공했을 때만 지운다. 성공하면 갱신된 목록, 실패하면 null
export const deleteMyReview = async (bookId) => {
  const all = read(KEYS.reviews, {});
  const me = getMe();
  const list = all[bookId] ?? [];
  const mine = list.find((r) => r.userKey === me.key);
  if (!mine || !Number.isInteger(mine.reviewId)) return null;
  const { ok } = await requestServer("DELETE", `/books/reviews?reviewID=${mine.reviewId}`);
  if (!ok) return null;
  const next = list.filter((r) => r.userKey !== me.key);
  return write(KEYS.reviews, { ...all, [bookId]: next }) ? next : null;
};

export const summarizeReviews = (reviews) => ({
  count: reviews.length,
  average: reviews.length
    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
    : 0,
});
