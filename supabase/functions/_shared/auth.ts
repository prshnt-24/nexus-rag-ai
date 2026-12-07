import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface AppUser {
  id: string;
  authUserId: string;
  email: string;
  name: string;
  role: string;
  isGuest: boolean;
  guestExpiresAt?: string;
}

export function createAdminClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createPublicClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function authenticate(
  request: Request,
  admin: SupabaseClient,
): Promise<{ user: AppUser; accessToken: string } | null> {
  const authorization = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) return null;

  const accessToken = match[1];
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !authData.user) return null;

  const { data: profile, error: profileError } = await admin
    .from("users")
    .select("id, auth_user_id, email, name, role, is_guest, guest_expires_at")
    .eq("auth_user_id", authData.user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile) return null;

  return {
    accessToken,
    user: {
      id: String(profile.id),
      authUserId: String(authData.user.id),
      email: String(profile.email),
      name: String(profile.name),
      role: String(profile.role),
      isGuest: profile.is_guest === true,
      guestExpiresAt: typeof profile.guest_expires_at === "string" ? profile.guest_expires_at : undefined,
    },
  };
}
