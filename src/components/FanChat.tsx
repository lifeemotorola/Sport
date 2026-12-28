"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send } from "lucide-react";

interface ChatMsg {
  id: string;
  author: string;
  message: string;
  createdAt: string;
}

const NAME_KEY = "sportstream_fan_name";

/**
 * Matchday fan chat. Polls GET /api/matches/[id]/chat every 3s (simple and
 * reliable for an MVP; swap the API for SSE/WebSockets at scale — see README).
 */
export function FanChat({ matchId, initialMessages }: { matchId: string; initialMessages: ChatMsg[] }) {
  const [messages, setMessages] = useState<ChatMsg[]>(initialMessages);
  const [author, setAuthor] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setAuthor(localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* storage unavailable */
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/matches/${matchId}/chat`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) setMessages(data.messages);
    } catch {
      /* transient — next poll will retry */
    }
  }, [matchId]);

  useEffect(() => {
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    const name = author.trim() || "Fan";
    if (!message || sending) return;
    setSending(true);
    setError(null);
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch {
      /* ignore */
    }
    const optimistic: ChatMsg = {
      id: `tmp_${Date.now()}`,
      author: name,
      message,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    try {
      const res = await fetch(`/api/matches/${matchId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author: name, message }),
      });
      if (!res.ok) throw new Error("send failed");
      const data = await res.json();
      setMessages((prev) => prev.map((m) => (m.id === optimistic.id ? data.message : m)));
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setDraft(message);
      setError("Could not send — please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 lg:min-h-0 lg:flex-1">
      <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide">
          <MessageCircle className="h-4 w-4 text-emerald-400" /> Matchday Chat
        </h2>
        <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-400">
          {messages.length} messages
        </span>
      </header>

      <div ref={scrollRef} className="thin-scroll max-h-[380px] flex-1 space-y-3 overflow-y-auto px-4 py-4 lg:max-h-none">
        {messages.length === 0 && (
          <p className="pt-8 text-center text-sm text-zinc-500">
            No messages yet — say hello and kick off the conversation. ⚽
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className="text-sm">
            <span className="font-bold text-emerald-300">{m.author}</span>{" "}
            <span className="text-[11px] text-zinc-500">
              {new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(m.createdAt))}
            </span>
            <p className="mt-0.5 break-words text-zinc-200">{m.message}</p>
          </div>
        ))}
      </div>

      <form onSubmit={send} className="border-t border-zinc-800 p-3">
        {error && <p className="mb-2 text-xs font-semibold text-red-400">{error}</p>}
        <input
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          placeholder="Your name (e.g. GoonerGirl)"
          maxLength={40}
          className="mb-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-emerald-500"
        />
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Type a message…"
            maxLength={500}
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" /> Send
          </button>
        </div>
      </form>
    </section>
  );
}
