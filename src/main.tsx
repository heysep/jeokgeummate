import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { initAds } from './ads/BannerAd';
import { recordVisit } from './review';

// 배너가 붙기 전에 이탈하는 걸 줄이려고 렌더보다 먼저 시작한다.
initAds();
// 리뷰 요청은 다시 찾아온 사람에게만 — 방문을 센다.
recordVisit();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
