import { PreviewContext } from "@/components/preview-context";
import { CommunityHome } from "@/components/community-home";
import { WebBulletinDocument } from "@/components/web-bulletin";
import { emptyBulletinContent, newBulletinRow } from "@/lib/bulletin-content";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { homeAnnouncements, homeUpcomingEvents, projectHomeBulletin } from "@/lib/community-home";
import { getHomeShortcuts, getVisibleNavItems } from "@/lib/navigation";

// Preview only. Both screens share one synthetic edition and stable row IDs.
export function HomeDemo({ reader }: { reader: boolean }) {
  const today = pacificCalendarToday();
  const start = new Date(today + "T12:00:00Z");
  const offset = (days: number) => new Date(start.getTime() + days * 86400000).toISOString().slice(0, 10);
  const day = offset(-start.getUTCDay());
  const content = emptyBulletinContent();
  for (const section of content.sections) for (const row of section.rows) row.person = "";
  const notice = (id: string, title: string, english: string, body: string, translation: string) => ({
    ...newBulletinRow(title), id, body, en: { title: { source: title, value: english }, body: { source: body, value: translation } },
  });
  const retreat = notice("sheet-0-row-1", "겨울 수련회 참가 신청", "Winter Retreat Registration",
    "함께 예배하고 교제하는 겨울 수련회에 초대합니다. 예배 후 로비에서 신청해 주세요.",
    "Join us for a winter retreat. Sign up in the lobby after worship.");
  const service = notice("service", "연합예배 장소 안내", "Joint Worship Location",
    "이번 주 연합예배는 본당에서 드립니다.", "Join us in the main sanctuary this Sunday.");
  const groups = notice("groups", "새로운 순과의 첫 만남", "Meet Your New Small Group",
    "예배 후 테이블에 있는 순 이름을 확인하고 함께 모여 주세요.", "Find your group at its table after worship.");
  content.sections[1].rows = [{...retreat, announcementPriority:"deadline", deadlineDate:offset(3)},
    {...service, announcementPriority:"important"},groups];
  content.sections[3].rows = [{...groups, id:"meeting-date",schedule:{date:offset(4),time:"15:30",allDay:false,sourceId:groups.id}}];
  const title = "뉴웨이브 주일예배";
  if (reader) return <main className="main-content"><PreviewContext worship /><WebBulletinDocument mainTitle title={title} date={day} content={content} /></main>;
  const bulletin = projectHomeBulletin({published:true, event_date:day, title, content});
  return <CommunityHome previewContext={<PreviewContext worship />} today={today} widgets={{memberId:"weekly-wave-demo",teams:[],attendance:null,workShortcuts:getHomeShortcuts("member",getVisibleNavItems("member",[],true))}}
    edition={bulletin && {date:day,title:bulletin.title}} editionState="ready"
    announcements={homeAnnouncements(bulletin, today)}
    events={homeUpcomingEvents([],bulletin?.calendar ?? null,today)}
    bulletinHref="/worship/preview/announcements?view=reader"
    notes={[]} birthdays={{month:Number(today.slice(5,7)),members:[]}} showCommunity />;
}
