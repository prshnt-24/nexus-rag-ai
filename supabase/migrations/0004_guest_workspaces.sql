ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS guest_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS users_guest_expiry_idx
  ON public.users (guest_expires_at)
  WHERE is_guest = true;

CREATE TABLE IF NOT EXISTS public.guest_api_usage (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0)
);

ALTER TABLE public.guest_api_usage ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_guest_api_request(
  target_user_id text,
  max_requests integer DEFAULT 100
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_count integer;
BEGIN
  IF max_requests < 1 OR NOT EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = target_user_id
      AND is_guest = true
      AND guest_expires_at > now()
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.guest_api_usage (user_id, window_started_at, request_count)
  VALUES (target_user_id, now(), 1)
  ON CONFLICT (user_id) DO UPDATE
    SET window_started_at = CASE
          WHEN guest_api_usage.window_started_at <= now() - interval '24 hours' THEN now()
          ELSE guest_api_usage.window_started_at
        END,
        request_count = CASE
          WHEN guest_api_usage.window_started_at <= now() - interval '24 hours' THEN 1
          ELSE guest_api_usage.request_count + 1
        END
  RETURNING request_count INTO current_count;

  RETURN current_count <= max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_guest_api_request(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_guest_api_request(text, integer) TO service_role;
