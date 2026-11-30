"use client";

import { ConversationScreen } from "@/components/assistant/conversation-screen";

export function ScanChat({ scanId }: { scanId: string }) { return <ConversationScreen key={scanId} scanId={scanId} />; }
