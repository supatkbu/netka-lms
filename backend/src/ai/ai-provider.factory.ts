export type AiProviderName = "anthropic" | "openai" | "groq" | "ollama";

export const DEFAULT_PROVIDER: AiProviderName = "anthropic";

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatRequest {
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  model?: string;
}

export interface AiProvider {
  name: AiProviderName;
  model: string;
  chat(input: ChatRequest): Promise<string>;
}

function getEnv(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

function ensureApiKey(keyName: string, providerName: AiProviderName): string {
  const value = getEnv(keyName);
  if (!value) {
    throw new Error(`Missing ${keyName} for AI provider "${providerName}"`);
  }
  return value;
}

function normalizeProviderName(value?: string): AiProviderName {
  const source = (value ?? getEnv("AI_PROVIDER") ?? DEFAULT_PROVIDER).toLowerCase();

  if (source === "claude") return "anthropic";
  if (source === "gpt") return "openai";
  if (source === "llama") return "ollama";

  return (source as AiProviderName) || DEFAULT_PROVIDER;
}

function getModelForProvider(providerName: AiProviderName, requested?: string): string {
  if (requested) return requested;

  switch (providerName) {
    case "anthropic":
      return getEnv("ANTHROPIC_MODEL") ?? "claude-sonnet-4-6";
    case "openai":
      return getEnv("OPENAI_MODEL") ?? "gpt-4o-mini";
    case "groq":
      return getEnv("GROQ_MODEL") ?? "llama-3.1-8b-instant";
    case "ollama":
      return getEnv("OLLAMA_MODEL") ?? "llama3.1";
    default:
      return "gpt-4o-mini";
  }
}

async function postJson<T>(url: string, payload: Record<string, unknown>, headers: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`AI provider request failed (${response.status}): ${text || response.statusText}`);
  }

  return (await response.json()) as T;
}

class AnthropicProvider implements AiProvider {
  name: AiProviderName = "anthropic";
  model: string;

  constructor(model?: string) {
    this.model = getModelForProvider("anthropic", model);
  }

  async chat(input: ChatRequest): Promise<string> {
    const apiKey = ensureApiKey("ANTHROPIC_API_KEY", "anthropic");
    const payload = {
      model: this.model,
      max_tokens: input.maxTokens ?? 500,
      system: input.system,
      messages: input.messages.map((msg) => ({ role: msg.role, content: msg.content })),
    };

    const response = await postJson<{ content?: Array<{ type?: string; text?: string }> }>(
      "https://api.anthropic.com/v1/messages",
      payload,
      {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
    );

    return (response.content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("\n")
      .trim();
  }
}

class OpenAiProvider implements AiProvider {
  name: AiProviderName = "openai";
  model: string;

  constructor(model?: string) {
    this.model = getModelForProvider("openai", model);
  }

  async chat(input: ChatRequest): Promise<string> {
    const apiKey = ensureApiKey("OPENAI_API_KEY", "openai");
    const response = await postJson<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(
      "https://api.openai.com/v1/chat/completions",
      {
        model: this.model,
        messages: [
          ...(input.system ? [{ role: "system", content: input.system }] : []),
          ...input.messages,
        ],
        max_tokens: input.maxTokens ?? 500,
      },
      {
        Authorization: `Bearer ${apiKey}`,
      },
    );

    return response.choices?.[0]?.message?.content?.trim() ?? "";
  }
}

class GroqProvider implements AiProvider {
  name: AiProviderName = "groq";
  model: string;

  constructor(model?: string) {
    this.model = getModelForProvider("groq", model);
  }

  async chat(input: ChatRequest): Promise<string> {
    const apiKey = ensureApiKey("GROQ_API_KEY", "groq");
    const response = await postJson<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        model: this.model,
        messages: [
          ...(input.system ? [{ role: "system", content: input.system }] : []),
          ...input.messages,
        ],
        max_tokens: input.maxTokens ?? 500,
      },
      {
        Authorization: `Bearer ${apiKey}`,
      },
    );

    return response.choices?.[0]?.message?.content?.trim() ?? "";
  }
}

class OllamaProvider implements AiProvider {
  name: AiProviderName = "ollama";
  model: string;

  constructor(model?: string) {
    this.model = getModelForProvider("ollama", model);
  }

  async chat(input: ChatRequest): Promise<string> {
    const baseUrl = getEnv("OLLAMA_BASE_URL") ?? "http://localhost:11434";
    const response = await postJson<{
      message?: { content?: string };
    }>(`${baseUrl.replace(/\/$/, "")}/api/chat`, {
      model: this.model,
      stream: false,
      messages: [
        ...(input.system ? [{ role: "system", content: input.system }] : []),
        ...input.messages,
      ],
    }, {});

    return response.message?.content?.trim() ?? "";
  }
}

export class AiProviderFactory {
  static resolveProviderName(providerName?: string): AiProviderName {
    return normalizeProviderName(providerName);
  }

  static create(input: { provider?: string; model?: string } = {}): AiProvider {
    const providerName = this.resolveProviderName(input.provider);
    const model = input.model ?? getModelForProvider(providerName, undefined);

    switch (providerName) {
      case "openai":
        return new OpenAiProvider(model);
      case "groq":
        return new GroqProvider(model);
      case "ollama":
        return new OllamaProvider(model);
      case "anthropic":
      default:
        return new AnthropicProvider(model);
    }
  }
}
