import { redirect } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { listConversations } from "@/lib/chat/actions";
import { ChatFrame } from "./chat-frame";
import { ConversationList } from "./conversation-list";

export const metadata = { title: "Pesan" };

export default async function PesanPage() {
  const r = await listConversations();
  if (!r.ok) {
    if (r.error.startsWith("Sesi")) redirect("/login");
    return (
      <div className="mx-auto max-w-2xl p-4">
        <Alert variant="destructive">
          <AlertDescription>{r.error} Muat ulang halaman.</AlertDescription>
        </Alert>
      </div>
    );
  }
  return <ChatFrame list={<ConversationList initial={r.items} viewerIsHr={r.viewerIsHr} activeId={null} />} thread={null} />;
}
