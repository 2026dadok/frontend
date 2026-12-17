import { useEffect, useState } from "react";
import { subscribeAchievements } from "./achievementBus";
import trophyIcon from "../../images/icon-rank.webp";
import "./AchievementNotice.css";

// 업적을 달성하면 화면 가운데에 뜨는 창. [확인] 또는 Esc 로 닫는다.
// 닫기 전에 다른 업적이 오면 같은 창에 이어 적는다.
const AchievementNotice = () => {
  const [names, setNames] = useState([]);

  useEffect(() => subscribeAchievements((next) => setNames((before) => [...new Set([...before, ...next])])), []);

  const open = names.length > 0;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation(); // 뒤에 있는 팝업은 닫지 않는다
      setNames([]);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!open) return null;
  return (
    <div className="achievement-overlay">
      <div className="achievement-card" role="alertdialog" aria-modal="true" aria-labelledby="achievement-title">
        <img src={trophyIcon} alt="" />
        <h2 id="achievement-title">업적을 달성했어요!</h2>
        <ul>
          {names.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
        <button type="button" autoFocus onClick={() => setNames([])}>
          확인
        </button>
      </div>
    </div>
  );
};

export default AchievementNotice;
