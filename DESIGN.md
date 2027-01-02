# Newavely — Quiet Wave Design System

> **고요하지만 살아 있는 공동체.**
>
> Independent, editorial, human, distinctive, and functional.

이 문서는 Newavely 프론트엔드 리디자인의 실행 지침이자 향후 UI 개발에 지속적으로 적용할 디자인 원칙이다. 기존 Quiet Wave 제안과 계절별 픽셀 아트 보존 요구사항을 하나로 통합한다.

## 1. Mission & Design North Star

Newavely를 일반적인 AI 생성형 웹사이트나 획일적인 SaaS 대시보드에서 벗어나, 실제 교회 공동체 구성원들이 말씀을 읽고, 예배를 준비하고, 서로의 소식을 접하는 독립적인 디지털 공간으로 발전시킨다.

세 가지 디자인 철학을 Newavely에 맞게 재해석한다.

- **Editorial Minimalism — Kinfolk:** 콘텐츠 중심, 타이포그래피, 따뜻한 여백과 편집 디자인.
- **Soft Brutalism — Are.na:** 얇은 구분선, 담백한 구조, 의도적인 비대칭과 독창성.
- **Precision Minimalism — Linear:** 정교한 정렬, 빠르고 명확한 인터랙션, 일관성과 사용성.

레퍼런스의 외관을 복제하지 않는다. 인터페이스는 세련되게, 콘텐츠는 정갈하게, 공동체의 감성은 따뜻하게 유지한다.

공식 레퍼런스: https://kinfolk.com/ · https://www.are.na/ · https://linear.app/

### Non-negotiable requirements

- 기존 서비스 기능, 사용자 권한, 데이터와 비즈니스 로직을 보존한다.
- 기존 화면 하단의 계절별 픽셀 아트와 시즌 전환 시스템을 유지한다. 화면을 차지하는 높이는 현재보다 줄인다.
- Wave Line, Weekly Edition, Seasonal Pixel Landscape를 세 가지 공식 시그니처로 정의한다.
- 실제 콘텐츠와 기존 정보 구조를 우선한다. 존재하지 않는 기능, 일정, 사용자 정보나 버튼을 임의로 만들지 않는다.
- 공개 안내와 요청 화면에는 제목, 핵심 안내, 주요 행동이 서로 구분되는 시각적 위계를 둔다. 화면마다 역할이 같은 카드와 테두리 버튼을 반복하지 않는다.
- 접근성, 성능, 반응형 사용성을 미적 장식보다 우선한다.
- 기존 로고, 공식 슬로건, 사용자 설정을 별도 승인 없이 변경하지 않는다.
- 웹 로고는 원본의 실루엣을 유지하고 `--logo-ink`가 없으면 `--accent`를 사용한다. 마스크 미지원 환경에서는 파란 원본을 표시한다.
- 다크 모드에서는 따뜻한 골드로 주요 버튼, 활성 메뉴·탭, 제목과 링크에 필요한 강조를 표시한다. 성공·주의·실패 메시지는 뜻이 드러나는 색과 문구를 함께 쓴다.
- 계절 설정은 눈, 산, 별, 마을 등 장식에 반영한다. 일반 페이지와 컨트롤은 같은 캔버스와 표면을 사용한다.
- 별도의 승인 없이 production 배포를 수행하지 않는다.

## 2. Core Design Principles

1. **Content first:** 말씀, 사람, 주보와 실제 공동체 소식이 주인공이다. 인터페이스가 콘텐츠보다 눈에 띄지 않도록 한다.
2. **Fewer containers:** 모든 콘텐츠를 카드로 감싸지 않는다. 여백, 정렬, 글자 크기, 얇은 구분선으로 정보를 그룹화한다.
3. **Intentional whitespace:** 중요한 요소 주변에는 충분한 여백을 주되, 정보 접근성을 해치는 과도한 빈 공간은 피한다.
4. **Human-centered:** 통계보다 사람과 공동체를 우선한다. 실제 사진과 자연스러운 한국어를 사용한다.
5. **Consistency without uniformity:** 토큰과 인터랙션은 공유하되 읽기 화면과 작업 화면을 동일한 레이아웃으로 강제하지 않는다.
6. **Clarity over decoration:** 모든 시각 요소에는 존재 이유가 있어야 한다. 기능을 위해 필요한 카드, 배지, 색상은 유지할 수 있다.
7. **Preserve personality:** 미니멀리즘을 이유로 기존 계절별 픽셀 아트나 브랜드 고유의 감성을 제거하지 않는다.
8. **Mobile first:** 모바일은 데스크톱의 축소판이 아니다. 터치, 읽기, 네비게이션, 키보드 및 safe area를 독립적으로 고려한다.

## 3. Design Tokens

색상은 `src/app/globals.css`의 라이트·다크 변수에 정의한다. 인터랙션은 `autumn-theme.css`, 모바일 치수와 구조는 `mobile-first.css`에서 공유한다.

### 3.1 Colors

| Semantic token | Light | Dark | Usage |
|---|---|---|---|
| `--bg` | `#FAF9F6` | `#14161A` | 페이지 캔버스 |
| `--surface` | `#F1EFEB` | `#20232A` | 필드, 대표 콘텐츠, 대화상자 |
| `--surface-strong` | `#EAE7E1` | `#25282E` | 스테퍼와 보조 조작 |
| `--ink` | `#252525` | `#F4F3EF` | 기본 텍스트 |
| `--secondary-ink` | `#454440` | `#C7CAD0` | 보조 텍스트 |
| `--muted` | `#585650` | `#B6BAC2` | 작은 안내와 비활성 상태 |
| `--accent` | `#765423` | `#D9BB83` | 선택, 주요 버튼, 강조 텍스트 |
| `--logo-ink` | `#866332` | `#D9BB83` | 브랜드 로고 |
| `--interaction-solid-ink` | `#FFFFFF` | `#14161A` | 주요 버튼 텍스트 |
| `--line` | `#D2CFC7` | `#424852` | 내용 그룹 구분선 |
| `--control-border` | `#767168` | `#838A96` | 대비가 필요한 입력 경계 |
| `--accent-3` | `#286A47` | `#9AC7AA` | 완료·출석 |
| `--positive-surface` | `#E4EFE7` | `#24372E` | 완료·출석 배경 |
| `--photo-text-backdrop` | `rgb(15 19 23 / 68%)` | 동일 | 사진 위의 밝은 글자를 받치는 배경 |
| `--danger` | `#A43232` | `#F2A6A6` | 오류 및 삭제 경고 |

- 골드는 주요 동작과 현재 선택 위주에 쓴다. 입력 필드 경계에는 `--control-border`, 키보드 포커스에는 `--interaction-border`를 사용한다.
- 라이트/다크모드 모두 실제 텍스트와 UI 대비를 검증한다. 다크모드는 단순 색상 반전이 아니다.
- 사진 위 마감일과 제목은 가장 밝은 흰 배경에서도 4.5:1을 확보한다. 글자가 놓인 영역 전체를 어둡게 하고, 흐려지는 구간은 첫 줄 위에 둔다. 100%·150%·200%에서 줄 수가 바뀌어도 배경이 글자를 따라가야 한다.
- 상태 표시는 글자색과 배경색을 함께 정하고, 반투명 배경은 실제 행 색과 합성한 뒤 대비를 측정한다. 기본·마우스 올림·선택 상태에서 일반 글자 대비 4.5:1을 유지한다. 기준값은 반올림 전에 비교한다.
- 픽셀 아트 및 실제 사진에는 고유한 색상을 허용한다. 이를 이유로 일반 UI에 임의의 계절별 강조색을 확산하지 않는다.
- 라이트모드의 시애틀 항구는 낮의 설산, 예배당과 수면을 사용하고 야간 창문 효과를 숨긴다. 다크모드는 기존 야경을 유지하며 두 모드의 페리 이동 경로와 하단 여백은 같다.
- 라이트모드 접근성 검사는 `npm run test:a11y -- --light`로 실행한다. 기본 `npm run test:a11y`는 다크모드를 검사한다.
- 장식적 그라데이션, glow, 무의미한 색상 혼합을 피한다.

