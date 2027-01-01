import { FadeImage } from "@/components/fade-image";
import { useState } from "react";
import { artNumber, catalog, coverSeries, subjects, type Artwork } from "./art-catalog";
import { typefaces } from "./free-layout";
import css from "./slide-output.module.css";

const abstractId = 101;
const abstractFilter = 8;
const perSeries = 10;
const perSheet = 12;
function Thumbnail({ id }: { id: number }) {
  const abstract = id >= abstractId;
  const columns = abstract ? 5 : 4;
  const rows = abstract ? 2 : 3;
  const perPage = columns * rows;
  const index = id - (abstract ? abstractId : 1);
  const sheet = abstract ? "covers" : "sheet";
  return <span aria-hidden>
    <FadeImage src={`/newave/slides/collection/${sheet}-${Math.floor(index / perPage)}.webp`}
      alt="" unoptimized width={columns * 16} height={rows * 9} style={{
        width: columns * 100 + "%", height: rows * 100 + "%",
        left: -(index % columns) * 100 + "%", top: -Math.floor(index % perPage / columns) * 100 + "%",
      }} />
  </span>;
}
const normalize = (s: string) => s.toLowerCase().replace(/\s/g, "");

export function ArtPicker({ selected, ko, choose, seePreview }: {
  selected?: number; ko: boolean; choose: (art: Artwork) => void; seePreview:()=>void;
}) {
  const initial = selected ?? 1;
  const abstract = initial >= abstractId;
  const [page, setPage] = useState(abstract ? Math.floor((initial-abstractId)/perSeries) : Math.floor((initial-1)/perSheet));
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState(abstract ? abstractFilter : -1);
  const size = subject === abstractFilter ? perSeries : perSheet;
  const q = normalize(query);
  const matches = catalog.filter(art => {
    const series = coverSeries[Math.floor((art.id-abstractId)/perSeries)];
    if (subject === abstractFilter && !series) return false;
    if (subject === 7 && (art.id<=84 || art.id>=abstractId)) return false;
    if (subject >= 0 && subject < subjects.length && art.group !== subject) return false;
    return !q || [artNumber(art.id),art.name,art.subject,art.caption,typefaces[art.face],...subjects[art.group],
      ...(series ? [...series,"매거진 추상 그래픽 magazine abstract"] : [])].some(value => normalize(value).includes(q));
  });
  const count = Math.ceil(matches.length / size);
  const start = page * size;
  const label = ko ? "광고 원화" : "Artwork";
  return <div className={css.picker}>
    <div className={css.filters}>
      <strong>{label} · {catalog.length}</strong>
      <button type="button" className="secondary-button" onClick={seePreview}>{ko?"큰 미리보기 보기":"See large preview"}</button>
      <select aria-label={ko ? "원화 유형" : "Artwork category"} value={subject}
        onChange={e => { setSubject(Number(e.target.value)); setPage(0); }}>
        <option value={-1}>{ko ? "모든 유형" : "All subjects"}</option>
        <option value={abstractFilter}>{ko ? "추상 매거진 50종" : "Abstract 50"}</option>
        {subjects.map((pair,i) => <option key={i} value={i}>{pair[ko ? 0 : 1]}</option>)}
        <option value={7}>{ko ? "기존 원화 16종" : "Original 16"}</option>
      </select>
      <input type="search" aria-label={ko ? "원화 검색" : "Search artwork"}
        placeholder={ko ? "번호, 제목, 폰트 검색" : "Number, title or font"}
        value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} />
    </div>
    {subject === abstractFilter && !q && <div className={css.series} role="group" aria-label={ko?"매거진 시리즈":"Cover series"}>
      {coverSeries.map((pair,i) => <button type="button" key={i} aria-pressed={page===i}
        onClick={()=>setPage(i)}>{pair[ko ? 0 : 1]}</button>)}
    </div>}
    <div className={css.pager}>
      <button type="button" disabled={page===0} onClick={()=>setPage(page-1)}>{ko?"← 이전":"← Prev"}</button>
      <small aria-live="polite">{matches.length ? (start+1)+"–"+Math.min(start+size,matches.length)+" / "+matches.length :
        ko ? "검색 결과 없음" : "No matches"}</small>
      <button type="button" disabled={page+1>=count} onClick={()=>setPage(page+1)}>{ko?"다음 →":"Next →"}</button>
    </div>
    {!matches.length && <button type="button" onClick={()=>{setQuery("");setSubject(-1);setPage(0);}}>
      {ko ? "검색 초기화" : "Reset filters"}</button>}
    <div className={css.gallery} role="group" aria-label={label}>
      {matches.slice(start,start+size).map(art => {
        return <button key={art.id} type="button" aria-pressed={selected===art.id}
          title={art.subject+" · "+typefaces[art.face]} onClick={()=>choose(art)}>
          <Thumbnail id={art.id} />
          <b>{artNumber(art.id)} · {ko ? art.name : art.caption}</b>
          <small>{ko ? art.subject : subjects[art.group][1]}</small>
        </button>;
      })}
    </div>
  </div>;
}
