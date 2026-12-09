import { useState, useCallback, useRef, useEffect } from "react";
import { supabase } from "../lib/supabase";
import {
  AI_MODEL_STORAGE_KEY,
  AI_MODELS,
  DEFAULT_AI_MODEL_ID,
  isAiModelId,
  type AiModelId,
} from "../lib/aiModels";

// ─── Types ───────────────────────────────────────────────────────────────────

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;             // local uuid for React key
  role: ChatRole;
  content: string;
  toolCallsUsed?: string[];
  activeTool?: string;    // current tool running while streaming
  streaming?: boolean;    // true while assistant is still writing
  error?: boolean;
}

export interface AiConversation {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
}

interface LocalWorkerMessage {
  type: "progress" | "delta" | "complete" | "error";
  requestId: string;
  message?: string;
  text?: string;
}

interface UseAiAssistantOptions {
  storeId: string;
  warehouseId: string;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useAiAssistant({ storeId, warehouseId }: UseAiAssistantOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [modelId, setModelIdState] = useState<AiModelId>(() => {
    const storedModelId = window.localStorage.getItem(AI_MODEL_STORAGE_KEY);
    return isAiModelId(storedModelId) ? storedModelId : DEFAULT_AI_MODEL_ID;
  });
  const [modelStatus, setModelStatus] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    window.localStorage.setItem(AI_MODEL_STORAGE_KEY, modelId);
  }, [modelId]);

  // Abort in-flight work on unmount.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      workerRef.current?.terminate();
    };
  }, []);

  const setModelId = useCallback((nextModelId: AiModelId) => {
    if (loading || messages.length > 0) return;
    setModelIdState(nextModelId);
  }, [loading, messages.length]);

  // ── Fetch conversation list for the sidebar ──────────────────────────────
  const fetchConversations = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const { data } = await supabase
        .from("ai_conversations")
        .select("id, title, created_at, updated_at")
        .eq("store_id", storeId)
        .order("updated_at", { ascending: false })
        .limit(30);
      setConversations(data ?? []);
    } finally {
      setLoadingHistory(false);
    }
  }, [storeId]);

  // ── Load messages for an existing conversation ───────────────────────────
  const loadConversation = useCallback(async (convId: string) => {
    abortRef.current?.abort();
    setLoadingHistory(true);
    try {
      const { data } = await supabase
        .from("ai_messages")
        .select("id, role, content, tool_calls_used, created_at")
        .eq("conversation_id", convId)
        .order("created_at", { ascending: true })
        .limit(100);

      if (data) {
        setMessages(
          data
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({
              id: m.id,
              role: m.role as ChatRole,
              content: m.content,
              toolCallsUsed: m.tool_calls_used ?? undefined,
            }))
        );
        setConversationId(convId);
        setModelIdState(DEFAULT_AI_MODEL_ID);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // ── Start a fresh conversation ───────────────────────────────────────────
  const newConversation = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setConversationId(null);
    setModelStatus(null);
  }, []);

  // ── Send a message ───────────────────────────────────────────────────────
  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || loading) return;
      const selectedModel = AI_MODELS.find((model) => model.id === modelId);
      if (!selectedModel) throw new Error("Mô hình AI không hợp lệ.");

      // Optimistic: append user bubble
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text.trim(),
      };

      // Placeholder for the streaming assistant reply
      const assistantMsgId = crypto.randomUUID();
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        streaming: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setLoading(true);
      setModelStatus(null);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        if (selectedModel.provider === "local") {
          const worker = workerRef.current ?? new Worker(
            new URL("../workers/hfAssistant.worker.ts", import.meta.url),
            { type: "module" }
          );
          workerRef.current = worker;

          const requestId = crypto.randomUUID();
          const localMessages = [
            {
              role: "system" as const,
              content:
                "Bạn là trợ lý AI chạy cục bộ. Trả lời bằng tiếng Việt, rõ ràng và trung thực. " +
                "Bạn không được truy cập dữ liệu cửa hàng, doanh số hay tồn kho. Nếu được hỏi " +
                "về dữ liệu đó, hãy nói rằng chế độ local không có quyền truy cập và đề nghị " +
                "chuyển sang Gemini.",
            },
            ...messages
              .filter((msg) => !msg.streaming && !msg.error)
              .slice(-10)
              .map(({ role, content }) => ({ role, content })),
            { role: "user" as const, content: text.trim() },
          ];

          const responseText = await new Promise<string>((resolve, reject) => {
            let streamedText = "";

            function cleanup() {
              worker.removeEventListener("message", handleMessage);
              worker.removeEventListener("error", handleWorkerError);
              worker.removeEventListener("messageerror", handleWorkerMessageError);
              controller.signal.removeEventListener("abort", handleAbort);
            }

            function handleMessage(event: MessageEvent<LocalWorkerMessage>) {
              if (event.data.requestId !== requestId) return;
              if (event.data.type === "progress") {
                setModelStatus(event.data.message ?? "Đang chạy mô hình ONNX trên CPU...");
                return;
              }
              if (event.data.type === "delta") {
                streamedText += event.data.text ?? "";
                setModelStatus(null);
                setMessages((prev) =>
                  prev.map((msg) =>
                    msg.id === assistantMsgId
                      ? { ...msg, content: streamedText, streaming: true }
                      : msg
                  )
                );
                return;
              }
              cleanup();
              if (event.data.type === "complete" && event.data.text) {
                resolve(event.data.text);
              } else {
                reject(new Error(event.data.message ?? "Không thể chạy mô hình ONNX."));
              }
            }

            function handleWorkerError(event: ErrorEvent) {
              cleanup();
              worker.terminate();
              if (workerRef.current === worker) workerRef.current = null;
              reject(new Error(event.message || "Worker mô hình ONNX đã dừng bất thường."));
            }

            function handleWorkerMessageError() {
              cleanup();
              worker.terminate();
              if (workerRef.current === worker) workerRef.current = null;
              reject(new Error("Không đọc được phản hồi từ worker mô hình ONNX."));
            }

            function handleAbort() {
              cleanup();
              worker.terminate();
              if (workerRef.current === worker) workerRef.current = null;
              reject(new DOMException("Đã hủy.", "AbortError"));
            }

            worker.addEventListener("message", handleMessage);
            worker.addEventListener("error", handleWorkerError);
            worker.addEventListener("messageerror", handleWorkerMessageError);
            controller.signal.addEventListener("abort", handleAbort, { once: true });
            worker.postMessage({
              type: "generate",
              requestId,
              modelId: selectedModel.id,
              messages: localMessages,
            });
          });

          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsgId
                ? { ...msg, content: responseText, streaming: false }
                : msg
            )
          );
          return;
        }

        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Chưa đăng nhập.");

        const body: Record<string, unknown> = {
          store_id: storeId,
          warehouse_id: warehouseId,
          message: text.trim(),
        };
        if (conversationId) body.conversation_id = conversationId;

        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
        const res = await fetch(`${supabaseUrl}/functions/v1/ai-assistant`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          const { error } = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(error ?? `HTTP ${res.status}`);
        }

        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.includes("text/event-stream")) {
          const fallback = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(fallback?.error ?? `Phản hồi không hợp lệ (${contentType || "unknown"}).`);
        }

        // Read SSE stream
        const reader = res.body!.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let currentEvent = "";
        let accText = "";
        let usedTools: string[] = [];
        let completed = false;

        function processLines(lines: string[]) {
          for (const line of lines) {
            if (line.startsWith("event: ")) {
              currentEvent = line.slice(7).trim();
            } else if (line.startsWith("data: ")) {
              const raw = line.slice(6).trim();
              try {
                const parsed = JSON.parse(raw) as Record<string, unknown>;

                if (currentEvent === "tool_start" && typeof parsed.name === "string") {
                  // Discard any intermediate preamble text from a tool-call round so UI stays in sync with DB
                  accText = "";
                  const toolName = parsed.name;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: "", activeTool: toolName, streaming: true }
                        : m
                    )
                  );
                } else if (currentEvent === "delta" && typeof parsed.text === "string") {
                  accText += parsed.text;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, content: accText, activeTool: undefined, streaming: true }
                        : m
                    )
                  );
                } else if (currentEvent === "done") {
                  completed = true;
                  if (typeof parsed.conversation_id === "string") {
                    setConversationId(parsed.conversation_id);
                  }
                  if (Array.isArray(parsed.tool_calls_used)) {
                    usedTools = parsed.tool_calls_used as string[];
                  }
                } else if (currentEvent === "error") {
                  throw new Error(
                    typeof parsed.error === "string" ? parsed.error : "Lỗi từ máy chủ."
                  );
                }
              } catch (parseErr) {
                if (parseErr instanceof Error && currentEvent === "error") throw parseErr;
                // Ignore JSON parse errors for non-error events
              }
            }
          }
        }

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            buf += dec.decode();
            if (buf.trim()) processLines(buf.split("\n"));
            break;
          }

          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          processLines(lines);
        }

        if (!completed) {
          throw new Error("Kết nối tới trợ lý bị ngắt trước khi hoàn tất. Vui lòng thử lại.");
        }
        if (!accText.trim()) {
          throw new Error("Trợ lý không trả về nội dung. Vui lòng thử lại.");
        }

        // Finalise assistant bubble
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: accText,
                  activeTool: undefined,
                  streaming: false,
                  toolCallsUsed: usedTools,
                }
              : m
          )
        );

        // Refresh conversation list
        void fetchConversations();
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          // User aborted — remove placeholder
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
          return;
        }
        const msg = err instanceof Error ? err.message : "Lỗi không xác định.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: `⚠️ ${msg}`, streaming: false, error: true }
              : m
          )
        );
      } finally {
        setLoading(false);
        setModelStatus(null);
      }
    },
    [loading, messages, modelId, storeId, warehouseId, conversationId, fetchConversations]
  );

  // ── Delete a conversation ────────────────────────────────────────────────
  const deleteConversation = useCallback(
    async (convId: string) => {
      const { error } = await supabase.from("ai_conversations").delete().eq("id", convId);
      if (error) return;
      if (conversationId === convId) newConversation();
      void fetchConversations();
    },
    [conversationId, fetchConversations, newConversation]
  );

  const renameConversation = useCallback(async (convId: string, title: string) => {
    const { error } = await supabase
      .from("ai_conversations")
      .update({ title })
      .eq("id", convId);
    if (error) throw error;

    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === convId ? { ...conversation, title } : conversation
      )
    );
  }, []);

  return {
    messages,
    modelId,
    modelStatus,
    conversationId,
    conversations,
    loading,
    loadingHistory,
    sendMessage,
    setModelId,
    fetchConversations,
    loadConversation,
    newConversation,
    deleteConversation,
    renameConversation,
  };
}
