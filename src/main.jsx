import { createRoot } from 'react-dom/client'
import "./global.css";
import App from './App.jsx'
import { installUiScale } from './hooks/uiScale'
import { restoreSession } from './api/client'

installUiScale(); // 큰 모니터에서 화면 전체를 키우는 배율(--ui)

// 탭을 새로 열었으면 refresh 쿠키로 로그인을 먼저 이어 간 뒤 화면을 그린다
// (그래야 로그인한 사람이 로그인 화면으로 잘못 보내지지 않는다). 실패해도 화면은 그린다
restoreSession()
  .catch(() => false)
  .finally(() => {
    createRoot(document.getElementById('root')).render(<App />)
  })
