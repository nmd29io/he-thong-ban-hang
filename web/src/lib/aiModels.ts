export const AI_MODELS = [
  {
    id: "gemini",
    label: "Gemini · dữ liệu cửa hàng",
    provider: "cloud",
  },
  {
    id: "onnx-community/Qwen2.5-0.5B-Instruct",
    label: "Qwen 2.5 0.5B · ONNX Q4 CPU",
    provider: "local",
  },
  {
    id: "onnx-community/Llama-3.2-1B-Instruct-ONNX",
    label: "Llama 3.2 1B · ONNX Q4 CPU",
    provider: "local",
  },
] as const;

export type AiModelId = (typeof AI_MODELS)[number]["id"];

export const DEFAULT_AI_MODEL_ID: AiModelId = "gemini";
export const AI_MODEL_STORAGE_KEY = "ai-assistant-model";

export function isAiModelId(value: string | null): value is AiModelId {
  return AI_MODELS.some((model) => model.id === value);
}
