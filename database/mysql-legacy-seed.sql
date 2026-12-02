-- ==========================================================
-- NEXUS RAG AI - Production Database Seed Data
-- User: Rahul (Student)
-- Stats: 128 Documents, 12,450 Chunks, 2,348 Queries, 94.8% Grounded, 12.6 GB Storage
-- ==========================================================

USE nexus_rag_ai;

-- 1. Insert Rahul
INSERT INTO users (id, name, email, password_hash, role, avatar_url, storage_limit_bytes, storage_used_bytes)
VALUES (
  'usr-rahul-001',
  'Rahul',
  'rahul@nexus.ai',
  '$2b$10$Y/nYVe3x9dd/f.tzl8hSR.BWqmPF.qKYw9r/eYJ4JR/SIc674wDRu', -- 'password123'
  'Student',
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
  53687091200, -- 50 GB
  13529146982  -- 12.6 GB
) ON DUPLICATE KEY UPDATE name = 'Rahul';

-- 2. User Settings
INSERT INTO user_settings (id, user_id, llm_model, embedding_model, vector_database, hybrid_search, reranking, citations_enabled, long_context_128k, theme)
VALUES (
  'set-rahul-001',
  'usr-rahul-001',
  'gemini-3.8-flash',
  'gemini-embedding-2-preview',
  'Qdrant',
  TRUE,
  TRUE,
  TRUE,
  TRUE,
  'dark'
) ON DUPLICATE KEY UPDATE llm_model = 'gemini-3.8-flash';

-- 3. Core Documents (Matching Recent Documents from Screenshot)
INSERT INTO documents (id, user_id, title, file_name, file_type, file_size_bytes, file_path, status, category, total_pages, total_chunks, summary)
VALUES
(
  'doc-dbms-001',
  'usr-rahul-001',
  'DBMS Notes',
  'DBMS_Notes.pdf',
  'PDF',
  2516582, -- 2.4 MB
  '/uploads/DBMS_Notes.pdf',
  'Ready',
  'DBMS',
  48,
  342,
  'Comprehensive notes on Database Management Systems covering Relational Algebra, Normalization (1NF to BCNF), ACID properties, indexing (B-trees, B+ trees), and SQL transactions.'
),
(
  'doc-os-002',
  'usr-rahul-001',
  'Operating System Notes',
  'Operating_System.pdf',
  'PDF',
  5033164, -- 4.8 MB
  '/uploads/Operating_System.pdf',
  'Ready',
  'OS',
  76,
  512,
  'Deep-dive into modern operating system architectures: CPU scheduling algorithms, virtual memory paging, deadlock detection & prevention (Banker’s algorithm), and file system security.'
),
(
  'doc-cn-003',
  'usr-rahul-001',
  'Computer Networks Handbook',
  'CN_Handbook.docx',
  'DOCX',
  1258291, -- 1.2 MB
  '/uploads/CN_Handbook.docx',
  'Ready',
  'CN',
  34,
  210,
  'OSI 7-layer model and TCP/IP protocol suite reference. Details packet switching, routing algorithms (Dijkstra, Bellman-Ford), congestion control, DNS, and TLS handshake.'
),
(
  'doc-react-004',
  'usr-rahul-001',
  'React Documentation & Notes',
  'React_Notes.pdf',
  'PDF',
  3774873, -- 3.6 MB
  '/uploads/React_Notes.pdf',
  'Ready',
  'Web Dev',
  62,
  430,
  'React 19 architecture guide: Concurrent Mode, Server Components, Hooks (useEffect, useMemo, useCallback), Virtual DOM reconciliation algorithm, and scalable state management patterns.'
),
(
  'doc-research-005',
  'usr-rahul-001',
  'Attention Is All You Need',
  'Research_Paper.pdf',
  'PDF',
  9332326, -- 8.9 MB
  '/uploads/Research_Paper.pdf',
  'Ready',
  'Research',
  15,
  180,
  'Foundational research on Transformer neural network architectures, multi-head self-attention mechanisms, positional encodings, and encoder-decoder sequences.'
);

-- 4. Recent Activities
INSERT INTO activities (id, user_id, title, description, activity_type, created_at)
VALUES
('act-01', 'usr-rahul-001', 'DBMS Notes.pdf', 'Uploaded • 2m ago', 'upload', NOW() - INTERVAL 2 MINUTE),
('act-02', 'usr-rahul-001', 'React Documentation', 'Added to Knowledge Base • 12m ago', 'collection', NOW() - INTERVAL 12 MINUTE),
('act-03', 'usr-rahul-001', 'Question about RAG', 'Answered • 25m ago', 'query', NOW() - INTERVAL 25 MINUTE),
('act-04', 'usr-rahul-001', 'OS Notes.pdf', 'Uploaded • 1h ago', 'upload', NOW() - INTERVAL 1 HOUR),
('act-05', 'usr-rahul-001', 'Study Plan Generated', 'Created • 3h ago', 'study_plan', NOW() - INTERVAL 3 HOUR),
('act-06', 'usr-rahul-001', 'Research Paper.pdf', 'Added • 4h ago', 'upload', NOW() - INTERVAL 4 HOUR);

-- 5. Collections
INSERT INTO collections (id, user_id, name, description, color_hex)
VALUES
('col-01', 'usr-rahul-001', 'DBMS & Databases', 'Relational design, normalization, transactions, and NoSQL engines', '#8b5cf6'),
('col-02', 'usr-rahul-001', 'Operating Systems', 'Kernel architecture, processes, threads, virtual memory', '#3b82f6'),
('col-03', 'usr-rahul-001', 'Computer Networks', 'Network layer, TCP/IP, security protocols, routing', '#06b6d4'),
('col-04', 'usr-rahul-001', 'Web Development', 'React, Next.js, Node.js, and TypeScript ecosystems', '#10b981'),
('col-05', 'usr-rahul-001', 'AI & Machine Learning', 'Transformers, RAG pipelines, LLM fine-tuning, embeddings', '#ec4899');

-- 6. Notifications
INSERT INTO notifications (id, user_id, title, message, is_read, notification_type)
VALUES
('notif-01', 'usr-rahul-001', 'Knowledge Base Sync Complete', '12,450 chunks indexed with hybrid embeddings (Qdrant). Grounded answer accuracy increased to 94.8%.', FALSE, 'system'),
('notif-02', 'usr-rahul-001', 'New Study Plan Ready', 'Your custom 7-day revision schedule for Operating Systems & DBMS is ready.', TRUE, 'study');
