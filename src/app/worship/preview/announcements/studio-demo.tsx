"use client";

import { PreviewContext } from "@/components/preview-context";

import { useLanguage } from "@/components/language-provider";
import { ApprovedSlides } from "../../announcements/approved-slides";
import css from "../../announcements/announcements.module.css";

export function StudioDemo({ abstract = false, layers = false }: { abstract?: boolean; layers?: boolean }) {
  const {locale,t} = useLanguage();
  const ko = locale === "ko";
  return <main className="main-content"><PreviewContext worship /><div className={css.page}>
    <h1>{ko ? "광고 스튜디오 체험" : "Try the slide studio"}</h1>
    <p>{layers ? t("layerDemo") : ko ? "디자인 탭에서 원화 150종을 골라 보세요. 101~150번은 매거진 스타일의 추상 그래픽이에요. 001~084번은 화질을 비교할 수 있어요. AI 제안과 저장·출력은 팀 스튜디오에서 사용할 수 있어요." :
      "Try 150 designs. Explore magazine covers 101–150 or compare detail on 001–084. AI, saving and export are available in the team studio."}</p>
    <ApprovedSlides day="2027-01-03" demo={layers ? "layers" : abstract ? "abstract" : true} initiallyOpen revision={1} confirmed={false}
      refreshing={false} refresh={()=>{}} rows={[
        {phase:"start",category:"",url:"",title:"겨울 수련회",body:"1월 22일 금요일 저녁 7시\n함께 말씀을 나누고 기도해요."},
        layers ? {phase:"start",category:"",url:"https://example.org/",title:"새가족 환영",body:"처음 오신 분을 환영합니다.\n예배 후 웰컴팀과 만나요."} :
        {phase:"end",category:"",url:"https://example.org/",title:"예배운영팀 모집",body:"음향과 카메라로 함께 섬길 분을 기다립니다.\nQR로 신청해 주세요."},
        {phase:"end",category:"",url:"",title:"새해 첫 순모임",body:"예배 후 본당에서 만나요.\n새로운 순원과 함께 새해의 기도 제목을 나눠요."},
      ]}/>
  </div></main>;
}
