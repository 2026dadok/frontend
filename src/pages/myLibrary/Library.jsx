import { useEffect, useMemo, useRef, useState } from "react";
import { Skeleton } from "../../components/Skeleton";
import CompleteBadge from "../../components/CompleteBadge";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PATHS } from "../../routes";
import { getSidebarWidth } from "../../hooks/uiScale";
import useFitScale from "../../hooks/useFitScale";
import useToast from "../../hooks/useToast";
import { showLoadingToast } from "../../components/xpToast/xpToastBus";
import { SearchBar, Toast, XpTotal } from "../bookSearch/parts";
import { getMyLibrary, getSharedLibrary, onShelfFilled, removeFromMyLibrary, syncMyLibrary, syncSharedLibrary } from "../bookSearch/bookStore";
import ReadingCalendar from "./ReadingCalendar";
import calArrowImg from "../../images/cal-arrow.svg";
import { fetchReadingLog } from "./libraryApi";
import moleImg from "../../images/dokddage.webp";
import statusIcon from "../../images/icon-rank.webp";
import "../bookSearch/BookSearch.css"; // 화면 틀(.bs, .bs-stage, .bs-canvas, .bs-search, .bs-xp)을 책 검색과 같이 쓴다
import "./Library.css";

// 디자인 기준(가로 1419)에서는 한 화면에 책 4권 + 마지막의 + 칸 = 5칸. 창이 넓으면 카드가 늘어나서 더 많이 들어간다.
const DESIGN_CANVAS_W = 1419;
const SHELF_LEFT = 109;
const SHELF_RIGHT = 112;
const ARROW_SPACE = 19 + 41; // 화살표 하나와 카드 가장자리 사이 여백 (양쪽 같게)
const MIN_BOOK_PAD = 36; // 화살표와 첫 책 사이 최소 여백
const SHELF_SIDE_SPACE = ARROW_SPACE * 2 + MIN_BOOK_PAD; // 서재 카드 안 양쪽의 화살표·여백
const BOOK_W = 180;
const BOOK_GAP = 32;
const ALL = "전체";

const ICONS = {
  read: <path d="M4 5.5C6 4.5 9 4.5 12 6c3-1.5 6-1.5 8-.5V18c-2-1-5-1-8 .5-3-1.5-6-1.5-8-.5V5.5zM12 6v12.5" />,
  write: <path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1zM14 7l3 3" />,
  trash: <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5" />,
  info: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.01" />,
};
const MenuIcon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICONS[name]}
  </svg>
);

const Arrow = ({ direction, hidden, onClick }) => (
  <button
    type="button"
    className={`lib-arrow ${direction}`}
    style={{ visibility: hidden ? "hidden" : "visible" }}
    aria-label={direction === "prev" ? "이전 책" : "다음 책"}
    onClick={onClick}
  >
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === "prev" ? "M20 12H5M11 6l-6 6 6 6" : "M4 12h15M13 6l6 6-6 6"} />
    </svg>
  </button>
);

// 창 너비가 바뀔 때마다 다시 그리기 위한 값
const useWindowWidth = () => {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
};

