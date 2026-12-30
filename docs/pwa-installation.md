# Newavely 홈 화면 설치 (PWA)

기존 Next.js App Router의 정적 `src/app/manifest.webmanifest`와 루트 Apple 메타데이터를 사용한다. Android/Chromium의 앱 설치·iOS Safari의 홈 화면 추가를 지원하는 설치 기반이며, 앱 이름과 주소창 없는 standalone 표시를 지정한다. Preview와 Production은 각 origin에 독립적으로 설치된다. 시작 주소는 항상 설치한 origin의 `/`이며 기존 로그인·권한 동작을 그대로 사용한다.

## 설치 방법 / Install

- Android Chrome: 브라우저 메뉴 → 앱 설치 또는 홈 화면에 추가 (Install app / Add to Home screen).
- iPhone Safari: 공유 메뉴 → 홈 화면에 추가 (Share → Add to Home Screen). 표시되는 경우 웹 앱으로 열기(Open as Web App)를 켠다.
- Desktop Chrome/Edge: 브라우저의 앱 설치 메뉴를 사용한다. 설치 지원과 메뉴 표시는 브라우저/OS 정책에 따라 다르다.

설치 후 아이콘을 눌러 같은 origin의 홈 화면이 열리는지 확인한다. 브라우저·OS에 따라 로그인 세션을 다시 요구할 수 있다. Preview의 Vercel 접근 보호는 그대로 유지한다.

## 아이콘과 보안

`public/pwa/newavely-v2-*.png`는 기존 `public/newave-icon.png`의 평면 파란 로고를 Quiet Wave 라이트 배경에 배치한 홈 화면 아이콘이다. 일반 192/512, Android maskable 512, Apple 180 규격을 사용한다. 새 아이콘은 고유한 파일명으로 배포하고, 이미 설치된 앱이 같은 앱으로 인식되도록 manifest 주소와 `id: "/"`를 유지한다.

## 웹 푸시

로그인한 회원이 알림 → 알림 설정 → 이 기기에서 푸시 알림 받기를 켜고 OS 권한을 허용해야 한다. iPhone은 iOS 16.4 이상에서 홈 화면 앱으로 실행한다. 로그아웃으로 세션이 종료되면 다시 켜야 한다. 설치나 업데이트만으로 권한을 요청하지 않는다.

- 운영 전용 민감 변수 `WEB_PUSH_VAPID`에 web-push의 generateVAPIDKeys() 결과 JSON을 한 번만 저장한다. 키를 바꾸면 기기 재구독이 필요하다. 기존 `CRON_SECRET`과 `SUPABASE_SERVICE_ROLE_KEY`도 필요하다. 역할 체험 및 Preview는 발송하지 않는다.
- 5분 간격으로 구독 이후 최근 두 시간의 주보·기도회·개인 담당·승인 요청과 순모임 출석 시작·찬양팀 콘티 확정을 확인한다. 현재 권한과 수신 설정을 적용하고, 발송 대기 중 읽은 항목은 제외한다. 회당 100건, 임시 실패는 최대 3회 시도한다. 만료·로그아웃 구독은 정리하고 발송 기록은 하루 뒤 삭제한다.
- 워커는 알림 표시와 고정된 앱 경로 열기만 처리한다. 본문, 이름, 기도제목을 보내지 않는다. fetch 처리, Cache Storage, 오프라인 저장은 하지 않는다. 수신 해제는 설정에서 기기 알림을 끈다.
- 배포 후 권한 요청 전후, 발송 프로세스 종료 상태, 알림 탭과 로그인, 구독 해제를 동의한 테스트 기기에서 확인한다. 발송 중단은 운영 키 환경 변수를 제거하고 재배포한다. 기존 키는 안전하게 보관한다.

## 검증과 비용

`node --test test/pwa-installation.test.mjs`로 manifest 형태·PNG 시그니처/크기, Apple metadata, 기존 인증 matcher의 정적 manifest 제외와 private 경로 유지를 검증한다. 전체 typecheck/test/build는 기존 Validate workflow에서 수행한다. 실제 Android Chrome/iOS Safari 설치, 재실행/로그인, 로그인 후 권한 페이지, 삭제 후 재설치를 별도로 확인한다. 자동 테스트만으로 실제 기기 설치가 완료됐다고 간주하지 않는다.

비용 영향은 Pro 운영 기준 30일에 예약 호출 8,640회와 같은 수의 DB 확인이다. 구독이 없으면 바로 종료한다. 구독 관리와 실제 전송·결과 기록은 이용량에 비례한다. 실제 CPU와 전송량은 미측정이다.
