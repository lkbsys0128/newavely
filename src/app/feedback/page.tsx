import { AppPageGate } from "@/components/app-page-gate";
import { FeedbackPageContent } from "@/components/feedback-workspace";
import { getAppPageData } from "@/lib/app-page-data";
import { hasPermission } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function FeedbackPage({searchParams}: {searchParams:Promise<{skill?:string; status?:string; p?:string}>}) {
  const {skill,status,p}=await searchParams;
  const filter=status==="active" || status==="finished" || status==="all" ? status : undefined;
  const parsed=Number(p);
  const page=Number.isSafeInteger(parsed) && parsed>=0 && parsed<=10000 ? parsed : 0;
  const data = await getAppPageData({ page: "feedback", feedbackWindow:{filter,page} });

  return (
    <AppPageGate data={data} showFeedbackAlerts={false}>
      {(readyData) => (
        <FeedbackPageContent
          user={readyData.user}
          hostSkillRequest={skill==="host"}
          adminFeedbackMessages={readyData.feedbackInbox.slice(0,50)}
          pageWindow={{filter:filter ?? (hasPermission(readyData.user.role,"roles:manage")?"active":"all"),
            page, more:readyData.feedbackInbox.length>50}}
        />
      )}
    </AppPageGate>
  );
}
