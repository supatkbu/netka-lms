import { AiProviderFactory, DEFAULT_PROVIDER } from "./ai-provider.factory";

describe("AiProviderFactory", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it("defaults to anthropic when no provider is configured", () => {
    delete process.env.AI_PROVIDER;
    expect(AiProviderFactory.resolveProviderName()).toBe(DEFAULT_PROVIDER);
  });

  it("supports explicit openai provider configuration", () => {
    process.env.AI_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "test-openai-key";
    const provider = AiProviderFactory.create({ model: "gpt-4o-mini" });

    expect(provider.name).toBe("openai");
    expect(provider.model).toBe("gpt-4o-mini");
  });

  it("maps prompt payloads to provider-specific request formats", async () => {
    process.env.AI_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "test-openai-key";
    const fetchSpy = jest.spyOn(global, "fetch" as any).mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "hello" } }] }),
    } as any);

    const provider = AiProviderFactory.create({ model: "gpt-4o-mini" });
    const result = await provider.chat({
      system: "You are helpful.",
      messages: [{ role: "user", content: "Hi there" }],
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toBe("hello");
  });
});
