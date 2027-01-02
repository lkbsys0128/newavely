import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, ChevronLeft, ChevronRight, ImagePlus, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Slide } from "./slide-design";
import { render } from "./studio-render";
import { canAddImages, drawExtra, initialPlaylist, moveExtra, timerPosition, type VideoEntry } from "./video-playlist";
import ui from "./announcement-ui.module.css";
import css from "./slide-output.module.css";

type Source = { slides: Slide[]; sanctuary: boolean; codes: RefObject<HTMLDivElement | null> };

function draw(canvas: HTMLCanvasElement, item: VideoEntry, { slides, sanctuary, codes }: Source) {
  if ("file" in item) return drawExtra(canvas, item.file);
  // Always address the original QR node, even after inserting images before it.
  return render(canvas, slides[item.original], sanctuary,
    codes.current?.querySelector<SVGSVGElement>('[data-qr="' + item.original + '"] svg'));
}

export function useVideoSlides(source: Source, edition: string, locked: boolean, onChange: () => void) {
  const key = edition + "/" + source.slides.length;
  const [state, setState] = useState(() => ({ key, list: initialPlaylist(source.slides.length) }));
  if (state.key !== key) setState({ key, list: initialPlaylist(source.slides.length) });
  const { list } = state;
  const pending = list.findIndex(item => "file" in item && !item.reviewed);
  return {
    ready: list.length <= 60 && pending === -1,
    options: {
      count: list.length,
      drawSlide: (canvas: HTMLCanvasElement, i: number) => draw(canvas, list[i], source),
      timerSide: (i: number) => timerPosition(list[i], source.slides, source.sanctuary),
    },
    editor: <VideoSlides key={key} {...source} list={list} locked={locked} pending={pending}
      change={next => { setState({ key, list: next }); onChange(); }} />,
  };
}

