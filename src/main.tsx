import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { initAds } from './ads/BannerAd';

/*
  화면을 먼저 그리고, 광고 SDK는 그 뒤에 붙인다.

  전에는 initAds()를 createRoot보다 앞에서 동기로 불렀다. 배너를 빨리 붙이려던 것인데,
  **이 앱이 바로 그 한 줄 때문에 반려됐다** — "미니앱 최초 접속 시간이 20초를 초과"
  (20260815-19). 그때 워크스페이스의 다른 앱들(연봉 실수령액·근로장려금)은 같은 구조를
  찾아 고쳤는데 정작 원인이 된 이 앱이 안 고쳐진 채로 남아 있었다.

  광고는 화면이 뜬 뒤에 붙어도 되지만 화면이 광고를 기다리면 안 된다.
*/
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

setTimeout(initAds, 0);
