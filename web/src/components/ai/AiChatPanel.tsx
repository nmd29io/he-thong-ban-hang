import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Send,
  Plus,
  Trash2,
  MessageSquare,
  Loader2,
  Bot,
  User,
  ChevronLeft,
  Pencil,
  Check,
  X,
} from "lucide-react";
import type { useAiAssistant } from "../../hooks/useAiAssistant";
import { AI_MODELS, isAiModelId } from "../../lib/aiModels";
import { formatDate } from "../../lib/utils";

type AiAssistant = ReturnType<typeof useAiAssistant>;

interface AiChatPanelProps {
  assistant: AiAssistant;
}

// Suggested quick prompts
const QUICK_PROMPTS = [
  "Doanh thu tuần này bao nhiêu?",
  "Cần nhập hàng gì?",
  "Kho có vấn đề gì không?",
  "Hàng nào bán chạy nhất?",
];

const LOCAL_QUICK_PROMPTS = [
  "Giải thích ngắn gọn về trí tuệ nhân tạo",
  "Gợi ý cách sắp xếp công việc hôm nay",
  "Viết một email cảm ơn khách hàng",
];

const TOOL_LABELS: Record<string, string> = {
  get_store_report: "Đang lấy báo cáo doanh số...",
  get_recommendations: "Đang tìm sản phẩm bán chạy...",
  get_copilot_insights: "Đang phân tích gợi ý kinh doanh...",
  detect_anomalies: "Đang quét rủi ro tồn kho...",
  simulate_scenario: "Đang chạy mô phỏng kịch bản...",
  get_inventory_as_of: "Đang phục dựng tồn kho quá khứ...",
  search_products_variants: "Đang tìm sản phẩm & SKU...",
  explain_genealogy: "Đang truy nguyên phả hệ tồn kho...",
};