### 3.2 Typography

| Role | Recommended font |
|---|---|
| Korean UI | Pretendard |
| English UI | Geist |
| Korean scripture / editorial | MaruBuri (마루부리) |
| English editorial | Instrument Serif |
| Date / short metadata | Geist Mono |

폰트는 후보이며 모두 강제 로딩하지 않는다. 기존 폰트, 라이선스, 한글 지원, 다운로드 크기를 확인한다. UI 산세리프를 우선하고 명조체와 모노스페이스는 필요한 콘텐츠에서만 선택적으로 사용한다. 폰트 로딩으로 인한 CLS를 최소화한다.

| Role | Size | Weight |
|---|---|---|
| Display | 36–56px | 500–600 |
| Page title | 28px mobile | 650 |
| Section title | 19px mobile | 650 |
| Subheading | 16–18px | 500–600 |
| Body | 15–16px | 400 |
| Secondary | 13–14px | 400 |
| Metadata | 11–12px | 400–500 |

- 반응형 크기를 사용하고 긴 한글 제목에 자연스러운 줄바꿈을 허용한다.
- 일반 본문 행간은 1.6–1.8을 기준으로 한다. 읽기 중심 페이지는 별도의 읽기 너비를 설정한다.
- 과도한 bold, 반복되는 부제목, 긴 영문 대문자 문구를 금지한다.
- 작은 메타데이터는 핵심 정보의 유일한 전달 수단으로 사용하지 않는다.
- 두 모드 모두 날짜, 담당자, 필드 안내 등 읽어야 하는 보조 정보는 `--ui-meta-size`(14px), 행간 1.55를 기준으로 한다. 입력 예시는 `--muted`를 불투명하게 사용한다. 하단 탐색과 달력 숫자는 기존 조작 영역을 유지한다.

### 3.3 Spacing, Radius, Elevation

- 4px 기반 spacing: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96px.
- 일반 컨트롤은 6px(`--radius-control`), 대표 콘텐츠와 대화상자는 12px(`--radius-surface`)를 기본으로 한다. 검색창은 둥근 양 끝으로 입력란과 구분한다.
- 원형 아바타, 실제 태그, 접근성 및 사용성에 필요한 컨트롤에는 합리적인 예외를 허용한다.
- 일반 콘텐츠에는 그림자보다 여백과 1px 구분선을 우선한다. 메뉴, 팝오버 등 레이어 구분에 필요한 그림자는 제한적으로 허용한다.
- 모든 공통 값은 기존 스타일링 방식(CSS variables, Tailwind theme 등)에 맞춰 중앙화한다.

## 4. Layout & Responsive Experience

### Desktop

- 일반 콘텐츠 최대 너비 약 1200px.
- 말씀, 주보, 묵상 등의 읽기 너비 약 680–760px.
- 관리자 및 작업 화면은 더 넓은 공간과 높은 정보 밀도를 허용한다.
- Editorial grid와 의도적인 비대칭을 활용한다. 모든 콘텐츠를 중앙 정렬하지 않는다.

### Mobile

- 기본 좌우 여백은 20px다. 340px 이하에서는 16px를 적용한다.
- 상단 앱 바는 57px, 하단 탐색은 63px에 각 안전 영역을 더한다. 주요 버튼은 48px 이상, 반복되는 행은 52~72px를 목표로 한다.
- 터치 영역은 가능하면 44×44 CSS px 이상을 확보한다.
- 기존 네비게이션의 정보 구조를 보존하고 실제 사용 빈도를 기준으로 최적화한다.
- 하단 메뉴가 존재한다면 픽셀 아트와 겹치지 않게 배치한다.
- Safe area, 브라우저 동적 viewport, 가상 키보드, 화면 회전, 확대를 고려한다.
- 고정 요소는 콘텐츠 마지막 줄이나 버튼을 가리지 않는다.
- 숫자 조작의 양쪽 버튼은 각각 44px, 가운데 값은 기본 48px를 확보한다. 가운데 숫자는 직접 입력할 수 있고 저장은 기존 업무 단위를 사용한다.
- 긴 탭 이름과 데이터 표는 각 영역에서 스크롤할 수 있다. 페이지의 좌우 폭은 뷰포트 안에 유지한다.

## 5. Signature Brand Elements

### 5.1 The Wave Line

Newavely의 정체성을 표현하는 여러 개의 얇은 유기적 곡선으로 구성한 SVG 그래픽이다.

- 5–7개 정도의 부드러운 파도 선을 기본 방향으로 삼는다. Wave 색상과 미세한 굵기/투명도 차이를 활용한다.
- 반응형 `viewBox`를 사용하고 텍스트를 가리지 않게 배치한다.
- 라이트/다크모드에서 semantic token을 참조한다.
- 기본은 정적이다. 장식 SVG는 `aria-hidden="true"` 등 적절한 방식으로 보조 기술에서 제외한다.
- 홈의 editorial hero, 주보 표지, 제한적인 브랜드 구분선 및 시즌 디자인에 사용한다.
- 모든 페이지나 모든 섹션에 반복하지 않는다. 기존 로고를 대체하지 않는다.

### 5.2 Weekly Edition — The Weekly Wave

홈을 매주 새롭게 발행되는 디지털 공동체 간행물처럼 구성한다.

- `THE WEEKLY WAVE`와 해당 주일의 날짜를 작은 메타데이터로 표현한다.
- 큰 날짜 숫자와 작은 월/요일을 결합한 날짜 타이포그래피를 주보의 시각적 진입점으로 활용한다.
- 기존 주보, 공지, 일정 데이터에서 실제 정보를 가져온다.
- 교회력, 설교 제목, 시즌 문구 등은 신뢰할 수 있는 기존 데이터가 있을 때만 표시한다.
- 주일 기준과 날짜 경계는 기존 애플리케이션의 시간대/발행 정책을 먼저 확인한다. 교회 현지 시간대가 기준이라면 `America/Los_Angeles`의 DST를 포함한 날짜 계산을 검증한다.
- 데이터가 없을 때는 가짜 주보 대신 명확한 빈 상태나 기존 아카이브 진입점을 제공한다.
- 공유 링크, 기존 날짜 이동, 접근 권한은 유지한다.

날짜 디자인 예시(실제 값으로 하드코딩하지 않음):

```text
DECEMBER
   13
 SUNDAY
```

### 5.3 Seasonal Pixel Landscape — 기존 픽셀 아트 보존 (필수)

Newavely에는 계절마다 화면 하단에 고정된 픽셀 아트가 이미 존재한다. 이는 제거 대상이 아니라 공식 시그니처다. 정갈하고 현대적인 인터페이스와 작은 픽셀 풍경이 대비되는 것이 Newavely의 차별점이다.

**이 섹션은 일반적인 Anti-AI 또는 미니멀리즘 규칙과 충돌할 경우 우선한다. 기존 픽셀 아트의 제작 방식과 관계없이 장식 이미지 금지 규칙을 이유로 제거하지 않는다.**

#### Preserve existing behavior

- 현재의 계절별 테마 구현, 이미지/에셋, 시즌 판단 및 전환 로직, 사용자 설정, 하단 고정 위치, 애니메이션, 레이어링을 먼저 분석한다.
- 기존 픽셀 아트 에셋과 기존 테마 시스템을 재사용한다. 별도의 승인 없이 다른 아트로 교체하거나 새 테마 시스템을 중복 구축하지 않는다.
- 계절별/특별 시즌 목록과 우선순위는 기존 구현을 보존한다. 임의로 시즌 전환 날짜를 바꾸지 않는다.
- 일반 버튼, 아이콘, 글꼴, 네비게이션은 픽셀 스타일로 바꾸지 않는다.

#### Compact responsive sizing

