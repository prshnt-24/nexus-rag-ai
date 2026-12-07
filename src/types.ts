export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'Student' | 'Researcher' | 'Professional' | 'Admin';
  avatarUrl: string;
  isGuest?: boolean;
  storageUsedBytes?: number;
  storageLimitBytes?: number;
  storageUsedGB?: number;
  storageLimitGB?: number;
}

export type FileType = 'PDF' | 'DOCX' | 'TXT' | 'MD' | 'CSV';

export interface DocumentItem {
  id: string;
  title: string;
  fileName: string;
  fileType: FileType;
  fileSizeBytes: number;
  formattedSize: string;
  status: 'Uploading' | 'Processing' | 'Indexing' | 'Ready' | 'Failed';
  category: string;
  totalPages: number;
  totalChunks: number;
  summary: string;
  createdAt: string;
  tags?: string[];
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  chunkIndex: number;
  pageNumber: number;
  content: string;
  tokenCount?: number;
}

export interface Citation {
  id?: string;
  documentId: string;
  documentTitle?: string;
  fileName: string;
  pageNumber: number;
  chunkIndex?: number;
  relevanceScore: number;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  citations?: Citation[];
  confidence?: number;
  responseTime?: number; // seconds
  relatedQuestions?: string[];
}

export interface Conversation {
  id: string;
  title: string;
  updatedAt: string;
  lastMessage?: string;
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  category: string;
  chunksCount: number;
  documentsCount: number;
  x: number;
  y: number;
  color: string;
  glowColor?: string;
}

export interface KnowledgeGraphEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
}

export interface KnowledgeGraphData {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
}

export interface RecentActivity {
  id: string;
  title: string;
  description: string;
  activityType: 'upload' | 'collection' | 'query' | 'study_plan' | 'research';
  timestamp: string;
  timeAgo?: string;
}

export interface DashboardStats {
  totalDocuments: number;
  totalDocumentsChange?: string;
  totalChunks: number;
  totalChunksChange?: string;
  totalQueries: number;
  totalQueriesChange?: string;
  groundedAnswersRate: number; // 94.8
  groundedAnswersChange?: string;
  storageUsedGB: number; // 12.6
  storageLimitGB: number; // 50
  storageUsedChange?: string;
  searchAccuracyRate?: number; // 92
  searchAccuracy?: number;
  responseQualityRate?: number; // 87
  responseQuality?: number;
  avgResponseTimeSec?: number; // 1.2
  avgResponseTime?: number;
  systemUptimeRate?: number; // 99.9
  systemUptime?: number;
}

export interface ModelSettingsState {
  llmModel: string;
  embeddingModel: string;
  vectorDatabase: string;
  hybridSearch: boolean;
  reranking: boolean;
  citations: boolean;
  longContext: boolean;
  topK?: number;
  temperature?: number;
}

export interface CollectionItem {
  id: string;
  name: string;
  description: string;
  colorHex: string;
  documentsCount?: number;
  documentCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface MCQQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceDocument?: string;
  userSelectedIndex?: number;
}

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  tag?: string;
  topic?: string;
}

export interface StudyPlanDay {
  day: string | number;
  title: string;
  topics: string[];
  durationHours?: number;
  estimatedHours?: number;
}

export interface ResearchFinding {
  id?: string;
  title?: string;
  claim?: string;
  description?: string;
  evidenceSnippet?: string;
  confidence?: number;
  confidenceScore?: number;
  sourceDocs?: string[];
  sourceDocument?: string;
}

export interface ResearchContradiction {
  id?: string;
  topic?: string;
  pointOfConflict?: string;
  statementA?: string;
  claimA?: string;
  sourceA: string;
  statementB?: string;
  claimB?: string;
  sourceB: string;
  verdict?: string;
  synthesis?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  type?: 'system' | 'study' | 'upload';
  createdAt?: string;
  timestamp?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: 'Owner' | 'Admin' | 'Editor' | 'Viewer';
  avatarUrl: string;
  joinedAt: string;
}

export interface AutomationTask {
  id: string;
  name: string;
  triggerType?: string;
  trigger?: string;
  actionType?: string;
  frequency?: string;
  isActive?: boolean;
  lastRun: string;
  nextRun?: string;
  status?: string;
}
