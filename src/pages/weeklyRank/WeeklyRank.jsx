import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PATHS } from "../../routes";
import useFitScale from "../../hooks/useFitScale";
import useMyImage from "../../hooks/useMyImage";
import { Avatar, XpTotal } from "../bookSearch/parts";
import { SkelImg, Skeleton } from "../../components/Skeleton";
import { getMe } from "../bookSearch/bookStore";
import { showXpToast } from "../../components/xpToast/xpToastBus";
import { currentWeekKey, fetchWeekCompetition, formatMinutes } from "./weeklyRankApi";
import tierBronze from "../../images/tier-bronze.webp";
import tierSilver from "../../images/tier-silver.webp";
import tierGold from "../../images/tier-gold.webp";
import tierDiamond from "../../images/tier-diamond.webp";
import tierPlatinum from "../../images/tier-platinum.webp";
import tierByeongyeon from "../../images/tier-byeongyeon.webp";
import "../bookSearch/BookSearch.css"; // 화면 틀(.bs, .bs-stage, .bs-canvas, .bs-xp)을 책 검색과 같이 쓴다
import "./WeeklyRank.css";

// 백엔드가 주는 티어 이름(Tier.displayName) → 이미지
const TIER_IMAGES = {
  동: tierBronze,
  실버: tierSilver,
  금: tierGold,
  백금: tierPlatinum,
  금강: tierDiamond,
  파이데이아: tierByeongyeon, // 가장 높은 티어 (이미지 파일 이름은 병연)
};

// 지난주 결과 알림을 띄운 주. 새 주(월요일 0시)에 처음 들어올 때 한 번만 띄운다.
const shownWeekKey = () => `weekResultShown:${getMe().key}`;

const showLastWeekResult = (lastWeek) => {
  if (!lastWeek) return;
  const week = currentWeekKey();
  try {
    // 화면 상태만 기억한다 (탭을 닫으면 지워진다). 데이터가 아니라 "알림을 이미 띄웠는지" 표시라서 sessionStorage 에 둔다
    if (sessionStorage.getItem(shownWeekKey()) === week) return;
    sessionStorage.setItem(shownWeekKey(), week);
  } catch {
    // 저장이 안 되는 브라우저에서는 들어올 때마다 보여준다
  }
  showXpToast({ title: `주간 경쟁을 ${lastWeek.rank}등으로 끝났습니다`, xp: lastWeek.xp });
};

// 불러오는 동안 보여줄 자리 수
const COMPETITOR_SKELETONS = 5;
const RANK_SKELETONS = 5;

// 순위 한 줄 자리 (불러오는 중)
const RankRowSkeleton = () => (
  <li className="rk-row" aria-hidden="true">
    <Skeleton className="skel-line rk-skel-rank" />
    <Skeleton className="rk-avatar" />
    <Skeleton className="skel-line rk-skel-name" />
    <Skeleton className="skel-line rk-skel-time" />
  </li>
);

const RankRow = ({ ranker }) => (
  <li className={`rk-row ${ranker.me ? "me" : ""}`}>
    <span className="rk-rank">{ranker.rank ? `${ranker.rank}위` : "-위"}</span>
    {ranker.image ? <SkelImg className="rk-avatar" src={ranker.image} alt="" /> : <Avatar size={40} />}
    <span className="rk-name">
      {ranker.title && <span className="rk-title">{ranker.title} </span>}
      {ranker.name}
      {ranker.me && ranker.name !== "나" && " (나)"}
    </span>
    <span className="rk-time">{formatMinutes(ranker.minutes)}</span>
  </li>
);

const ReadingBook = ({ book, failed, onRead, onLibrary }) => (
  <section className="rk-card rk-reading">
    {book ? (
      <>
        <p className="rk-pages">{book.readPage} / {book.totalPage}쪽</p>
        <SkelImg className="rk-reading-cover" src={book.cover} alt={book.title} />
        <div className="rk-progress">
          <div className="track">
            <div style={{ width: `${book.percent}%` }} />
          </div>
          <span>{book.percent}%</span>
        </div>
      </>
    ) : (
      <p className="rk-reading-empty">{failed ? "불러오지 못했어요." : "읽고 있는 책이 없어요."}</p>
    )}
    <div className="rk-reading-actions">
      <button type="button" disabled={!book} onClick={onRead}>바로 읽기</button>
      <button type="button" onClick={onLibrary}>내 서재로 가기</button>
    </div>
  </section>
);

