"use client";

import { newUuid } from "@/lib/browser-compat";
import { useState } from "react";
import { FeedbackPageContent } from "@/components/feedback-workspace";
import type { AdminFeedbackMessage } from "@/lib/types";

const samples: AdminFeedbackMessage[] = [
  {
    id: "sample-new", reporterMemberId: "preview-member", reporterName: "이서진", reporterGroupName: "벨뷰 순",
    category: "bug", title: "휴대폰에서 주보 이전 날짜로 이동하기",
    message: "휴대폰에서 주보를 읽다가 지난 주일 주보로 가는 버튼을 찾기 어려웠어요. 날짜를 누르면 지난 주보도 쉽게 열 수 있으면 좋겠습니다.",
    status: "open", adminNote: "", createdAt: "2026-12-29T02:00:00Z", updatedAt: "2026-12-29T02:00:00Z", resolvedAt: null,
  },
  {
    id: "sample-review", reporterMemberId: "preview-other", reporterName: "한지우", reporterGroupName: "시애틀 순",
    category: "feature", title: "순 일정에 장소를 한 줄로 표시해 주세요",
    message: "캘린더에서 순모임을 찾았을 때 상세 화면으로 들어가지 않고도 장소를 확인하고 싶습니다.",
    status: "reviewing", adminNote: "캘린더 목록에서 장소를 표시하는 방법을 검토하고 있어요.",
    createdAt: "2026-12-28T21:00:00Z", updatedAt: "2026-12-29T01:00:00Z", resolvedAt: null,
  },
  {
    id: "sample-done", reporterMemberId: "preview-member", reporterName: "이서진", reporterGroupName: "벨뷰 순",
    category: "question", title: "홈 화면에 뉴웨이블리 추가하는 방법",
    message: "아이폰에 앱처럼 아이콘을 두고 쓰고 싶어요.",
    status: "resolved", adminNote: "홈 화면 바로가기 아래의 ‘홈 화면에 추가’에서 iPhone 설치 방법을 확인하실 수 있어요.",
    createdAt: "2026-12-27T18:00:00Z", updatedAt: "2026-12-28T21:00:00Z", resolvedAt: "2026-12-28T21:00:00Z",
  },
  {
    id: "sample-hold", reporterMemberId: "preview-other", reporterName: "한지우", reporterGroupName: "시애틀 순",
    category: "other", title: "다음 시즌 안내 한곳에 모아보기",
    message: "다음 시즌 일정이 정해지면 공지를 함께 볼 수 있으면 좋겠습니다.",
    status: "closed", adminNote: "시즌 일정이 정해지면 다시 살펴볼게요.",
    createdAt: "2026-12-26T18:00:00Z", updatedAt: "2026-12-27T21:00:00Z", resolvedAt: "2026-12-27T21:00:00Z",
  },
];

export function FeedbackPreview({ member, empty, fail = false }: { member: boolean; empty: boolean; fail?: boolean }) {
  const [messages, setMessages] = useState(() => empty ? [] : member
    ? samples.filter(message => message.reporterMemberId === "preview-member") : samples);

  return <FeedbackPageContent user={{ role: member ? "member" : "admin" }} adminFeedbackMessages={messages}
    createAction={async (_, form) => {
      if (fail) throw new Error("Synthetic feedback failure");
      const now = new Date().toISOString();
      const message: AdminFeedbackMessage = {
        id: newUuid(), reporterMemberId: "preview-member", reporterName: "이서진", reporterGroupName: "벨뷰 순",
        category: form.get("category") as AdminFeedbackMessage["category"], title: String(form.get("title")).trim(),
        message: String(form.get("message")).trim(), status: "open", adminNote: "", resolvedAt: null, createdAt: now, updatedAt: now,
      };
      setMessages(current => [message, ...current]);
      return { ok: true, message: "미리보기" };
    }}
    updateAction={async (_, form) => {
      const status = form.get("status") as AdminFeedbackMessage["status"];
      setMessages(current => current.map(message => message.id === form.get("id")
        ? { ...message, status, adminNote: String(form.get("adminNote")).trim() }
        : message));
      return { ok: true, message: "미리보기" };
    }} />;
}
