// Renders the reusable portfolio assistant as a card on Simple and an observability-rich CLI in After Hours.
// It owns bounded history, local slash commands, SSE decoding, cancellation, runtime metadata, and focus restoration.
import { useEffect, useMemo, useRef, useState } from "react";
import styles from "../styles/AboutChat.module.css";
import { collectVisitorDeviceInfo } from "../lib/system-info";
import { getSessionActivity, trackInteraction } from "../lib/visitor-analytics";
import { isVisitorInfoQuestion } from "../lib/visitor-question.mjs";

const suggestions = [
  "What are you building at Upliance?",
  "How is this website built?",
  "How does this assistant stream replies?",
  "What do you know about me?",
];
const initialMessage = { role: "assistant", text: "Hi! Ask me about Vikram’s work or how this website and assistant are built.", mode: "intro" };
const cliInitialMessage = { role: "system", text: "portfolio-ai ready · grounded résumé and repository context loaded", mode: "intro" };
const defaultRuntime = { model: "gemini-3.1-flash-lite", providerConfigured: null, masterPrompt: "Loading server-owned master prompt…", maxOutputTokens: 700, temperature: 0.4, historyLimit: 8, transport: "SSE" };

const tokenValue = value => Number.isFinite(value) ? value.toLocaleString() : "n/a";
const timeValue = value => Number.isFinite(value) ? `${Math.round(value)} ms` : "n/a";
const SLASH_COMMANDS = [
  { cmd: "/help", desc: "list CLI commands" },
  { cmd: "/prompt", desc: "print master prompt" },
  { cmd: "/model", desc: "active model & transport" },
  { cmd: "/temp", desc: "set temperature (0.1–1.0)" },
  { cmd: "/trace", desc: "toggle raw SSE trace" },
  { cmd: "/stats", desc: "session token counts" },
  { cmd: "/clear", desc: "reset session" },
];

function cachedCardMeta(text, promptText = "") {
  const combined = `${promptText} ${text}`.toLowerCase();
  if (/\bupliance\b/.test(combined)) {
    return { badge: "FALLBACK · UPLIANCE", tags: ["AI Cooking", "Voice UI", "Product Eng"] };
  }
  if (/\bstream|sse|server-sent|token\b/.test(combined)) {
    return { badge: "FALLBACK · STREAMING", tags: ["SSE", "Gemini Flash-Lite", "AbortController"] };
  }
  if (/\bvisitor|browser|ip|location|city|device\b/.test(combined)) {
    return { badge: "FALLBACK · TELEMETRY", tags: ["Server Headers", "Client Info", "Session Log"] };
  }
  if (/\bthree\.?js|3d|room|website|next\.?js|portfolio\b/.test(combined)) {
    return { badge: "FALLBACK · ARCHITECTURE", tags: ["Next.js", "Three.js / R3F", "MongoDB"] };
  }
  return { badge: "FALLBACK · RÉSUMÉ", tags: ["Instant Reply", "Grounded Profile"] };
}

function renderInline(text, keyPrefix) {
  const parts = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+|\/(?:city|cars|cat|after-hours|simple)(?=[\s.,;!?)]|$))/g;
  let last = 0;
  let match;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${match.index}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={key} className={styles.richBold}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(<code key={key} className={styles.richCode}>{token.slice(1, -1)}</code>);
    } else {
      parts.push(
        <a key={key} className={styles.richLink} href={token} target="_blank" rel="noopener noreferrer">
          {token}
        </a>
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function FormattedMessage({ text, className }) {
  const blocks = [];
  const segments = String(text || "").split(/(```[\s\S]*?```)/g);
  segments.forEach((segment, segIdx) => {
    if (!segment) return;
    if (segment.startsWith("```") && segment.endsWith("```")) {
      const code = segment.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
      blocks.push(<pre key={`code-${segIdx}`} className={styles.richCodeBlock}>{code}</pre>);
      return;
    }
    const lines = segment.split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i += 1; continue; }
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(<li key={`ul-${segIdx}-${i}`}>{renderInline(lines[i].replace(/^\s*[-*]\s+/, ""), `uli-${segIdx}-${i}`)}</li>);
          i += 1;
        }
        blocks.push(<ul key={`ulwrap-${segIdx}-${i}`} className={styles.richList}>{items}</ul>);
        continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(<li key={`ol-${segIdx}-${i}`}>{renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""), `oli-${segIdx}-${i}`)}</li>);
          i += 1;
        }
        blocks.push(<ol key={`olwrap-${segIdx}-${i}`} className={styles.richList}>{items}</ol>);
        continue;
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(?:[-*]|\d+\.)\s+/.test(lines[i])) {
        para.push(lines[i]);
        i += 1;
      }
      blocks.push(<p key={`p-${segIdx}-${i}`} className={styles.richPara}>{renderInline(para.join("\n"), `pi-${segIdx}-${i}`)}</p>);
    }
  });
  return <div className={className}>{blocks}</div>;
}

