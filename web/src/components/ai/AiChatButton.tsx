import { useState, useEffect, useRef } from "react";
import { Bot, X } from "lucide-react";
import { useAiAssistant } from "../../hooks/useAiAssistant";
import { AiChatPanel } from "./AiChatPanel";

interface AiChatButtonProps {
  storeId: string;
  warehouseId: string;
}

export function AiChatButton({ storeId, warehouseId }: AiChatButtonProps) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const assistant = useAiAssistant({ storeId, warehouseId });

  // Close on Escape
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) setOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open]);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (open && panelRef.current && !panelRef.current.contains(e.target as Node)) {
        // Don't close if clicking the toggle button itself (it has its own handler)
        const btn = document.getElementById("ai-chat-toggle-btn");
        if (btn?.contains(e.target as Node)) return;
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const hasUnread = assistant.messages.length > 0 && !open;

  return (
    <div className="ai-chat-root">
      {/* Panel */}
      {open && (
        <div ref={panelRef} className="ai-chat-panel-wrapper">
          <AiChatPanel assistant={assistant} />
        </div>
      )}

      {/* Floating button */}
      <button
        id="ai-chat-toggle-btn"
        type="button"
        className={`ai-fab ${open ? "open" : ""}`}
        onClick={() => setOpen((v) => !v)}
        title={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI"}
      >
        {open ? <X size={22} /> : <Bot size={22} />}
        {!open && hasUnread && <span className="ai-fab-dot" />}
      </button>
    </div>
  );
}
