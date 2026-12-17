import { useState } from "react";
import useEscape from "../../hooks/useEscape";
import useLeaveGuard from "../../hooks/useLeaveGuard";
import { formatDate } from "./format";
import { pageRangeOf, startPageOf } from "./reviewExtras";

// 감상문 최대 글자 수 (피그마 시안)
export const MAX_LENGTH = 1000;

// 팝업 안쪽 오른쪽 위의 닫기(×) 버튼. plain: 동그라미 없이 연한 × (감상문 전체 보기, 피그마)
const CloseButton = ({ onClick, plain = false }) => (
  <button type="button" className={`review-modal-close ${plain ? "plain" : ""}`} aria-label="닫기" onClick={onClick}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  </button>
);

// 바깥(어두운 곳)을 누르면 닫힌다. onClose 가 없으면 바깥을 눌러도 닫히지 않는다 (감상문 쓰기)
const Overlay = ({ scale, onClose, children, label }) => (
  <div className="review-overlay" onMouseDown={(e) => onClose && e.target === e.currentTarget && onClose()}>
    <div className="review-modal" style={{ "--s": scale }} role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  </div>
);

const Arrow = ({ side, onClick }) => (
  <button type="button" className={`review-modal-arrow ${side}`} aria-label={side === "next" ? "다음 감상문" : "이전 감상문"} onClick={onClick}>
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={side === "next" ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
    </svg>
  </button>
);

// 일차 카드를 누르면 나오는 감상문 전체 보기. 좌우 화살표로 다른 일차의 감상문으로 넘어간다.
//   위: 일차(/ 완독), 그 아래 읽은 쪽수, 오른쪽 위 닫기(×)
//   아래: 왼쪽 날짜, 오른쪽 [수정] (내 감상문이고 고칠 수 있을 때만. onSave 가 없으면 버튼이 없다)
export const CommentaryDetailModal = ({ scale, label, entry, range, saving, onSave, onPrev, onNext, onClose }) => {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(entry.content);
  // 고치던 글이 있으면 닫기 전에 묻는다 (바깥 누르기·Esc·×)
  const dismiss = () => {
    if (!editing || content === entry.content || window.confirm("고치던 글이 사라져요. 닫을까요?")) onClose();
  };
  useEscape(dismiss);
  useLeaveGuard(editing && content !== entry.content ? "고치던 글이 사라져요. 나갈까요?" : "", { unload: true });
  const text = content.trim();

  // 다른 일차로 넘어가면 고치던 것은 접는다
  const [shownEntry, setShownEntry] = useState(entry);
  if (shownEntry !== entry) {
    setShownEntry(entry);
    setEditing(false);
    setContent(entry.content);
  }

  const save = async () => {
    if (!text || saving) return;
    if (text === entry.content) {
      setEditing(false);
      return;
    }
    if (await onSave(text)) setEditing(false);
  };

  return (
    <Overlay scale={scale} onClose={dismiss} label={`${label} 감상문`}>
      <div className="review-modal-card detail">
        <header>
          <h2>{label}</h2>
          {range && <p className="review-modal-range">{range}</p>}
          <CloseButton plain onClick={dismiss} />
        </header>
        {editing ? (
          <label className="review-write-field edit">
            <textarea
              autoFocus
              value={content}
              maxLength={MAX_LENGTH}
              aria-label="감상문 고치기"
              onChange={(e) => setContent(e.target.value)}
            />
            <span className="review-write-count">{content.length} / {MAX_LENGTH}자</span>
          </label>
        ) : (
          <div className="review-modal-text">{entry.content}</div>
        )}
        <footer className="review-modal-foot">
          <time>{formatDate(entry.date)}</time>
          {onSave &&
            (editing ? (
              <div>
                <button type="button" className="skip" onClick={() => { setEditing(false); setContent(entry.content); }}>
                  취소
                </button>
                <button type="button" className="done" disabled={!text || saving} onClick={save}>
                  {saving ? "저장 중…" : "저장"}
                </button>
              </div>
            ) : (
              <button type="button" className="review-modal-edit" onClick={() => setEditing(true)}>
                수정
              </button>
            ))}
        </footer>
      </div>
      {!editing && onPrev && <Arrow side="prev" onClick={onPrev} />}
      {!editing && onNext && <Arrow side="next" onClick={onNext} />}
    </Overlay>
  );
};

// 감상문 쓰기. 쓰는 동안은 주위가 어두워지고 [나가기] 로만 닫힌다 (바깥 누르기·Esc·다른 메뉴 이동 불가, 피그마·디자이너).
// [나가기] 를 누르면 쓰던 글은 버린다 (일반 감상문은 이어 쓰기가 없다. 이어 하기는 AI 감상문만). [완료] 는 저장한다.
// 오늘 읽은 쪽수 확인. 문제가 없으면 ""
// 서버는 이전 진행도(지난번 쪽수)보다 낮은 쪽수를 받지 않는다
const pagesError = (book, from, to) => {
  const last = Number(book.readPage) || 0;
  const total = Number(book.totalPage) || null;
  if (!Number.isInteger(to) || to < 1) return "오늘 어디까지 읽었는지 쪽수를 적어주세요.";
  if (total && to > total) return `이 책은 ${total}쪽까지 있어요.`;
  if (to < last) return `지난번에 ${last}쪽까지 읽었어요. ${last}쪽 이상으로 적어주세요.`;
  if (!Number.isInteger(from) || from < 1) return "시작 쪽을 적어주세요.";
  return "";
};

export const CommentaryWriteModal = ({ scale, book, day, saving, onSubmit, onClose }) => {
  const [content, setContent] = useState("");
  const range = pageRangeOf(book);
  const text = content.trim();
  useLeaveGuard(text ? "쓰던 감상문이 사라져요. 나갈까요?" : "", { unload: true });
  // 타이머로 오늘 쪽수를 저장하지 않고 바로 쓰러 왔으면, 오늘 읽은 쪽수(시작 - 끝)를 여기서 받는다 (피그마: 제목 옆 "36 - 58쪽")
  const askPages = !range;
  // 시작 쪽은 이전 감상문의 마지막 쪽으로 고정한다 (고칠 수 없음). 커서는 끝 쪽 칸에서 시작한다
  const startPage = startPageOf(book);
  const [toPage, setToPage] = useState("");
  const [pageError, setPageError] = useState("");

  return (
    <Overlay scale={scale} label="감상문 쓰기">
      <form
        className="review-modal-card write"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text || saving) return;
          if (!askPages) {
            onSubmit(text, null);
            return;
          }
          const from = Number(startPage);
          const to = Number(toPage);
          const error = pagesError(book, from, to);
          setPageError(error);
          // 시작 쪽이 끝 쪽보다 크면 끝 쪽 하나로 본다
          if (!error) onSubmit(text, { from: Math.min(from, to), to });
        }}
      >
        <header>
          <h2>이 책의 감상문 쓰기 | {day}일차</h2>
          {range && <span className="review-modal-pages">{range}</span>}
          {askPages && (
            <div className="review-write-pages" role="group" aria-label="오늘 읽은 쪽수">
              {/* 입력칸이 아니라 글자. 눌러도 '끝' 칸의 커서가 빠지지 않게 기본 동작을 막는다 */}
              <span className="review-write-from" aria-label="오늘 읽기 시작한 쪽" onMouseDown={(e) => e.preventDefault()}>
                {startPage}
              </span>
              <span>-</span>
              <input
                autoFocus
                inputMode="numeric"
                value={toPage}
                placeholder="끝"
                aria-label="오늘 마지막으로 읽은 쪽"
                onChange={(e) => setToPage(e.target.value.replace(/\D/g, "").slice(0, 5))}
              />
              <span>쪽</span>
            </div>
          )}
          {pageError && <p className="review-write-page-error" role="alert">{pageError}</p>}
        </header>

        <div className="review-write-body">
          <div className="review-write-book">
            <img src={book.cover} alt={book.title} />
            <div>
              <strong>{book.title}</strong>
              {book.author && <p>{book.author}</p>}
            </div>
          </div>

          <label className="review-write-field">
            <textarea
              autoFocus={!askPages}
              value={content}
              maxLength={MAX_LENGTH}
              placeholder="자유롭게 책을 읽었을 때 느낀 모든 것을 자유롭게 적어보세요!"
              aria-label="감상문"
              onChange={(e) => setContent(e.target.value)}
            />
            <span className="review-write-count">{content.length} / {MAX_LENGTH}자</span>
          </label>
        </div>

        <footer>
          <button type="button" className="skip" onClick={onClose}>
            나가기
          </button>
          <button type="submit" className="done" disabled={!text || saving || (askPages && !toPage)}>
            완료
          </button>
        </footer>
      </form>
    </Overlay>
  );
};
