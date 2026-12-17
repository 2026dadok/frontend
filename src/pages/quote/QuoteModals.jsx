import { useEffect, useLayoutEffect, useRef, useState } from "react";
import useEscape from "../../hooks/useEscape";
import { MAX_QUOTE_LENGTH, formatFull } from "./quoteStore";

// 어두운 배경 + 가운데 팝업. 배경을 누르면 닫힌다. (팝업 크기는 화면 배율(scale)에 맞춰 같이 줄어든다)
const Frame = ({ scale, onClose, label, children }) => (
  <div className="quote-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="quote-modal" style={{ "--s": scale }} role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>
  </div>
);

// 글이 늘어나면 높이도 늘어나는 입력칸. 한 줄일 때도 높이가 글에 딱 맞아서 문장 영역의 가운데에 놓인다.
const AutoTextarea = ({ value, ...props }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} rows={1} value={value} {...props} />;
};

// 바깥 누르기·Esc 로 닫을 때, 쓰던 글이 있으면 버려도 되는지 먼저 묻는다
const useDismiss = (dirty, onClose) => {
  const dismiss = () => {
    if (!dirty || window.confirm("쓰던 글이 사라져요. 닫을까요?")) onClose();
  };
  useEscape(dismiss);
  return dismiss;
};

// 큰 따옴표 문장 영역 (보기 / 수정 / 추가가 같은 모양을 쓴다)
const QuoteBody = ({ children }) => (
  <div className="quote-modal-body">
    {/* 따옴표는 글 영역(inner) 기준으로 놓아서, 글이 길어 스크롤돼도 글의 시작·끝을 따라간다 */}
    <div className="inner">
      <span className="mark open" aria-hidden="true">“</span>
      <div className="text">{children}</div>
      <span className="mark close" aria-hidden="true">”</span>
    </div>
  </div>
);

// 인용구 하나를 크게 보여준다.
export const QuoteDetailModal = ({ scale, quote, onClose }) => {
  useEscape(onClose);
  return (
    <Frame scale={scale} onClose={onClose} label="인용구">
      <header>{formatFull(quote.date)}</header>
      <QuoteBody>
        <p>{quote.text}</p>
      </QuoteBody>
      <footer>
        &lt; {quote.book}
        {quote.page ? ` | ${quote.page}쪽` : ""} &gt;
      </footer>
    </Frame>
  );
};

// 취소 / 완료 버튼 줄
const Actions = ({ saving, canSubmit, onCancel }) => (
  <div className="quote-modal-actions">
    <button type="button" onClick={onCancel}>
      취소
    </button>
    <button type="submit" className="done" disabled={!canSubmit || saving}>
      완료
    </button>
  </div>
);

// 인용구 문장을 고친다. 서버가 받아줘야 바뀐다. (저장 처리는 부모가 한다)
export const QuoteEditModal = ({ scale, quote, saving, onSubmit, onClose }) => {
  const [text, setText] = useState(quote.text);
  const trimmed = text.trim();
  const dismiss = useDismiss(text !== quote.text, onClose);
  return (
    <Frame scale={scale} onClose={dismiss} label="인용구 수정">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed && !saving) onSubmit(trimmed);
        }}
      >
        <header>{formatFull(quote.date)}</header>
        <QuoteBody>
          <AutoTextarea
            autoFocus
            value={text}
            maxLength={MAX_QUOTE_LENGTH}
            aria-label="인용구"
            onChange={(e) => setText(e.target.value)}
          />
        </QuoteBody>
        <footer className="with-actions">
          <span>
            &lt; {quote.book}
            {quote.page ? ` | ${quote.page}쪽` : ""} &gt;
          </span>
          <Actions saving={saving} canSubmit={Boolean(trimmed) && trimmed !== quote.text} onCancel={onClose} />
        </footer>
      </form>
    </Frame>
  );
};

// 책 고르기. 기본 select 는 서재의 책을 한꺼번에 다 펼쳐서, 몇 권만 보이고 스크롤하는 목록을 직접 그린다.
// 목록은 팝업 밖으로 잘리지 않게 위로 연다. 바깥 누르기·Esc·Tab 으로 닫는다. 위/아래 화살표로 옮겨 다닌다.
const BookPicker = ({ books, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const selected = books.find((b) => b.id === value);

  useEffect(() => {
    if (!open) return undefined;
    listRef.current?.querySelector('[aria-selected="true"]')?.focus(); // 고른 책이 보이게 거기까지 스크롤된다
    const onDown = (e) => !rootRef.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current.focus();
  };

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.stopPropagation(); // 목록만 닫고 팝업은 그대로 둔다
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? "nextElementSibling" : "previousElementSibling";
      document.activeElement?.[next]?.focus();
    }
  };

  return (
    <span className="quote-book" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className="quote-book-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`책: ${selected?.title ?? ""}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{selected?.title}</span>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <span className="quote-book-list" role="listbox" aria-label="책" ref={listRef}>
          {books.map((b) => (
            <button
              key={b.id}
              type="button"
              role="option"
              aria-selected={b.id === value}
              title={b.title}
              onClick={() => {
                onChange(b.id);
                close();
              }}
            >
              {b.title}
            </button>
          ))}
        </span>
      )}
    </span>
  );
};

// 인용구를 새로 쓴다. 날짜는 오늘, 어느 책의 몇 쪽인지 고른다. 쪽수를 적어야 저장된다.
export const QuoteAddModal = ({ scale, books, saving, onSubmit, onClose }) => {
  const [text, setText] = useState("");
  const [bookId, setBookId] = useState(books[0]?.id ?? "");
  const [page, setPage] = useState("");
  const trimmed = text.trim();
  const book = books.find((b) => b.id === bookId);
  const pageNumber = Number(page);
  const canSubmit = Boolean(trimmed) && Boolean(book) && Number.isInteger(pageNumber) && pageNumber >= 1;
  const dismiss = useDismiss(Boolean(trimmed), onClose);

  return (
    <Frame scale={scale} onClose={dismiss} label="인용구 쓰기">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit && !saving) onSubmit({ book, page: pageNumber, text: trimmed });
        }}
      >
        <header>{formatFull(new Date().toISOString())}</header>
        <QuoteBody>
          <AutoTextarea
            autoFocus
            value={text}
            maxLength={MAX_QUOTE_LENGTH}
            placeholder="인상깊은 문구를 적어보세요"
            aria-label="인용구"
            onChange={(e) => setText(e.target.value)}
          />
        </QuoteBody>
        <footer className="with-actions">
          <span className="pick">
            &lt;
            {books.length ? (
              <BookPicker books={books} value={bookId} onChange={setBookId} />
            ) : (
              <em>서재에 책이 없어요</em>
            )}
            |
            <input
              type="number"
              min="1"
              max={book?.totalPage || undefined}
              value={page}
              placeholder="쪽"
              aria-label="쪽수"
              onChange={(e) => setPage(e.target.value)}
            />
            쪽 &gt;
          </span>
          <Actions saving={saving} canSubmit={canSubmit} onCancel={onClose} />
        </footer>
      </form>
    </Frame>
  );
};