픽셀 아트가 현재보다 화면을 덜 차지하도록 조정한다. 아래는 목표 범위이며, 현재 높이와 실제 이미지 비율을 측정한 뒤 결정한다.

| Viewport | Suggested visible landscape height |
|---|---|
| Mobile | 32–48px |
| Tablet | 48–64px |
| Desktop | 56–80px |

- 위 범위가 기존보다 커지는 경우 기존 크기를 늘리지 않는다. 더 작은 화면에서는 더욱 축소할 수 있다.
- 이미지의 종횡비를 왜곡하는 세로 압축을 금지한다. 투명 여백 제거, 적절한 crop, 균일 비율 스케일링, 에셋에 맞는 수평 확장을 검토한다.
- 주요 피사체를 무리하게 자르거나 반복 패턴의 이음새를 노출하지 않는다.
- 실제 픽셀 그리드와 렌더링 결과를 확인하여 선명도를 유지한다. `image-rendering: pixelated`는 필요한 경우 사용하고 다양한 DPR에서 검증한다.
- 화면이 짧은 가로 모드나 키보드가 열린 상태에서는 더 축소하거나 일시적으로 숨겨 작업을 방해하지 않는다.

#### Positioning & layering

- 기존 화면 하단 고정 방식을 유지하는 것을 기본으로 한다.
- 하단 네비게이션이 있으면 그 바로 위에 배치하고 safe area를 중복 계산하지 않는다.
- 픽셀 아트 레이어는 `pointer-events: none`, 장식 이미지의 `alt=""` 또는 적절한 `aria-hidden`을 적용한다.
- 클릭/터치 차단 여부와 별개로 콘텐츠의 시각적 가림을 방지한다. 실제 고정 레이어의 높이를 레이아웃의 bottom inset/padding에 반영한다.
- 네비게이션, 대화상자, drawer, toast, 입력 필드보다 낮은 의미적 레이어에 배치한다. 불필요하게 큰 z-index 경쟁을 만들지 않는다.
- 모바일 브라우저의 동적 viewport, 키보드, safe area 및 스크롤 마지막 위치에서 검증한다.
- 표시/숨김 상태에서 불필요한 빈 공간이 남지 않도록 실제 레이아웃과 연동한다.

#### Page-specific visibility

- 홈 및 일반 공동체 페이지: 작은 고정 풍경을 기본으로 표시.
- 주보, 말씀, 묵상, 기도회: 기본적으로 더 작게 표시할 수 있으며, 집중 읽기 모드나 작은 viewport에서는 숨김을 허용한다.
- 관리자 및 Ops Studio: 작업 공간 확보가 필요한 경우 숨김을 허용한다.
- 기존 사용자 설정과 접근성 설정을 존중한다. 홈에서의 기본 시그니처를 없애는 식의 전역 숨김은 금지한다.

#### Seasonal direction

기존 테마를 우선하며, 향후 에셋을 추가할 때 다음 방향을 참고한다.

- Spring: 꽃, 새싹, 봄 풍경, 부활절.
- Summer: 녹음, 바다, 파도.
- Autumn: 단풍, 낙엽, 추수감사절.
- Winter: 눈, 겨울 나무, 성탄절.

시즌에 따라 픽셀 풍경, Wave Line 변형, editorial artwork가 달라질 수 있다. 기본 타이포그래피, 네비게이션, 디자인 토큰의 의미, 정보 구조는 유지한다.

#### Motion & performance

- 정적 풍경을 기본값으로 한다. 기존 애니메이션은 성능과 사용성을 검토하되 무조건 제거하지 않는다.
- 기존 사용자 애니메이션 설정 및 `prefers-reduced-motion`을 존중한다.
- 불필요한 지속 애니메이션, 새 JS 의존성 및 과도한 이미지 다운로드를 추가하지 않는다.
- 실제 현재 시즌의 에셋만 필요한 방식으로 로딩하고, 이미지 디코딩 및 시즌 변경 시 레이아웃 이동을 최소화한다.
- 기존 대비 높이, 에셋 비율 및 선명도, 네비게이션 겹침 여부를 스크린샷으로 확인한다.

### 5.4 Community Photography

- 실제 예배, 순모임, 아웃팅, 봉사 및 공동체 행사 사진을 우선한다.
- 사진 사용 권한 및 공개 범위를 존중한다. 비공개 사진을 공개 페이지로 노출하지 않는다.
- 실제 사진이 없으면 Wave Line과 타이포그래피만으로도 완성도 있는 레이아웃을 유지한다.
- 장식적 스톡 사진이나 새로 생성한 AI 이미지를 기본 콘텐츠로 채우지 않는다. 기존 Seasonal Pixel Landscape는 명시적 예외다.

## 6. Homepage — Target Experience

홈 화면은 기능을 나열한 SaaS 대시보드가 아니라 Weekly Edition의 표지처럼 설계한다. 다음은 목표 레이아웃이며 실제 라우트와 권한을 확인하여 매핑한다.

```text
┌─────────────────────────────────────┐
│ newavely.                     Menu  │
├─────────────────────────────────────┤
│ THE WEEKLY WAVE        DEC 13, 2026 │
│                                     │
│ 함께 예배하는 우리.                  │
│ 말씀 안에서 함께 자라가는 공동체      │
│                                     │
│    ~~~~~ The Wave Line ~~~~~        │
│                                     │
│ DECEMBER                            │
│ 13        이번 주 주보            ↗ │
│ SUNDAY    예배와 공동체 이야기       │
├─────────────────────────────────────┤
│ 01  오늘의 기도회                 ↗ │
├─────────────────────────────────────┤
│ 02  공동체 일정                   ↗ │
├─────────────────────────────────────┤
│ 03  공동체 소식                   ↗ │
├─────────────────────────────────────┤
│ 04  공동체 링크                   ↗ │
├─────────────────────────────────────┤
│ 실제 최신 소식 / 기존 footer         │
│ [작고 고정된 계절별 픽셀 풍경]        │
│ [기존 모바일 하단 메뉴 — 있는 경우] │
└─────────────────────────────────────┘
```

예시의 날짜, 문구, 메뉴명은 구조를 설명하기 위한 것이다. 실제 데이터 및 공식 명칭을 사용하고 기능을 새로 발명하지 않는다.

- Header: 기존 워드마크/로고, 핵심 네비게이션, 필요한 사용자 메뉴.
- Edition metadata: 해당 주일 날짜, The Weekly Wave.
- Editorial hero: 짧은 제목, 필요한 경우 한 줄 설명, Wave Line 또는 실제 공동체 사진. 과도한 마케팅 hero 금지.
- Featured content: 이번 주 주보를 날짜 중심 편집 디자인으로 강조.
- Navigation: 메뉴를 얇은 구분선과 여백으로 분리한 리스트. 번호는 단순 시각 보조이며 꼭 필요할 때만 사용한다.
- Updates: 실제 중요한 공지 및 소식이 있는 경우 표시한다.
- Footer: 기존 브랜드 정보 및 링크를 간결하게 유지한다.
- Seasonal Pixel Landscape: 화면 하단의 작은 고정 풍경. 독립적인 대형 콘텐츠 영역으로 만들지 않는다.

모바일 첫 화면에서 주요 기능에 쉽게 접근할 수 있도록 hero와 Wave Line의 크기를 제한한다. 데스크톱에서는 실제 콘텐츠에 맞는 비대칭 editorial grid를 활용할 수 있다. 모바일 구성을 단순히 화면 전체 너비로 늘리지 않는다.

## 7. Page-specific Design Language

