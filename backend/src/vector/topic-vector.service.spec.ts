import { cosineSimilarity, createTopicEmbedding } from "./topic-vector.service";

describe("topic vector embedding", () => {
  it("is deterministic and normalized", () => {
    const first = createTopicEmbedding("Keycloak login problem");
    const second = createTopicEmbedding("Keycloak login problem");
    expect(first).toEqual(second);
    expect(first).toHaveLength(256);
    expect(cosineSimilarity(first, second)).toBeCloseTo(1, 5);
  });

  it("ranks related titles above unrelated titles", () => {
    const query = createTopicEmbedding("Keycloak login problem");
    const related = createTopicEmbedding("Problem logging in to Keycloak");
    const unrelated = createTopicEmbedding("Course completion certificate");
    expect(cosineSimilarity(query, related)).toBeGreaterThan(cosineSimilarity(query, unrelated));
  });
});
