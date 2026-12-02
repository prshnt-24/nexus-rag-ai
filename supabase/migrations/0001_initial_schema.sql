CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.users (
  id text PRIMARY KEY,
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name varchar(100) NOT NULL,
  email varchar(150) NOT NULL UNIQUE,
  password_hash varchar(255),
  role text NOT NULL DEFAULT 'Student' CHECK (role IN ('Student', 'Researcher', 'Professional', 'Admin')),
  avatar_url varchar(255),
  storage_limit_bytes bigint NOT NULL DEFAULT 53687091200,
  storage_used_bytes bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON public.users (lower(email));

CREATE TABLE IF NOT EXISTS public.user_settings (
  id text PRIMARY KEY,
  user_id text NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  llm_model varchar(50) DEFAULT 'gemini-flash-latest',
  embedding_model varchar(50) DEFAULT 'gemini-embedding-2-preview',
  vector_database varchar(50) DEFAULT 'Supabase pgvector',
  hybrid_search boolean DEFAULT true,
  reranking boolean DEFAULT true,
  citations_enabled boolean DEFAULT true,
  long_context_128k boolean DEFAULT false,
  top_k integer DEFAULT 6,
  temperature numeric(3,2) DEFAULT 0.20,
  theme varchar(20) DEFAULT 'dark',
  notification_system boolean DEFAULT true,
  notification_study boolean DEFAULT true,
  notification_upload boolean DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.documents (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  file_name varchar(255) NOT NULL,
  file_type varchar(20) NOT NULL,
  file_size_bytes bigint NOT NULL,
  file_path varchar(500) NOT NULL,
  status text NOT NULL DEFAULT 'Ready',
  category varchar(100) DEFAULT 'General',
  total_pages integer DEFAULT 1,
  total_chunks integer DEFAULT 0,
  summary text,
  tags_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_user_idx ON public.documents(user_id);
CREATE INDEX IF NOT EXISTS documents_type_idx ON public.documents(file_type);
CREATE INDEX IF NOT EXISTS documents_category_idx ON public.documents(category);

CREATE TABLE IF NOT EXISTS public.document_chunks (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL,
  page_number integer DEFAULT 1,
  content text NOT NULL,
  token_count integer DEFAULT 0,
  embedding_json jsonb,
  embedding extensions.vector(768),
  embedding_model varchar(128),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chunks_document_idx ON public.document_chunks(document_id);
CREATE INDEX IF NOT EXISTS chunks_page_idx ON public.document_chunks(page_number);
CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON public.document_chunks
  USING hnsw (embedding extensions.vector_cosine_ops);

CREATE TABLE IF NOT EXISTS public.collections (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  description text,
  color_hex varchar(20) DEFAULT '#8b5cf6',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.collection_documents (
  collection_id text NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, document_id)
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user_idx ON public.conversations(user_id);

CREATE TABLE IF NOT EXISTS public.messages (
  id text PRIMARY KEY,
  sequence_id bigserial UNIQUE NOT NULL,
  conversation_id text NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content text NOT NULL,
  response_time_ms integer DEFAULT 0,
  confidence_score numeric(5,2),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON public.messages(conversation_id);

CREATE TABLE IF NOT EXISTS public.citations (
  id text PRIMARY KEY,
  message_id text NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  chunk_id text REFERENCES public.document_chunks(id) ON DELETE SET NULL,
  page_number integer DEFAULT 1,
  relevance_score numeric(5,2) NOT NULL,
  snippet text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS citations_message_idx ON public.citations(message_id);

CREATE TABLE IF NOT EXISTS public.search_history (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  query varchar(500) NOT NULL,
  category varchar(100) DEFAULT 'General',
  results_count integer DEFAULT 0,
  response_time_ms integer DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS search_history_user_idx ON public.search_history(user_id);

CREATE TABLE IF NOT EXISTS public.activities (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  description text,
  activity_type varchar(50) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activities_user_idx ON public.activities(user_id);

CREATE TABLE IF NOT EXISTS public.notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  message text NOT NULL,
  is_read boolean DEFAULT false,
  notification_type varchar(50) DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.study_modules (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  topic varchar(150) NOT NULL,
  module_type text NOT NULL CHECK (module_type IN ('notes', 'mcq', 'flashcards', 'study_plan')),
  content_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.research_sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  topic varchar(255) NOT NULL,
  summary text NOT NULL,
  findings_json jsonb,
  contradictions_json jsonb,
  sources_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_workspaces (
  id text PRIMARY KEY,
  name varchar(150) NOT NULL,
  owner_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan text DEFAULT 'Pro' CHECK (plan IN ('Free', 'Pro', 'Enterprise')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.workspace_members (
  workspace_id text NOT NULL REFERENCES public.team_workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role text DEFAULT 'Viewer' CHECK (role IN ('Owner', 'Admin', 'Editor', 'Viewer')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.automations (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name varchar(150) NOT NULL,
  trigger_type varchar(100) NOT NULL,
  action_type varchar(100) NOT NULL,
  frequency varchar(50) DEFAULT 'Daily',
  is_active boolean DEFAULT true,
  last_run timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.workspace_invitations (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES public.team_workspaces(id) ON DELETE CASCADE,
  invited_by text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email varchar(150) NOT NULL,
  role text DEFAULT 'Viewer' CHECK (role IN ('Admin', 'Editor', 'Viewer')),
  token_hash char(64) NOT NULL UNIQUE,
  status text DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Revoked', 'Expired')),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invitation_email_status_idx ON public.workspace_invitations(email, status);

CREATE TABLE IF NOT EXISTS public.integration_connections (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider varchar(50) NOT NULL,
  status text DEFAULT 'Disconnected' CHECK (status IN ('Disconnected', 'Configured', 'Connected', 'Error')),
  config_json jsonb,
  secret_reference varchar(255),
  last_sync timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS public.study_attempts (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  module_id text,
  attempt_type text NOT NULL CHECK (attempt_type IN ('mcq', 'flashcard', 'plan')),
  score numeric(5,2),
  total_items integer DEFAULT 0,
  correct_items integer DEFAULT 0,
  content_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS study_attempt_user_idx ON public.study_attempts(user_id, created_at);

CREATE TABLE IF NOT EXISTS public.automation_executions (
  id text PRIMARY KEY,
  automation_id text NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text DEFAULT 'Running' CHECK (status IN ('Running', 'Completed', 'Failed')),
  error_message text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS automation_execution_status_idx ON public.automation_executions(status);
CREATE INDEX IF NOT EXISTS automation_execution_started_idx ON public.automation_executions(started_at);

CREATE TABLE IF NOT EXISTS public.knowledge_entities (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name varchar(150) NOT NULL,
  entity_type varchar(50) NOT NULL DEFAULT 'Concept',
  mention_count integer DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name, entity_type)
);
CREATE INDEX IF NOT EXISTS entities_user_type_idx ON public.knowledge_entities(user_id, entity_type);
CREATE TABLE IF NOT EXISTS public.chunk_entities (
  chunk_id text NOT NULL REFERENCES public.document_chunks(id) ON DELETE CASCADE,
  entity_id text NOT NULL REFERENCES public.knowledge_entities(id) ON DELETE CASCADE,
  confidence numeric(5,2) DEFAULT 80.00,
  PRIMARY KEY (chunk_id, entity_id)
);
CREATE TABLE IF NOT EXISTS public.knowledge_edges (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source_entity_id text NOT NULL REFERENCES public.knowledge_entities(id) ON DELETE CASCADE,
  target_entity_id text NOT NULL REFERENCES public.knowledge_entities(id) ON DELETE CASCADE,
  relation varchar(100) NOT NULL DEFAULT 'related_to',
  weight numeric(5,2) DEFAULT 1.00,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS knowledge_edges_user_idx ON public.knowledge_edges(user_id);
CREATE TABLE IF NOT EXISTS public.knowledge_bases (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name varchar(150) NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.knowledge_base_documents (
  knowledge_base_id text NOT NULL REFERENCES public.knowledge_bases(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (knowledge_base_id, document_id)
);
CREATE TABLE IF NOT EXISTS public.refresh_tokens (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'user_settings', 'documents', 'collections', 'conversations',
    'integration_connections', 'knowledge_entities', 'knowledge_bases'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I', table_name);
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      table_name
    );
  END LOOP;
END;
$$;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'user_settings', 'documents', 'document_chunks', 'collections',
    'collection_documents', 'conversations', 'messages', 'citations', 'search_history',
    'activities', 'notifications', 'study_modules', 'research_sessions', 'team_workspaces',
    'workspace_members', 'automations', 'workspace_invitations', 'integration_connections',
    'study_attempts', 'automation_executions', 'knowledge_entities', 'chunk_entities',
    'knowledge_edges', 'knowledge_bases', 'knowledge_base_documents', 'refresh_tokens'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
  END LOOP;
END;
$$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documents',
  'documents',
  false,
  52428800,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/csv'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
