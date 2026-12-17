import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { subscribeServerDown } from "./serverNoticeBus";
import "./ServerNotice.css";

// 서버가 꺼져 있으면 서재가 빈 것처럼 보이므로, 못 불러왔다고 알리고 다시 시도할 수 있게 한다.
// 다른 화면으로 가면 지우고, 거기서도 실패하면 다시 뜬다.
const ServerNotice = () => {
  const { pathname } = useLocation();
  const [downAt, setDownAt] = useState(null); // 실패한 화면 주소
  useEffect(() => subscribeServerDown(() => setDownAt(window.location.pathname)), []);

  if (downAt !== pathname) return null;
  return (
    <div className="server-notice" role="alert">
      <p>서버에서 정보를 불러오지 못했어요. 목록이 비어 보일 수 있어요.</p>
      <button type="button" onClick={() => window.location.reload()}>
        다시 시도
      </button>
    </div>
  );
};

export default ServerNotice;
