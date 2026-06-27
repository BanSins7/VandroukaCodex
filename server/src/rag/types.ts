export type KnowledgeSource =
  | "location_catalog"
  | "travel_guide"
  | "trip_note"
  | "route_stop"
  | "web_cache";

export type KnowledgeChunkRow = {
  id: string;
  source: KnowledgeSource;
  source_id: string | null;
  title: string;
  content: string;
  content_hash: string;
  metadata_json: Record<string, unknown>;
};

export type RagHit = {
  id: string;
  source: KnowledgeSource;
  title: string;
  content: string;
  score: number;
  metadata?: Record<string, unknown>;
};

export type RagContextResult = {
  context: string;
  hits: RagHit[];
  webUsed: boolean;
  tripContextUsed: boolean;
};

export type IndexableChunk = {
  id: string;
  source: KnowledgeSource;
  sourceId?: string;
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
};
