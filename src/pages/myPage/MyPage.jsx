import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PATHS } from "../../routes";
import useFitScale from "../../hooks/useFitScale";
import { Skeleton } from "../../components/Skeleton";
import { Toast } from "../bookSearch/parts";
import { applyTitle, fetchMyPage, formatHours } from "./myPageApi";
import { logout, withdraw } from "../../api/auth";
import { Banner, Icon, ProfileImage } from "./parts";
import useProfileImages from "./useProfileImages";
import "../bookSearch/BookSearch.css"; // .bs 버튼·알림 스타일을 같이 쓴다
import "./MyPage.css";

const StatCard = ({ icon, label, value }) => (
  <div className="mp-stat">
    <Icon name={icon} size={50} strokeWidth={1.4} className="mp-stat-icon" />
    <div>
      <p>{label}</p>
      <strong>{value}</strong>
    </div>
  </div>
);

const Achievement = ({ item, onUse }) => {
  const body = (
    <>
      <span className="mp-ach-icon">
        <Icon name="book" size={30} />
      </span>
      <span className="mp-ach-text">
        <strong>
          {item.title}
          {item.achieved && <span className={`mp-badge ${item.used ? "used" : ""}`}>{item.used ? "사용" : "달성"}</span>}
        </strong>
        <span>{item.description}</span>
      </span>
    </>
  );
  // 달성한 업적은 눌러서 사용할 수 있다. 사용 중인 업적은 주간 경쟁 등에서 이름 앞에 붙는다
  return item.achieved && !item.used ? (
    <button type="button" className="mp-ach" title="이 업적 사용하기 (이름 앞에 표시)" onClick={() => onUse(item)}>
      {body}
    </button>
  ) : (
    <div className={`mp-ach ${item.used ? "used" : ""} ${item.achieved ? "" : "locked"}`}>{body}</div>
  );
};

// 불러오는 동안 보여주는 자리: 프로필 사진, 아이디·이름, 통계 4칸, 업적 4줄 (진짜 화면과 같은 크기)
const MyPageSkeleton = ({ profile }) => (
  <div className="mp-column" aria-busy="true">
    <div className="mp-profile">
      {profile ? <ProfileImage image={profile} size={139} /> : <Skeleton className="mp-skel-avatar" />}
    </div>
    <Skeleton className="mp-skel-line mp-skel-id" />
    <Skeleton className="mp-skel-line mp-skel-name" />
    <Link to={PATHS.mypageEdit} className="mp-edit-link">
      회원정보 수정 <Icon name="chevron" size={16} strokeWidth={2} />
    </Link>
    <section className="mp-section">
      <h2>통계</h2>
      <div className="mp-stats">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="mp-stat">
            <Skeleton className="mp-skel-icon" />
            <div>
              <Skeleton className="mp-skel-line mp-skel-label" />
              <Skeleton className="mp-skel-line mp-skel-value" />
            </div>
          </div>
        ))}
      </div>
    </section>
    <section className="mp-section">
      <h2>업적</h2>
      <div className="mp-achs">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="mp-ach">
            <Skeleton className="mp-skel-ach-icon" />
            <span className="mp-ach-text">
              <Skeleton className="mp-skel-line mp-skel-ach-title" />
              <Skeleton className="mp-skel-line mp-skel-ach-desc" />
            </span>
          </div>
        ))}
      </div>
    </section>
  </div>
);

// 마이페이지: 배경·프로필, 통계, 업적
// 배경·프로필 사진은 여기서 바꾸지 않는다. [회원정보 수정] 화면(EditInfo)의 연필로 바꾼다
const ACH_PREVIEW = 4; // 접혀 있을 때 보여주는 업적 수 (피그마: 4개 + [더보기+])

