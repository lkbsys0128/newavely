"use client";

import { useLanguage } from "@/components/language-provider";
import { coverFrame, scenes, type Cover } from "./layer-cover";
import type { Slide } from "./slide-design";
import css from "./slide-output.module.css";
import ui from "./announcement-ui.module.css";

export function CoverTools({ slide, edit }: { slide: Slide; edit: (patch: Partial<Slide>) => void }) {
  const {t} = useLanguage();
  const frame = slide.frame;
  const cover = frame?.cover;
  const labels = { friends: t("layerFriends"), lake: t("layerLake"), dove: t("layerDove"),
    hands:t("layerHands"), bloom:t("layerBloom"), city:t("layerCity"), bow:t("layerBow") };
  function update(changes: Partial<Cover>) {
    if (cover && frame) edit({frame:{...frame,cover:{...cover,...changes}}});
  }

  return <div className={css.coverTools}>
    <strong>{t("layerHead")}</strong>
    <div className={css.coverChoices} role="group" aria-label={t("layerScene")}>
      {scenes.map(scene => <button type="button" key={scene} aria-pressed={cover?.scene === scene}
        onClick={() => {
          if (cover?.scene === scene) return;
          const next = coverFrame(scene, !!slide.url);
          if (cover && cover.text !== coverFrame(cover.scene, !!slide.url).cover?.text) next.cover.text = cover.text;
          edit({frame:next});
        }}>{labels[scene]}</button>)}
    </div>
    {!cover ? <small>{t("layerHint")}</small> : <>
      <label>{t("layerText")}
        <input type="text" maxLength={32} value={cover.text} onChange={e=>update({text:e.target.value})} />
      </label>
      <label>{t("layerFont")}
        <select value={cover.face} onChange={e=>update({face:e.target.value as Cover["face"]})}>
          <option value="poster">Archivo</option>
          <option value="italic">Instrument Serif</option>
          <option value="bold">Pretendard</option>
          <option value="jalnan">{t("layerJalnan")}</option>
        </select>
      </label>
      <div className={css.fields}>
        <label>{t("layerInk")}<input type="color" value={cover.color} onChange={e=>update({color:e.target.value})}/></label>
        <label>{t("layerSky")}<input type="color" value={cover.sky} onChange={e=>update({sky:e.target.value})}/></label>
      </div>
      {(["size","overlap"] as const).map(key=>{
        const label = key==="size" ? t("layerSize") : t("layerOverlap");
        return <label className={css.slider} key={key}>
          <span>{label}<b>{cover[key]}%</b></span>
          <input type="range" aria-label={label} min={key==="size"?50:0} max={100}
            value={cover[key]} onChange={e=>update({[key]:Number(e.target.value)})}/>
        </label>;
      })}
      <label className={css.check}><input type="checkbox" checked={cover.front}
        onChange={e=>update({front:e.target.checked})}/>{t("layerFront")}</label>
      <small>{t("layerNote")}</small>
      <div className={css.actions}>
        <button type="button" className={ui.textAction} onClick={()=>edit({frame:coverFrame(cover.scene,!!slide.url)})}>{t("layerReset")}</button>
        <button type="button" className={ui.textAction} onClick={()=>edit({frame:undefined})}>{t("layerOff")}</button>
      </div>
    </>}
  </div>;
}
