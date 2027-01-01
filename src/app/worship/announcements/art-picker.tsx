import { useState } from "react";
import { artNumber, catalog, coverSeries, subjects, type Artwork } from "./art-catalog";
import { typefaces } from "./free-layout";
import css from "./slide-output.module.css";

const abstractId = 101;
const abstractFilter = 8;
const perSeries = 10;
const perSheet = 12;
function thumbnail(id: number) {
  if (id >= abstractId) {
    const n = id-abstractId;
    return {backgroundImage:`url("/newave/slides/collection/covers-${Math.floor(n/perSeries)}.webp")`,
      backgroundSize:"500% 200%", backgroundPosition:(n%5)*25+"% "+(n%perSeries<5 ? 0 : 100)+"%"};
  }
  const n = id-1;
  return {backgroundImage:`url("/newave/slides/collection/sheet-${Math.floor(n/perSheet)}.webp")`,
    backgroundPosition:(n%4)*100/3+"% "+Math.floor(n%perSheet/4)*50+"%"};
}
const normalize = (s: string) => s.toLowerCase().replace(/\s/g, "");

export function ArtPicker({ selected, ko, choose }: {
  selected?: number; ko: boolean; choose: (art: Artwork) => void;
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
          <span aria-hidden style={thumbnail(art.id)} />
          <b>{artNumber(art.id)} · {ko ? art.name : art.caption}</b>
          <small>{ko ? art.subject : subjects[art.group][1]}</small>
        </button>;
      })}
    </div>
  </div>;
}
