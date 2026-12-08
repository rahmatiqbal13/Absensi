import { notFound, redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentEmployee } from "@/lib/auth/session";
import { listConversations, listMessages } from "@/lib/chat/actions";
import { ChatFrame } from "../chat-frame";
import { ConversationList } from "../conversation-list";
import { Thread } from "../thread";

export const metadata = { title: "Pesan" };

export default async function PesanThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createServerSupabaseClient();
  const me = await getCurrentEmployee(db);
  if (!me) redirect("/login");

  const [list, msgs] = await Promise.all([listConversations(), listMessages(id)]);
  if (!list.ok) redirect("/pesan");
  // RLS hides threads you are not in, so "not listed" means "not yours".
  const conv = list.items.find((c) => c.id === id);
  if (!conv || !msgs.ok) notFound();

  return (
    <ChatFrame
      list={<ConversationList initial={list.items} viewerIsHr={list.viewerIsHr} activeId={id} />}
      thread={
        <Thread
          key={id}
          conversationId={id}
          title={conv.title}
          subtitle={conv.subtitle}
          myId={me.id}
          readOnly={conv.readOnly}
          initial={msgs.items}
        />
      }
    />
  );
}
