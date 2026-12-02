CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT users.id
  FROM public.users
  WHERE users.auth_user_id = auth.uid()
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.current_app_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_access_workspace(target_workspace_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.team_workspaces w
    WHERE w.id = target_workspace_id
      AND (
        w.owner_id = public.current_app_user_id()
        OR EXISTS (
          SELECT 1
          FROM public.workspace_members wm
          WHERE wm.workspace_id = w.id
            AND wm.user_id = public.current_app_user_id()
        )
      )
  )
$$;

REVOKE ALL ON FUNCTION public.can_access_workspace(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_workspace(text) TO authenticated, service_role;

DO $$
DECLARE
  table_name text;
  policy_action text;
  policy_name text;
  policy_expression text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'user_settings', 'documents', 'collections', 'conversations', 'search_history',
    'activities', 'notifications', 'study_modules', 'research_sessions', 'automations',
    'integration_connections', 'study_attempts', 'automation_executions',
    'knowledge_entities', 'knowledge_bases', 'knowledge_edges'
  ] LOOP
    FOREACH policy_action IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      policy_name := 'app_owner_' || lower(policy_action);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, table_name);
      policy_expression := 'user_id = public.current_app_user_id()';
      IF policy_action = 'INSERT' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
          policy_name, table_name, policy_expression
        );
      ELSIF policy_action = 'UPDATE' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
          policy_name, table_name, policy_expression, policy_expression
        );
      ELSE
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR %s TO authenticated %s (%s)',
          policy_name, table_name, policy_action,
          CASE WHEN policy_action = 'SELECT' THEN 'USING' ELSE 'USING' END,
          policy_expression
        );
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS app_owner_select ON public.users;
CREATE POLICY app_owner_select ON public.users
  FOR SELECT TO authenticated
  USING (id = public.current_app_user_id());
DROP POLICY IF EXISTS app_owner_update ON public.users;
CREATE POLICY app_owner_update ON public.users
  FOR UPDATE TO authenticated
  USING (id = public.current_app_user_id())
  WITH CHECK (id = public.current_app_user_id());

DO $$
DECLARE
  table_name text;
  policy_action text;
  policy_name text;
  policy_expression text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['document_chunks', 'chunk_entities'] LOOP
    policy_expression := CASE table_name
      WHEN 'document_chunks' THEN
        'EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_chunks.document_id AND d.user_id = public.current_app_user_id())'
      ELSE
        'EXISTS (SELECT 1 FROM public.document_chunks c JOIN public.documents d ON d.id = c.document_id WHERE c.id = chunk_entities.chunk_id AND d.user_id = public.current_app_user_id())'
    END;
    FOREACH policy_action IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      policy_name := 'app_owner_' || lower(policy_action);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, table_name);
      IF policy_action = 'INSERT' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
          policy_name, table_name, policy_expression
        );
      ELSIF policy_action = 'UPDATE' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
          policy_name, table_name, policy_expression, policy_expression
        );
      ELSE
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR %s TO authenticated USING (%s)',
          policy_name, table_name, policy_action, policy_expression
        );
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

DO $$
DECLARE
  table_name text;
  policy_action text;
  policy_name text;
  policy_expression text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['collection_documents', 'knowledge_base_documents'] LOOP
    policy_expression := CASE table_name
      WHEN 'collection_documents' THEN
        'EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_documents.collection_id AND c.user_id = public.current_app_user_id()) AND EXISTS (SELECT 1 FROM public.documents d WHERE d.id = collection_documents.document_id AND d.user_id = public.current_app_user_id())'
      ELSE
        'EXISTS (SELECT 1 FROM public.knowledge_bases kb WHERE kb.id = knowledge_base_documents.knowledge_base_id AND kb.user_id = public.current_app_user_id()) AND EXISTS (SELECT 1 FROM public.documents d WHERE d.id = knowledge_base_documents.document_id AND d.user_id = public.current_app_user_id())'
    END;
    FOREACH policy_action IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      policy_name := 'app_owner_' || lower(policy_action);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, table_name);
      IF policy_action = 'INSERT' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
          policy_name, table_name, policy_expression
        );
      ELSIF policy_action = 'UPDATE' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
          policy_name, table_name, policy_expression, policy_expression
        );
      ELSE
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR %s TO authenticated USING (%s)',
          policy_name, table_name, policy_action, policy_expression
        );
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

