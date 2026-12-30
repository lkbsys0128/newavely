import { AppPageGate } from "@/components/app-page-gate";
import { FeedbackPageContent } from "@/components/feedback-workspace";
import { getAppPageData } from "@/lib/app-page-data";

export const dynamic = "force-dynamic";

export default async function FeedbackPage() {
  const data = await getAppPageData({ page: "feedback" });

  return (
    <AppPageGate data={data} showFeedbackAlerts={false}>
      {(readyData) => (
        <FeedbackPageContent
          user={readyData.user}
          adminFeedbackMessages={readyData.feedbackInbox}
        />
      )}
    </AppPageGate>
  );
}
