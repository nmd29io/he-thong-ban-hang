import { pipeline, TextStreamer } from "@huggingface/transformers";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface GenerateRequest {
  type: "generate";
  requestId: string;
  modelId: string;
  messages: ChatMessage[];
}

type WorkerRequest = GenerateRequest;

let loadedModelId: string | null = null;
let generator: Awaited<ReturnType<typeof pipeline<"text-generation">>> | null = null;

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  void generate(event.data);
});

async function generate(request: GenerateRequest) {
  try {
    if (loadedModelId !== request.modelId || !generator) {
      loadedModelId = request.modelId;
      generator = await pipeline("text-generation", request.modelId, {
        device: "wasm",
        dtype: "q4",
        progress_callback: (progress) => {
          let message = "Đang tải mô hình ONNX từ Hugging Face...";
          if (progress.status === "progress_total") {
            message = `Đang tải mô hình: ${Math.round(progress.progress)}%`;
          } else if (progress.status === "ready") {
            message = "Đang suy luận trên CPU...";
          }
          self.postMessage({ type: "progress", requestId: request.requestId, message });
        },
      });
    }

    self.postMessage({
      type: "progress",
      requestId: request.requestId,
      message: "Đang suy luận trên CPU...",
    });

    const output = await generator(request.messages, {
      max_new_tokens: 128,
      do_sample: false,
      streamer: new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text) => {
          if (text) self.postMessage({ type: "delta", requestId: request.requestId, text });
        },
      }),
    });
    const generatedText = output[0]?.generated_text;
    const text = extractAssistantText(generatedText);

    if (!text) {
      throw new Error("Mô hình ONNX không trả về văn bản.");
    }

    self.postMessage({ type: "complete", requestId: request.requestId, text });
  } catch (error) {
    generator = null;
    loadedModelId = null;
    self.postMessage({
      type: "error",
      requestId: request.requestId,
      message: error instanceof Error ? error.message : "Không thể chạy mô hình ONNX.",
    });
  }
}

function extractAssistantText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (!Array.isArray(value)) return "";

  const lastMessage: unknown = value[value.length - 1];
  if (typeof lastMessage === "string") return lastMessage.trim();
  if (
    typeof lastMessage === "object" &&
    lastMessage !== null &&
    "content" in lastMessage &&
    typeof lastMessage.content === "string"
  ) {
    return lastMessage.content.trim();
  }
  return "";
}
