import { useEffect, useRef, useState } from "react";
import { showLoadingToast } from "../../components/xpToast/xpToastBus";
import { SkelImg, Skeleton } from "../../components/Skeleton";
import { fetchAuthorOtherBooks } from "./bookSearchApi";
import { deleteMyReview, getMe, getReviews, saveMyReview, summarizeReviews, syncReviews, updateMyReview } from "./bookStore";
import { Avatar, StarInput, Stars } from "./parts";

const formatDate = (iso) => {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()} . ${pad(d.getMonth() + 1)} . ${pad(d.getDate())}`;
};

const MAX_REVIEW_LENGTH = 255; // 백엔드: 리뷰는 255자 이하 (CreateRatingRequest @Size(max = 255))
const INTRO_FOLD_LENGTH = 160;

// 3·4번 화면: 책 상세. 왼쪽은 고정, 오른쪽 카드만 스크롤된다.
// 책이 바뀌면 부모에서 key={book.id} 로 새로 그린다.
// myBook: 나의 서재에 담긴 같은 책 (없으면 null). 있으면 [나의 서재 추가] 대신 읽은 만큼(%)을 보여준다 (피그마 '나의 서재에 추가된 책')
// inShared: 이미 공동서재에 있는 책이면 [공동 서재 추가] 버튼을 숨긴다
const BookDetail = ({ book, onReadNow, onAddMine, onAddShared, myBook, inShared, onOpenOther, showToast }) => {
  const inMine = Boolean(myBook);
  const total = Number(myBook?.totalPage) || 0;
  const readPercent = myBook?.completed ? 100 : total ? Math.min(100, Math.round(((Number(myBook.readPage) || 0) / total) * 100)) : 0;
  const me = getMe();
  const [reviews, setReviews] = useState(() => getReviews(book.id));
  const mine = reviews.find((r) => r.userKey === me.key);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [content, setContent] = useState(mine?.content ?? "");
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false); // 내 리뷰 수정 중인지
  const [others, setOthers] = useState(null); // null = 불러오는 중

  // 서버의 리뷰 목록을 받아 온다. 내 리뷰가 있으면 입력칸도 그 값으로 채운다 (새로고침해도 수정·삭제할 수 있게)
  useEffect(() => {
    let alive = true;
    syncReviews(book).then((list) => {
      if (!alive) return;
      setReviews(list);
      const myReview = list.find((r) => r.userKey === me.key);
      if (myReview) {
        setRating(myReview.rating);
        setContent(myReview.content);
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book]);

  useEffect(() => {
    let alive = true;
    fetchAuthorOtherBooks(book)
      .then((list) => alive && setOthers(list))
      .catch((e) => {
        console.error(e);
        if (alive) setOthers([]);
      });
    return () => {
      alive = false;
    };
  }, [book]);

  const { count, average } = summarizeReviews(reviews);
  // 내 리뷰도 이 목록에 같이 들어간다 (최신순)
  const reviewList = [...reviews].sort((a, b) => new Date(b.date) - new Date(a.date));
  const intro = book.intro ?? ""; // 주간 경쟁에서 오는 책은 소개가 없을 수 있다
  const foldable = intro.length > INTRO_FOLD_LENGTH;

  // 등록·수정을 기다리는 동안 다시 눌러도 한 번만 보낸다
  const sendingRef = useRef(false);
  const submitReview = async () => {
    if (sendingRef.current) return;
    // 이미 쓴 리뷰: 처음엔 잠겨 있고 [수정]을 눌러야 고칠 수 있다. 저장은 백엔드가 받아줘야 반영된다.
    if (mine && !editing) {
      setEditing(true);
      return;
    }
    const text = content.trim();
    if (!mine && !rating) {
      showToast("별점을 선택해주세요.");
      return;
    }
    if (!text) {
      showToast("한줄평을 입력해주세요.");
      return;
    }
    sendingRef.current = true;
    const done = showLoadingToast("리뷰를 남기는 중...");
    const next = mine ? await updateMyReview(book.id, { rating, content: text }) : await saveMyReview(book, { rating, content: text });
    await done();
    sendingRef.current = false;
    if (mine) {
      if (!next) {
        showToast("리뷰를 수정하지 못했어요.");
        return;
      }
      setReviews(next);
      setContent(text);
      setEditing(false);
      showToast("리뷰를 수정했어요.");
      return;
    }
    if (next === "need-library") {
      showToast("서재에 먼저 담아 주세요.");
      return;
    }
    if (!next) {
      showToast("리뷰를 저장하지 못했어요.");
      return;
    }
    setReviews(next);
    showToast("리뷰가 등록되었어요.");
  };

  // 내 리뷰 삭제 (DELETE /books/reviews). 서버가 지워줬을 때만 화면에서도 지운다
  const removeReview = async () => {
    if (!window.confirm("내 리뷰를 삭제할까요?")) return;
    const next = await deleteMyReview(book.id);
    if (!next) {
      showToast("리뷰를 삭제하지 못했어요.");
      return;
    }
    setReviews(next);
    setRating(0);
    setContent("");
    setEditing(false);
    showToast("리뷰를 삭제했어요.");
  };

  const cancelEdit = () => {
    setRating(mine?.rating ?? 0);
    setContent(mine?.content ?? "");
    setEditing(false);
  };

  return (
    <>
      <div className="bs-detail-left">
        <div className="bs-cover-card">
          <SkelImg src={book.cover} alt={book.title} />
        </div>
        {inMine && (
          <div className="bs-read-progress" aria-label={`읽은 만큼 ${readPercent}%`}>
            <span className="track">
              <span style={{ width: `${readPercent}%` }} />
            </span>
            <strong>{readPercent}%</strong>
          </div>
        )}
        <button type="button" className="bs-pill-btn big" onClick={() => onReadNow(book)}>
          바로 읽기
        </button>
        {!inMine && (
          <button type="button" className="bs-pill-btn big" onClick={() => onAddMine(book)}>
            나의 서재 추가
          </button>
        )}
        {!inShared && (
          <button type="button" className="bs-pill-btn big" onClick={() => onAddShared(book)}>
            공동 서재 추가
          </button>
        )}
      </div>

      <div className="bs-detail-right">
        <div className="bs-rating-badge">
          <span className="star">★</span>
          <strong>{average.toFixed(1)}</strong>
          <span className="count" title="리뷰 수">({count})</span>
        </div>

        <div className="bs-detail-scroll">
          <header className="bs-detail-head">
            <h1>{book.title}</h1>
            {book.authorLine && <p>{book.authorLine}</p>}
          </header>

          <section>
            <h2>책 소개</h2>
            <p className={`bs-intro ${foldable && !expanded ? "folded" : ""}`}>
              {intro || "등록된 책 소개가 없습니다."}
            </p>
            {foldable && (
              <button type="button" className="bs-link-btn bs-fold" onClick={() => setExpanded((v) => !v)}>
                {expanded ? "접기" : "더보기"}
              </button>
            )}
          </section>

          <section className="bs-others">
            <h2>이 작가의 다른 작품</h2>
            {others === null && (
              <div className="bs-others-row" aria-busy="true">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="bs-skel-other" />
                ))}
              </div>
            )}
            {others?.length === 0 && <p className="bs-status left">이 작가의 다른 작품이 없어요.</p>}
            {others?.length > 0 && (
              <div className="bs-others-row">
                {others.map((b) => (
                  <button key={b.id} type="button" onClick={() => onOpenOther(b)}>
                    <SkelImg src={b.cover} alt={b.title} />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="bs-reviews">
            <h2>리뷰</h2>
            <div className="bs-my-rating">
              <span>나의 리뷰</span>
              <StarInput value={rating} onChange={setRating} disabled={Boolean(mine) && !editing} />
            </div>
            <form
              className="bs-review-form"
              onSubmit={(e) => {
                e.preventDefault();
                submitReview();
              }}
            >
              {/* 글이 길어지면 칸이 아래로 늘어난다. Enter = 등록, Shift+Enter = 줄바꿈 */}
              <textarea
                rows={1}
                value={content}
                maxLength={MAX_REVIEW_LENGTH}
                placeholder="이 책에 대한 한줄평을 남겨주세요."
                aria-label="한줄평"
                disabled={Boolean(mine) && !editing} // 이미 쓴 리뷰는 [수정]을 누르기 전에는 커서가 들어가지 않는다
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.shiftKey) return;
                  e.preventDefault(); // 한글 입력 중(조합 중)인 Enter 는 글자 확정만 하고 등록하지 않는다
                  if (!e.nativeEvent.isComposing) submitReview();
                }}
              />
              {editing && (
                <>
                  <button type="button" className="bs-review-cancel" onClick={removeReview}>
                    삭제
                  </button>
                  <button type="button" className="bs-review-cancel" onClick={cancelEdit}>
                    취소
                  </button>
                </>
              )}
              <button type="submit">{!mine ? "등록" : editing ? "저장" : "수정"}</button>
            </form>

            <h3 className="bs-others-title">
              다른 사람들의 리뷰 <span>({reviewList.length})</span>
            </h3>
            {reviewList.length === 0 && <p className="bs-status left">아직 리뷰가 없어요.</p>}
            <ul className="bs-review-list">
              {reviewList.map((r) => (
                <li key={r.userKey}>
                  <Avatar size={46} />
                  <div>
                    <div className="bs-review-head">
                      <strong>{r.nickname}</strong>
                      {r.userKey === me.key && <span className="bs-review-mine">내 리뷰</span>}
                    </div>
                    <div className="bs-review-meta">
                      <Stars value={r.rating} size={15} />
                      {r.date && <time>{formatDate(r.date)}</time>}
                    </div>
                    <p>{r.content}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
};

export default BookDetail;