function replyActions(text) {
  const lower = String(text || "").toLowerCase();
  const actions = [];
  if (/\bupliance\b/.test(lower)) actions.push({ label: "Explore Upliance ↗", app: "upliance", href: "/after-hours" });
  if (/\bproject|extension|open[- ]source\b/.test(lower)) actions.push({ label: "Open Projects ↗", app: "Projects", href: "/simple#projects" });
  if (/\bbts|behind the scenes|bridge|pixel cat|city studio\b/.test(lower)) actions.push({ label: "Open BTS ↗", app: "Behind the Scenes", href: "/city" });
  if (/\bgithub\b/.test(lower)) actions.push({ label: "Open GitHub ↗", app: "GitHub", href: "https://github.com/vikramsingh117" });
  if (/\bleetcode\b/.test(lower)) actions.push({ label: "Open LeetCode ↗", app: "LeetCode", href: "https://leetcode.com/u/vikramandanshu/" });
  if (/\bwork|experience|intern\b/.test(lower) && actions.length < 3) actions.push({ label: "Open My Work ↗", app: "My Work", href: "/simple#experience" });
  return actions.slice(0, 3);
}

export default function AboutChat({ theme, embedded = false, active = true, onOpenApp }) {
  const activeRef = useRef(active);
  activeRef.current = active;
  const freshMessages = () => [embedded ? cliInitialMessage : initialMessage];
  const [messages, setMessages] = useState(freshMessages);
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("");
  const [runtime, setRuntime] = useState(defaultRuntime);
  const [temp, setTemp] = useState(0.4);
  const [ctxLimit, setCtxLimit] = useState(8);
  const [traceOpen, setTraceOpen] = useState(false);
  const [expandedTrace, setExpandedTrace] = useState({});
  const feed = useRef(null);
  const input = useRef(null);
  const request = useRef(null);
  const busy = useRef(false);
  const commandHistory = useRef([]);
  const commandIndex = useRef(null);
  const promptRef = useRef("");
  const lastDraft = useRef("");
  promptRef.current = prompt;
  const logDraft = () => {
    const trimmed = promptRef.current.trim();
    if (trimmed.length < 2 || trimmed === lastDraft.current) return;
    lastDraft.current = trimmed;
    trackInteraction("assistant_draft", trimmed);
  };

  const session = useMemo(() => messages.reduce((totals, message) => {
    if (!message.meta) return totals;
    totals.requests += 1;
    if (Number.isFinite(message.meta.inputTokens) || Number.isFinite(message.meta.outputTokens)) totals.reported += 1;
    if (Number.isFinite(message.meta.inputTokens)) totals.input += message.meta.inputTokens;
    if (Number.isFinite(message.meta.outputTokens)) totals.output += message.meta.outputTokens;
    return totals;
  }, { requests: 0, reported: 0, input: 0, output: 0 }), [messages]);
  const sessionInput = session.reported ? tokenValue(session.input) : session.requests ? "n/a" : "0";
  const sessionOutput = session.reported ? tokenValue(session.output) : session.requests ? "n/a" : "0";

  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight; }, [messages, loading, error, traceOpen]);
  useEffect(() => () => { request.current?.abort(); logDraft(); }, []);
  useEffect(() => {
    if (!embedded) return;
    let cancelled = false;
    fetch("/api/about", { headers: { Accept: "application/json" } })
      .then(response => response.ok ? response.json() : Promise.reject(new Error("metadata unavailable")))
      .then(data => { if (!cancelled) setRuntime(current => ({ ...current, ...data })); })
      .catch(() => { if (!cancelled) setRuntime(current => ({ ...current, masterPrompt: "Master prompt unavailable in this session." })); });
    return () => { cancelled = true; };
  }, [embedded]);

  const resetConversation = (track = true) => {
    if (track) trackInteraction("assistant_clear", embedded ? "cli" : "card");
    request.current?.abort();
    setMessages(freshMessages());
    setPrompt(""); promptRef.current = ""; lastDraft.current = ""; setError(""); setMode(""); setLoading(false);
    busy.current = false; commandIndex.current = null;
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  };

  const runLocalCommand = command => {
    const parts = command.trim().split(/\s+/);
    const name = parts[0].toLowerCase();
    trackInteraction("assistant_command", command);
    if (name === "/clear") { resetConversation(false); return true; }
    let output;
    if (name === "/help") output = "commands: /help /prompt /model /temp <0.1-1.0> /trace /stats /clear\nEnter sends · Shift+Enter adds a line · ↑/↓ recalls commands · Tab completes /cmd";
    else if (name === "/prompt") { output = `master_prompt.md (read-only):\n${runtime.masterPrompt}`; trackInteraction("assistant_prompt_view", "command"); }
    else if (name === "/model") output = runtime.providerConfigured === false ? "resume-fallback · AI provider key is not configured on this server" : `${runtime.model} · temp ${temp.toFixed(1)} · ctx ${ctxLimit} · max output ${runtime.maxOutputTokens} tokens · ${runtime.transport}`;
    else if (name === "/temp") {
      const next = parseFloat(parts[1]);
      if (Number.isFinite(next) && next >= 0.1 && next <= 1) {
        setTemp(Number(next.toFixed(1)));
        output = `temperature set to ${next.toFixed(1)}`;
      } else {
        output = `current temperature: ${temp.toFixed(1)} · usage: /temp 0.2`;
      }
    } else if (name === "/trace") {
      const next = !traceOpen;
      setTraceOpen(next);
      output = `raw SSE trace inspector ${next ? "enabled" : "disabled"}`;
    } else if (name === "/stats") output = `${session.requests} request(s) · ${sessionInput} input tokens · ${sessionOutput} output tokens`;
    else output = `command not found: ${name}\nrun /help for available commands`;
    setMessages(previous => [...previous, { role: "user", text: command, local: true }, { role: "system", text: output, local: true }]);
    setPrompt(""); promptRef.current = ""; lastDraft.current = ""; setError("");
    return true;
  };

  async function send(text = prompt) {
    const question = text.trim();
    if (!question || busy.current) return;
    commandHistory.current = [...commandHistory.current.filter(item => item !== question), question].slice(-30);
    commandIndex.current = null;
    if (embedded && question.startsWith("/") && runLocalCommand(question)) return;
    trackInteraction("assistant_prompt", question);
    busy.current = true;
    setLoading(true); setError(""); setPrompt(""); promptRef.current = ""; lastDraft.current = "";
    const history = messages.filter(message => ["user", "assistant"].includes(message.role) && message.mode !== "intro" && !message.incomplete && !message.local).slice(-ctxLimit);
    const includeVisitorContext = isVisitorInfoQuestion(question) || history.some(message => message.role === "user" && isVisitorInfoQuestion(message.text));
    setMessages(previous => [...previous, { role: "user", text: question, createdAt: Date.now() }]);
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 25000);
    const clientStarted = performance.now();
    const traceEvents = [{ t: 0, event: "request_start", detail: `temp=${temp.toFixed(1)} ctx=${history.length}/${ctxLimit}` }];
    let firstTokenAt = null;
    let reply = "";
    let replyMode = "";
    let deltaCount = 0;
    let complete = false;
    let reader;
    try {
      let visitorContext = null;
      if (includeVisitorContext) {
        const deviceInfo = await collectVisitorDeviceInfo().catch(() => null);
        const activity = getSessionActivity();
        if (deviceInfo) {
          visitorContext = {
            ...deviceInfo,
            sessionInteractions: activity.length,
            landingPath: activity[0]?.path || deviceInfo.currentPath,
          };
        }
      }
      const response = await fetch("/api/about", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(visitorContext ? { prompt: question, history, visitorContext, temperature: temp } : { prompt: question, history, temperature: temp }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "The assistant couldn’t connect. Please try again.");
      }
      if (!response.body) throw new Error("Streaming is unavailable. Please try again.");
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let pendingDoneMeta = null;
      while (!complete) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const data = frame.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
          if (!data) continue;
          const event = JSON.parse(data);
          if (event.type === "error") throw new Error(event.message);
          if (event.type === "done") {
            complete = true;
            pendingDoneMeta = event.meta;
            break;
          }
          if (event.type === "delta") {
            deltaCount += 1;
            replyMode = event.mode;
            if (firstTokenAt === null) {
              firstTokenAt = performance.now();
              traceEvents.push({ t: Math.round(firstTokenAt - clientStarted), event: "first_token", detail: `mode=${event.mode}` });
            }
            if (event.mode === "resume" && event.text.length > 24 && deltaCount === 1) {
              // Stream cached responses chunk-by-chunk instead of pasting a wall of text at once.
              const tokens = event.text.match(/\S+\s*/g) || [event.text];
              let streamed = "";
              for (let idx = 0; idx < tokens.length; idx += 3) {
                if (controller.signal.aborted) break;
                streamed += tokens.slice(idx, idx + 3).join("");
                const first = !reply;
                reply = streamed;
                const msg = { role: "assistant", text: reply, mode: event.mode, promptText: question, incomplete: true };
                setMessages(previous => first ? [...previous, msg] : [...previous.slice(0, -1), msg]);
                setMode(event.mode);
                await new Promise(resolve => setTimeout(resolve, 18));
              }
            } else {
              const first = !reply;
              reply += event.text;
              const message = { role: "assistant", text: reply, mode: event.mode, promptText: question, incomplete: true };
              setMessages(previous => first ? [...previous, message] : [...previous.slice(0, -1), message]);
              setMode(event.mode);
            }
          }
        }
        if (done) break;
      }
      if (!complete || !reply) throw new Error("The reply was interrupted. Please try again.");
      const completedAt = performance.now();
      traceEvents.push({ t: Math.round(completedAt - clientStarted), event: "done", detail: `chunks=${deltaCount} finish=${pendingDoneMeta?.finishReason || "n/a"}` });
      const meta = {
        ...pendingDoneMeta,
        model: replyMode === "resume" ? "resume-fallback" : pendingDoneMeta?.model,
        roundTripMs: completedAt - clientStarted,
        firstTokenMs: firstTokenAt === null ? null : firstTokenAt - clientStarted,
        completedAt: Date.now(),
        trace: traceEvents,
      };
      setMessages(previous => previous.map((message, index) => index === previous.length - 1 ? { ...message, incomplete: false, meta } : message));
    } catch (err) {
      setError(err.name === "AbortError" ? "Request stopped or timed out. Your prompt is ready to retry." : err.message);
      setPrompt(question);
      if (!reply && !embedded) setMessages(previous => previous.slice(0, -1));
    } finally {
      clearTimeout(timeout);
      await reader?.cancel().catch(() => {});
      controller.abort();
      if (request.current === controller) request.current = null;
      busy.current = false;
      setLoading(false);
      if (activeRef.current) input.current?.focus({ preventScroll: true });
    }
  }

  const handleInputKey = event => {
    if (embedded && event.key === "Tab" && prompt.trimStart().startsWith("/") && !prompt.includes("\n")) {
      const q = prompt.trim().toLowerCase();
      const match = SLASH_COMMANDS.find(item => item.cmd.startsWith(q));
      if (match) {
        event.preventDefault();
        setPrompt(match.cmd);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); return; }
    if (!embedded || !["ArrowUp", "ArrowDown"].includes(event.key) || prompt.includes("\n")) return;
    const items = commandHistory.current;
    if (!items.length) return;
    event.preventDefault();
    if (event.key === "ArrowUp") commandIndex.current = commandIndex.current === null ? items.length - 1 : Math.max(0, commandIndex.current - 1);
    else commandIndex.current = commandIndex.current === null ? null : commandIndex.current >= items.length - 1 ? null : commandIndex.current + 1;
    setPrompt(commandIndex.current === null ? "" : items[commandIndex.current]);
  };

  if (embedded) return <div className={`${styles.chat} ${styles.dark} ${styles.embedded} ${styles.cli}`} data-analytics="semantic">
    <div className={styles.cliStatus} aria-label="Assistant runtime">
      <span data-active={loading}>{loading ? "● streaming" : runtime.providerConfigured === false ? "● fallback" : "● ready"}</span>
      <span>model {runtime.providerConfigured === false ? "resume-fallback" : runtime.model}</span>
      <button type="button" className={styles.cliStatusBtn} onClick={() => setTemp(v => v === 0.2 ? 0.4 : v === 0.4 ? 0.8 : 0.2)} title="Cycle sampling temperature">
        temp <b>{temp.toFixed(1)}</b>
      </button>
      <button type="button" className={styles.cliStatusBtn} onClick={() => setCtxLimit(v => v === 8 ? 4 : 8)} title="Toggle context window size">
        ctx <b>{Math.min(messages.filter(item => ["user", "assistant"].includes(item.role) && item.mode !== "intro").length, ctxLimit)}/{ctxLimit}</b>
      </button>
      <span>in/out {sessionInput}/{sessionOutput}</span>
    </div>
    <div className={`${styles.feed} ${styles.cliFeed}`} ref={feed} role="log" aria-label="Assistant CLI output" aria-live="polite" aria-relevant="additions text">
      <div className={styles.cliBoot}>portfolio-ai 1.0 · type <b>/</b> for commands</div>
      {messages.map((message, index) => message.role === "user" ? <div className={styles.cliEntry} key={index}>
        <div className={styles.cliCommand}><span>visitor@portfolio:~$</span> {message.local ? message.text : "ask"} {!message.local && <strong>{message.text}</strong>}</div>
      </div> : message.role === "system" ? <div className={styles.cliSystem} key={index}># {message.text}</div> : (() => {
        const isStreamingThis = loading && index === messages.length - 1;
        const tokPerSec = message.meta?.outputTokens && message.meta?.latencyMs ? Math.round(message.meta.outputTokens / (message.meta.latencyMs / 1000)) : null;
        const actions = message.mode !== "intro" && !isStreamingThis ? replyActions(message.text) : [];
        const cachedMeta = message.mode === "resume" ? cachedCardMeta(message.text, message.promptText) : null;
        const ttftPct = message.meta?.firstTokenMs && message.meta?.roundTripMs ? Math.min(92, Math.max(8, Math.round((message.meta.firstTokenMs / message.meta.roundTripMs) * 100))) : null;
        const showTrace = traceOpen || !!expandedTrace[index];
        return <div className={styles.cliEntry} key={index}>
          <div className={styles.cliResponseLabel}>assistant@{message.meta?.model || runtime.model}{message.mode === "resume" ? " [fallback]" : ""}</div>
          {message.mode !== "intro" && <div className={styles.cliSteps}>
            <span data-done={!!message.text || !isStreamingThis}>{message.text || !isStreamingThis ? "✓" : "●"} context: resume + repo</span>
            <span>✓ {message.mode === "resume" ? "mode: fallback" : "mode: grounded ai"}</span>
            {isStreamingThis ? <span data-live="true">● streaming</span> : tokPerSec ? <span>✓ {tokPerSec} tok/s</span> : null}
          </div>}
          {cachedMeta && <div className={styles.cachedBanner}>
            <strong>{cachedMeta.badge}</strong>
            <div>{cachedMeta.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
          </div>}
          <FormattedMessage text={message.text} className={styles.cliResponse}/>
          {actions.length > 0 && <div className={styles.actionChips}>
            {actions.map(action => onOpenApp ? <button key={action.label} type="button" onClick={() => onOpenApp(action.app)}>{action.label}</button> : <a key={action.label} href={action.href} target="_blank" rel="noopener noreferrer">{action.label}</a>)}
          </div>}
          {message.meta && <div className={styles.cliMetrics}>
            {ttftPct !== null && <div className={styles.cliStreamBar} title={`TTFT ${timeValue(message.meta.firstTokenMs)} / Total ${timeValue(message.meta.roundTripMs)}`}>
              <span style={{ width: `${ttftPct}%` }} />
              <span style={{ width: `${100 - ttftPct}%` }} />
            </div>}
            <span title="Provider-reported prompt and context tokens">in <b>{tokenValue(message.meta.inputTokens)}</b></span>
            <span>out <b>{tokenValue(message.meta.outputTokens)}</b></span>
            <span>total <b>{tokenValue(message.meta.totalTokens)}</b></span>
            <span title="Server generation duration">server <b>{timeValue(message.meta.latencyMs)}</b></span>
            <span title="Browser request to first streamed text">ttft <b>{timeValue(message.meta.firstTokenMs)}</b></span>
            <span title="Browser request to completion">round-trip <b>{timeValue(message.meta.roundTripMs)}</b></span>
            <span>finish <b>{message.meta.finishReason || "n/a"}</b></span>
            {message.meta.trace && <button type="button" className={styles.cliTraceBtn} onClick={() => setExpandedTrace(curr => ({ ...curr, [index]: !showTrace }))}>
              {showTrace ? "▾ trace" : "▸ trace"}
            </button>}
          </div>}
          {showTrace && message.meta?.trace && <pre className={styles.cliTraceLog}>
            {message.meta.trace.map(ev => `+${ev.t}ms  ${ev.event.padEnd(14)} ${ev.detail}`).join("\n")}
          </pre>}
        </div>;
      })())}
      {messages.length === 1 && <div className={styles.cliSuggestions}>{suggestions.map(question => <button disabled={loading} onClick={() => send(question)} key={question}><span>$ ask</span> {question}</button>)}</div>}
      {loading && <div className={styles.cliThinking} role="status"><span/> streaming response<span className={styles.cliCursor}>_</span></div>}
      {error && <pre role="alert" className={styles.cliError}>error: {error}</pre>}
    </div>
    {prompt.trimStart().startsWith("/") && !prompt.includes("\n") && <div className={styles.cliSlashBar} role="listbox" aria-label="Slash commands">
      {SLASH_COMMANDS.filter(item => item.cmd.startsWith(prompt.trim().toLowerCase())).map(item => (
        <button key={item.cmd} type="button" onClick={() => { setPrompt(""); send(item.cmd); }}>
          <b>{item.cmd}</b> <span>{item.desc}</span>
        </button>
      ))}
    </div>}
    <form onSubmit={event => { event.preventDefault(); if (!loading) send(); }} className={styles.cliComposer}>
      <label htmlFor="cli-about-prompt"><span>visitor@portfolio:~$</span><textarea id="cli-about-prompt" ref={input} value={prompt} maxLength={1000} rows={1} disabled={loading} placeholder={'ask "What is Vikram building?" or /'} onChange={event => { setPrompt(event.target.value); commandIndex.current = null; }} onBlur={logDraft} onKeyDown={handleInputKey}/></label>
      <button type={loading ? "button" : "submit"} onClick={loading ? () => { trackInteraction("assistant_stop", "abort"); request.current?.abort(); } : undefined} disabled={!loading && !prompt.trim()} aria-label={loading ? "Stop generation" : "Run command"}>{loading ? "^C" : "run"}</button>
    </form>
  </div>;

  return <div className={`${styles.chat} ${theme === "dark" ? styles.dark : ""}`} data-analytics="semantic">
    <div className={styles.header}><div className={styles.avatar}>v<span>✳</span></div><div><strong>Ask Vikram’s assistant</strong><small>{mode === "resume" ? "Résumé mode · saved profile answers" : mode === "ai" ? "AI mode · grounded in résumé + site context" : "Experience, projects & everything between"}</small></div><button aria-label="Start a new conversation" title="New conversation" disabled={loading} onClick={() => resetConversation(true)}>↺</button></div>
    <div className={styles.feed} ref={feed} role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions text">
      {messages.map((message, index) => {
        const actions = message.role === "assistant" && message.mode !== "intro" && !(loading && index === messages.length - 1) ? replyActions(message.text) : [];
        return <div className={message.role === "user" ? styles.userMessage : styles.assistantMessage} key={index}>
          <small>{message.role === "user" ? "YOU" : "VS / ASSISTANT"}{message.mode === "resume" ? " · RÉSUMÉ EXCERPT" : ""}</small>
          {message.role === "user" ? <p>{message.text}</p> : <FormattedMessage text={message.text} className={styles.cardRichBody}/>}
          {actions.length > 0 && <div className={styles.cardActionChips}>
            {actions.map(action => <a key={action.label} href={action.href} target="_blank" rel="noopener noreferrer">{action.label}</a>)}
          </div>}
        </div>;
      })}
      {messages.length === 1 && <div className={styles.suggestions}>{suggestions.map(question => <button disabled={loading} onClick={() => send(question)} key={question}>{question}<span>↗</span></button>)}</div>}
      {loading && <div className={styles.thinking} role="status"><span/> {messages[messages.length - 1]?.role === "assistant" && messages.length > 1 ? "Writing…" : "Thinking…"}</div>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
    <form onSubmit={event => { event.preventDefault(); send(); }} className={styles.composer}>
      <label htmlFor="about-prompt" className={styles.srOnly}>Ask about Vikram</label>
      <textarea id="about-prompt" ref={input} value={prompt} maxLength={1000} rows={1} disabled={loading} placeholder="What would you like to know?" onChange={event => setPrompt(event.target.value)} onBlur={logDraft} onKeyDown={handleInputKey}/>
      <button type="submit" disabled={loading || !prompt.trim()} aria-label="Send message">↑</button>
    </form>
    <div className={styles.note}><span>{mode === "resume" ? "Saved résumé answers · AI is currently unavailable" : "AI can make mistakes. Details come from my résumé."}</span><span>{prompt.length}/1000</span></div>
  </div>;
}
