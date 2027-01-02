import { gifts } from "./catalog";
import css from "./room.module.css";

export function Figure({ id }: { id: number }) {
  const [x, y, w, h] = gifts[id].box;
  return <span className={css.art} aria-hidden="true" style={{
    backgroundImage: "url(/newave/clay/" + Math.floor(id / 30) + ".webp)",
    backgroundPosition: (100 * x / (1374 - w)) + "% " + (100 * y / (1145 - h)) + "%",
    backgroundSize: 137400 / w + "% " + 114500 / h + "%",
    width: Math.min(100, 100 * w / h) + "%", height: Math.min(100, 100 * h / w) + "%",
  }} />;
}

export function nameOf(id: number, en: boolean) {
  return en ? gifts[id].en : gifts[id].name;
}
