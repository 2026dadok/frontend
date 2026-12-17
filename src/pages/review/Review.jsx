import { useEffect, useMemo, useState } from "react";
import CompleteBadge from "../../components/CompleteBadge";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { PATHS } from "../../routes";
import useFitScale from "../../hooks/useFitScale";
import useToast from "../../hooks/useToast";
import { fetchBookIntro } from "../bookSearch/bookSearchApi";
import { addCommentary, canEditCommentary, getCommentaries, getMyLibrary, getSharedLibrary, syncCommentaries, syncMyLibrary, syncProgress, syncSharedLibrary, updateCommentary, updateReadPage, updateShelfBook } from "../bookSearch/bookStore";
import { Toast, XpTotal } from "../bookSearch/parts";
import { CommentaryDetailModal, CommentaryWriteModal } from "./ReviewModals";
import { attachReadPages, canWriteToday, clearDraft, countDays, isJointBook, pageRangeOf, recordReadPages } from "./reviewExtras";
import { saveReadPages } from "../timer/timerApi";
import { showLoadingToast } from "../../components/xpToast/xpToastBus";
import { formatDate } from "./format";
import mascotImg from "../../images/mascot.webp";
import "../bookSearch/BookSearch.css"; // 알림창(.bs-toast)과 오른쪽 위 XP(.bs-xp) 모양을 같이 쓴다
import "./Review.css";

// 책 소개가 칸을 넘치면(스크롤 가능) 글이 더 남아 있는 가장자리를 흐리게(회색처럼) 보이게 한다.
//   맨 위: 아래쪽만 / 중간: 위·아래 모두 / 맨 끝: 위쪽만 (내리면 위로 올라간 글이 회색이 된다)
// 글 위에 흰색 그라데이션을 덮는 방식이다. --top, --bottom (0~1) = 위·아래에 가려진 글의 양(FADE_RANGE 이상이면 1).
// 칸을 넘지 않는 짧은 소개는 둘 다 0이라 전부 검정.
const FADE_RANGE = 80; // px
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const updateIntroFade = (el) => {
  const hiddenAbove = el.scrollTop;
  const hiddenBelow = el.scrollHeight - el.clientHeight - el.scrollTop;
  const wrap = el.parentElement;
  wrap.style.setProperty("--top", clamp01(hiddenAbove / FADE_RANGE).toFixed(3));
  wrap.style.setProperty("--bottom", clamp01(hiddenBelow / FADE_RANGE).toFixed(3));
};

// 감상문을 구분하는 값. 같은 일차에 여러 개일 수 있어서 일차로는 구분하지 못한다
const idOf = (entry) => entry.serverId ?? entry.date;

// again: 오늘 이미 쓴 감상문이 있을 때의 빈 카드 (하나 더 쓰기)
const DayCard = ({ day, entry, range, completed, canWrite, again, onOpen, onWrite }) => (
  <article
    className={`review-day ${entry ? "clickable" : ""}`}
    tabIndex={entry ? 0 : undefined}
    onClick={entry ? onOpen : undefined}
    onKeyDown={(e) => entry && e.key === "Enter" && onOpen()}
  >
    <h3>
      <span>{day}일차{completed && " / 완독"}</span>
      {range && <span className="review-day-pages">{range}</span>}
    </h3>
    <div className="review-day-body">
      {entry ? (
        <p className="review-day-text">{entry.content}</p>
      ) : (
        <>
          <p className="review-day-empty">{again ? "오늘 감상문을 하나 더 쓸 수 있어요." : "이 감상문은 적지 않으셨어요..."}</p>
          {canWrite && (
            <button type="button" className="review-write-btn" onClick={(e) => { e.stopPropagation(); onWrite(); }}>
              감상문 쓰러가기
            </button>
          )}
        </>
      )}
    </div>
    <time>{entry ? formatDate(entry.date) : "????. ??. ??"}</time>
  </article>
);