const MyPage = () => {
  const scale = useFitScale({ fitHeight: false });
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [achOpen, setAchOpen] = useState(false); // 업적 [더보기+] 를 눌러 모두 펼쳤는지
  const { images, setImages, toast, showToast } = useProfileImages();

  // 로그아웃 · 회원탈퇴 (피그마: 마이페이지 맨 아래 오른쪽 버튼 두 개)
  const signOut = async () => {
    await logout();
    navigate(PATHS.guest, { replace: true });
  };
  const leave = async () => {
    if (!window.confirm("정말 탈퇴할까요?\n탈퇴하면 이 계정으로 다시 로그인할 수 없어요.")) return;
    if (!(await withdraw())) {
      showToast("탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    navigate(PATHS.guest, { replace: true });
  };

  useEffect(() => {
    let alive = true;
    fetchMyPage().then((result) => {
      if (!alive) return;
      setData(result);
      setImages({ profile: result.profileImage, background: result.backgroundImage });
    });
    return () => {
      alive = false;
    };
  }, [setImages]);

  const chooseTitle = async (item) => {
    if (!(await applyTitle(item.id))) {
      showToast("업적을 바꾸지 못했어요.");
      return;
    }
    setData((prev) => {
      const achieved = prev.achieved
        .map((a) => ({ ...a, used: a.id === item.id }))
        .sort((a, b) => Number(b.used) - Number(a.used));
      return { ...prev, title: item.title, achieved };
    });
    showToast(`'${item.title}' 업적을 사용해요.`);
  };

  // 업적: 접혀 있으면 앞의 4개만 (달성한 것 먼저, 그다음 아직 못 한 것)
  const achTotal = (data?.achieved.length ?? 0) + (data?.locked.length ?? 0);
  const shownAchieved = data ? (achOpen ? data.achieved : data.achieved.slice(0, ACH_PREVIEW)) : [];
  const shownLocked = data ? (achOpen ? data.locked : data.locked.slice(0, Math.max(0, ACH_PREVIEW - shownAchieved.length))) : [];

  return (
    <div className="bs mp">
      <Toast message={toast} />
      <div className="mp-stage" style={{ "--s": scale }}>
        <div className="mp-top">
          {/* 불러오는 동안 받아 둔 배경이 없으면 기본 밤하늘 대신 스켈레톤 (밤하늘 → 내 사진으로 바뀌는 깜빡임 방지) */}
          {!data && !images.background ? <Skeleton className="mp-skel-banner" as="div" /> : <Banner image={images.background} />}
        </div>

        {!data && <MyPageSkeleton profile={images.profile} />}

        {data && (
          <div className="mp-column">
            <div className="mp-profile">
              <ProfileImage image={images.profile} size={139} />
            </div>
            <h1 className="mp-id">{data.needLogin ? "로그인이 필요해요." : data.failed ? "정보를 불러오지 못했어요." : data.id}</h1>
            <p className="mp-title">
              {data.title && <strong>{data.title} </strong>}
              {data.name}
            </p>

            <Link to={PATHS.mypageEdit} className="mp-edit-link">
              회원정보 수정 <Icon name="chevron" size={16} strokeWidth={2} />
            </Link>

            <section className="mp-section">
              <h2>통계</h2>
              <div className="mp-stats">
                {/* 통계를 불러오지 못했으면(stats 가 null) 0 대신 "-" */}
                <StatCard icon="clock" label="총 독서 시간" value={data.stats ? formatHours(data.stats.minutes) : "-"} />
                <StatCard icon="calendar" label="최대 연속 독서일" value={data.stats ? `${data.stats.streakDays}일` : "-"} />
                <StatCard icon="book" label="총 독서 페이지" value={data.stats ? `${data.stats.pages}쪽` : "-"} />
                <StatCard icon="podium" label="경쟁 5위권 진입 횟수" value={data.stats ? `${data.stats.top5Count}회` : "-"} />
              </div>
            </section>

            <section className="mp-section">
              <div className="mp-ach-head">
                <h2>업적</h2>
                {achTotal > ACH_PREVIEW && (
                  <button type="button" className="mp-ach-more" aria-expanded={achOpen} onClick={() => setAchOpen((v) => !v)}>
                    {achOpen ? "접기 −" : "더보기+"}
                  </button>
                )}
              </div>
              <div className="mp-achs">
                {shownAchieved.map((item) => (
                  <Achievement key={item.id} item={item} onUse={chooseTitle} />
                ))}
              </div>
              {shownAchieved.length > 0 && shownLocked.length > 0 && <hr className="mp-ach-divider" />}
              {data.achieved.length === 0 && data.locked.length === 0 && (
                <p className="mp-ach-empty">{data.needLogin ? "로그인하면 업적을 볼 수 있어요." : data.failed ? "업적을 불러오지 못했어요." : "아직 업적이 없어요."}</p>
              )}
              <div className="mp-achs">
                {shownLocked.map((item) => (
                  <Achievement key={item.id} item={item} />
                ))}
              </div>
            </section>

            {!data.needLogin && (
              <div className="mp-account">
                <button type="button" onClick={leave}>회원탈퇴</button>
                <button type="button" onClick={signOut}>로그아웃</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MyPage;
