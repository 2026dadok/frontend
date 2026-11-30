import { ListStatus, PageArea, Pagination } from "./parts";
import { SkelImg, Skeleton } from "../../components/Skeleton";

const RESULT_SKELETONS = 3; // 검색하는 동안 보여줄 결과 카드 수

// 2번 화면: 검색 결과. 한 쪽에 20권씩, 아래 쪽 번호로 넘긴다
// inMine / inShared: 이미 나의 서재·공동서재에 있는 책이면 그 추가 버튼을 숨긴다
const SearchResults = ({ results, onOpen, onAddMine, onAddShared, inMine, inShared }) => {
  const { books, total, page, totalPages, loading, error, goTo, retry } = results;
  const stop = (handler) => (e) => {
    e.stopPropagation(); // 카드 전체 클릭(상세 이동)과 겹치지 않게
    handler();
  };

  return (
    <PageArea className="bs-results-scroll" page={page}>
      <h2 className="bs-results-title">
        {loading && !total ? "검색 중…" : `검색 결과 ( ${total} )`}
      </h2>

      {loading &&
        Array.from({ length: RESULT_SKELETONS }, (_, i) => (
          <div key={i} className="bs-result" aria-hidden="true">
            <Skeleton className="bs-result-cover" />
            <div className="bs-result-body">
              <Skeleton className="skel-line bs-skel-heading" />
              <Skeleton className="skel-line bs-skel-text" />
              <Skeleton className="skel-line bs-skel-text" />
              <Skeleton className="skel-line bs-skel-text short" />
            </div>
            <div className="bs-result-actions">
              <Skeleton className="bs-skel-pill" />
              <Skeleton className="bs-skel-pill" />
              <Skeleton className="bs-skel-pill" />
            </div>
          </div>
        ))}
      {!loading && books.map((b) => (
        <article
          key={b.id}
          className="bs-result"
          tabIndex={0}
          onClick={() => onOpen(b)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && e.key === "Enter") onOpen(b);
          }}
        >
          <SkelImg className="bs-result-cover" src={b.cover} alt={b.title} />
          <div className="bs-result-body">
            <h3>
              {b.title}
              {b.authorLine && <> | 저자 {b.authorLine}</>}
            </h3>
            <p className="bs-result-intro">{b.intro || "등록된 책 소개가 없습니다."}</p>
            <span className="bs-result-more">(더보기)</span>
          </div>
          <div className="bs-result-actions">
            <button type="button" className="bs-pill-btn" onClick={stop(() => onOpen(b))}>
              소개 보기
            </button>
            {!inMine(b) && (
              <button type="button" className="bs-pill-btn" onClick={stop(() => onAddMine(b))}>
                나의 서재 추가
              </button>
            )}
            {!inShared(b) && (
              <button type="button" className="bs-pill-btn" onClick={stop(() => onAddShared(b))}>
                공동 서재 추가
              </button>
            )}
          </div>
        </article>
      ))}

      <ListStatus
        loading={false /* 불러오는 중에는 위의 스켈레톤을 보여준다 */}
        error={error}
        empty={!loading && !books.length}
        emptyText="검색 결과가 없어요."
        onRetry={retry}
      />
      {!loading && <Pagination page={page} totalPages={totalPages} onChange={goTo} />}
    </PageArea>
  );
};

export default SearchResults;
