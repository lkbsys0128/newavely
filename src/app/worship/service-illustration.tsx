/** Single-colour chapel vignette for the service team masthead. */
export function ServiceIllustration() {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 250 136" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <g opacity=".55" strokeWidth="1.2">
      <path d="M34 81Q49 66 58 70T85 66L113 77M168 86L198 68Q205 63 212 69L242 86" />
      <path d="M43 47q5 -3 10 2q3 -7 9 -7M62 32q4 -2 8 2q2 -5 7 -5" />
    </g>
    <circle cx="173" cy="53" r="24" fill="currentColor" fillOpacity=".12" strokeWidth="1.2"/>
    <path opacity=".65" strokeWidth="1.2" d="M173 14v8m-17 -2l3 6m-17 3l6 5m43 -16l-4 7m17 4l-6 5m15 12l-8 1m7 10h-6"/>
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
    <path d="M28 98Q110 79 235 97" fill="var(--bg)" />
    {Array.from({length:6},(_,i)=>
      <path key={i} d={`M${3+i*4} ${90+i*5} C81 ${131+i*2} 135 ${64+i*9} ${247-i*3} ${108+i*4}`}
        strokeWidth={1.65-i*.12} opacity={1-i*.12}/>)}
  </svg>;
}