| Page / area | Design approach | Priorities |
|---|---|---|
| 주보 | Digital Publication | 인쇄 주보 같은 편집 구조, 날짜, 예배 순서, 말씀, 공지, 기존 공유/인쇄 기능 |
| 기도회/묵상/말씀 | Quiet Reading | 읽기 너비, 행간, 선택적 명조체, 찬양·가사·악보·말씀 나눔의 위계, 기존 펼치기/링크 |
| 순모임/공동체/교적 | People First | 이름, 실제 프로필, 목록 중심, 검색, 개인정보 보호와 기존 접근 권한 |
| 일정/공지 | Structured Calendar | 날짜·시간, 모바일 agenda 우선 고려, 명확한 오늘/선택 상태, 실제 데이터 |
| 개인 공간 | Personal & Simple | 개인에게 필요한 기존 정보와 행동을 우선, 불필요한 통계/배지 제거 |
| 관리자/Ops Studio | Precision Workspace | 기존 사이드바, 검색, 필터, 테이블, 적절한 정보 밀도, 단축키, 작업 피드백 |

존재하지 않는 페이지나 기능을 이 표를 이유로 새로 만들지 않는다. 일반 화면과 관리자 화면의 토큰은 공유하되 정보 밀도는 달리한다. 관리자 화면에 큰 이미지나 Wave Line을 강제하지 않는다.

## 8. Component Standards

### Buttons & links

- 주요 행동은 `--interaction-solid`와 `--interaction-solid-ink`로 강조한다. 보조 버튼은 밝은 바탕(`--control-face`, 다크에서는 `--surface`)에 1px 구분선을 쓰고 도구 모음에서는 텍스트 링크도 허용한다.
- 페이지와 주보의 탭은 글자 폭을 기준으로 정렬하고 선택 항목에 3px 강조선을 둔다. 주보의 긴 영문 탭은 단어를 자르지 않고 다음 줄에 배치한다.
- 처리 방법과 공개 범위처럼 서로 배타적인 선택지는 라디오나 탭으로 표현한다. 선택 상태를 밑줄, 텍스트, 선택 표시로 전달한다. 포커스는 별도로 선명하게 표시한다.
- 버튼과 링크의 의미를 구분하고 클릭 가능한 표면과 일반 정보가 명확히 다르게 보이도록 한다.
- Hover, focus-visible, pressed, disabled, loading 상태를 정의한다.
- 아이콘은 실제 의미가 있을 때만 추가하고 icon-only 버튼에는 접근 가능한 이름을 제공한다.
- 보조 버튼은 14px 안팎의 글자와 500~600 굵기를 우선한다. 모바일 터치 높이는 44px 이상, 주요 저장·확정 버튼은 48px 이상을 확보한다.

### 텍스트 안쪽 여백

- 텍스트가 테두리나 배경 가장자리에 붙지 않게 한다. 요소 바깥의 `margin`이나 이웃 요소와의 `gap`은 안쪽 여백에 포함하지 않는다. 용도에 따라 다음 기준을 적용한다.
  - 읽기 전용 송폼 라벨은 **좌우 7px, 상하 4px**로 두고 내부 구분선 양쪽에 각각 5px을 둔다. 진행 순서는 파트 사이에 작은 `›`로 표시한다. 줄이 바뀔 때도 기호는 앞 파트와 함께 두고 마지막에는 생략한다.
  - 촘촘한 목록의 보조 버튼과 편집용 파트는 **좌우 9px, 상하 5px**로 두고 아이콘과 문구 사이에 6px을 둔다. 터치 높이는 44px 이상을 유지한다.
  - 일반 텍스트 버튼과 입력란은 좌우 12px, 상하 8px을 기본으로 한다. 아이콘과 문구 사이에는 8px을 두고 아이콘 전용 버튼은 터치 영역 안에 아이콘을 중앙 정렬한다.
- 채워진 버튼은 실제 화면에서 글자와 아이콘의 외곽부터 배경 테두리까지 위·아래·왼쪽·오른쪽 간격을 확인한다. 글꼴의 줄 상자가 가운데여도 글자 자체가 치우쳐 보일 수 있다. 배경 높이보다 터치 영역이 크면 각각 확인한다.
- 폭이 좁거나 문구가 길면 문구나 버튼 그룹을 다음 줄로 넘기고 높이가 늘어나게 한다. 한 줄에 맞추려고 글자를 줄이거나 해당 요소의 여백을 깎지 않는다.
- 순서 번호, 숫자 날짜, 주차처럼 한 단위로 읽는 짧은 표기는 한 줄로 유지한다. 테두리가 있는 짧은 표기는 좌우에 `--compact-label-inset`(9px) 이상을 둔다. 공간이 부족하면 표기나 버튼 전체를 다음 줄로 옮긴다. 설명과 긴 제목은 자연스럽게 줄바꿈한다.
- 컨테이너의 `button` 초기화는 화면 전용 컨트롤에만 적용한다. 상위 선택자의 `padding: 0`이나 모바일 규칙이 공통 스타일을 덮지 않는지 브라우저의 계산된 스타일로 확인한다. 호버·포커스·선택 시에만 배경이나 테두리가 나타나는 요소도 같은 기준을 적용한다.

### 150%·200% 글자 확대