// 서고: 나의 서재 / 공동 서재(토글) + 독서 달력
const Library = () => {
  const scale = useFitScale();
  // 화면 틀(디자인 px 기준 너비). 창이 넓으면 1419보다 커져서 카드·달력이 가로로 늘어난다.
  const canvasW = Math.max(DESIGN_CANVAS_W, (useWindowWidth() - getSidebarWidth()) / scale);
  const booksAreaW = canvasW - SHELF_LEFT - SHELF_RIGHT - SHELF_SIDE_SPACE;
  const slotsPerPage = Math.max(1, Math.floor((booksAreaW + BOOK_GAP) / (BOOK_W + BOOK_GAP)));
  // 책 줄의 왼쪽 여백: 책이 꽉 찼을 때 첫 책 왼쪽과 마지막 책 오른쪽 여백이 같아지게 남는 너비를 반씩 나눈다
  const fullRowW = slotsPerPage * BOOK_W + (slotsPerPage - 1) * BOOK_GAP;
  const shelfInnerW = canvasW - SHELF_LEFT - SHELF_RIGHT;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "shared" ? "shared" : "my";

  const [version, setVersion] = useState(0); // 삭제 후 목록을 다시 읽기 위한 값
  const [loading, setLoading] = useState(true); // 서버 목록을 받기 전인지
  const books = useMemo(
    () => (tab === "my" ? getMyLibrary() : getSharedLibrary()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, version]
  );
  const [category, setCategory] = useState(ALL);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [menuId, setMenuId] = useState(null); // 메뉴가 열린 책
  const [query, setQuery] = useState("");
  const [toast, showToast] = useToast();
  const rootRef = useRef(null);
  const [log, setLog] = useState({});
  const thisYear = new Date().getFullYear();
  const [calYear, setCalYear] = useState(thisYear); // 달력에 보여주는 해
  // 기록이 있는 가장 이른 해까지만 지난해로 넘어갈 수 있다 (기록이 없으면 올해만)
  const firstLogYear = Math.min(thisYear, ...Object.keys(log).map((d) => Number(d.slice(0, 4))).filter(Number.isFinite));

  // 장르·표지는 목록을 보여준 뒤에 채워진다 → 채워지면 다시 읽는다
  useEffect(() => onShelfFilled(() => setVersion((v) => v + 1)), []);

  // 서버의 서재·공동서재 목록과 달력 기록을 받아 온다 (받기 전에는 브라우저 사본으로 그린다)
  useEffect(() => {
    let alive = true;
    Promise.all([syncMyLibrary({ quick: true }), syncSharedLibrary({ quick: true })]).finally(() => {
      if (!alive) return;
      setLoading(false);
      setVersion((v) => v + 1);
    });
    fetchReadingLog().then((value) => alive && setLog(value));
    return () => {
      alive = false;
    };
  }, []);

  const categories = useMemo(
    () => [ALL, ...new Set(books.map((b) => b.category || "기타"))],
    [books]
  );
  const shown = category === ALL ? books : books.filter((b) => (b.category || "기타") === category);
  const items = [...shown, null]; // null = 맨 끝의 + 칸
  const lastPage = Math.max(0, Math.ceil(items.length / slotsPerPage) - 1);
  const currentPage = Math.min(page, lastPage); // 창이 넓어져 한 화면에 더 들어가면 마지막 쪽을 넘지 않게
  const pageItems = items.slice(currentPage * slotsPerPage, (currentPage + 1) * slotsPerPage);

  // 메뉴/드롭다운 밖을 누르거나 Esc 를 누르면 닫는다
  useEffect(() => {
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) return;
      if (!e.target.closest(".lib-book-wrap, .lib-category")) {
        setMenuId(null);
        setCategoryOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setMenuId(null);
        setCategoryOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const switchTab = (next) => {
    setParams({ tab: next }, { replace: true });
    setCategory(ALL);
    setCategoryOpen(false);
    setPage(0);
    setMenuId(null);
  };

  const pickCategory = (value) => {
    setCategory(value);
    setCategoryOpen(false);
    setPage(0);
    setMenuId(null);
  };

  const goSearch = () => {
    const word = query.trim();
    if (!word) {
      showToast("검색어를 입력해주세요.");
      return;
    }
    navigate(`${PATHS.search}?q=${encodeURIComponent(word)}`);
  };

  // 책을 누르면 옆에 메뉴가 열린다. 나의 서재: 바로 읽기 / 감상문 쓰기 / 삭제, 공동 서재: 바로 읽기 / 현황 보기 / 감상문 쓰기 (삭제 없음)
  // 공동 서재는 같은 책을 친구별로 따로 담을 수 있어서 책 id 와 친구 id 를 합쳐 메뉴를 구분한다.
  const menuKey = (book) => `${book.id}-${book.friendId ?? ""}`;
  const openBook = (book) => setMenuId(menuId === menuKey(book) ? null : menuKey(book));
  const readNow = (book) => navigate(PATHS.timer, { state: { book } });
  const writeReview = (book) => navigate(`${PATHS.review}?write=1`, { state: { book } });
  // 책 검색의 책 상세 화면으로. 서재 책에는 상세 화면이 쓰는 저자 줄(authorLine)·대표 저자(mainAuthor)가 없어서 저자로 채운다.
  // 공동서재 책도 책 자체의 정보만 보여주면 되므로 공동서재 번호(jointId)는 빼고 넘긴다 (바로 읽기가 나의 서재 책으로 동작하게)
  const openDetail = (book) => {
    const info = { ...book };
    delete info.jointId;
    const mainAuthor = book.mainAuthor ?? String(book.author ?? "").split(/[,，]/)[0].trim();
    navigate(`${PATHS.search}?view=detail`, {
      state: { book: { ...info, authorLine: book.authorLine ?? book.author ?? "", mainAuthor, authorNames: book.authorNames ?? (mainAuthor ? [mainAuthor] : []) } },
    });
  };
  // 공동서재 현황(두 사람의 진행률·승리) 페이지
  const openStatus = (book) => navigate(PATHS.sharedLibrary, { state: { record: book } });

  const deleteBook = async (book) => {
    setMenuId(null);
    if (!window.confirm(`'${book.title}'을(를) 나의 서재에서 삭제할까요?`)) return;
    const done = showLoadingToast("책을 서고에서 빼내는 중...");
    const result = await removeFromMyLibrary(book.id);
    await done();
    if (result === "removed") {
      setVersion((v) => v + 1);
      setPage(0);
      showToast("삭제했어요.");
    } else {
      showToast("삭제하지 못했어요.");
    }
  };

  const title = tab === "my" ? "나의 서재" : "공동 서재";

  return (
    <div className="bs lib-page" ref={rootRef}>
      <XpTotal />

      <div className="bs-stage" style={{ "--s": scale }}>
        <div className="bs-canvas" style={{ width: canvasW }}>
          <SearchBar value={query} onChange={setQuery} onSubmit={goSearch} />

          <section className="lib-card lib-shelf">
            <div className="lib-head">
              <button
                type="button"
                className={`lib-toggle ${tab}`}
                role="switch"
                aria-checked={tab === "shared"}
                aria-label="나의 서재와 공동 서재 전환"
                onClick={() => switchTab(tab === "my" ? "shared" : "my")}
              >
                <span />
              </button>
              <h2>{title}</h2>
              <div className="lib-category">
                <button type="button" className="lib-category-btn" aria-haspopup="listbox" aria-expanded={categoryOpen} onClick={() => setCategoryOpen((v) => !v)}>
                  {category}
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M8.5 11l3.5 3.5 3.5-3.5" />
                  </svg>
                </button>
                {categoryOpen && (
                  <ul className="lib-category-list" role="listbox">
                    {categories.map((c) => (
                      <li key={c}>
                        <button type="button" role="option" aria-selected={c === category} onClick={() => pickCategory(c)}>
                          {c}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* 책이 한 쪽에 다 들어가면 화살표가 필요 없어서 그 자리를 없앤다 (single: 왼쪽 여백을 책 사이 간격과 같게) */}
            <div className={`lib-row ${lastPage === 0 ? "single" : ""}`}>
              <Arrow direction="prev" hidden={currentPage === 0} onClick={() => { setPage(currentPage - 1); setMenuId(null); }} />
              <div
                className="lib-books"
                // 화살표가 있으면 화살표 사이에서, 한 쪽짜리(화살표 없음)면 카드 전체에서 양쪽 여백을 같게
                style={{ paddingLeft: (lastPage === 0 ? shelfInnerW - fullRowW : shelfInnerW - ARROW_SPACE * 2 - fullRowW) / 2 }}
                aria-busy={loading && books.length === 0}
              >
                {/* 받는 중이고 보여줄 사본도 없으면, 책이 없는 것처럼 보이지 않게 책 자리를 비워 둔다 */}
                {loading && books.length === 0
                  ? Array.from({ length: slotsPerPage }, (_, i) => <Skeleton key={i} className="lib-skel" />)
                  : pageItems.map((book, i) =>
                  book ? (
                    // 메뉴는 책 오른쪽에 연다. 맨 오른쪽 칸만 화면 밖으로 나가지 않게 왼쪽에 연다
                    <div key={menuKey(book)} className={`lib-book-wrap ${slotsPerPage > 1 && i === slotsPerPage - 1 ? "flip" : ""}`}>
                      <button
                        type="button"
                        className={`lib-book ${menuId === menuKey(book) ? "selected" : ""}`}
                        aria-haspopup="menu"
                        aria-expanded={menuId === menuKey(book)}
                        onClick={() => openBook(book)}
                      >
                        {/* 표지 주소를 못 구한 책(서버에 없고 YES24 검색도 실패)은 깨진 그림 대신 제목을 보여준다 */}
                        {book.cover ? <img src={book.cover} alt={book.title} /> : <span className="lib-nocover">{book.title}</span>}
                        {book.completed && <CompleteBadge className="lib-badge" />}
                      </button>
                      {menuId === menuKey(book) && (
                        <div className="lib-menu" role="menu">
                          <button type="button" role="menuitem" onClick={() => readNow(book)}>
                            <MenuIcon name="read" /> 바로 읽기
                          </button>
                          {tab === "shared" && (
                            <button type="button" role="menuitem" onClick={() => openStatus(book)}>
                              <img src={statusIcon} alt="" /> 현황 보기
                            </button>
                          )}
                          <button type="button" role="menuitem" onClick={() => writeReview(book)}>
                            <MenuIcon name="write" /> 감상문 쓰기
                          </button>
                          <button type="button" role="menuitem" onClick={() => openDetail(book)}>
                            <MenuIcon name="info" /> 책 정보 보기
                          </button>
                          {tab === "my" && (
                            <button type="button" role="menuitem" onClick={() => deleteBook(book)}>
                              <MenuIcon name="trash" /> 삭제
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <Link key="add" to={PATHS.search} className="lib-add" aria-label={`${title}에 책 추가 (책 검색으로 이동)`}>
                      <span>+</span>
                    </Link>
                  )
                    )}
              </div>
              <Arrow direction="next" hidden={currentPage >= lastPage} onClick={() => { setPage(currentPage + 1); setMenuId(null); }} />
            </div>
          </section>

          <section className="lib-card lib-cal-card" aria-label="독서 달력">
            {/* 몇 년 달력인지 (피그마: 달력 왼쪽 위 "‹ 2026"). ‹ 는 지난해, 지난해를 보고 있으면 › 로 올해 쪽으로 돌아온다 */}
            <div className="lib-cal-year">
              <button type="button" className="prev" aria-label="지난해 달력" disabled={calYear <= firstLogYear} onClick={() => setCalYear((y) => y - 1)}>
                <img src={calArrowImg} alt="" />
              </button>
              <strong>{calYear}</strong>
              {calYear < thisYear && (
                <button type="button" aria-label="다음 해 달력" onClick={() => setCalYear((y) => y + 1)}>
                  <img src={calArrowImg} alt="" />
                </button>
              )}
            </div>
            <ReadingCalendar year={calYear} log={log} />
          </section>

          <img className="lib-mole" src={moleImg} alt="" />
          <Toast message={toast} />
        </div>
      </div>
    </div>
  );
};

export default Library;