// 감상문 화면: 책 소개 + 읽은 날(N일차)별 감상문.
//   나의 감상문:   /review            (공동서재 > 내 감상평 보기)
//   친구의 감상문: /review?who=friend (공동서재 > 친구 감상평 보기)
//   쓰기 팝업:     /review?write=1    (서고 > 감상문 쓰기: 오늘 쓸 수 있으면 쓰기 팝업부터 연다)
const Review = () => {
  const scale = useFitScale({ fitHeight: false }); // 위아래로 스크롤되는 페이지라 가로 폭만 맞춘다
  const location = useLocation();
  const [params] = useSearchParams();
  const isFriend = params.get("who") === "friend";

  // 누른 책. 주소로 바로 들어오면 서재의 첫 책을 보여준다. (TODO: 책을 가리키는 값으로 교체)
  // (첫 책은 처음 한 번만 읽는다. 그릴 때마다 읽으면 매번 새 객체가 되어 아래 계산이 계속 다시 돈다)
  const [firstBook, setFirstBook] = useState(() => getMyLibrary()[0] ?? getSharedLibrary()[0] ?? null);
  // 새로 열어서 메모리에 서재가 없으면 서버에서 받아 첫 책을 고른다
  useEffect(() => {
    if (stateBook || firstBook) return undefined;
    let alive = true;
    Promise.all([syncMyLibrary(), syncSharedLibrary()]).then(([mine, shared]) => alive && setFirstBook(mine[0] ?? shared[0] ?? null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 화면을 연 때의 책을 그대로 쓴다. 뒤로 가기 확인에서 [취소]하면 location.state 가 새 객체로 다시 와서,
  // 그때마다 다시 받으면 고치던 감상문이 닫힌다 (다른 책으로 가면 아래 ReviewPage 가 새로 그린다)
  const [stateBook] = useState(() => location.state?.book ?? null);
  const passedBook = stateBook ?? firstBook;
  // 서버에서 새로 받은 진행도. 넘겨받은 책의 읽은 쪽·완독 여부는 옛날 값일 수 있어서 덮어쓴다
  const [progress, setProgress] = useState(null);
  const book = useMemo(() => (passedBook && progress ? { ...passedBook, ...progress } : passedBook), [passedBook, progress]);

  const [version, setVersion] = useState(0); // 감상문을 저장한 뒤 목록을 다시 읽기 위한 값
  const [toast, showToast] = useToast();
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState(null); // 전체 보기 팝업에 열린 감상문 (idOf)

  const entries = useMemo(() => {
    if (!book) return [];
    return getCommentaries(book, isFriend ? "partner" : "me");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, isFriend, version]);

  // 서고·타이머의 '감상문 쓰기'로 오면(?write=1) 쓰기 팝업을 연다. (공동서재는 오늘 아직 안 썼을 때만)
  // 서버 목록을 받은 뒤에 판단한다 (받기 전 메모리 값으로 판단하면 일차가 틀릴 수 있다)
  const [writeDay, setWriteDay] = useState(null);
  const wantsWrite = params.get("write") === "1" && !isFriend;

  // 서버의 감상문(나 / 공동서재 친구)과 진행도를 받아 오면 다시 그린다. 쓰기 창은 둘 다 받은 뒤에 연다
  useEffect(() => {
    if (!passedBook) return undefined;
    let alive = true;
    Promise.all([syncCommentaries(passedBook, isFriend ? "partner" : "me"), syncProgress(passedBook)]).then(([list, latest]) => {
      if (!alive) return;
      if (latest) setProgress(latest);
      setVersion((v) => v + 1);
      if (!wantsWrite) return;
      if (canWriteToday(passedBook, list)) setWriteDay(countDays(passedBook, list));
      else showToast("오늘의 감상문은 이미 작성했어요."); // 공동서재는 하루 한 번
    });
    return () => {
      alive = false;
    };
  }, [passedBook, isFriend, wantsWrite, showToast]);

  // 카드 목록 (큰 일차 → 작은 일차). entry 가 없으면 빈 카드다.
  //   오늘: 쓸 수 있으면 [감상문 쓰러가기] 카드 + 오늘 쓴 감상문들
  //   지난 날: 쓴 감상문들. 안 쓴 날은 빈 카드로 둔다 (서버가 오늘 날짜로 저장해서 지난 날 것은 쓸 수 없다)
  const { cards, completedDay } = useMemo(() => {
    const today = countDays(book, entries);
    const lastWritten = Math.max(0, ...entries.map((e) => e.day));
    const finishedMine = Boolean(book?.completed) && !isJointBook(book);
    const list = [];
    for (let day = today; day >= 1; day -= 1) {
      const written = entries.filter((e) => e.day === day);
      const canWrite = day === today && !isFriend && canWriteToday(book, entries);
      // 다 읽은 책은 마지막 감상문 뒤로 빈 날이 계속 늘어나지 않게 한다
      const skip = finishedMine && day > lastWritten;
      if (canWrite || (!written.length && !skip)) list.push({ key: `empty-${day}`, day, canWrite, again: written.length > 0 });
      written.forEach((entry) => list.push({ key: idOf(entry), day, entry }));
    }
    const lastDay = finishedMine && lastWritten ? lastWritten : today;
    return { cards: list, completedDay: book?.completed ? lastDay : null };
  }, [entries, book, isFriend]);

  // 서재에 소개가 저장되지 않은 책은 YES24에서 다시 가져와서 채운다. introFetched[책 id] 가 undefined 면 가져오는 중.
  const [introFetched, setIntroFetched] = useState({});
  useEffect(() => {
    if (!book || book.intro || introFetched[book.id] !== undefined) return undefined;
    let alive = true;
    fetchBookIntro(book)
      .then((intro) => {
        if (!alive) return;
        setIntroFetched((prev) => ({ ...prev, [book.id]: intro }));
        if (intro) updateShelfBook(book.id, { intro });
      })
      .catch(() => alive && setIntroFetched((prev) => ({ ...prev, [book.id]: "" })));
    return () => {
      alive = false;
    };
  }, [book, introFetched]);

  if (!book) {
    return (
      <p className="review-none">
        서재에서 책을 선택해주세요. <Link to={PATHS.library}>서고로 가기</Link>
      </p>
    );
  }

  const ownerName = isFriend ? `${book.friendName ?? "친구"}님` : "나";
  const dayLabel = (day) => `${day}일차${day === completedDay ? " / 완독" : ""}`;

  // 전체 보기 팝업에서는 글이 있는 카드끼리 화면에 놓인 순서대로 넘긴다
  const written = cards.filter((c) => c.entry).map((c) => c.entry);
  const openIndex = written.findIndex((e) => idOf(e) === openId);
  const openEntry = written[openIndex];
  const goPrev = openIndex > 0 ? () => setOpenId(idOf(written[openIndex - 1])) : null;
  const goNext = openIndex >= 0 && openIndex < written.length - 1 ? () => setOpenId(idOf(written[openIndex + 1])) : null;

  // 전체 보기에서 [수정] → 저장. 성공하면 true (팝업이 보기 모드로 돌아간다)
  const editCommentary = async (entry, content) => {
    setSaving(true);
    const result = await updateCommentary(book, entry, content);
    setSaving(false);
    if (result !== "saved") {
      // 고치기는 백엔드(ai-review-integration)가 1000자까지 받는다
      showToast("감상문을 고치지 못했어요.");
      return false;
    }
    setVersion((v) => v + 1);
    showToast("감상문을 고쳤어요.");
    return true;
  };

  // pages: 쓰기 창에서 받은 오늘 읽은 쪽수 { from, to } (타이머로 이미 저장했으면 null)
  const submitCommentary = async (content, pages) => {
    setSaving(true);
    const done = showLoadingToast("감상문을 적어내는 중...");
    // 감상문을 먼저 저장한다. 실패하면(글자 수 초과 등) 쪽수도 저장하지 않는다
    const { result, entry } = await addCommentary(book, writeDay, content);
    if (result !== "saved") {
      await done();
      setSaving(false);
    }
    if (result === "duplicate") {
      showToast("오늘의 감상문은 이미 작성했어요.");
      return;
    }
    if (result === "ended") {
      showToast("끝난 공동서재에는 감상문을 더 쓸 수 없어요.");
      return;
    }
    if (result !== "saved") {
      // 1000자를 받지 않는 예전 서버
      showToast(content.length > 300 ? "지금은 300자까지만 저장할 수 있어요." : "감상문을 저장하지 못했어요.");
      return;
    }
    // 감상문이 저장된 뒤에 읽은 쪽수를 서버(진행도)에 저장한다. 지난번과 같은 쪽이면 저장할 것이 없다
    let pagesFailed = false;
    if (pages) {
      const last = Number(book.readPage) || 0;
      if (pages.to > last && !(await saveReadPages(book, pages.to))) {
        pagesFailed = true;
      } else {
        recordReadPages(book, pages.from, pages.to); // 감상문 카드에 "시작-끝쪽" 으로 붙는다
        if (pages.to > last) {
          updateReadPage(book, pages.to);
          setProgress((before) => ({ ...before, readPage: pages.to }));
          syncProgress(book).then((latest) => latest && setProgress(latest)); // 완독 표시까지 서버 값으로
        }
      }
    }
    await done();
    setSaving(false);
    attachReadPages(book, entry); // 지금까지 읽은 쪽수를 이 감상문에 붙인다
    clearDraft(book); // 이 책을 AI 감상문으로 쓰다 만 기록이 있으면 지운다 (오늘 감상문을 썼으니)
    setWriteDay(null);
    setVersion((v) => v + 1);
    showToast(pagesFailed ? "감상문은 저장했지만 읽은 쪽수는 저장하지 못했어요." : "감상문을 저장했어요.");
    // 날짜와 감상문 번호를 서버 값으로 다시 맞춘다
    syncCommentaries(book, "me").then(() => setVersion((v) => v + 1));
  };

  return (
    <div className="review-page">
      <div className="review-xp">
        <XpTotal />
      </div>

      <div className="review-stage" style={{ "--s": scale }}>
        <div className="review-canvas">
          <h1 className="review-title">
            {isFriend ? ownerName : "나"}의 ‘<strong>{book.title}</strong>’ 감상문
          </h1>

          <section className="review-book">
            <figure>
              <div className="review-cover">
                <div className="review-cover-inner">
                  <img src={book.cover} alt={book.title} />
                  {completedDay && <CompleteBadge className="review-badge" />}
                </div>
              </div>
              <figcaption>{book.title}</figcaption>
            </figure>
            <div className="review-intro-wrap">
              <p
                className="review-intro"
                tabIndex={0}
                aria-label="책 소개"
                ref={(el) => el && updateIntroFade(el)}
                onScroll={(e) => updateIntroFade(e.currentTarget)}
              >
                {book.intro ||
                  introFetched[book.id] ||
                  (introFetched[book.id] === undefined ? "책 소개를 불러오는 중…" : "등록된 책 소개가 없습니다.")}
              </p>
              <i className="review-intro-fade top" aria-hidden="true" />
              <i className="review-intro-fade bottom" aria-hidden="true" />
            </div>
          </section>

          <hr className="review-divider" />

          <div className="review-grid">
            {cards.map(({ key, day, entry, canWrite, again }) => (
              <DayCard
                key={key}
                day={day}
                entry={entry}
                // 쓴 감상문은 그 감상문의 쪽수, 오늘 쓸 카드는 아직 감상문에 안 붙은 쪽수. 친구 감상문의 쪽수는 모른다
                range={!isFriend && (entry || canWrite) ? pageRangeOf(book, entry) : ""}
                completed={day === completedDay && !again}
                canWrite={canWrite}
                again={again}
                onOpen={() => setOpenId(idOf(entry))}
                onWrite={() => setWriteDay(day)}
              />
            ))}
          </div>

          <img className="review-mascot" src={mascotImg} alt="" />
        </div>
      </div>

      {openEntry && (
        <CommentaryDetailModal
          scale={scale}
          label={dayLabel(openEntry.day)}
          entry={openEntry}
          range={isFriend ? "" : pageRangeOf(book, openEntry)}
          saving={saving}
          onSave={!isFriend && canEditCommentary(book, openEntry) ? (content) => editCommentary(openEntry, content) : undefined}
          onPrev={goPrev}
          onNext={goNext}
          onClose={() => setOpenId(null)}
        />
      )}
      {writeDay !== null && (
        <CommentaryWriteModal scale={scale} book={book} day={writeDay} saving={saving} onSubmit={submitCommentary} onClose={() => setWriteDay(null)} />
      )}

      <Toast message={toast} />
    </div>
  );
};

// 다른 책의 감상문으로 넘어오면 처음부터 다시 그린다 (쓰기 팝업·일차 등 이전 책의 상태가 남지 않게)
const ReviewPage = () => <Review key={useLocation().key} />;

export default ReviewPage;