function VideoSlides({ slides, sanctuary, codes, list, change, locked, pending }: Source & {
  list: VideoEntry[]; change: (list: VideoEntry[]) => void; locked: boolean; pending: number;
}) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [index, select] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState<{ item: VideoEntry; ok: boolean }>();
  const item = index === null ? undefined : list[index];
  const side = item && timerPosition(item, slides, sanctuary);
  const extraCount = list.length - slides.length;
  const current = loaded && loaded.item === item ? loaded : undefined;
  useEffect(() => {
    const target = preview.current;
    if (!target || !item) return;
    let cancelled = false;
    async function paint(entry: VideoEntry, canvas: HTMLCanvasElement) {
      const { drawVideoFrame, VIDEO_WIDTH, VIDEO_HEIGHT } = await import("./pre-service-video");
      if (cancelled) return;
      const buffer = document.createElement("canvas");
      buffer.width = VIDEO_WIDTH;
      buffer.height = VIDEO_HEIGHT;
      try {
        if (!await draw(buffer, entry, { slides, sanctuary, codes })) throw Error("layout");
        if (cancelled) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw Error("canvas");
        drawVideoFrame(ctx, buffer, 180, side);
        setLoaded({ item: entry, ok: true });
      } finally { buffer.width = 0; }
    }
    paint(item, target).catch(() => { if (!cancelled) setLoaded({ item, ok: false }); });
    return () => { cancelled = true; };
  }, [item, slides, sanctuary, codes, side]);

  function open(i: number | null) {
    setLoaded(undefined);
    select(i);
  }
  function add(files: File[]) {
    if (!files.length || locked) return;
    const problem = canAddImages(list, files);
    if (problem) {
      setError(problem === "limit" ? t("preServiceLimit") : ko
        ? "PNG, JPG, WebP 이미지만 선택하세요. 장당 8MB, 합계 64MB까지입니다."
        : "Choose PNG, JPG or WebP images up to 8 MB each and 64 MB total.");
      return;
    }
    setError("");
    change([...list, ...files.map(file => ({ file, reviewed: false }))]);
    open(list.length);
  }
  function replace(next: VideoEntry) {
    change(list.map((entry, i) => i === index ? next : entry));
  }
  const label = (entry: VideoEntry) => "file" in entry ? entry.file.name : slides[entry.original].title;
  return <div className={css.videoSlides}>
    <div className={css.videoBar}>
      <strong>{ko ? "영상 전용 슬라이드" : "Video-only slides"}{extraCount > 0 && " · " + extraCount}</strong>
      <input ref={input} type="file" hidden multiple accept="image/png,image/jpeg,image/webp"
        onChange={e => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <button type="button" className={ui.compactAction} disabled={locked || list.length >= 60}
        onClick={() => input.current?.click()}><ImagePlus size={18}/>{ko ? "이미지 추가" : "Add images"}</button>
    </div>
    <p>{ko ? "PNG·JPG·WebP 여러 장을 추가할 수 있어요. 이 화면에서 만드는 영상에만 들어가며 새로고침하면 사라져요."
      : "Add PNG, JPG or WebP files to this video only. Reloading clears these images."}</p>
    {error && <p role="alert">{error}</p>}
    {index === null && <button type="button" className={ui.textAction} disabled={locked || !list.length}
      onClick={() => open(0)}>{ko ? "타이머 미리보기" : "Preview countdown"}</button>}
    {index !== null && item && <>
      <div className={css.videoBar}>
        <button type="button" className={ui.iconAction} aria-label={ko ? "이전 장" : "Previous slide"}
          onClick={() => open(index - 1)} disabled={index === 0}><ChevronLeft size={20}/></button>
        <select aria-label={ko ? "영상 재생 순서" : "Video playlist"} value={index} onChange={e => open(+e.target.value)}>
          {list.map((entry, i) => <option key={i} value={i}>{i + 1}. {"file" in entry ? (ko ? "[영상] " : "[Video] ") : ""}{label(entry)}</option>)}
        </select>
        <button type="button" className={ui.iconAction} aria-label={ko ? "다음 장" : "Next slide"}
          onClick={() => open(index + 1)} disabled={index === list.length - 1}><ChevronRight size={20}/></button>
      </div>
      <div className={css.clockPreview}>
        <canvas ref={preview} width={1920} height={1080} aria-label={label(item)} hidden={!current?.ok} />
        {!current && <span role="status">{ko ? "미리보기 준비 중" : "Loading preview"}</span>}
        {current && !current.ok && <span role="alert">{ko ? "미리보기를 열 수 없어요. 이미지와 문구를 확인해 주세요."
          : "Cannot preview this slide. Check the image and text."}</span>}
      </div>
      <div className={css.videoBar}>
        <label>{ko ? "타이머" : "Timer"}
          <select disabled={locked} value={side} onChange={e => {
            const next = e.target.value === "left" ? "left" : "right";
            replace("file" in item ? { ...item, side: next, reviewed: false } : { ...item, side: next });
          }}>
            <option value="right">{ko ? "오른쪽 아래" : "Bottom right"}</option>
            <option value="left">{ko ? "왼쪽 아래" : "Bottom left"}</option>
          </select>
        </label>
        {"file" in item && <label>{ko ? "순서" : "Position"}
          <select value={index} disabled={locked} onChange={e => {
            const to = +e.target.value;
            change(moveExtra(list, index, to));
            select(to);
          }}>
            {list.map((_, i) => <option key={i} value={i}>{i + 1} / {list.length}</option>)}
          </select>
        </label>}
      </div>
      {"file" in item && <div className={css.videoBar}>
        <button type="button" className={item.reviewed ? ui.textAction : ui.compactAction}
          aria-pressed={item.reviewed} disabled={locked || !current?.ok}
          onClick={() => replace({ ...item, reviewed: !item.reviewed })}>
          {item.reviewed && <Check size={17}/>}
          {item.reviewed ? (ko ? "확인 완료" : "Reviewed") : (ko ? "내용과 타이머 위치 확인" : "Confirm content and timer")}
        </button>
        <button type="button" className={ui.textAction} disabled={locked} onClick={() => {
          change(list.filter((_, i) => i !== index));
          setError("");
          open(extraCount === 1 ? null : Math.min(index, list.length - 2));
        }}><Trash2 size={16}/>{ko ? "제외" : "Remove"}</button>
      </div>}
      <div className={css.videoBar}>
        <span>{ko ? "전체 " + list.length + "장" : list.length + " slides"}</span>
        {pending !== -1 && pending !== index && <button type="button" className={ui.textAction}
          onClick={() => open(pending)}>{ko ? "미확인 슬라이드 보기" : "Review next image"}</button>}
        <button type="button" className={ui.textAction} onClick={() => open(null)}>{ko ? "접기" : "Collapse"}</button>
      </div>
    </>}
    {pending !== -1 && index === null && <button type="button" className={ui.textAction}
      onClick={() => open(pending)}>{ko ? "추가한 슬라이드를 확인해 주세요" : "Review added slides"}</button>}
  </div>;
}