// 읽고 있는 책 카드 자리 (불러오는 중)
const ReadingBookSkeleton = () => (
  <section className="rk-card rk-reading" aria-hidden="true">
    <Skeleton className="skel-line rk-pages rk-skel-pages" />
    <Skeleton className="rk-reading-cover" />
    <div className="rk-progress">
      <Skeleton className="rk-skel-track" />
    </div>
    <div className="rk-reading-actions">
      <Skeleton className="rk-skel-button" />
      <Skeleton className="rk-skel-button" />
    </div>
  </section>
);

// 주간 경쟁: 티어, 경쟁자들이 읽는 책, 이번 주 읽은 시간 순위, 내가 읽고 있는 책
const WeeklyRank = () => {
  const scale = useFitScale();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const myImage = useMyImage("profile"); // 마이페이지에서 바꾼 내 프로필 사진

  useEffect(() => {
    let alive = true;
    fetchWeekCompetition().then((result) => {
      if (!alive) return;
      setData(result);
      showLastWeekResult(result.lastWeek);
    });
    return () => {
      alive = false;
    };
  }, []);

  const openBook = (book) => navigate(`${PATHS.search}?view=detail`, { state: { book } });
  const readNow = () => navigate(PATHS.timer, { state: { book: data.readingBook } });
  const goLibrary = () => navigate(`${PATHS.library}?tab=my`);

  return (
    <div className="bs rk-page">
      <XpTotal />

      <div className="bs-stage" style={{ "--s": scale }}>
        <div className="bs-canvas">
          <section className="rk-card rk-tier" aria-label={`내 티어 ${data?.tier ?? ""}`} aria-busy={!data}>
            {!data && <Skeleton className="rk-tier-art rk-skel-tier" />}
            {TIER_IMAGES[data?.tier] ? (
              <SkelImg className="rk-tier-art" src={TIER_IMAGES[data.tier]} alt={`${data.tier} 티어`} />
            ) : (
              data?.tier && <div className="rk-tier-art empty">{data.tier}</div> // 모르는 티어 값이면 이름만 보여준다. 값이 없으면 빈 카드
            )}
          </section>

          <section className="rk-competitors">
            <h2>경쟁자들이 이런 책을 읽고 있어요!</h2>
            <div className="rk-competitor-books" aria-busy={!data}>
              {!data && Array.from({ length: COMPETITOR_SKELETONS }, (_, i) => <Skeleton key={i} className="rk-skel-book" />)}
              {data?.competitorBooks.map((book, i) => (
                <button key={`${book.id ?? book.isbn}-${i}`} type="button" onClick={() => openBook(book)} aria-label={`${book.title} 상세 보기`}>
                  <SkelImg src={book.cover} alt={book.title} />
                </button>
              ))}
              {data && data.competitorBooks.length === 0 && (
                <p className="rk-empty">
                  {data.needLogin ? "로그인하면 경쟁자들이 읽는 책을 볼 수 있어요." : data.failed ? "책 목록을 불러오지 못했어요." : "아직 경쟁자들이 읽는 책이 없어요."}
                </p>
              )}
            </div>
          </section>

          <section className="rk-card rk-ranking">
            <h2>순위</h2>
            {!data && (
              <>
                <ul className="rk-mine">
                  <RankRowSkeleton />
                </ul>
                <ul className="rk-list">
                  {Array.from({ length: RANK_SKELETONS }, (_, i) => <RankRowSkeleton key={i} />)}
                </ul>
              </>
            )}
            {data?.needLogin && <p className="rk-ranking-empty">로그인이 필요해요.</p>}
            {data?.failed && <p className="rk-ranking-empty">순위를 불러오지 못했어요.</p>}
            {data && !data.needLogin && !data.failed && (
              <>
                <ul className="rk-mine">
                  <RankRow ranker={{ ...data.me, image: myImage || data.me.image }} />
                </ul>
                <ul className="rk-list">
                  {data.ranking.map((ranker, i) => (
                    <RankRow key={`${ranker.name}-${i}`} ranker={ranker} />
                  ))}
                </ul>
                {data.ranking.length === 0 && <p className="rk-ranking-empty">아직 이번 주 순위가 없어요.</p>}
              </>
            )}
          </section>

          {data ? <ReadingBook book={data.readingBook} failed={data.failed} onRead={readNow} onLibrary={goLibrary} /> : <ReadingBookSkeleton />}
        </div>
      </div>
    </div>
  );
};

export default WeeklyRank;
