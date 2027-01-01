import { suggest, type Slide } from "../app/worship/announcements/slide-design";
import { render } from "../app/worship/announcements/studio-render";
import type { PosterPlan } from "../lib/poster-plan";

export async function paintBulletin(canvas: HTMLCanvasElement, subject: string, title: string, body: string, day: string,
  plan?: PosterPlan) {
  if (!day) return false;
  const slide: Slide = { title, body, artId: plan?.artId, theme: plan?.theme ?? suggest(subject), composition: plan?.composition,
    // Keep the selected artwork and its original typography on published designs.
    typography: plan ? undefined : "bulletin",
    photo: plan?.background, url: "", posterDay: day, phase: "start", review: false, checked: false };
  if (await render(canvas, slide, false, null, false, "light")) return true;
  return render(canvas, { ...slide, body: /[가-힣]/.test(title) ? "자세한 내용 보기" : "View details" }, false, null, false, "light");
}
