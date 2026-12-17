// Streams the résumé-grounded portfolio assistant with bounded history, rate limiting, timeout, and deterministic fallback.
// Every attempt is finalized in chat observability, while only completed responses trigger the private notification workflow.
import { GoogleGenerativeAI } from "@google/generative-ai";
import { profile, resumeAnswer } from "../../lib/profile";
import { masterPrompt, repositoryContext } from "../../lib/assistant-context";
import { startChatActivity, finishChatActivity } from "../../lib/chat-activity";
import { notifyChatResponse } from "../../lib/photo-notifications";
import { indianTime } from "../../lib/database-time.mjs";
import { portfolioCollection } from "../../lib/mongodb";
import { extractServerVisitorInfo, formatVisitorContext, isVisitorInfoQuestion, lookupVisitHistory, sanitizeVisitorContext, visitorFallbackAnswer } from "../../lib/visitor-context.mjs";

// Bounded, process-local protection. Production can layer a shared gateway limit.
const requests = new Map();
const DEFAULT_MODEL = "gemini-3.1-flash-lite";
const GENERATION_CONFIG = { maxOutputTokens: 700, temperature: 0.4 };
function limited(req) {
  const now = Date.now();
  for (const [key, item] of requests) if (item.reset <= now) requests.delete(key);
  const ip = extractServerVisitorInfo(req).ip || "unknown";
  const item = requests.get(ip) || { count: 0, reset: now + 60000 };
  if (requests.size >= 10000 && !requests.has(ip)) return true;
  item.count += 1;
  requests.set(ip, item);
  return item.count > 15;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const configuredModel = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const apiKey = process.env.GEMINI_KEY || process.env.GEMINI_API_KEY;
  if (req.method === "GET") return res.status(200).json({
    model: configuredModel,
    providerConfigured: Boolean(apiKey),
    masterPrompt,
    maxOutputTokens: GENERATION_CONFIG.maxOutputTokens,
    temperature: GENERATION_CONFIG.temperature,
    historyLimit: 8,
    transport: "SSE",
  });
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ error: "Use GET for runtime metadata or POST to ask a question." }); }
  const { prompt, history = [], visitorContext, temperature } = req.body || {};
  const activeTemp = Number.isFinite(temperature) ? Math.min(1, Math.max(0.1, Number(temperature))) : GENERATION_CONFIG.temperature;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 1000) return res.status(400).json({ error: "Please ask a question of 1–1,000 characters." });
  if (!Array.isArray(history) || history.length > 8 || history.some(item => !item || !["user", "assistant"].includes(item.role) || typeof item.text !== "string" || item.text.length > 6000)) return res.status(400).json({ error: "Please start a new conversation." });
  if (visitorContext !== undefined && visitorContext !== null && (typeof visitorContext !== "object" || Array.isArray(visitorContext))) return res.status(400).json({ error: "Invalid visitor context." });
  if (limited(req)) { res.setHeader("Retry-After", "60"); return res.status(429).json({ error: "A few too many questions at once. Please try again in a minute." }); }

  const trimmedPrompt = prompt.trim();
  const visitorQuestion = isVisitorInfoQuestion(trimmedPrompt);
  const includeVisitorContext = visitorQuestion || Boolean(visitorContext) || history.some(item => item.role === "user" && isVisitorInfoQuestion(item.text));
  let serverVisitor = null;
  let visitHistory = null;
  let clientDevice = null;
  let visitorSummary = "";
  if (includeVisitorContext) {
    serverVisitor = extractServerVisitorInfo(req);
    visitHistory = await lookupVisitHistory(serverVisitor.ip, { portfolioCollection });
    clientDevice = sanitizeVisitorContext(visitorContext);
    visitorSummary = formatVisitorContext(serverVisitor, visitHistory, clientDevice);
  }

  const activity = startChatActivity(trimmedPrompt);
  const createdAtIST = indianTime();
  const startedAt = Date.now();
  let responseText = "", responseMode = null, completed = false;
  let responseMeta = null;

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  const controller = new AbortController();
  const disconnect = () => controller.abort();
  res.on("close", disconnect);
  const emit = data => {
    if (!res.destroyed && !res.writableEnded) {
      res.write("data: " + JSON.stringify(data) + "\n\n");
      res.flush?.();
    }
  };
  const fallback = reason => {
    responseText = visitorQuestion
      ? visitorFallbackAnswer(serverVisitor, visitHistory, clientDevice)
      : resumeAnswer(trimmedPrompt);
    responseMode = "resume";
    completed = true;
    emit({ type: "delta", text: responseText, mode: responseMode });
    responseMeta = {
      model: "resume-fallback", inputTokens: null, outputTokens: null, totalTokens: null,
      latencyMs: Date.now() - startedAt, finishReason: "fallback", fallbackReason: reason, usageSource: "unavailable",
    };
    emit({ type: "done", meta: responseMeta });
  };
  const timer = setTimeout(() => controller.abort(), 20000);
  let receivedText = false;
  try {
    if (!apiKey) { fallback("API key not configured"); return; }
    const client = new GoogleGenerativeAI(apiKey);
    const model = client.getGenerativeModel({
      model: configuredModel,
      systemInstruction: masterPrompt + "\n\nRésumé:\n" + profile + "\n\nRepository context:\n" + repositoryContext + (visitorSummary ? "\n\nCurrent visitor context (observed for this question):\n" + visitorSummary : ""),
      generationConfig: { ...GENERATION_CONFIG, temperature: activeTemp },
    }, { timeout: 18000 });
    const contents = history.map(item => ({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.text }] }));
    // Gemini conversations must begin with a user turn.
    while (contents.length && contents[0].role !== "user") contents.shift();
    contents.push({ role: "user", parts: [{ text: prompt }] });
    const result = await model.generateContentStream({ contents }, { signal: controller.signal });
    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) {
        receivedText = true;
        responseText += text;
        responseMode = "ai";
        emit({ type: "delta", text, mode: "ai" });
      }
    }
    if (!receivedText) throw new Error("empty response");
    const finalResponse = await result.response;
    const usage = finalResponse.usageMetadata;
    responseMeta = {
      model: configuredModel,
      inputTokens: usage?.promptTokenCount ?? null,
      outputTokens: usage?.candidatesTokenCount ?? null,
      totalTokens: usage?.totalTokenCount ?? null,
      latencyMs: Date.now() - startedAt,
      finishReason: finalResponse.candidates?.[0]?.finishReason || "STOP",
      usageSource: usage ? "provider" : "unavailable",
    };
    completed = true;
    emit({ type: "done", meta: responseMeta });
  } catch {
    if (!res.destroyed) {
      if (receivedText) emit({ type: "error", message: "The reply was interrupted. Please try again." });
      else fallback("Provider unavailable");
    }
  } finally {
    clearTimeout(timer);
    controller.abort();
    res.off("close", disconnect);
    await Promise.all([
      activity.then(record => finishChatActivity(record, {
        response: responseText, mode: responseMode,
        status: completed ? 'completed' : res.destroyed ? 'disconnected' : 'interrupted',
        ...responseMeta,
      })),
      completed ? notifyChatResponse({prompt: prompt.trim(), mode: responseMode, createdAtIST}) : Promise.resolve(),
    ]);
    if (!res.destroyed) res.end();
  }
}