- 글자가 커지면 열 수와 배치를 먼저 조정한다. 짧은 제목을 넣을 공간도 부족하면 장식부터 줄이고, 보조 동작은 본문 아래에 둔다. 도움말과 주요 동작의 터치 영역은 44px 이상 유지한다.
- 목록에서는 이름과 제목에 한 줄 전체를 배정할 수 있어야 한다. 이름, 날짜, 합계, 상태 버튼의 실제 표시 영역을 확인한다. 화면 전체에 가로 스크롤이 없어도 부모 요소가 글자를 잘라낼 수 있다. 예시의 세 글자 이름은 한 줄로 보이고, 긴 이름은 단어 경계에서 자연스럽게 줄바꿈해야 한다.
- 표와 통계는 글자 크기를 반영한 최소 열 너비를 사용한다. 내용이 겹치면 열 수를 줄이거나 한 항목을 여러 줄로 배치한다. 출석 버튼 순서와 제목 정렬은 유지한다. 접힌 상태와 펼친 상태, 긴 영문 동작 버튼이 함께 있는 경우를 모두 점검한다.
- [모바일 세 규격](#모바일-화면-검증-기준) 외에 표가 나타나는 태블릿 768px와 데스크톱 1120px도 확인한다. 한영 화면에서 기본 크기와 비교하고, 320px 등 문제가 재현된 크기와 언어를 `scripts/check-large-text.mjs`에 추가한다. 회귀 검사는 예시 데이터에서 실제 글자 경계와 버튼 위치를 측정한다.

### 모바일 화면 검증 기준

2020년 이후 출시된 스마트폰을 고려해 모바일 디자인과 정기 검증에 다음 세 가지 세로 화면을 사용한다. 단위는 CSS 픽셀이며 [자동 검사의 공통 화면 크기](scripts/mobile-viewports.mjs)와 일치시킨다.

| 화면 크기 | 용도 | 중점 확인 항목 |
| --- | --- | --- |
| **360×780** | 최소 기준 | 긴 이름과 버튼의 줄바꿈, 검색 안내 잘림, 가로 넘침 |
| **390×844** | 기본 시안 | 글자 크기, 행간, 여백, 주요 동작의 위치와 터치 영역 |
| **430×932** | 대형 화면 | 본문 줄 길이, 목록 열 정렬, 좌우 여백과 버튼 너비 |

세 규격 사이에서도 레이아웃은 화면 너비에 맞춰 자연스럽게 변해야 한다. 브라우저 주소창, 가상 키보드, 가로 회전, 확대 때문에 실제 사용 가능한 영역이 줄어드는 경우도 확인한다. 과거 오류를 재현하는 별도 자동 검사는 유지하되, 그 크기에 맞추려고 공통 글씨나 터치 영역, 여백을 줄이지 않는다.

- 세 규격 모두에서 한국어와 영어를 각각 기본 글씨와 큰 글씨로 점검한다. 스크롤바가 너비를 차지하는 경우도 확인한다. 문서 너비가 맞아도 선택한 값, 검색 안내, 이름, 상태가 컨트롤 안에서 잘릴 수 있다.
- 영문 단어가 한 글자만 다음 줄에 남으면 제목과 행동 버튼, 검색과 필터를 먼저 나눈다. 긴 선택 항목의 검토 상태는 줄바꿈 가능한 별도 영역에서 확인할 수 있게 한다.
- 하단 고정 버튼은 계절 삽화와 탐색 바의 표시 높이 및 안전 영역을 반영한다. 아래로 스크롤하고 다시 위로 올렸을 때, 키보드를 닫았을 때 버튼 전체가 보여야 한다.

### 목록과 구분선 사이 여백

- 번호가 있는 목록은 일반 행과 펼친 행이 같은 번호 열과 간격을 사용한다. 글자를 키우면 번호 열도 함께 넓어져야 하며, 안내글은 본문 시작점에 맞춘다. 구분선 안쪽의 여러 줄 영역에는 `--divider-inset`(16px)을 사용한다.
- [모바일 세 규격](#모바일-화면-검증-기준)에서 글자를 200%로 키워 두 자리 번호, 날짜, 마지막 주차까지 확인한다. 접기 전후에도 번호와 본문이 겹치지 않고, 짧은 표기와 테두리 사이의 여백이 유지되어야 한다.

- 목록, 표, 검색 결과, 펼침 영역에서 첫 줄과 마지막 줄이 구분선에 닿거나 잘리지 않게 한다. 제목뿐 아니라 날짜·작성자·상태·오류 문구까지 포함해 **선 위아래 각각 12px 이상**을 확보한다. 여러 줄로 구성된 목록 행은 **상하 16px**, 한 줄짜리 고밀도 행은 **최소 8px**을 기준으로 한다. 세로 구분선과 글자 사이는 좌우 각각 12px을 기본으로 한다. 송폼 내부 구분 기호와 탭 선택 표시에는 해당 컴포넌트의 기준을 적용한다.
- 행 높이는 내용에 따라 늘어나게 한다. 목록에 높이 제한이 꼭 필요하면 행이 줄어들지 않도록 일반 문서 흐름이나 `grid-auto-rows: max-content`를 사용한다. 행의 `overflow: hidden`에 의해 마지막 줄이 잘리지 않는지 확인한다.
- CSS의 안쪽 여백 수치와 함께 실제 첫 줄·마지막 줄의 경계에서 선까지의 거리를 잰다. 항목 1개와 4개 이상, 긴 제목과 두 줄 이상의 보조 정보, 큰 글자, 기본·선택·포커스·호버 상태에서 확인한다. 구분선은 인접한 두 항목 사이에 한 번만 표시한다.

### Cards & lists

- 내용의 중요도에 따라 제목 크기, 여백, 읽기 너비, 정렬에 차이를 둔다. 관련 내용은 리스트와 얇은 구분선으로 묶는다.
- 설명이나 선택지마다 테두리 카드를 반복하거나, 카드 전체를 테두리 버튼으로 만들지 않는다. 대화상자, 입력 필드, 데이터 영역에는 구분과 접근성에 필요한 경계를 사용한다.
- 카드 중첩과 반복되는 아이콘 박스, 배지, 부제목을 피한다.

### Forms, tables & navigation

- 실제 label을 사용하며 placeholder로 대체하지 않는다. 기존 validation, 오류 및 제출 로직을 유지한다.
- 테이블은 정보 밀도, 정렬, 필터, 상태 표현을 명확히 하고 모바일 대응을 검증한다.
- 기존 네비게이션 경로, 접근 권한, 활성 상태, 브라우저 뒤로 가기 및 딥링크를 유지한다.
- 기존 아이콘 라이브러리를 우선 재사용하며 서로 다른 스타일을 불필요하게 혼합하지 않는다.

### Dialogs, drawers & overlays

- 필요한 경우에만 사용하고 불필요한 blur를 피한다.
- focus trapping/restoration, Escape, keyboard navigation 및 기존 동작을 검증한다.
- 픽셀 아트보다 높은 레이어를 사용한다.

### Empty, loading & error states

- 무엇이 비어 있고 사용자가 무엇을 할 수 있는지 간결하게 표시한다.
- 실제 레이아웃과 유사한 skeleton을 필요한 경우 사용한다.
- 오류를 숨기거나 가짜 성공 상태, 가짜 콘텐츠를 표시하지 않는다.

- 광고를 열면 같은 카드에서 이미 받은 썸네일을 유지하고 상세 이미지나 캔버스가 준비되면 200ms 동안 전환한다. 사진 영역만 짙은 차콜을 사용하고 본문과 일반 카드에는 현재 테마를 적용한다. 악보는 흰 종이 위에 표시하되 대기 중에는 차콜 배경을 유지한다.
- 미디어 로딩 표시는 450ms 뒤에만 노출한다. 동작 줄이기에서는 회전과 전환을 생략한다. 비공개 사진과 악보는 별도로 저장하거나 미리 요청하지 않는다.

## 9. Motion & Interaction

- Micro interaction: 100–150ms.
- Component transition: 150–220ms.
- Dialog/drawer: 200–300ms.
- 허용: 버튼 상태, 메뉴 개폐, 선택 상태, 펼치기, 짧은 페이지 전환 등 기능적 피드백.
- 제한: 모든 섹션의 scroll reveal, 지속적인 배경 애니메이션, 과도한 parallax, 모든 카드의 hover scale, bounce/glow.
- 공통 호버 규칙은 대상 컴포넌트의 배치를 유지한다. `.member-detail-modal`처럼 `transform`으로 위치를 잡는 상세창은 [공통 카드 호버 규칙](src/app/quiet-wave.css)의 `transform` 재정의에서 제외한다. 호버로 창이 움직여 포인터 밖으로 벗어나면 호버가 풀려 창이 돌아오고, 이 과정이 반복될 수 있다.
- `prefers-reduced-motion`과 기존 사용자 설정을 지원한다.
- 애니메이션 때문에 콘텐츠 표시나 작업 완료를 지연하지 않는다.

## 10. Anti-AI Visual Rules

다음 패턴을 기본 디자인에서 제거하거나 제한한다.

| Avoid | Prefer |
|---|---|
| 보라/파랑 장식 그라데이션, blob, glow | 단색과 브랜드 토큰 |
| 반복적인 glassmorphism | 불투명한 표면, 구분선 |
| 모든 콘텐츠를 카드로 감싸기, nested cards | 여백, 리스트, 편집 레이아웃 |
| 같은 크기의 카드형 선택 버튼, 장식용 테두리 | 텍스트 위계, 선택 표시, 한 영역에 하나의 주요 행동 |
| 획일적 bento grid, 3~4열 기능 그리드 | 콘텐츠 목적에 따른 레이아웃 |
| 과도한 rounded corners, pill 버튼/배지 | 절제된 radius와 기능적 상태 |
| 색상 아이콘 박스, 장식적 이모지 | 단색 아이콘 또는 텍스트 |
| 과도한 그림자 | 얇은 테두리와 정렬 |
| 모든 페이지의 대형 hero | 필요한 제목과 실제 콘텐츠 |
| 반복 부제목, 마케팅 문구 | 자연스럽고 간결한 한국어 |
| 과도한 중앙 정렬과 기계적 대칭 | 명확한 정렬과 의도적 비대칭 |
| 장식적 스톡/AI 이미지 | 실제 공동체 사진, Wave Line |
| 모든 정보를 강조하는 경쟁 | 명확한 정보 위계 |

기능적 필요에 따른 예외는 허용한다. 특히 기존 Seasonal Pixel Landscape는 이 규칙으로 제거하지 않는다.

## 11. Accessibility & Performance

### Accessibility

WCAG 2.2 AA를 목표로 검증한다.

- 일반 텍스트 4.5:1, 큰 텍스트 3:1, 필요한 비텍스트 UI 경계 3:1 등 해당 기준에 맞는 대비.
- Semantic HTML, 올바른 heading hierarchy, accessible name, 적절한 ARIA.
- Keyboard navigation, 명확한 focus-visible, 고정 UI에 가려지지 않는 포커스.
- 버튼으로 연 대화상자는 닫기 버튼, Esc, 뒤로 가기로 닫은 뒤 열었던 버튼에 초점을 돌려준다. 페이지 내 주소 이동이 끝난 뒤 확인한다. 직접 링크로 진입한 경우에는 초점을 임의의 버튼으로 옮기지 않는다.
- 날짜 하나에는 읽기용 문구를 한 번만 제공한다. 날짜를 숫자나 요일로 줄여 보이면 `time[datetime]`에 전체 날짜를 현지 언어로 제공하고, 같은 뜻의 축약 표시는 `aria-hidden`으로 제외한다. `time`에 직접 `aria-label`을 지정하지 않는다.
- 날짜가 링크 이름이면 동작 설명은 `aria-describedby`로 연결하고 상위 영역에 그 이름을 반복하지 않는다. 월별 표에는 연월을 한 번만 지정하고 첫 열은 ‘날짜’로 읽힌다. 실제 당일에만 `aria-current="date"`를 사용하고 과거의 완료 상태는 ‘완료’로 안내한다.
- 상태를 색상만으로 전달하지 않기.
- 실제 콘텐츠 이미지의 적절한 alt, 장식 그래픽의 보조 기술 제외.
- 확대, 긴 한국어/영어, reduced motion, 모바일 터치 영역 및 safe area 검증.
- 자동 접근성 검사와 실제 키보드/화면 검증을 함께 수행한다. 자동 검사만으로 AA 준수를 단정하지 않는다.

### Performance

- 기존 SSR, caching, data fetching, 렌더링 구조를 유지한다.
- 가벼운 SVG Wave Line, 필요한 시즌 에셋만 로딩, 적절한 이미지 크기와 폰트 최적화.
- 불필요한 클라이언트 컴포넌트, hydration, UI 라이브러리, 애니메이션 의존성을 추가하지 않는다.
- 레이아웃 이동을 최소화하고 주요 콘텐츠 표시를 지연하지 않는다.
- Core Web Vitals 목표: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1. 실제 사용자 필드 데이터가 있다면 75번째 백분위수 기준으로 평가한다.
- 변경 전후를 가능한 한 동일 환경에서 비교한다. 실험실 결과를 실제 사용자 필드 데이터로 표현하지 않으며 측정하지 못한 값은 명확히 표시한다.

## 12. Technical Scope & Guardrails

코드를 변경하기 전 실제 저장소를 조사한다. 이 문서는 현재 코드베이스나 인증 이후 화면을 직접 조사한 결과가 아니며, 설계 의도를 정의하는 실행 지침이다.

조사 범위:

- framework, rendering architecture, routes, layout hierarchy, global CSS, theme provider, design tokens, font configuration.
- shared UI, navigation, responsive breakpoints, 기존 시즌/픽셀 아트 컴포넌트 및 에셋, 사용자 설정.
- existing tests, authentication 및 authorization 경계, 실제 데이터에 연결된 페이지의 역할.

구현 원칙:

- 기존 기술 스택과 적절한 컴포넌트를 재사용한다. 전체 애플리케이션을 다시 작성하지 않는다.
- CSS와 컴포넌트의 공통 값을 중앙화하고 중복 테마 시스템을 만들지 않는다.
- 기존 route/API contract, database schema, Supabase RLS, authentication, authorization, data integrity, 권한 및 기능 동작을 변경하지 않는다.
- 공개/비공개 데이터 범위를 변경하지 않는다. UI의 표시 여부가 실제 권한 제어를 대체하지 않도록 한다.
- 사용자 변경사항과 기존 작업을 보존한다. 작업 전 git 상태를 확인하고 불필요한 변경을 하지 않는다.
- 디자인과 무관한 인프라 수정, 의존성 교체, 데이터 마이그레이션, production 배포를 수행하지 않는다.

## 13. Persistent Documentation

- 프로젝트 루트의 `DESIGN.md`를 생성하거나 기존 문서를 보존하며 업데이트한다.
- 이 문서의 디자인 철학, 토큰, 레이아웃, 컴포넌트, 페이지별 표현, 세 시그니처, 계절 픽셀 아트 보존 규칙, 접근성 및 Anti-AI 원칙을 반영한다.
- 실제 구현에 맞게 구체적인 파일 경로, 토큰 명칭, 사용 예시, 반응형 기준 및 예외를 기록한다.
- 기존 `AGENTS.md`의 지침은 보존하고 `DESIGN.md`를 프론트엔드 변경 시 참고하도록 연결한다. 없으면 프로젝트 관례에 맞춰 생성한다.
- 하위 디렉터리의 기존 지침과 충돌하는 경우 적용 범위를 확인하고 무단으로 삭제하지 않는다.

권장 AGENTS.md 문구:

```markdown
## Frontend design
All UI changes must follow DESIGN.md (Quiet Wave). Preserve the existing
seasonal fixed-bottom pixel-art identity, Weekly Edition, and Wave Line.
Prefer content, typography, whitespace, and functional interactions over
visual decoration. Preserve existing functionality, accessibility, permissions,
and data boundaries. Do not introduce generic AI-template patterns.
```

## 14. Execution Plan

### Phase 1 — Audit & baseline

- 실제 페이지, 공통 컴포넌트, 현재 디자인 문제와 모바일 문제를 파악한다.
- 기존 픽셀 아트의 표시 위치, 실제 높이, 비율, 시즌 전환 방식, 레이어 및 설정을 기록한다.
- 가능한 경우 변경 전 주요 화면을 모바일/데스크톱, 라이트/다크로 캡처한다.
- 실제 사용 가능한 테스트 및 성능 측정의 baseline을 확보한다.

### Phase 2 — Foundation

- 기존 테마에 Quiet Wave semantic tokens, typography, spacing, radius, motion을 통합한다.
- 버튼, 리스트, 폼, 네비게이션, 상태 표현 등의 공통 컴포넌트를 점진적으로 정리한다.

### Phase 3 — Signature elements

- 가벼운 Wave Line SVG 컴포넌트를 구현한다.
- 기존 데이터와 연결된 Weekly Edition 및 날짜 표현을 구현한다.
- 기존 Seasonal Pixel Landscape를 보존하면서 높이, 레이어 및 반응형 표시를 개선한다.

### Phase 4 — Homepage

- 이 문서의 홈 목표 레이아웃을 실제 정보 구조에 맞게 적용한다.
- 주요 기능 진입점, 기존 인증 상태, 권한, 링크를 보존한다.
- 실제 콘텐츠 및 작은 픽셀 풍경의 조화를 스크린샷으로 검증한다.

### Phase 5 — Remaining pages

공통 레이아웃/네비게이션 → 주보 → 기도회/묵상 → 공동체/순모임 → 일정/공지 → 개인 공간 → 관리자/Ops Studio → 기타 실제 페이지 순으로 개선한다. 의존 관계에 따라 순서를 조정하고 이유를 기록할 수 있다.

### Phase 6 — Validation

- [모바일 화면 검증 기준](#모바일-화면-검증-기준)을 적용하고, 태블릿과 데스크톱은 가능한 범위에서 768, 1024, 1440, 1920 CSS px로 점검한다.
- 짧은 가로 모드, 모바일 키보드, safe area, 200% 확대, 긴 한국어/영어 콘텐츠.
- 라이트/다크, 인증 전후, 권한별 화면, 빈/로딩/오류 상태.
- 기존 기능, 네비게이션, 링크, 폼, 키보드 조작, 데이터 경계의 회귀 여부.
- 상세창과 공통 호버 CSS를 변경하면 데스크톱에서 창을 연 뒤 전환이 끝날 때까지 기다린다. 포인터를 창 중앙과 가장자리에 각각 고정한 상태에서 창의 좌표와 크기가 유지되는지 확인한다. 좁은 모바일에서는 창 배치, 내부 스크롤, 닫기를 확인한다.
- 픽셀 아트: 기존 테마 목록/전환, 현재 및 다른 시즌의 렌더링, 높이 감소, 잘림/왜곡/블러, 하단 메뉴 겹침, 클릭/터치, 스크롤 마지막 항목, 입력 시 동작, reduced motion.
- Wave Line 및 Weekly Edition: 크기, 가독성, 날짜 경계, 데이터 없음, 다크모드.
- 프로젝트의 실제 build, lint, typecheck, 관련 테스트 실행.
- 가능한 경우 Playwright 등 기존 브라우저 테스트 도구로 렌더링 스크린샷과 인터랙션 검증. 인증된 환경에 접근할 수 없으면 우회하지 말고 검증 제한을 기록한다.
- 접근성 및 성능의 변경 전후 비교. 테스트 통과만으로 시각적 검증을 완료했다고 판단하지 않는다.

### Phase 7 — Final report

다음 내용을 결과에 포함한다.

- 발견한 기존 디자인 문제, 적용한 원칙 및 주요 결정의 이유.
- 변경된 페이지, 컴포넌트, 파일 목록 및 문서 위치.
- 적용 전후 홈/주보/기도회/공동체/관리자 등 가능한 주요 화면 스크린샷.
- 픽셀 아트의 이전/이후 높이 및 시즌 전환/레이어 검증 결과.
- 제거한 Anti-AI 패턴, 모바일/데스크톱/다크모드 검증 결과.
- 접근성, 성능, build/lint/typecheck/테스트 결과 및 실패 항목.
- 검증하지 못한 사항, 남은 이슈, 실제 구현과 초기 디자인 기준의 차이 및 후속 제안.

## 15. Definition of Done

- [ ] Newavely가 일반적인 AI 생성형 SaaS 템플릿처럼 보이지 않고 독립적인 브랜드 경험을 제공한다.
- [ ] Quiet Wave의 색상, 타이포그래피, 여백과 컴포넌트가 일관된다.
- [ ] Wave Line과 실제 데이터 기반 Weekly Edition이 자연스럽게 적용된다.
- [ ] 기존 계절별 하단 고정 픽셀 아트와 시즌 전환 로직이 유지된다.
- [ ] 픽셀 아트의 실제 화면 점유 높이가 이전보다 작아지고 비율 및 선명도가 유지된다.
- [ ] 픽셀 아트가 네비게이션, 콘텐츠, 입력, 스크롤, 터치를 방해하지 않는다.
- [ ] 홈에서 기존 주요 기능을 빠르게 찾을 수 있다.
- [ ] 페이지별 목적에 맞는 표현과 모바일/데스크톱 사용성이 확보된다.
- [ ] 기존 기능, 데이터, 인증, 권한이 유지된다.
- [ ] 데스크톱과 [모바일 세 규격](#모바일-화면-검증-기준) 모두에서 한국어·영어의 기본·큰 글자로 확인했다. [텍스트 안쪽 여백](#텍스트-안쪽-여백)이 유지되고 긴 문구와 버튼 그룹이 잘림이나 가로 넘침 없이 줄바꿈된다.
- [ ] [목록과 구분선 사이 여백](#목록과-구분선-사이-여백)을 실측하고 마지막 줄의 잘림, 행 높이 압축, 가로 넘침이 없는지 확인했다.
- [ ] 접근성 및 성능에 중대한 회귀가 없음을 가능한 범위에서 검증한다.
- [ ] `DESIGN.md`와 `AGENTS.md`가 실제 구현에 맞게 연결된다.
- [ ] 검증 실패/미검증 사항이 숨겨지지 않고 명확하게 보고된다.

## 16. Final Instruction to Codex

Do not design Newavely like another generic AI-generated SaaS application.
Design it like an independent, carefully crafted digital home for a real church community.

Make it quiet, intentional, editorial, human, distinctive, and functional.
Preserve its seasonal pixel-art personality while making the fixed-bottom landscape smaller and less intrusive.
Every visual element should have a reason to exist.
When uncertain, prefer clarity over decoration, typography over containers, real content over invented visuals, consistency over novelty, and functional integrity over aesthetic change.

실제 코드베이스 분석부터 시작하고, 발견 사항을 기반으로 단계적으로 구현 및 검증까지 진행하라. 단순한 제안이나 계획 작성만으로 종료하지 않는다. 실제 환경에서 실행할 수 없는 단계나 미검증 사항은 구체적으로 보고하라. 기존 사용자 변경사항을 보존하고 별도 승인 없이 production 배포를 하지 않는다.

## 17. Implementation Map (2026-12-12)

Sections 1-16 preserve the adopted source guide. This section records how it maps to the repository; it does not introduce a second design system.

### Ownership

| Concern | Maintained implementation |
|---|---|
| Semantic palette, dimensions | `src/app/globals.css`: `--bg`, `--surface`, `--ink`, `--muted`, `--accent`, `--line`, `--control-border`, `--content-width`, `--reading-width`, radius tokens |
| Shared interaction states | `src/app/autumn-theme.css`: existing `--interaction-*` aliases; filename retained for compatibility |
| Quiet Wave page presentation | `src/app/quiet-wave.css` defines shared title, section, and metadata sizes. `src/app/mobile-first.css` adapts the layout for smaller screens. |
| Mobile section navigation | `PageViews` and `WebBulletinDocument` share the icon strip defined by `data-section-tabs`. Visible labels and underlines show the active section. Larger type and longer collections may scroll within the strip. |
| Editors | `src/app/editor-design.css`, `EditorSectionNav`, `EditorCloseButton`, existing save bars |
| Weekly announcements | `src/app/worship/announcements/weekly-announcements-editor.tsx` and `weekly-review.module.css` group notices before worship, after worship and under Other. Each populated section has a heading, count and independent numbering. In the add and edit dialog, the fields scroll between the title and a separate action row so focused controls stay clear of the buttons. The editor follows the visual viewport when a keyboard opens. In short landscape windows the actions sit beside the fields. Weekly music cues use independent checkboxes. Keep confirmed team instructions visible above collapsed notice details on the cue sheet. |
| Cue sheet | The assignment view editor uses the same Sunday, running order and role labels as the timeline. A single status selector per cue distinguishes primary, standby and normal rows. |
| Tab motion | `TabTransition`: 180ms directional entrance, frame-synchronized touch dragging, short-drag snapback and boundary resistance; mounted panels and reduced-motion opt-out; shared by `PageViews`, bulletin reader and section editors |
| Wave Line | `src/components/wave-line.tsx`: six static, decorative SVG paths using currentColor |
| Edition typography | `src/components/weekly-edition.tsx`, `src/lib/weekly-edition.ts` |
| Public edition data | `src/components/public-weekly-edition.tsx`: existing `get_public_bulletin` RPC; only valid `event_date` passed to the client |
| Public home and protected page guest state | `AppPageGate` reuses `GuestCover` for the server-rendered public edition, Google sign-in, four shortcuts and install guide. For contextual public member features, inline login remains in place. `AuthPanel` is a legacy design-preview fixture. |
| Signed-in home | `CommunityHome` shows the same read-only edition, upcoming events, announcements, notes and birthdays to registered roles. Each widget groups its title, content and actions within a single bordered surface. Keep the seasonal greeting above the bulletin. On both homes, show the install guide immediately below the bulletin when needed. Place The Weekly Wave next, with the poster and secondary stories together. Follow with upcoming events and birthdays side by side when space permits, stacking them for narrow screens and large text. Keep team actions in the corresponding team's box. Role-scoped dashboards live at `/operations/overview`. |
| Publication | `WebBulletinDocument`: existing title, date, time, language controls and five tabs retained |
| Seasonal signature | Existing `SeasonalTheme`, `seasonal-theme.ts`, `christmas-theme.css`, all nine original local SVG assets |

### Decisions and exceptions

- Reading width remains 760px; general content is capped at 1200px. Editors keep the wider work area. Mobile gutters are 16px, desktop 32px.
- UI uses the existing Pretendard/system fallback stack. No additional font downloads, libraries, generated imagery or dependency changes. Display/editorial serif fonts remain optional, not loaded globally.
- The existing Christmas selector in `christmas-theme.css` scopes the seasonal token values. Dark artwork follows the embedding element's color scheme. State colors for attendance, warnings and errors are unchanged.
- Use `--line` between content groups and `--control-border` for form boundaries. Page titles and section labels use the shared 650 weight, with 400 for body text.
- Landscape heights: <=760px wide: 40px; 761-1024px: 56px; >1024px: 68px; landscape <=500px high: 32px. Reserve bottom navigation and safe area once. Preserve sprite aspect ratios and hide decorations during keyboard entry.
- Member experience: `src/app/member-space.css` and `src/components/member-space/` extend the Weekly Edition, existing six-line Wave Line and seasonal art. Use date-led lists, one reading column and a four-link mobile bar, not administrative metrics or public participation counters. See [member experience](docs/member-experience.md).
- The scene remains fixed and inert. Existing top-layer dialogs, open navigation and edit exclusions are preserved. Input focus hides decoration. Short screens generally use in-flow save bars. The prayer editor keeps a compact sticky save bar in landscape and returns it to normal flow while the keyboard is open to keep fields visible.
- The winter waterfront runs each December through January 1 in Seattle time. The header mark and home follow the [seasonal calendar](docs/seasonal-theme.md), including the Easter week illustration. Installed icons stay fixed. The app and PWA default to light mode. December 29–31, 2026 respects the saved choice. The greeting starts in light mode at Seattle midnight on January 1, 2027. During the greeting, switching modes immediately switches the landscape, message and Scripture reference together. Dark mode shows the night sky and 1 Samuel 7:12. Light mode shows sunrise and Isaiah 43:19. The member home displays the localized Seattle month, day and weekday once above the greeting. Outside the greeting the heading uses MM.DD with a quieter weekday. Both layouts update at midnight and expose the full date to screen readers. The bulletin retains its own publication date. Manual changes persist in this browser across reloads and app restarts. The January 1 light default takes priority over earlier choices until the user toggles again. January 2 resumes the latest manual preference or the usual light default. Forced preview links leave saved preferences untouched. The artwork follows the existing global setting and personal override, with Christmas decorations hidden during the greeting. The greeting ends on January 2 even when seasonal artwork is manually enabled. Other seasons must extend the existing configuration, not create another provider.
- Edition dates are the persisted bulletin calendar DATE, never inferred from the current browser timezone or substituted with the upcoming Sunday. A stale published edition is honestly labeled "Latest bulletin", not claimed to be this week's. Empty and unavailable states never invent content.
- The guest home reads one cached public bulletin projection. The registered home reuses it alongside a bounded calendar read and the existing registered-only notes and birthday RPCs. Keep role-dependent data loads on their respective pages and invalidate the home when the source is updated.
- General page sections are unframed. Actual record cards, tables, popovers, dialogs and semantic statuses keep useful boundaries. Legacy CSS outside the common presentation layer is not wholesale rewritten.
- Print hides the decorative Wave Line and seasonal art. The design-preview fixtures remain development-only.
- Mobile tab swipes require a deliberate horizontal gesture, do not wrap, and never replace the visible tab buttons. Inputs, links, drag handles, nested tab surfaces, horizontal scrollers, text selection, multi-touch and browser-edge gestures are excluded. Use `data-no-tab-swipe` for additional custom interactive surfaces. Keep save bars outside section motion and do not key-remount forms on tab changes.
- Calendar date buttons opt in with `data-tab-swipe`: a horizontal drag navigates tabs, while an ordinary tap still selects the date. Only the synthetic click following a drag is suppressed; the next tap or keyboard activation must work immediately. Role experience uses a compact, wrapping top toolbar with a persistent return action, never a replacement for the production navigation.

### Accessible reading and editing

- Preserve the Quiet Wave reading hierarchy at every text size. Keep the existing three choices and offer 150% and 200% root text scaling; use rem typography, wrapping layout and narrow-screen stacking rather than shrinking text or clipping essential labels. Keep short numeric dates together.
- Aim for at least 44 × 44 CSS pixels for primary interactive targets, including compact select and disclosure controls. Maintain visible focus and semantic labels.
- Set the document language to the selected UI locale on the server and when switching languages. Mark clearly Korean authored content separately, rather than pronouncing untranslated content as English.
- Unsaved editors use the shared draft-navigation guard for internal links, browser history and reload/close. Do not store private drafts for this guard. In-place tabs, same-page anchors and explicit editor save/discard actions retain their own behavior.
- Apple HIG is a design reference for the web/PWA, not a claim of native Dynamic Type or VoiceOver certification.

### Navigation continuity (P6)

- Primary mobile destinations remain visible while scrolling on ordinary screens. Keep the established exclusions for a keyboard, short landscape, open dialog or active editor; match the dock clearance and seasonal scene offset to its actual text-size tier.
- Preserve directory filters, selected group and scroll when a user follows a member detail link and returns in the same tab. New-family in-place details already keep their roster controls mounted. Keep return state short-lived, scoped to the account and role, and only in tab memory; never send search text to the URL, browser storage, server or logs. Deep links and reloads retain their existing default behavior.
- Use the permitted menu registry for a concise current-location line on operations and ministry pages and reveal the active item when the menu opens. Existing server-side access checks still decide which pages are available.
- The environment settings disclosure includes a direct notification-settings action for registered users, reusing the existing inbox and push controls. Language, appearance and text-size choices keep their existing preference scope.
- On tablets the menu uses 44px touch rows. On windows at least 1180 × 501 CSS px, users may explicitly pin a 288px leading sidebar for the current session. Content reflows next to it. Closing, resizing below the threshold or signing out removes the pin. Narrower and legacy browsers retain the existing overlay. No new prefetch or data requests are introduced by pinning.

### Required regression checks

Use `npm run typecheck`, `npm test`, scoped ESLint (or `npm run lint:changed` after commit), and `npm run build`. `test/quiet-wave.test.mjs` checks date boundaries, public-only projection, empty/error states, signatures and document ownership. `test/christmas-theme.test.mjs` retains seasonal timing, settings, assets, motion and contrast coverage.

Visual checks must include public home, bulletin, prayer, groups, members, attendance, calendar, profile, sermons and dashboard. Test ko/en, light/dark, season on/off, small landscape, reduced motion, menu overlays, editor focus, end-of-document clearance and zoom. Authenticated fixtures are not proof of live account or database behavior. Do not claim field Core Web Vitals or complete WCAG compliance from local checks.

### Work completion and recovery (P7)

- 저장 중에는 실제 작업 상태만 표시하며 저장 결과를 확인하지 못한 경우 성공 또는 실패를 단정하지 않는다. 작성 내용은 메모리에 유지하고 자동 쓰기 재시도를 하지 않는다.
- AI 단계는 서버가 보고한 진행 상태를 사용한다. 단계가 알려지지 않았으면 확인 중으로 표시하며 상태 창을 닫아도 현재 단계는 보인다.
- 오류 복구는 일시적 읽기 실패와 권한 오류를 구분한다. 편집 항목 삭제의 실행 취소는 마지막 삭제 항목만 복원하며 이후에 변경한 나머지 내용은 유지한다.
- 대화상자 주요 동작은 마지막에 배치하고 모바일에서는 줄바꿈한다. 기존 삭제 확인, 권한, 버전 검증 및 게시 경계는 변경하지 않는다.

### Search and list recovery (P8)

- Differentiate an empty collection, a filtered empty result and a partially loaded archive. Do not show an empty/success state in place of an outstanding load or failure.
- Provide an explicit, localized reset action when it can recover results. Restore keyboard focus to the search field, keep unrelated preferences and unsaved selections, and reset only available filters. No automatic extra archive pages, server requests, persistence or role changes.
- Use the shared Quiet Wave line/control tokens, a wrapping layout and a minimum 44 × 44 CSS pixel reset target. Verify the reset in Korean and English and at mobile and desktop sizes.