DROP POLICY IF EXISTS app_owner_select ON public.conversations;
CREATE POLICY app_owner_select ON public.conversations
  FOR SELECT TO authenticated
  USING (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS app_owner_select ON public.messages;
CREATE POLICY app_owner_select ON public.messages
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = messages.conversation_id AND c.user_id = public.current_app_user_id()
  ));

DROP POLICY IF EXISTS app_owner_select ON public.citations;
CREATE POLICY app_owner_select ON public.citations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.messages m
      JOIN public.conversations c ON c.id = m.conversation_id
      WHERE m.id = citations.message_id AND c.user_id = public.current_app_user_id()
    )
    AND EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = citations.document_id AND d.user_id = public.current_app_user_id()
    )
  );

DROP POLICY IF EXISTS app_owner_select ON public.team_workspaces;
CREATE POLICY app_owner_select ON public.team_workspaces
  FOR SELECT TO authenticated
  USING (public.can_access_workspace(id));

DROP POLICY IF EXISTS app_owner_select ON public.workspace_members;
CREATE POLICY app_owner_select ON public.workspace_members
  FOR SELECT TO authenticated
  USING (public.can_access_workspace(workspace_id));

DROP POLICY IF EXISTS app_owner_select ON public.workspace_invitations;
CREATE POLICY app_owner_select ON public.workspace_invitations
  FOR SELECT TO authenticated
  USING (
    invited_by = public.current_app_user_id()
    OR lower(email) = lower(auth.jwt() ->> 'email')
  );

CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_embedding extensions.vector(768),
  target_user_id text,
  allowed_document_ids text[] DEFAULT NULL,
  result_limit integer DEFAULT 8,
  target_embedding_model text DEFAULT NULL
)
RETURNS TABLE (
  id text,
  document_id text,
  title text,
  file_name text,
  category text,
  chunk_index integer,
  page_number integer,
  content text,
  score double precision
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT
    c.id,
    c.document_id,
    d.title,
    d.file_name,
    d.category,
    c.chunk_index,
    c.page_number,
    c.content,
    1 - (c.embedding OPERATOR(extensions.<=>) query_embedding) AS score
  FROM public.document_chunks c
  JOIN public.documents d ON d.id = c.document_id
  WHERE d.user_id = target_user_id
    AND d.status = 'Ready'
    AND c.embedding IS NOT NULL
    AND (target_embedding_model IS NULL OR c.embedding_model = target_embedding_model)
    AND (allowed_document_ids IS NULL OR c.document_id = ANY(allowed_document_ids))
  ORDER BY c.embedding OPERATOR(extensions.<=>) query_embedding
  LIMIT GREATEST(1, LEAST(COALESCE(result_limit, 8), 100))
$$;

REVOKE ALL ON FUNCTION public.match_document_chunks(
  extensions.vector(768), text, text[], integer, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_document_chunks(
  extensions.vector(768), text, text[], integer, text
) TO service_role;

CREATE OR REPLACE FUNCTION public.increment_user_storage(
  target_user_id text,
  added_bytes bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_storage bigint;
  storage_limit bigint;
  updated_storage bigint;
BEGIN
  IF added_bytes IS NULL OR added_bytes < -53687091200 OR added_bytes > 53687091200 THEN
    RAISE EXCEPTION 'Invalid storage adjustment';
  END IF;
  SELECT storage_used_bytes, storage_limit_bytes
  INTO current_storage, storage_limit
  FROM public.users
  WHERE id = target_user_id
  FOR UPDATE;
  IF current_storage IS NULL THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;
  IF added_bytes > 0 AND current_storage + added_bytes > storage_limit THEN
    RAISE EXCEPTION 'Storage limit exceeded';
  END IF;
  UPDATE public.users
  SET storage_used_bytes = GREATEST(0, storage_used_bytes + added_bytes)
  WHERE id = target_user_id
  RETURNING storage_used_bytes INTO updated_storage;
  RETURN updated_storage;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_user_storage(text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_user_storage(text, bigint) TO service_role;

CREATE TABLE IF NOT EXISTS public.pending_document_uploads (
  document_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  object_path text NOT NULL UNIQUE,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes BETWEEN 1 AND 52428800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'cleaning')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.pending_document_uploads
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.pending_document_uploads
  DROP CONSTRAINT IF EXISTS pending_document_uploads_status_check;
ALTER TABLE public.pending_document_uploads
  ADD CONSTRAINT pending_document_uploads_status_check
  CHECK (status IN ('pending', 'processing', 'cleaning'));
ALTER TABLE public.pending_document_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pending_document_uploads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pending_document_uploads TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_document_upload(
  target_user_id text,
  target_document_id text,
  target_object_path text,
  requested_bytes bigint
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_storage bigint;
  storage_limit bigint;
  pending_bytes numeric;
  reservation_expiry timestamptz := now() + interval '3 hours';
BEGIN
  IF requested_bytes IS NULL OR requested_bytes < 1 OR requested_bytes > 52428800
    OR target_document_id !~ '^doc-[a-zA-Z0-9-]{8,80}$'
    OR target_object_path !~ ('^' || target_user_id || '/doc-[a-zA-Z0-9-]{8,80}/[^/]+$') THEN
    RAISE EXCEPTION 'Invalid document upload reservation' USING ERRCODE = '22023';
  END IF;

  SELECT storage_used_bytes, storage_limit_bytes
  INTO current_storage, storage_limit
  FROM public.users
  WHERE id = target_user_id
  FOR UPDATE;
  IF current_storage IS NULL THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(SUM(file_size_bytes), 0)
  INTO pending_bytes
  FROM public.pending_document_uploads
  WHERE user_id = target_user_id AND expires_at > now();

  IF current_storage::numeric + pending_bytes + requested_bytes > storage_limit THEN
    RAISE EXCEPTION 'Storage limit exceeded' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.pending_document_uploads (
    document_id, user_id, object_path, file_size_bytes, expires_at
  ) VALUES (
    target_document_id, target_user_id, target_object_path, requested_bytes, reservation_expiry
  );
  RETURN reservation_expiry;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_document_upload(text, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_document_upload(text, text, text, bigint) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_document_upload(
  target_user_id text,
  target_document_id text,
  target_object_path text,
  requested_bytes bigint
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  claimed boolean := false;
BEGIN
  UPDATE public.pending_document_uploads
  SET status = 'processing', expires_at = GREATEST(expires_at, now() + interval '24 hours')
  WHERE document_id = target_document_id
    AND user_id = target_user_id
    AND object_path = target_object_path
    AND file_size_bytes = requested_bytes
    AND status = 'pending'
    AND expires_at > now()
  RETURNING true INTO claimed;
  RETURN COALESCE(claimed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_document_upload(text, text, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_document_upload(text, text, text, bigint) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_document_upload(
  target_user_id text,
  target_document_id text,
  target_object_path text,
  added_bytes bigint,
  target_total_chunks integer
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  reserved_bytes bigint;
  current_storage bigint;
  storage_limit bigint;
  updated_storage bigint;
  updated_document_id text;
BEGIN
  IF added_bytes IS NULL OR added_bytes < 1 OR added_bytes > 52428800
    OR target_total_chunks IS NULL OR target_total_chunks < 0 THEN
    RAISE EXCEPTION 'Invalid document upload finalization' USING ERRCODE = '22023';
  END IF;

  SELECT file_size_bytes INTO reserved_bytes
  FROM public.pending_document_uploads
  WHERE document_id = target_document_id
    AND user_id = target_user_id
    AND object_path = target_object_path
    AND status = 'processing'
    AND expires_at > now()
  FOR UPDATE;
  IF NOT FOUND OR reserved_bytes <> added_bytes THEN
    RAISE EXCEPTION 'Document upload reservation is missing or expired' USING ERRCODE = 'P0002';
  END IF;

  SELECT storage_used_bytes, storage_limit_bytes
  INTO current_storage, storage_limit
  FROM public.users
  WHERE id = target_user_id
  FOR UPDATE;
  IF current_storage IS NULL THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;
  IF current_storage + added_bytes > storage_limit THEN
    RAISE EXCEPTION 'Storage limit exceeded' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.users
  SET storage_used_bytes = storage_used_bytes + added_bytes
  WHERE id = target_user_id
  RETURNING storage_used_bytes INTO updated_storage;

  UPDATE public.documents
  SET total_chunks = target_total_chunks, status = 'Ready'
  WHERE id = target_document_id AND user_id = target_user_id
  RETURNING id INTO updated_document_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document record not found' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM public.pending_document_uploads
  WHERE document_id = target_document_id AND user_id = target_user_id;
  RETURN updated_storage;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_document_upload(text, text, text, bigint, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_document_upload(text, text, text, bigint, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_expired_document_uploads(
  batch_size integer DEFAULT 100,
  target_user_id text DEFAULT NULL
)
RETURNS TABLE (document_id text, user_id text, object_path text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH candidates AS (
    SELECT p.document_id
    FROM public.pending_document_uploads p
    WHERE p.expires_at <= now()
      AND p.status IN ('pending', 'processing', 'cleaning')
      AND (target_user_id IS NULL OR p.user_id = target_user_id)
    ORDER BY p.expires_at
    FOR UPDATE SKIP LOCKED
    LIMIT GREATEST(1, LEAST(COALESCE(batch_size, 100), 500))
  )
  UPDATE public.pending_document_uploads p
  SET status = 'cleaning'
  FROM candidates c
  WHERE p.document_id = c.document_id
  RETURNING p.document_id, p.user_id, p.object_path
$$;

REVOKE ALL ON FUNCTION public.claim_expired_document_uploads(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_expired_document_uploads(integer, text) TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_knowledge_entities(
  target_user_id text,
  entity_items jsonb
)
RETURNS TABLE (id text, name text, entity_type text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.knowledge_entities (id, user_id, name, entity_type, mention_count)
  SELECT item.id, target_user_id, item.name, item.entity_type, GREATEST(1, item.mention_count)
  FROM jsonb_to_recordset(entity_items) AS item(
    id text,
    name text,
    entity_type text,
    mention_count integer
  )
  ON CONFLICT (user_id, name, entity_type) DO UPDATE
    SET mention_count = public.knowledge_entities.mention_count + EXCLUDED.mention_count
  RETURNING public.knowledge_entities.id, public.knowledge_entities.name, public.knowledge_entities.entity_type
$$;

REVOKE ALL ON FUNCTION public.upsert_knowledge_entities(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_knowledge_entities(text, jsonb) TO service_role;

CREATE TABLE IF NOT EXISTS public.github_oauth_states (
  state_hash char(64) PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.github_oauth_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.github_oauth_states FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.github_oauth_states TO service_role;

DROP POLICY IF EXISTS app_user_documents_select ON storage.objects;
CREATE POLICY app_user_documents_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = public.current_app_user_id()
  );

DROP POLICY IF EXISTS app_user_documents_insert ON storage.objects;
CREATE POLICY app_user_documents_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = public.current_app_user_id()
  );

DROP POLICY IF EXISTS app_user_documents_update ON storage.objects;
CREATE POLICY app_user_documents_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = public.current_app_user_id()
  )
  WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = public.current_app_user_id()
  );

DROP POLICY IF EXISTS app_user_documents_delete ON storage.objects;
CREATE POLICY app_user_documents_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = public.current_app_user_id()
  );
