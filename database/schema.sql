-- ==========================================================
-- NEXUS RAG AI - Production Database Schema (MySQL 8.0+)
-- "Your Knowledge. Supercharged."
-- ==========================================================

CREATE DATABASE IF NOT EXISTS nexus_rag_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE nexus_rag_ai;

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('Student', 'Researcher', 'Professional', 'Admin') DEFAULT 'Student',
  avatar_url VARCHAR(255) DEFAULT NULL,
  storage_limit_bytes BIGINT UNSIGNED DEFAULT 53687091200, -- 50 GB
  storage_used_bytes BIGINT UNSIGNED DEFAULT 13529146982, -- ~12.6 GB
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_email (email)
) ENGINE=InnoDB;

-- 2. User Settings & Model Preferences
CREATE TABLE IF NOT EXISTS user_settings (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL UNIQUE,
  llm_model VARCHAR(50) DEFAULT 'gemini-3.8-flash',
  embedding_model VARCHAR(50) DEFAULT 'gemini-embedding-2-preview',
  vector_database VARCHAR(50) DEFAULT 'Qdrant',
  hybrid_search BOOLEAN DEFAULT TRUE,
  reranking BOOLEAN DEFAULT TRUE,
  citations_enabled BOOLEAN DEFAULT TRUE,
  long_context_128k BOOLEAN DEFAULT TRUE,
  top_k INT UNSIGNED DEFAULT 6,
  temperature DECIMAL(3,2) DEFAULT 0.20,
  theme VARCHAR(20) DEFAULT 'dark',
  notification_system BOOLEAN DEFAULT TRUE,
  notification_study BOOLEAN DEFAULT TRUE,
  notification_upload BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. Documents
CREATE TABLE IF NOT EXISTS documents (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_type VARCHAR(20) NOT NULL, -- PDF, DOCX, TXT, MD, CSV
  file_size_bytes BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  status ENUM('Uploading', 'Processing', 'Indexing', 'Ready', 'Failed') DEFAULT 'Ready',
  category VARCHAR(100) DEFAULT 'General',
  total_pages INT UNSIGNED DEFAULT 1,
  total_chunks INT UNSIGNED DEFAULT 0,
  summary TEXT DEFAULT NULL,
  tags_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_documents_user (user_id),
  INDEX idx_documents_type (file_type),
  INDEX idx_documents_category (category)
) ENGINE=InnoDB;

-- 4. Document Chunks (for RAG & Vector Retrieval)
CREATE TABLE IF NOT EXISTS document_chunks (
  id VARCHAR(36) PRIMARY KEY,
  document_id VARCHAR(36) NOT NULL,
  chunk_index INT UNSIGNED NOT NULL,
  page_number INT UNSIGNED DEFAULT 1,
  content MEDIUMTEXT NOT NULL,
  token_count INT UNSIGNED DEFAULT 0,
  embedding_json JSON DEFAULT NULL, -- Stores vector embedding floats [0.012, ...]
  embedding_model VARCHAR(128) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  INDEX idx_chunks_document (document_id),
  INDEX idx_chunks_page (page_number)
) ENGINE=InnoDB;

-- 5. Collections (Folders / Topics)
CREATE TABLE IF NOT EXISTS collections (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT DEFAULT NULL,
  color_hex VARCHAR(20) DEFAULT '#8b5cf6',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Collection Documents Mapping
CREATE TABLE IF NOT EXISTS collection_documents (
  collection_id VARCHAR(36) NOT NULL,
  document_id VARCHAR(36) NOT NULL,
  added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, document_id),
  FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Conversations
CREATE TABLE IF NOT EXISTS conversations (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_conversations_user (user_id)
) ENGINE=InnoDB;

-- 8. Messages
CREATE TABLE IF NOT EXISTS messages (
  id VARCHAR(36) PRIMARY KEY,
  sequence_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE,
  conversation_id VARCHAR(36) NOT NULL,
  role ENUM('user', 'assistant', 'system') NOT NULL,
  content LONGTEXT NOT NULL,
  response_time_ms INT UNSIGNED DEFAULT 0,
  confidence_score DECIMAL(5,2) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  INDEX idx_messages_conversation (conversation_id)
) ENGINE=InnoDB;

-- 9. Citations (Grounded RAG references)
CREATE TABLE IF NOT EXISTS citations (
  id VARCHAR(36) PRIMARY KEY,
  message_id VARCHAR(36) NOT NULL,
  document_id VARCHAR(36) NOT NULL,
  chunk_id VARCHAR(36) DEFAULT NULL,
  page_number INT UNSIGNED DEFAULT 1,
  relevance_score DECIMAL(5,2) NOT NULL,
  snippet TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  INDEX idx_citations_message (message_id)
) ENGINE=InnoDB;

-- 10. Search & Query History
CREATE TABLE IF NOT EXISTS search_history (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  query VARCHAR(500) NOT NULL,
  category VARCHAR(100) DEFAULT 'General',
  results_count INT UNSIGNED DEFAULT 0,
  response_time_ms INT UNSIGNED DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_search_history_user (user_id)
) ENGINE=InnoDB;

-- 11. Activities Log
CREATE TABLE IF NOT EXISTS activities (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT DEFAULT NULL,
  activity_type VARCHAR(50) NOT NULL, -- upload, query, study_plan, collection, research
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_activities_user (user_id)
) ENGINE=InnoDB;

-- 12. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN DEFAULT FALSE,
  notification_type VARCHAR(50) DEFAULT 'system',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 13. Study Modules (Notes, MCQs, Flashcards, Study Plans)
CREATE TABLE IF NOT EXISTS study_modules (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  topic VARCHAR(150) NOT NULL,
  module_type ENUM('notes', 'mcq', 'flashcards', 'study_plan') NOT NULL,
  content_json JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 14. Research Lab Sessions
CREATE TABLE IF NOT EXISTS research_sessions (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  topic VARCHAR(255) NOT NULL,
  summary TEXT NOT NULL,
  findings_json JSON DEFAULT NULL,
  contradictions_json JSON DEFAULT NULL,
  sources_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 15. Team Workspaces & Members
CREATE TABLE IF NOT EXISTS team_workspaces (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  owner_id VARCHAR(36) NOT NULL,
  plan ENUM('Free', 'Pro', 'Enterprise') DEFAULT 'Pro',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id VARCHAR(36) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  role ENUM('Owner', 'Admin', 'Editor', 'Viewer') DEFAULT 'Viewer',
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (workspace_id, user_id),
  FOREIGN KEY (workspace_id) REFERENCES team_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 16. Automations
CREATE TABLE IF NOT EXISTS workspace_invitations (
  id VARCHAR(36) PRIMARY KEY,
  workspace_id VARCHAR(36) NOT NULL,
  invited_by VARCHAR(36) NOT NULL,
  email VARCHAR(150) NOT NULL,
  role ENUM('Admin','Editor','Viewer') DEFAULT 'Viewer',
  token_hash CHAR(64) NOT NULL,
  status ENUM('Pending','Accepted','Revoked','Expired') DEFAULT 'Pending',
  expires_at TIMESTAMP NOT NULL,
  accepted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (workspace_id) REFERENCES team_workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_invitation_token (token_hash),
  INDEX idx_invitation_email_status (email,status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS integration_connections (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  provider VARCHAR(50) NOT NULL,
  status ENUM('Disconnected','Configured','Connected','Error') DEFAULT 'Disconnected',
  config_json JSON DEFAULT NULL,
  secret_reference VARCHAR(255) DEFAULT NULL,
  last_sync TIMESTAMP NULL DEFAULT NULL,
  last_error TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_integration_user_provider (user_id,provider)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS study_attempts (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  module_id VARCHAR(36) DEFAULT NULL,
  attempt_type ENUM('mcq','flashcard','plan') NOT NULL,
  score DECIMAL(5,2) DEFAULT NULL,
  total_items INT UNSIGNED DEFAULT 0,
  correct_items INT UNSIGNED DEFAULT 0,
  content_json JSON DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_study_attempt_user (user_id,created_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS automations (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  name VARCHAR(150) NOT NULL,
  trigger_type VARCHAR(100) NOT NULL,
  action_type VARCHAR(100) NOT NULL,
  frequency VARCHAR(50) DEFAULT 'Daily',
  is_active BOOLEAN DEFAULT TRUE,
  last_run TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS automation_executions (
  id VARCHAR(36) PRIMARY KEY,
  automation_id VARCHAR(36) NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  status ENUM('Running','Completed','Failed') DEFAULT 'Running',
  error_message TEXT DEFAULT NULL,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (automation_id) REFERENCES automations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_auto_exec_status (status),
  INDEX idx_auto_exec_started (started_at)
) ENGINE=InnoDB;

-- 17. Knowledge Graph Entities
CREATE TABLE IF NOT EXISTS knowledge_entities (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  name VARCHAR(150) NOT NULL,
  entity_type VARCHAR(50) NOT NULL DEFAULT 'Concept',
  mention_count INT UNSIGNED DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_entity_user_name_type (user_id, name, entity_type),
  INDEX idx_entities_user_type (user_id, entity_type)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS chunk_entities (
  chunk_id VARCHAR(36) NOT NULL,
  entity_id VARCHAR(36) NOT NULL,
  confidence DECIMAL(5,2) DEFAULT 80.00,
  PRIMARY KEY (chunk_id, entity_id),
  FOREIGN KEY (chunk_id) REFERENCES document_chunks(id) ON DELETE CASCADE,
  FOREIGN KEY (entity_id) REFERENCES knowledge_entities(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS knowledge_edges (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  source_entity_id VARCHAR(36) NOT NULL,
  target_entity_id VARCHAR(36) NOT NULL,
  relation VARCHAR(100) NOT NULL DEFAULT 'related_to',
  weight DECIMAL(5,2) DEFAULT 1.00,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (source_entity_id) REFERENCES knowledge_entities(id) ON DELETE CASCADE,
  FOREIGN KEY (target_entity_id) REFERENCES knowledge_entities(id) ON DELETE CASCADE,
  INDEX idx_edges_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS knowledge_bases (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS knowledge_base_documents (
  knowledge_base_id VARCHAR(36) NOT NULL,
  document_id VARCHAR(36) NOT NULL,
  added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (knowledge_base_id, document_id),
  FOREIGN KEY (knowledge_base_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL DEFAULT NULL,
  replaced_by VARCHAR(36) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_refresh_token_hash (token_hash),
  INDEX idx_refresh_user (user_id),
  INDEX idx_refresh_expiry (expires_at)
) ENGINE=InnoDB;
