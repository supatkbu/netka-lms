import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { DataSource } from "typeorm";

const DIMENSIONS = 256;

function hash(value: string, seed: number): number {
  let result = seed >>> 0;
  for (const character of value) {
    result ^= character.codePointAt(0) ?? 0;
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

export function createTopicEmbedding(text: string): number[] {
  const normalized = text.normalize("NFKC").toLocaleLowerCase("th-TH").replace(/\s+/g, " ").trim();
  const words = normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
  const compact = normalized.replace(/\s/g, "");
  const features = [
    ...words.map((word) => ({ value: `w:${word}`, weight: 2 })),
    ...Array.from({ length: Math.max(0, compact.length - 2) }, (_, index) => ({
      value: `c:${compact.slice(index, index + 3)}`,
      weight: 1,
    })),
  ];
  const vector = Array<number>(DIMENSIONS).fill(0);
  for (const feature of features) {
    const index = hash(feature.value, 2166136261) % DIMENSIONS;
    const sign = hash(feature.value, 2246822519) % 2 === 0 ? 1 : -1;
    vector[index] += feature.weight * sign;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? vector : vector.map((value) => Number((value / norm).toFixed(8)));
}

export function cosineSimilarity(left: number[], right: number[]): number {
  return left.reduce((sum, value, index) => sum + value * (right[index] ?? 0), 0);
}

export interface TopicVectorRecord {
  topicId: string;
  title: string;
  status: string;
}

@Injectable()
export class TopicVectorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TopicVectorService.name);
  private dataSource?: DataSource;
  private ready = false;

  async onModuleInit(): Promise<void> {
    const password = process.env.VECTOR_DB_PASSWORD ?? process.env.POSTGRES_PASSWORD;
    if (!password) {
      this.logger.warn("Vector database credential reference is unavailable; lexical fallback remains active");
      return;
    }
    this.dataSource = new DataSource({
      type: "postgres",
      host: process.env.VECTOR_DB_HOST ?? "vector-db",
      port: Number(process.env.VECTOR_DB_PORT) || 5432,
      username: process.env.VECTOR_DB_USER ?? process.env.POSTGRES_USER ?? "lms",
      password,
      database: process.env.VECTOR_DB_DATABASE ?? process.env.POSTGRES_DB ?? "lms_vectors",
      synchronize: false,
    });
    try {
      await this.dataSource.initialize();
      const rows = await this.dataSource.query(
        "SELECT to_regclass('public.discussion_topic_embedding') AS table_name",
      ) as Array<{ table_name: string | null }>;
      this.ready = !!rows[0]?.table_name;
      if (!this.ready) this.logger.warn("Vector migration is not applied; lexical fallback remains active");
      else this.logger.log("Topic vector index is ready");
    } catch {
      this.logger.warn("Vector database is unavailable; lexical fallback remains active");
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dataSource?.isInitialized) await this.dataSource.destroy();
  }

  async syncTopics(topics: TopicVectorRecord[]): Promise<boolean> {
    if (!this.ready || !this.dataSource?.isInitialized) return false;
    try {
      await this.dataSource.transaction(async (manager) => {
        for (const topic of topics) {
          const vector = `[${createTopicEmbedding(topic.title).join(",")}]`;
          await manager.query(
            `INSERT INTO discussion_topic_embedding (topic_id, title, status, embedding, updated_at)
             VALUES ($1, $2, $3, $4::vector, now())
             ON CONFLICT (topic_id) DO UPDATE SET
               title = EXCLUDED.title, status = EXCLUDED.status,
               embedding = EXCLUDED.embedding, updated_at = now()`,
            [topic.topicId, topic.title, topic.status, vector],
          );
        }
      });
      return true;
    } catch {
      this.logger.warn("Topic vector synchronization failed; lexical fallback remains active");
      return false;
    }
  }

  async search(title: string, limit = 5): Promise<Array<{ topicId: string; similarity: number }> | null> {
    if (!this.ready || !this.dataSource?.isInitialized) return null;
    try {
      const vector = `[${createTopicEmbedding(title).join(",")}]`;
      const rows = await this.dataSource.query(
        `SELECT topic_id AS "topicId", 1 - (embedding <=> $1::vector) AS similarity
         FROM discussion_topic_embedding
         WHERE 1 - (embedding <=> $1::vector) >= 0.18
         ORDER BY embedding <=> $1::vector
         LIMIT $2`,
        [vector, limit],
      ) as Array<{ topicId: string; similarity: string | number }>;
      return rows.map((row) => ({ topicId: row.topicId, similarity: Number(row.similarity) }));
    } catch {
      this.logger.warn("Topic vector query failed; lexical fallback remains active");
      return null;
    }
  }
}