export function AiChatPanel({ assistant }: AiChatPanelProps) {
  const {
    messages,
    modelId,
    modelStatus,
    conversations,
    loading,
    loadingHistory,
    conversationId,
    sendMessage,
    setModelId,
    fetchConversations,
    loadConversation,
    newConversation,
    deleteConversation,
    renameConversation,
  } = assistant;

  const [input, setInput] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [editingConversationId, setEditingConversationId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const selectedModel = AI_MODELS.find((model) => model.id === modelId) ?? AI_MODELS[0];
  const isLocalModel = selectedModel.provider === "local";

  // Load conversation list on first open of history panel
  useEffect(() => {
    if (showHistory) void fetchConversations();
  }, [showHistory, fetchConversations]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleSend() {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    void sendMessage(text);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleQuickPrompt(prompt: string) {
    setInput("");
    void sendMessage(prompt);
  }

  function handleNewConversation() {
    newConversation();
    setShowHistory(false);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function startRenaming(id: string, title: string | null) {
    setEditingConversationId(id);
    setTitleDraft(title ?? "");
    setRenameError(null);
  }

  async function saveConversationTitle(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const title = titleDraft.trim();
    if (!title) {
      setRenameError("Vui lòng nhập tên cuộc trò chuyện.");
      return;
    }

    setSavingTitle(true);
    setRenameError(null);
    try {
      await renameConversation(id, title);
      setEditingConversationId(null);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : "Không thể đổi tên cuộc trò chuyện.");
    } finally {
      setSavingTitle(false);
    }
  }

  return (
    <div className="ai-panel">
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="ai-panel-header">
        {showHistory ? (
          <>
            <button
              type="button"
              className="ai-icon-btn"
              onClick={() => setShowHistory(false)}
              title="Quay lại"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="ai-header-title">Lịch sử hội thoại</span>
            <button
              type="button"
              className="ai-icon-btn"
              onClick={handleNewConversation}
              title="Hội thoại mới"
            >
              <Plus size={18} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="ai-icon-btn"
              onClick={() => setShowHistory(true)}
              title="Lịch sử"
            >
              <MessageSquare size={18} />
            </button>
            <div className="ai-header-model">
              <span className="ai-header-title">Trợ lý AI</span>
              <select
                className="ai-model-select"
                aria-label="Chọn mô hình AI"
                title={messages.length > 0 ? "Bắt đầu hội thoại mới để đổi mô hình." : undefined}
                value={modelId}
                onChange={(event) => {
                  if (isAiModelId(event.target.value)) setModelId(event.target.value);
                }}
                disabled={loading || messages.length > 0}
              >
                {AI_MODELS.map((model) => (
                  <option key={model.id} value={model.id}>{model.label}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="ai-icon-btn"
              onClick={handleNewConversation}
              title="Hội thoại mới"
            >
              <Plus size={18} />
            </button>
          </>
        )}
      </div>

      {/* ── History sidebar ───────────────────────────────────────────────── */}
      {showHistory ? (
        <div className="ai-history-list">
          {loadingHistory ? (
            <div className="ai-history-loading">
              <Loader2 size={16} className="spin" /> Đang tải...
            </div>
          ) : conversations.length === 0 ? (
            <div className="ai-history-empty">Chưa có hội thoại nào.</div>
          ) : (
            <>
              {renameError && <div className="ai-history-error" role="alert">{renameError}</div>}
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`ai-history-item ${conv.id === conversationId ? "active" : ""}`}
                >
                  {editingConversationId === conv.id ? (
                    <form
                      className="ai-history-edit"
                      onSubmit={(event) => void saveConversationTitle(event, conv.id)}
                    >
                      <input
                        className="ai-history-edit-input"
                        aria-label="Tên cuộc trò chuyện"
                        autoFocus
                        maxLength={80}
                        value={titleDraft}
                        onChange={(event) => setTitleDraft(event.target.value)}
                        disabled={savingTitle}
                      />
                      <button
                        type="submit"
                        className="ai-icon-btn ai-history-action"
                        title="Lưu tên"
                        aria-label="Lưu tên"
                        disabled={savingTitle}
                      >
                        {savingTitle ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                      </button>
                      <button
                        type="button"
                        className="ai-icon-btn ai-history-action"
                        title="Hủy đổi tên"
                        aria-label="Hủy đổi tên"
                        onClick={() => {
                          setEditingConversationId(null);
                          setRenameError(null);
                        }}
                        disabled={savingTitle}
                      >
                        <X size={14} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="ai-history-item-btn"
                        onClick={() => {
                          void loadConversation(conv.id);
                          setShowHistory(false);
                        }}
                      >
                        <span className="ai-history-title">
                          <span className="ai-history-label">Tên:</span> {conv.title ?? "Cuộc trò chuyện mới"}
                        </span>
                        <span className="ai-history-date">
                          <span className="ai-history-label">Cập nhật:</span> {formatDate(conv.updated_at)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="ai-icon-btn ai-history-action"
                        title="Đổi tên"
                        aria-label="Đổi tên cuộc trò chuyện"
                        onClick={() => startRenaming(conv.id, conv.title)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="ai-icon-btn ai-history-delete"
                        title="Xóa"
                        aria-label="Xóa cuộc trò chuyện"
                        onClick={() => void deleteConversation(conv.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      ) : (
        <>
          {isLocalModel && (
            <div className="ai-local-notice" role="note">
              ONNX Q4 chạy trên CPU. Câu hỏi không gửi lên Hugging Face; chế độ này không đọc dữ
              liệu cửa hàng và hội thoại chỉ lưu trong tab hiện tại.
            </div>
          )}
          {/* ── Messages ─────────────────────────────────────────────────── */}
          <div className="ai-messages">
            {messages.length === 0 && (
              <div className="ai-welcome">
                <Bot size={32} className="ai-welcome-icon" />
                <p>
                  {isLocalModel
                    ? "Mô hình đang chạy cục bộ trên CPU. Để phân tích dữ liệu cửa hàng, hãy chọn Gemini."
                    : "Xin chào! Tôi có thể giúp bạn phân tích doanh số, tồn kho và đề xuất kinh doanh."}
                </p>
                <div className="ai-quick-prompts">
                  {(isLocalModel ? LOCAL_QUICK_PROMPTS : QUICK_PROMPTS).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="ai-quick-btn"
                      onClick={() => handleQuickPrompt(p)}
                      disabled={loading}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={`ai-bubble-row ${msg.role}`}>
                <div className={`ai-bubble ${msg.role} ${msg.error ? "error" : ""}`}>
                  <div className="ai-bubble-icon">
                    {msg.role === "user" ? <User size={14} /> : <Bot size={14} />}
                  </div>
                  <div className="ai-bubble-content">
                    {msg.activeTool && !msg.content ? (
                      <span className="ai-tool-status">
                        <Loader2 size={13} className="spin" />{" "}
                        {TOOL_LABELS[msg.activeTool] ?? `Đang chạy ${msg.activeTool}...`}
                      </span>
                    ) : msg.streaming && modelStatus && !msg.content ? (
                      <span className="ai-tool-status">
                        <Loader2 size={13} className="spin" /> {modelStatus}
                      </span>
                    ) : (
                      <MessageText text={msg.content} streaming={msg.streaming} />
                    )}
                    {msg.toolCallsUsed && msg.toolCallsUsed.length > 0 && (
                      <div className="ai-tools-used">
                        🔧 {msg.toolCallsUsed.join(", ")}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {loading && !modelStatus && messages[messages.length - 1]?.streaming && (
              <div className="ai-typing-indicator">
                <span /><span /><span />
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* ── Input ────────────────────────────────────────────────────── */}
          <div className="ai-input-row">
            <textarea
              ref={inputRef}
              className="ai-input"
              rows={1}
              placeholder="Nhập câu hỏi... (Enter để gửi)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
            />
            <button
              type="button"
              className="ai-send-btn"
              onClick={handleSend}
              disabled={!input.trim() || loading}
              title="Gửi"
            >
              {loading ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Render message text with newline + inline **bold** / `code` support ────

function renderInlineMarkdown(line: string) {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return <strong key={idx}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return <code key={idx}>{token.slice(1, -1)}</code>;
    }
    return <span key={idx}>{token}</span>;
  });
}

function MessageText({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split("\n");
  return (
    <span className="ai-message-text">
      {lines.map((line, i) => (
        <span key={i}>
          {renderInlineMarkdown(line)}
          {i < lines.length - 1 && <br />}
        </span>
      ))}
      {streaming && <span className="ai-cursor">▌</span>}
    </span>
  );
}
