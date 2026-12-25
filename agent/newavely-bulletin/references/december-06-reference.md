# Approved December 6, 2026 Reference

Reference: the public `https://newavely.com/bulletin` reader inspected on
December 6, 2026. That URL always serves the latest bulletin; do not assume a
future visit still shows this example. This captures structure and selected
examples, not a complete archival copy or next week's source data.

## Reader Structure

- Five visible tabs: 예배 / 광고 / 나눔 / 일정 / 안내.
- KOR/ENG control in the bulletin masthead; preserve the existing mobile layout.
- Stored section titles remain 예배 순서 / 광고 / 말씀노트 / 캘린더 / 섬기는 사람들.
- `14:00` displays as 오후 2시 예배, not a bare 24-hour time.
- English Sermon and 헌금 안내 are adjacent quick links inside Worship only.
- English sermon is a readable web page without seasonal art/animation.
- Standing entries use an asterisk and the gentle shared-standing footnote.
- Next week's prayer is visually separate from this week's prayer row.

## Worship Order

| Order | Item | Reuse rule |
| --- | --- | --- |
| 1 | 환영 및 광고 | Confirm weekly participant |
| 2 | 경배와 찬양 | Default 뉴웨이브 찬양팀 |
| 3 | 기도 | Confirm weekly participant |
| 4 | 성경 봉독 | Selected sermon scripture; default 인도자 |
| 5 | 말씀 | Selected sermon title and preacher |
| 6 | 결단 찬양 | Default 다 함께 / All Together |
| 7 | 축도 | Default 이사야 목사; independently editable |
| 8 | 파송 찬양 | Default 다 함께 / All Together |
| 9 | 예배 후 광고 | Confirm weekly participant |

The December 6 sermon was 어둠 속에서 시작되는 빛, 이사야 9:1–7.
Its live prayer participant was 이진혁 형제, with 김도현 형제 for the following
week. These are dated examples, not permanent defaults. A guest preacher must
not silently change other ministry assignments such as the benediction.

`emptyBulletinContent()` now follows this nine-row order. Existing saved bulletins
are not migrated automatically; confirm replacements in the editor.

## Sharing Pattern

The live introduction is three compact sentences:

> 수도사들은 가장 어두운 새벽에도 촛불을 켜고 하나님의 아침이 이미 시작되었음을 찬양했습니다. 하나님은 어둠이 끝나기를 기다리지 않고 그 한가운데서 빛을 시작하십니다. 대림절 둘째 주일, 우리 삶의 어두운 자리로 찾아오시는 주님을 함께 나눕니다.

Reflection paragraphs with revealable answers:

1. 어둠 속에서 시작되는 빛은 ‘가장 외면받던 자리’를 먼저 찾아갑니다.
2. 어둠 속에서 시작되는 빛은 ‘혼자 숨어 있던 벽’을 깨뜨립니다.
3. 어둠 속에서 시작되는 빛은 ‘한 아기의 작은 어깨’ 위에서 완성됩니다.

Each point has its own 해설 보기 disclosure, derived from the leader notes.
The first explanation connects Galilee's marginalization, Jesus coming to live
there, and making room for excluded neighbors. This example does not license
inventing explanations for another sermon. Keep explanations matched to points.

The three application questions move from a personally difficult area, to honest
sharing and prayer with one person, to a concrete act of warmth toward someone
kept at a distance. Preserve source intent; the number of points/questions should
follow the new sermon, not be forced to three.

## Announcements, Calendar, and Guidance

- Read all sections of spreadsheet
  `1jxrv_b2DzmjZaXuXz5Lif8f9b226pwplnYpvhZLJgr8`, tab gid 0, through existing sync.
- Combine pre/post-service announcements into one concise reader list. Preserve
  existing explicit priority/deadline settings unless reviewed changes are needed.
- Calendar dates come from confirmed announcements plus manual events; deduplicate
  the same occurrence without losing distinct sessions. Show selected-date details.
- Guidance keeps links first, Linktree first among links, then guidance and ministry
  leaders. Reuse confirmed persistent content, not a newly invented staff list.
- The fixed public QR remains `https://newavely.com/bulletin`.
