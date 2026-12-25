"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { ArrowUp, Check, History, Mic, RotateCcw, Square, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { LogoMark } from "@/components/logo";
import { cn } from "@/lib/utils";
import { listen, speechRecognizer, takePendingAsk, type Recognizer } from "@/lib/speech";

// Anthropic-format history, kept as the server returns it so tool results carry over between turns.
type Block = { type: string; text?: string; name?: string; [k: string]: unknown };
type Message = { role: "user" | "assistant"; content: string | Block[] };
type Step = { tool: string; ok: boolean };
type Turn = { role: "user" | "assistant"; text: string; steps?: Step[] };

const STORE = "timeiq-assistant-v1";
// Past chats, kept in this browser per account (the conversation itself never leaves TimeIQ's API otherwise).
const HISTORY = "timeiq-assistant-history:";
const MAX_CHATS = 20;
type Chat = { id: string; title: string; at: number; history: Message[]; steps: Step[][] };
const noop = () => () => {};
// Keys in the "assistant" messages; "paste" fills the box instead of sending.
const SUGGESTIONS = ["freeThisWeek", "tomorrow", "findTime", "paste"] as const;

/** Held calls that name a new meeting; its title can be changed on the confirm card. */
const TITLED = ["book_meeting", "find_time_with"];
const titleOf = (b: Block) => String((b.input as { title?: string } | undefined)?.title ?? "");

/** The history with the titles typed on the card, in the held calls and in the card's text. */
function retitled(history: Message[], titles: Record<string, string>): Message[] {
  const last = history[history.length - 1];
  if (last?.role !== "assistant" || !Array.isArray(last.content)) return history;
  let content = last.content;
  for (const call of last.content) {
    const title = titles[String(call.id)]?.trim();
    if (call.type !== "tool_use" || !title) continue;
    content = content.map((b) =>
      b === call ? { ...b, input: { ...(b.input as object), title } }
        : b.type === "text" && titleOf(call) ? { ...b, text: b.text?.replace(`\u201c${titleOf(call)}\u201d`, () => `\u201c${title}\u201d`) }
          : b);
  }
  return [...history.slice(0, -1), { ...last, content }];
}

/** The visible conversation: user text, and each assistant reply with the tools it used. */
function turnsFrom(history: Message[], stepsByReply: Step[][]): Turn[] {
  const turns: Turn[] = [];
  history.forEach((m, i) => {
    if (m.role === "user" && typeof m.content === "string") turns.push({ role: "user", text: m.content });
    const next = history[i + 1];
    const endsTurn = m.role === "assistant" && (!next || (next.role === "user" && typeof next.content === "string"));
    if (endsTurn && Array.isArray(m.content)) {
      const text = m.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      turns.push({ role: "assistant", text });
    }
  });
  // Matched from the newest reply back: the server drops the oldest turns of a long chat, and the steps of those go with them.
  const replies = turns.filter((turn) => turn.role === "assistant");
  replies.forEach((turn, i) => { turn.steps = stepsByReply[stepsByReply.length - replies.length + i]; });
  return turns;
}

/** Light formatting for replies: paragraphs, "- " bullets and **bold**. */
function Reply({ text }: { text: string }) {
  const bold = (s: string, key: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong> : part,
    );
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2.5">
      {blocks.map((block, b) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
          return (
            <ul key={b} className="space-y-1 pl-4 list-disc marker:text-[hsl(var(--brand))]">
              {lines.map((l, i) => <li key={i}>{bold(l.replace(/^\s*[-•]\s+/, ""), `${b}-${i}`)}</li>)}
            </ul>
          );
        }
        return <p key={b}>{lines.map((l, i) => <span key={i}>{i > 0 && <br />}{bold(l, `${b}-${i}`)}</span>)}</p>;
      })}
    </div>
  );
}

function saved(userId: string | null | undefined): { id: string; history: Message[]; steps: Step[][] } {
  // Kept for this tab, so a reload or a trip to Calendars doesn't lose the conversation; only for the account that had it.
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) || "null");
    if (userId && s?.userId === userId && Array.isArray(s?.history)) return { id: s.id || newId(), history: s.history, steps: Array.isArray(s.steps) ? s.steps : [] };
  } catch { /* storage blocked: start fresh */ }
  return { id: newId(), history: [], steps: [] };
}

