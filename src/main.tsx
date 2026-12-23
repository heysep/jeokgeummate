import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { initAds } from './ads/BannerAd';
import { recordVisit } from './review';

// 리뷰 요청은 다시 찾아온 사람에게만 — 방문을 센다.
recordVisit();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// 첫 화면을 그린 뒤에 시작한다. 렌더 전에 부르다가 "최초 접속 20초 초과"로 반려됐다(20260815-19).
setTimeout(initAds, 0);
