# Newavely 홈 화면 설치 (PWA)

기존 Next.js App Router의 정적 `src/app/manifest.webmanifest`와 루트 Apple 메타데이터를 사용한다. Android/Chromium의 앱 설치·iOS Safari의 홈 화면 추가를 지원하는 설치 기반이며, 앱 이름과 주소창 없는 standalone 표시를 지정한다. Preview와 Production은 각 origin에 독립적으로 설치된다. 시작 주소는 항상 설치한 origin의 `/`이며 기존 로그인·권한 동작을 그대로 사용한다.

## 설치 방법 / Install

- Android Chrome: 브라우저 메뉴 → 앱 설치 또는 홈 화면에 추가 (Install app / Add to Home screen).
- iPhone Safari: 공유 메뉴 → 홈 화면에 추가 (Share → Add to Home Screen). 표시되는 경우 웹 앱으로 열기(Open as Web App)를 켠다.
- Desktop Chrome/Edge: 브라우저의 앱 설치 메뉴를 사용한다. 설치 지원과 메뉴 표시는 브라우저/OS 정책에 따라 다르다.

설치 후 아이콘을 눌러 같은 origin의 홈 화면이 열리는지 확인한다. 브라우저·OS에 따라 로그인 세션을 다시 요구할 수 있다. Preview의 Vercel 접근 보호는 그대로 유지한다.

## 아이콘과 보안

`public/pwa/newavely-v2-*.png`는 기존 `public/newave-icon.png`의 평면 파란 로고를 Quiet Wave 라이트 배경에 배치한 홈 화면 아이콘이다. 일반 192/512, Android maskable 512, Apple 180 규격을 사용한다. 새 아이콘은 고유한 파일명으로 배포하고, 이미 설치된 앱이 같은 앱으로 인식되도록 manifest 주소와 `id: "/"`를 유지한다.

**온라인 설치 기반만 구현한다.** 서비스 워커, Cache Storage, 오프라인 데이터, 푸시/백그라운드 동기화, 자동 권한 요청은 추가하지 않는다. 최신 설치 기준은 manifest와 HTTPS로 충족할 수 있으며, 비공개 출석·기도제목·노트·인증 응답을 오프라인 캐시에 보관하지 않는 것이 우선이다. 설치로 기존 HTTP 캐시 정책 또는 인증 경계가 바뀌지 않는다.

## 검증과 비용

`node --test test/pwa-installation.test.mjs`로 manifest 형태·PNG 시그니처/크기, Apple metadata, 기존 인증 matcher의 정적 manifest 제외와 private 경로 유지를 검증한다. 전체 typecheck/test/build는 기존 Validate workflow에서 수행한다. 실제 Android Chrome/iOS Safari 설치, 재실행/로그인, 로그인 후 권한 페이지, 삭제 후 재설치를 별도로 확인한다. 자동 테스트만으로 실제 기기 설치가 완료됐다고 간주하지 않는다.

Hobby 영향: 정적 manifest와 이미지 요청만 추가(설치 과정에서 브라우저가 필요한 경우). manifest는 세션 미들웨어에서 정확히 제외되며 PNG는 기존 제외 규칙을 사용한다. 추가 DB 쿼리, 동적 API, 폴링, cron, 의존성 없음. 실제 CPU/전송량은 미측정. 문제가 있으면 이 커밋만 되돌린다. 이미 설치한 아이콘은 기기에서 삭제할 수 있다.
