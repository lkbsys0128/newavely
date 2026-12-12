/** Static brand artwork, not an interactive control or a replacement for the logo. */
export function WaveLine() {
  return <svg className="wave-line" viewBox="0 0 600 92" fill="none" aria-hidden="true" focusable="false">
    {[0, 1, 2, 3, 4, 5].map(line => <path key={line}
      d={`M1 ${20 + line * 10} C110 ${-18 + line * 10}, 170 ${78 + line * 4}, 300 ${40 + line * 7} S490 ${10 + line * 8}, 599 ${30 + line * 10}`}
      stroke="currentColor" strokeWidth="1" opacity={.25 + line * .1} />)}
  </svg>;
}
