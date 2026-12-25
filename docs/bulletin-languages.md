# Korean and English Bulletins

The existing KOR/ENG preference controls bulletin text as well as navigation. A visible KOR/ENG selector at the right of the bulletin masthead replaces its decorative logo and shares this preference with the menu; it is available without signing in and hidden when printing. The title and date retain the full header width below it. Administrators edit Korean source fields in KOR mode and optional English fields in ENG mode, within each existing section. Publication still uses `save_web_bulletin`, version checks, audit logging, and separate draft/public snapshots.

English text lives in optional JSON metadata (`row.en`, `content.titleEn`, and `content.linksEn`). No database migration is required. Each translated field stores its Korean source alongside its English value. A missing translation or an exact source mismatch falls back to Korean, rather than showing stale English. Editing a translation acknowledges the current source. Google Sheet synchronization preserves uniquely matched English metadata, with the same stale-source fallback.

Row titles have one narrow exception shared by the reader and English editor:
경배와찬양/경배와 찬양, 성경봉독/성경 봉독, and 결단찬양/결단 찬양 are
equivalent standard worship labels. A nonempty reviewed translation survives
only these explicit spacing variants. Arbitrary whitespace changes, sermon
titles, bodies, participants, dates and link labels still require exact sources.
Default worship labels support both spellings. Authoring should still store the
final exact Korean source and review every worship title in ENG before publishing.

Calendar parsing, ordering, hidden-section filtering, scripture links, and next-week prayer lookup use canonical Korean data. Only display text is translated. English reflection notes match translated paragraphs and the original notes snapshot. External URLs are never translated or replaced, so a linked destination can still be Korean. Translations are plain React text, not HTML.

Names should keep their existing Korean spelling unless an approved English spelling is provided. Keep the honorifics 형제 and 자매 in Korean as well, rather than translating them as Brother or Sister. English content is editorially entered, not generated automatically or sent to an external translation API. Copying a bulletin preserves reusable translations; changing its Korean fields invalidates only the affected English fields.

Validation: `test/bulletin-translation.test.mjs` and `test/web-bulletin-sql.test.mjs` cover fallback, bounds, safe links, calendar behavior, publication, and draft isolation. Development preview: `/design-preview?view=bulletin-december&state=bilingual&edit=1`.
