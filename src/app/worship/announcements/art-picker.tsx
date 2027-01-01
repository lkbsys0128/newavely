import { useState } from "react";
import { artNumber, catalog, subjects, type Artwork } from "./art-catalog";
import { typefaces } from "./free-layout";
import css from "./slide-output.module.css";

const size = 12;
const normalize = (s: string) => s.toLowerCase().replace(/\s/g, "");

export function ArtPicker({ selected, ko, choose }: {
  selected?: number; ko: boolean; choose: (art: Artwork) => void;
}) {
  const abstract = (selected ?? 0) > 100;
  const [page, setPage] = useState(abstract ? 0 : Math.floor(((selected ?? 1)-1)/size));
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState(abstract ? 8 : -1);
  const q = normalize(query);
  const matches = catalog.filter(art =>
    (subject === -1 || (subject === 8 ? art.id > 100 : subject === 7 ? art.id > 84 && art.id <= 100 : art.group === subject)) &&
    (!q || [artNumber(art.id),art.name,art.subject,art.caption,typefaces[art.face],...subjects[art.group],art.id > 100 ? "추상 그래픽 abstract" : ""]
      .some(value => normalize(value).includes(q))));
  const count = Math.ceil(matches.length / size);
  const start = page * size;
  const label = ko ? "광고 원화" : "Artwork";
  return <div className={css.picker}>
    <div className={css.filters}>
      <strong>{label} · {catalog.length}</strong>
      <select aria-label={ko ? "원화 유형" : "Artwork category"} value={subject}
        onChange={e => { setSubject(Number(e.target.value)); setPage(0); }}>
        <option value={-1}>{ko ? "모든 유형" : "All subjects"}</option>
        <option value={8}>{ko ? "추상 그래픽 12종" : "Abstract 12"}</option>
        {subjects.map((pair,i) => <option key={i} value={i}>{pair[ko ? 0 : 1]}</option>)}
        <option value={7}>{ko ? "기존 원화 16종" : "Original 16"}</option>
      </select>
      <input type="search" aria-label={ko ? "원화 검색" : "Search artwork"}
        placeholder={ko ? "번호, 제목, 폰트 검색" : "Number, title or font"}
        value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} />
    </div>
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
        const index = art.id > 100 ? art.id-101 : art.id-1;
        const sheet = art.id > 100 ? "abstract" : "sheet-"+Math.floor(index/size);
        return <button key={art.id} type="button" aria-pressed={selected===art.id}
          title={art.subject+" · "+typefaces[art.face]} onClick={()=>choose(art)}>
          <span aria-hidden style={{backgroundImage:'url("/newave/slides/collection/'+sheet+'.webp")',
            backgroundPosition:(index%4)*100/3+"% "+Math.floor(index%size/4)*50+"%"}}/>
          <b>{artNumber(art.id)} · {ko ? art.name : art.caption}</b>
          <small>{ko ? art.subject : subjects[art.group][1]}</small>
        </button>;
      })}
    </div>
  </div>;
}
