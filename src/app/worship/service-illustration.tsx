/** Both team scenes share the sunrise and wave line. */
export function ServiceIllustration({ team }: { team: "music" | "service" }) {
  return <svg aria-hidden="true" focusable="false" data-scene={team} viewBox="0 0 250 136" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <g opacity=".55" strokeWidth="1.2">
      <path d="M34 81Q49 66 58 70T85 66L113 77M168 86L198 68Q205 63 212 69L242 86" />
      {team === "service" && <path d="M43 47q5 -3 10 2q3 -7 9 -7M62 32q4 -2 8 2q2 -5 7 -5" />}
    </g>
    <circle cx="173" cy="53" r="24" fill="currentColor" fillOpacity=".12" strokeWidth="1.2"/>
    <path opacity=".65" strokeWidth="1.2" d="M173 14v8m-17 -2l3 6m-17 3l6 5m43 -16l-4 7m17 4l-6 5m15 12l-8 1m7 10h-6"/>
    {team === "music" ? <MusicScene /> : <ChapelScene />}
    <path d="M28 98Q110 79 235 97" fill="var(--bg)" />
    {Array.from({length:6},(_,i)=>
      <path key={i} d={`M${3+i*4} ${90+i*5} C81 ${131+i*2} 135 ${64+i*9} ${247-i*3} ${108+i*4}`}
        strokeWidth={1.65-i*.12} opacity={1-i*.12}/>)}
  </svg>;
}

function ChapelScene() {
  return <>
    <g fill="var(--bg)">
      <path d="M105 91V62l22 -22 28 5 27 25v23Z"/>
      <path d="M127 40l31 3 29 28 -34 -3Z" />
      <path d="M101 68l26 -28 26 28v22l-52 1Z"/>
      <path d="M95 69l32 -35 32 35m-32 -35l33 4 30 32 -5 1" />
    </g>
    <path d="M127 34V9m-8 8h16m-17 73V79a9 9 0 0 1 18 0v10m-9 -18v18" strokeWidth="2.3"/>
    <path d="M162 86v-9a2.8 2.8 0 1 1 5.6 0v9zm11 1v-9a2.8 2.8 0 1 1 5.6 0v9z" fill="currentColor" fillOpacity=".35"/>
    <circle cx="127" cy="58" r="5" fill="currentColor" fillOpacity=".35"/>
    {[[64,95,.78],[84,94,1.16],[202,97,.93],[219,99,.65]].map(([x,y,s]) =>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
        <path d="M0 0v-11M0 -44l-8 16h4l-7 13h5l-7 8h26l-7 -8h5l-7 -13h4Z"
          fill="var(--bg)"/>
        <path d="M0 -44l-8 16h4l-7 13h5l-7 8H0Z" fill="currentColor" opacity=".24" stroke="none"/>
      </g>)}
  </>;
}

function MusicScene() {
  return <>
    <path d="M173 38v29m-9-20h18" strokeWidth="2.4" />
    <g transform="translate(83 72) rotate(32)">
      <path d="M-4-27C-19-31-23-18-19-9Q-16-3-23 5C-39 36 39 36 23 5Q16-3 19-9C23-18 19-31 4-27Z" fill="var(--bg)" />
      <path d="M-14-23Q-22-18-17-9Q-14-2-21 6Q-30 22 0 26Q-21 18-13 5Q-8-2-13-10Q-17-15-14-23Z" fill="currentColor" stroke="none" opacity=".24" />
      <path d="M-4-10l1-46h6l1 46ZM-3-56l-2-12 5-2 5 2-2 12Z" fill="var(--bg)" />
      <path d="M-7-65h2m10 0h2m-14 5h3m8 0h3M0-55v45M-9 13H9" strokeWidth="2.4" />
      <circle cy="-2" r="9" />
      <circle cy="-2" r="6" fill="currentColor" fillOpacity=".4" />
      <path d="M-2-10v23m4-23v23" strokeWidth="1" />
    </g>
    <g transform="translate(134 51)">
      <path d="M0 0v41m-13 0L0 31l13 10M-3 13h6" strokeWidth="2.2" />
      <g transform="rotate(18)" fill="var(--bg)">
        <path d="M-8-5l27 2v6l-27 2Z" />
        <circle cx="-14" r="8" />
        <path d="M-14-8V8m33-8c12 0 2 24 18 30" />
      </g>
    </g>
    <g strokeWidth="2.3">
      <path d="M62 53V36l15-4v17M62 40l15-4M209 62V46q0 4 7 6" />
      <g fill="currentColor">
        <ellipse cx="58.5" cy="53" rx="3.5" ry="2.5" />
        <ellipse cx="73.5" cy="49" rx="3.5" ry="2.5" />
        <ellipse cx="205.5" cy="62" rx="3.5" ry="2.5" />
      </g>
    </g>
  </>;
}
