import { LocalizedText } from "@/components/language-provider";
import { MemberName } from "@/components/member-name";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { GuestCover } from "@/components/member-space/navigation";
import { PublicWeeklyEdition } from "@/components/public-weekly-edition";
import { WeeklyEditionLink } from "@/components/weekly-edition";
import { ErrorPanel } from "@/components/error-panel";
import { OnboardingPanel } from "@/components/onboarding-panel";
import { SetupPanel } from "@/components/setup-panel";
import type { AppPageData, PageHeaderData } from "@/lib/app-page-data";
import { isActionableLinkRequest } from "@/lib/member-link-requests";
import { hasPermission } from "@/lib/rbac";

export function AppPageGate<T extends PageHeaderData>({
  data,
  children,
  authPanel,
  showFeedbackAlerts = true,
}: {
  data: AppPageData<T>;
  children: (data: T) => ReactNode;
  authPanel?: ReactNode;
  showFeedbackAlerts?: boolean;
}) {
  if (data.status === "setup") {
    return <SetupPanel />;
  }

  if (data.status === "auth") {
    return (
      <main className="main-content">
        {authPanel ?? <GuestCover edition={
          <Suspense fallback={<WeeklyEditionLink state="loading" />}><PublicWeeklyEdition /></Suspense>
        } />}
      </main>
    );
  }

  if (data.status === "error") {
    return <ErrorPanel code={data.errorCode ?? "unavailable"} reference={data.reference} />;
  }

  if (data.status === "onboarding") {
    return (
      <OnboardingPanel
        user={data.user}
        memberLinkRequests={data.memberLinkRequests}
      />
    );
  }

  return (
    <main className="main-content management-content">
      <AdminNotificationBar data={data} showFeedbackAlerts={showFeedbackAlerts} />
      {children(data)}
    </main>
  );
}

function AdminNotificationBar({ data, showFeedbackAlerts }: { data: PageHeaderData; showFeedbackAlerts: boolean }) {
  if (!hasPermission(data.user.role, "roles:manage")) return null;

  const pendingLinkRequests = data.memberLinkRequests.filter(isActionableLinkRequest);
  const activeFeedbackMessages = showFeedbackAlerts ? data.adminFeedbackMessages.filter(
    (message) => message.status === "open" || message.status === "reviewing",
  ) : [];
  if (pendingLinkRequests.length === 0 && activeFeedbackMessages.length === 0) return null;
  return (
    <details className="notification-bar">
      <summary>
        <span>
          {pendingLinkRequests.length > 0 ? <>{pendingLinkRequests.length}<LocalizedText id="uiPendingLinks" /></> : ""}
          {pendingLinkRequests.length > 0 && activeFeedbackMessages.length > 0 ? " · " : ""}
          {activeFeedbackMessages.length > 0 ? <>{activeFeedbackMessages.length}<LocalizedText id="uiPendingFeedback" /></> : ""}
          <LocalizedText id="uiWaiting" />
        </span>
        <strong><LocalizedText id="uiReview" /></strong>
      </summary>
      <div className="notification-list">
        {pendingLinkRequests.slice(0, 5).map((request) => (
          <article className="notification-item" key={request.id}>
            <strong>{request.requesterMemberId && (request.requesterStatus === "active" || request.requesterStatus === "care")
                    ? <MemberName id={request.requesterMemberId} name={request.requesterName} /> : request.requesterName}</strong>
            <span>
              {request.requesterEmail || <LocalizedText id="uiNoEmail" />} → {request.targetMemberId ? <MemberName id={request.targetMemberId} name={request.targetName} /> : request.targetName}
            </span>
          </article>
        ))}
        {pendingLinkRequests.length > 0 ? (
          <Link className="secondary-button" href="/permissions#link-requests">
            <LocalizedText id="uiManageRequests" />
          </Link>
        ) : null}
        {activeFeedbackMessages.slice(0, 5).map((message) => (
          <article className="notification-item" key={message.id}>
            <strong>{message.title}</strong>
            <span>
              <MemberName name={message.reporterName} /> · {message.status === "open" ? <LocalizedText id="uiReceived" /> : <LocalizedText id="uiReviewing" />}
            </span>
          </article>
        ))}
        {activeFeedbackMessages.length > 0 ? (
          <Link className="secondary-button" href="/feedback#feedback-list">
            <LocalizedText id="uiFeedbackInbox" />
          </Link>
        ) : null}
      </div>
    </details>
  );
}
