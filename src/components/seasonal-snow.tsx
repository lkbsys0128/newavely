import type { CSSProperties } from "react";

export function SeasonalSnow() {
  return <div className="seasonal-snow" aria-hidden="true">{Array.from({ length: 28 }, (_, index) => (
    <i key={index} style={{
      "--snow-x": `${(index * 37 + 11) % 100}%`,
      "--snow-size": `${2 + index % 4}px`,
      "--snow-duration": `${18 + index % 13}s`,
      "--snow-delay": `${-(index * 7 % 30)}s`,
      "--snow-drift": `${(index % 2 ? 1 : -1) * (12 + index % 24)}px`,
    } as CSSProperties} />
  ))}</div>;
}
