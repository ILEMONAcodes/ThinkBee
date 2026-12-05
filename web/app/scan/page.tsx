import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { RequireAccount } from "@/components/auth/require-account";
import { ConversationScreen } from "@/components/assistant/conversation-screen";
import { ScanResult } from "./components/ScanResult";
import "./scan-chat.css";

export default async function ScanPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { scanId, chat, subject } = await searchParams;
  if (typeof scanId !== "string" || !scanId) {
    redirect(subject === "hive" || subject === "crop" ? `/ask?subject=${subject}` : "/ask");
  }
  if (chat === "true") {
    return <RequireAccount><main className="scan-chat-page bg-app text-app-text"><ConversationScreen scanId={scanId} /></main></RequireAccount>;
  }
  const t = await getTranslations("Scan");
  return (
    <RequireAccount>
      <main className="min-h-dvh bg-app px-5 pb-10 pt-[max(20px,env(safe-area-inset-top))] text-app-text md:px-10">
        <div className="mx-auto max-w-3xl">
          <Link href="/records" className="inline-flex min-h-12 items-center gap-2 rounded-pill pr-4 font-semibold text-link hover:underline">
            <ArrowLeft aria-hidden size={20} />
            {t("back")}
          </Link>
          <ScanResult scanId={scanId} />
        </div>
      </main>
    </RequireAccount>
  );
}
