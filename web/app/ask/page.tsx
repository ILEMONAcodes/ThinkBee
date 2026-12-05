"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { RequireAccount } from "@/components/auth/require-account";
import { ConversationScreen } from "@/components/assistant/conversation-screen";
import { BrandLoader } from "@/components/ui/brand-loader";
import "../scan/scan-chat.css";

function AskContent() {
  const params = useSearchParams();
  const threadId = params.get("threadId");
  useEffect(() => {
    if (threadId) return;
    const query = new URLSearchParams(window.location.search);
    if (query.has("threadId")) return;
    query.set("threadId", crypto.randomUUID());
    query.set("new", "true");
    window.history.replaceState(null, "", `/ask?${query}`);
  }, [threadId]);

  if (!threadId) return <BrandLoader className="min-h-dvh" />;
  const subject = params.get("subject");
  return (
    <main className="scan-chat-page bg-app text-app-text">
      <ConversationScreen
        key={threadId}
        threadId={threadId}
        newThread={params.get("new") === "true" ? {
          client_id: threadId,
          farm_id: params.get("farm") || null,
          unit_id: params.get("unit") || null,
        } : undefined}
        subject={subject === "hive" || subject === "crop" ? subject : undefined}
      />
    </main>
  );
}

export default function AskPage() {
  return <RequireAccount><Suspense fallback={<BrandLoader className="min-h-dvh" />}><AskContent /></Suspense></RequireAccount>;
}
