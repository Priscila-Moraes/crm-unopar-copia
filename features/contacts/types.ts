export type ContactTemperatureFilter = 'ALL' | 'on_fire' | 'hot' | 'warm' | 'cold' | 'none';

export type ContactPoleOption = {
  id: string;
  name: string;
  connected?: boolean;
};

export type ContactEnrichment = {
  contactId: string;
  conversationId?: string | null;
  conversationPhone?: string | null;
  poleId?: string | null;
  poleName?: string | null;
  pipelineStage?: string | null;
  courseProcess?: string | null;
  course?: string | null;
  modality?: string | null;
  score?: number | null;
  temperature?: string | null;
  isInternal?: boolean;
  lastMessageAt?: string | null;
};

export type ContactEnrichmentMap = Record<string, ContactEnrichment>;