const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

function loadChats(userId: string | null | undefined): Chat[] {
  if (!userId) return [];
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY + userId) || "[]");
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function storeChats(userId: string | null | undefined, chats: Chat[]) {
  if (!userId) return;
  try { localStorage.setItem(HISTORY + userId, JSON.stringify(chats.slice(0, MAX_CHATS))); } catch { /* full or blocked: skip */ }
}

// Rendered only in the browser: the dashboard shows a loader until its data arrives.
export function AssistantChat({ firstName }: { firstName?: string | null }) {
  const t = useTranslations("assistant");
  const locale = useLocale();
  const { getToken, userId } = useAuth();
  const [chatId, setChatId] = useState(() => saved(userId).id);
  const [history, setHistory] = useState<Message[]>(() => saved(userId).history);
  const [steps, setSteps] = useState<Step[][]>(() => saved(userId).steps);
  const [showHistory, setShowHistory] = useState(false);
  const [chats, setChats] = useState<Chat[]>([]);
  const historyPanel = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const canListen = useSyncExternalStore(noop, () => Boolean(speechRecognizer()), () => false);
  const recognizer = useRef<Recognizer | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (userId) try { sessionStorage.setItem(STORE, JSON.stringify({ userId, id: chatId, history, steps })); } catch { /* ignore */ }
    if (history.length) bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    // Every finished turn updates this chat in the history, newest first.
    const first = history.find((m) => m.role === "user" && typeof m.content === "string");
    if (first && history[history.length - 1]?.role === "assistant") {
      const chat: Chat = { id: chatId, title: String(first.content).slice(0, 80), at: Date.now(), history, steps };
      storeChats(userId, [chat, ...loadChats(userId).filter((c) => c.id !== chatId)]);
    }
  }, [chatId, history, steps, userId]);

  // The history panel closes on Escape or a click outside it.
  useEffect(() => {
    if (!showHistory) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setShowHistory(false);
    const onClick = (e: MouseEvent) => {
      if (!historyPanel.current?.contains(e.target as Node)) setShowHistory(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [showHistory]);

  // Grow the box with what's typed or said.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  const send = useCallback(async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    recognizer.current?.stop();
    const next: Message[] = [...retitled(history, titles), { role: "user", content: message }];
    setHistory(next);
    setDraft("");
    setError(null);
    setBusy(true);
    try {
      const token = await getToken();
      const res = await apiFetch<{ messages: Message[]; steps: Step[] }>("/api/me/assistant", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: next, confirm_cards: true }),
      });
      setHistory(res.messages);
      // Typed over a waiting card: the server folds the card into this reply, so their steps share one entry.
      const before = history[history.length - 1];
      const overCard = before?.role === "assistant" && Array.isArray(before.content) && before.content.some((b) => b.type === "tool_use");
      setSteps((s) => (overCard ? [...s.slice(0, -1), [...(s[s.length - 1] ?? []), ...res.steps]] : [...s, res.steps]));
    } catch (e) {
      setHistory(history);
      setDraft(message);
      setError(e instanceof Error ? e.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }, [busy, getToken, history, t, titles]);

  // The last reply's emails or calendar changes wait for this answer (the server holds them).
  const held = (() => {
    const last = history[history.length - 1];
    return last?.role === "assistant" && Array.isArray(last.content) && last.content.some((b) => b.type === "tool_use");
  })();

  async function decide(decision: "confirm" | "cancel") {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const token = await getToken();
      const res = await apiFetch<{ messages: Message[]; steps: Step[] }>("/api/me/assistant", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: retitled(history, titles), decision, confirm_cards: true }),
      });
      setHistory(res.messages);
      // Same reply as the card, so its steps join the card's.
      setSteps((s) => [...s.slice(0, -1), [...(s[s.length - 1] ?? []), ...res.steps]]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  // A request typed on the homepage before signing up: ask it now.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const pending = takePendingAsk();
    // after this render, so the effect itself never sets state
    if (pending) setTimeout(() => void send(pending), 0);
  }, [send]);

  function toggleMic() {
    if (listening) { recognizer.current?.stop(); return; }
    recognizer.current = listen(
      draft,
      setDraft,
      () => { setListening(false); recognizer.current = null; input.current?.focus(); },
      (error) => { if (error === "not-allowed") setError(t("micBlocked")); },
    );
    if (recognizer.current) setListening(true);
  }

  function reset() {
    recognizer.current?.stop();
    setChatId(newId()); setHistory([]); setSteps([]); setDraft(""); setError(null);
  }

  function openChat(chat: Chat) {
    recognizer.current?.stop();
    setChatId(chat.id); setHistory(chat.history); setSteps(chat.steps); setDraft(""); setError(null);
    setShowHistory(false);
  }

  function clearHistory() {
    storeChats(userId, []);
    setChats([]);
  }

  const historyButton = (
    <div ref={historyPanel} className="relative">
      <button
        type="button"
        onClick={() => { setChats(loadChats(userId)); setShowHistory((v) => !v); }}
        disabled={busy}
        aria-label={t("history")}
        aria-expanded={showHistory}
        title={t("history")}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
      >
        <History className="h-4 w-4" />
      </button>
      {showHistory && (
        <div role="dialog" aria-label={t("history")} className="absolute right-0 top-10 z-20 w-72 max-w-[80vw] rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg">
          {chats.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">{t("noHistory")}</p>
          ) : (
            <>
              <ul className="max-h-80 overflow-y-auto">
                {chats.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openChat(c)}
                      className={cn("w-full rounded-lg px-3 py-2 text-left transition hover:bg-muted", c.id === chatId && "bg-muted")}
                    >
                      <span className="block truncate text-sm">{c.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(c.at)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={clearHistory} className="mt-1 w-full rounded-lg px-3 py-2 text-left text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground">
                {t("clearHistory")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );

  const turns = turnsFrom(retitled(history, titles), steps);
  const last = history[history.length - 1];
  const naming = held && Array.isArray(last.content) ? last.content.filter((b) => b.type === "tool_use" && TITLED.includes(String(b.name))) : [];
  const empty = turns.length === 0;

  return (
    <section aria-label={t("title")} className="rounded-[var(--bw-r-tray)] bg-[var(--bw-base)]">
      <div className={cn("px-5 sm:px-7", empty ? "pt-7 pb-2" : "pt-5")}>
        {empty ? (
          <div className="relative">
            <div className="absolute -right-2 -top-3">{historyButton}</div>
            <h2 className="pr-7 text-2xl sm:text-3xl font-extrabold tracking-[-0.03em]">
              {firstName ? t("headingName", { name: firstName }) : t("heading")}
            </h2>
            <p className="mt-1.5 text-muted-foreground">
              {t("intro")}
            </p>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-medium text-muted-foreground">{t("title")}</p>
            <div className="flex items-center gap-3">
              <button type="button" onClick={reset} disabled={busy} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground disabled:opacity-50">
                <RotateCcw className="h-3.5 w-3.5" /> {t("newChat")}
              </button>
              {historyButton}
            </div>
          </div>
        )}
      </div>

      {!empty && (
        <div className="max-h-[56vh] overflow-y-auto px-5 sm:px-7 py-4 space-y-5" aria-live="polite">
          {turns.map((turn, i) =>
            turn.role === "user" ? (
              <div key={i} className="flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-[var(--bw-r-block)] bg-[var(--bw-ink)] px-4 py-2.5 text-white [overflow-wrap:anywhere]">{turn.text}</p>
              </div>
            ) : (
              <div key={i} className="flex gap-3">
                <LogoMark className="mt-0.5 h-7 w-7 shrink-0 text-foreground" />
                <div className="min-w-0 flex-1 text-[15px] leading-relaxed [overflow-wrap:anywhere]">
                  {turn.steps?.some((s) => s.ok) && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {/* Only what worked: a refused Confirm must not read "Booked the meeting". */}
                      {[...new Set(turn.steps.filter((s) => s.ok).map((s) => s.tool))].map((tool) => (
                        <span key={tool} className="rounded-full bg-[var(--bw-ground)] px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                          {t.has(`steps.${tool}` as Parameters<typeof t>[0]) ? t(`steps.${tool}` as Parameters<typeof t>[0]) : tool.replaceAll("_", " ")}
                        </span>
                      ))}
                    </div>
                  )}
                  {held && i === turns.length - 1 ? (
                    <div className="rounded-[var(--bw-r-block)] p-4 bg-[var(--bw-ground)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)]">
                      <Reply text={turn.text} />
                      {naming.map((b) => (
                        <label key={String(b.id)} className="mt-4 block text-sm text-muted-foreground">
                          {t("meetingTitle")}
                          <input
                            value={titles[String(b.id)] ?? titleOf(b)}
                            onChange={(e) => setTitles({ ...titles, [String(b.id)]: e.target.value })}
                            maxLength={200}
                            disabled={busy}
                            className="mt-1 block w-full rounded-lg border bg-card px-3 py-2 text-[15px] text-foreground outline-none focus:border-foreground/40"
                          />
                        </label>
                      ))}
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button type="button" onClick={() => decide("confirm")} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition disabled:opacity-50">
                          <Check className="h-4 w-4" /> {t("confirm")}
                        </button>
                        <button type="button" onClick={() => decide("cancel")} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-50">
                          <X className="h-4 w-4" /> {t("cancel")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <Reply text={turn.text} />
                  )}
                </div>
              </div>
            ),
          )}
          {busy && (
            <div className="flex items-center gap-3 text-muted-foreground">
              <LogoMark className="h-7 w-7 shrink-0 text-foreground animate-pulse" />
              <span className="text-sm">{t("working")}</span>
            </div>
          )}
          <div ref={bottom} />
        </div>
      )}

      <form
        className="p-3 sm:p-4"
        onSubmit={(e) => { e.preventDefault(); send(draft); }}
      >
        <div className={cn(
          "flex items-end gap-2 rounded-[var(--bw-r-block)] px-3 py-2 transition bg-[var(--bw-ground)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)] focus-within:shadow-[inset_0_0_0_1.5px_var(--bw-ink),inset_0_-3px_0_var(--bw-ink)]",
          listening && "shadow-[inset_0_0_0_1.5px_var(--bw-ink),inset_0_-3px_0_var(--bw-ink)]",
        )}>
          <textarea
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); }
            }}
            rows={1}
            placeholder={listening ? t("listening") : t("placeholder")}
            aria-label={t("messageLabel")}
            className="max-h-[200px] min-h-[40px] flex-1 resize-none !border-0 bg-transparent px-1 py-2 text-[15px] !shadow-none outline-none placeholder:text-muted-foreground"
          />
          {canListen && (
            <button
              type="button"
              onClick={toggleMic}
              aria-label={listening ? t("stopListening") : t("talk")}
              aria-pressed={listening}
              className={cn(
                "mb-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition",
                listening ? "bg-[var(--bw-ink)] text-white" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
            </button>
          )}
          <button
            type="submit"
            disabled={!draft.trim() || busy}
            aria-label={t("send")}
            className="mb-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bw-ink)] text-white transition disabled:opacity-30"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        </div>
        {error && <p role="alert" className="mt-2 px-1 text-sm text-red-600">{error}</p>}
        {empty && (
          <div className="mt-3 flex flex-wrap gap-2 px-1">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => (s === "paste" ? (setDraft(`${t("pastePrefix")}\n`), input.current?.focus()) : send(t(`suggestions.${s}`)))}
                className="rounded-full px-3 py-1.5 text-sm text-[var(--bw-ink)] transition hover:bg-[var(--bw-line)] bg-[var(--bw-ground)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)]"
              >
                {t(`suggestions.${s}`)}
              </button>
            ))}
          </div>
        )}
      </form>
    </section>
  );
}
