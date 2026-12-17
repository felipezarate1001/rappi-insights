import type { Metadata } from "next";
import { ChatPanel } from "@/components/chat/ChatPanel";

export const metadata: Metadata = { title: "Asistente IA" };

export default function AssistantPage() {
  return <ChatPanel variant="page" />;
}
