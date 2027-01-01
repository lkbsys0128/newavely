# Pre-service announcement video

From the weekly announcement poster studio, complete final review of every approved slide, then use **Generate and download MP4**. Opening and closing slides are included in the reviewed deck order, repeated until 10 minutes. No draft or stale revision is exported. The result is silent H.264/MP4, 1920 × 1080, 30 fps, 18,000 frames. Slide cuts occur every 10 seconds; the last three minutes display a white countdown in a dedicated lower safe area to avoid covering text or QR codes. The last frame displays 00:00. There is no fade or additional music.

The existing HD PNG renderer produces one image per slide (including imported finished PNG and QR). Browser WebCodecs encodes locally, reusing the composed image across identical frames. The small ISO BMFF writer accepts ordered AVC samples only, checks frame count and duration, and writes a fast-start MP4. The browser reports progress, supports cancellation, and rejects unsupported H.264 encoders rather than labeling a WebM file MP4. Keep the tab open and use a desktop browser with H.264 WebCodecs support. Source and output bytes are bounded; no video is uploaded or retained on the server. Downloaded files should remain within the authorized service team.

## Hobby impact

- No extra global load, server rendering, AI, cron, media storage, polling, route, database migration, or environment variables.
- A deliberate video export uses the existing authorization/revision server action once before encoding and once before download (two read-only checks; one on early denial). Typical four Sundays per month × two checks = eight additional checks, plus any user retries. Existing static image/font assets may be fetched on demand and are not server video encoding.
- All frames and the MP4 are assembled on the requesting device. Vercel Active CPU for the encoding itself is zero by architecture; total request CPU is not zero. No billed CPU delta is claimed until an isolated authenticated export is measured. Browser CPU, time, memory, and GPU availability vary by hardware.
- Existing access and Role Lab exclusions are maintained; approval changes during rendering block the download. No production load test is necessary. Roll back by reverting this feature PR; no data restoration required.

## Verification

`node --test test/pre-service-video.test.mjs` checks fixed duration, frame schedule, repeating order, safe area, MP4 tables and approval gates. The MP4 writer was additionally tested locally with real H.264 samples and ffprobe (1920 × 1080, 30 fps, 600.000 seconds, 18,000 frames; final segment decodes). This is a mux/container test, not a browser encoder benchmark or actual ProPresenter playback certification.

Before production, run a full 10-minute export from an approved isolated Preview deck using the operating team's desktop browser. Record elapsed time, CPU/device memory, MP4 file size, approval recheck request count, and ProPresenter playback (first slide, seven-minute boundary, QR visibility, end). Verify cancel, unsupported browser, revision change, desktop/mobile layout and the Korean/English states. No production data or external write is needed.
