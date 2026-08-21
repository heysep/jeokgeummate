import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // src/config.ts APP_NAME과 문자 단위 동일. 딥링크 intoss://jeokgeummate.
  appName: 'jeokgeummate',
  brand: {
    displayName: '적금 메이트',
    primaryColor: '#B8860B',
    /*
      ⚠️ 콘솔 앱정보의 iconUri 와 **문자 단위로 같아야 한다.**

      2026-08-21 실측: 여기 있던 `29b68c4b…` 는 콘솔에 등록된 `bb0a1277…` 와
      **다른 그림**이었다(둘 다 200 OK 라 링크 검사로는 안 잡힌다 — 살아있음 ≠ 올바름).
      심사는 이 불일치를 "앱 스킴 접속이 불가능해요" 로 알린다. 부팅 20초 초과와
      **같은 문구**라서 세 번 다 광고·부팅 문제로 오진했다.
      같은 날 59286 은 icon 이 빈 문자열이었고 반려 사유에 "granite.config.ts에 콘솔에
      등록한 아이콘과 동일한 아이콘을 등록해야 해요" 가 명시됐다.

      콘솔 값을 바꿀 때는 여기도 같이 바꾼다. 확인: miniapp_get(61245, 59295).iconUri
    */
    icon: 'https://static.toss.im/appsintoss/61245/bb0a1277-d8fa-4df3-a8c5-9a40576add2c.png',
  },
  web: { host: 'localhost', port: 5173, commands: { dev: 'vite', build: 'vite build' } },
  permissions: [],
  outdir: 'dist',
});
