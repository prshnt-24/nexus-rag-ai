import { createAdminClient, createPublicClient, authenticate, type AppUser } from "../_shared/auth.ts";
import { indexDocumentChunks, type ParsedPage } from "../_shared/documents.ts";
import { asString, corsHeaders, errorResponse, formatBytes, json, makeId, readJson } from "../_shared/http.ts";
import { generateText, getEmbedding, getEmbeddingModel, getEmbeddings } from "../_shared/gemini.ts";
import {
  buildExtractiveFlashcards,
  buildExtractiveMCQs,
  buildExtractiveStudyPlan,
  selectStudyPassages,
  type StudyPassage,
} from "../../../server/services/studyFallback.ts";
import { buildExtractiveResearch } from "../../../server/services/extractiveResearch.ts";
import { buildExtractiveContradictions } from "../../../server/services/extractiveContradictions.ts";
import { buildExtractiveChapterSummary } from "../../../server/services/extractiveSummary.ts";
import { detectIntent, getSecondNumberedPoint, mostRecentAssistantReply } from "../../../server/services/intentService.ts";
import { answerContainsDuplicateItems, detectAnswerFormat, validateAnswerFormat } from "../../../server/services/answerValidation.ts";
import bcrypt from "bcryptjs";
import type { SupabaseClient } from "@supabase/supabase-js";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_EXTRACTED_TEXT_BYTES = 4 * 1024 * 1024;
const GUEST_STORAGE_LIMIT_BYTES = 100 * 1024 * 1024;
const GUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const GUEST_DAILY_API_LIMIT = 100;
const ALLOWED_EXTENSIONS = new Set(["pdf", "docx", "txt", "md", "csv"]);
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/csv",
]);

interface ApiContext {
  admin: SupabaseClient;
  anonKey: string;
  url: string;
  user?: AppUser;
  accessToken?: string;
  request: Request;
  route: string[];
  body: Record<string, unknown>;
  query: URLSearchParams;
}

function clients() {
  const url = Deno.env.get("SUPABASE_URL")?.trim() || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim() || "";
  if (!url || !serviceRoleKey || !anonKey) {
    throw new Error("SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY must be configured as Edge Function secrets.");
  }
  return { admin: createAdminClient(url, serviceRoleKey), anonKey, url };
}

function publicUser(profile: Record<string, unknown>) {
  const storageUsed = Number(profile.storage_used_bytes) || 0;
  const storageLimit = Number(profile.storage_limit_bytes) || 53_687_091_200;
  const isGuest = profile.is_guest === true;
  return {
    id: profile.id,
    name: profile.name,
    email: isGuest ? "Guest session" : profile.email,
    role: profile.role,
    isGuest,
    avatarUrl: profile.avatar_url || null,
    storageUsedGB: Number((storageUsed / 1024 ** 3).toFixed(1)),
    storageLimitGB: Number((storageLimit / 1024 ** 3).toFixed(isGuest ? 1 : 0)),
    createdAt: profile.created_at,
  };
}

async function profileForAuthUser(admin: SupabaseClient, authUserId: string) {
  const { data, error } = await admin.from("users")
    .select("id,auth_user_id,name,email,role,is_guest,guest_expires_at,avatar_url,storage_limit_bytes,storage_used_bytes,created_at")
    .eq("auth_user_id", authUserId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function deleteGuestWorkspace(
  admin: SupabaseClient,
  guest: Pick<AppUser, "id"> & { authUserId?: string },
): Promise<void> {
  const { data: documents, error: documentsError } = await admin.from("documents")
    .select("file_path")
    .eq("user_id", guest.id);
  if (documentsError) throw documentsError;
  const { data: pendingUploads, error: pendingUploadsError } = await admin.from("pending_document_uploads")
    .select("object_path")
    .eq("user_id", guest.id);
  if (pendingUploadsError) throw pendingUploadsError;

  const filePaths = [...new Set(
    [...(documents || []).map(document => document.file_path), ...(pendingUploads || []).map(upload => upload.object_path)]
      .map(filePath => String(filePath || ""))
      .filter(Boolean),
  )];
  const bucket = Deno.env.get("SUPABASE_STORAGE_BUCKET") || "documents";
  for (let offset = 0; offset < filePaths.length; offset += 100) {
    const { error } = await admin.storage.from(bucket).remove(filePaths.slice(offset, offset + 100));
    if (error) throw error;
  }

  const { error: profileError } = await admin.from("users").delete().eq("id", guest.id);
  if (profileError) throw profileError;

  if (guest.authUserId) {
    const { error: authError } = await admin.auth.admin.deleteUser(guest.authUserId);
    if (authError) throw authError;
  }
}

async function cleanupExpiredGuestWorkspaces(admin: SupabaseClient): Promise<void> {
  const { data: expired, error } = await admin.from("users")
    .select("id,auth_user_id")
    .eq("is_guest", true)
    .lt("guest_expires_at", new Date().toISOString())
    .limit(25);
  if (error) throw error;

  for (const guest of expired || []) {
    await deleteGuestWorkspace(admin, {
      id: String(guest.id),
      authUserId: guest.auth_user_id ? String(guest.auth_user_id) : undefined,
    });
  }
}

async function requireAppUser(
  context: ApiContext,
  options: { skipGuestQuota?: boolean } = {},
): Promise<AppUser> {
  const auth = await authenticate(context.request, context.admin);
  if (!auth) throw Object.assign(new Error("Invalid or expired access token."), { status: 401 });
  if (auth.user.isGuest) {
    const expiresAt = Date.parse(auth.user.guestExpiresAt || "");
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      await deleteGuestWorkspace(context.admin, auth.user);
      throw Object.assign(new Error("Your guest session expired and its workspace was deleted."), { status: 401 });
    }

    const nextExpiry = new Date(Date.now() + GUEST_SESSION_TTL_MS).toISOString();
    const { error: expiryError } = await context.admin.from("users")
      .update({ guest_expires_at: nextExpiry })
      .eq("id", auth.user.id)
      .eq("is_guest", true);
    if (expiryError) throw expiryError;
    auth.user.guestExpiresAt = nextExpiry;

    if (!options.skipGuestQuota) {
      const { data: allowed, error: quotaError } = await context.admin.rpc("consume_guest_api_request", {
        target_user_id: auth.user.id,
        max_requests: GUEST_DAILY_API_LIMIT,
      });
      if (quotaError) throw quotaError;
      if (!allowed) {
        throw Object.assign(new Error("Guest daily usage limit reached. Sign in for continued use."), { status: 429 });
      }
    }
  }
  context.user = auth.user;
  context.accessToken = auth.accessToken;
  return auth.user;
}

async function handleAuth(context: ApiContext): Promise<Response | null> {
  const { route, request, body, admin, anonKey, url } = context;
  const path = route.join("/");

  if (path === "auth/guest" && request.method === "POST") {
    await cleanupExpiredGuestWorkspaces(admin);
    const auth = createPublicClient(url, anonKey);
    const { data, error } = await auth.auth.signInAnonymously({ options: { data: { name: "Guest" } } });
    if (error || !data.user || !data.session) {
      return json(
        { error: error?.message || "Supabase could not start a guest session." },
        error?.status === 429 ? 429 : 503,
      );
    }

    const profileId = makeId("usr");
    const guestEmail = `guest+${data.user.id}@guest.nexus.invalid`;
    const guestExpiresAt = new Date(Date.now() + GUEST_SESSION_TTL_MS).toISOString();
    const { data: profile, error: profileError } = await admin.from("users").insert({
      id: profileId,
      auth_user_id: data.user.id,
      name: "Guest",
      email: guestEmail,
      role: "Student",
      is_guest: true,
      guest_expires_at: guestExpiresAt,
      avatar_url: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80",
      storage_limit_bytes: GUEST_STORAGE_LIMIT_BYTES,
      storage_used_bytes: 0,
    }).select("id,auth_user_id,name,email,role,is_guest,guest_expires_at,avatar_url,storage_limit_bytes,storage_used_bytes,created_at").single();
    if (profileError || !profile) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw profileError || new Error("Could not create the guest workspace.");
    }

    const { error: settingsError } = await admin.from("user_settings").insert({
      id: makeId("set"),
      user_id: profileId,
    });
    if (settingsError) {
      await admin.from("users").delete().eq("id", profileId);
      await admin.auth.admin.deleteUser(data.user.id);
      throw settingsError;
    }

    return json({
      message: "Private guest workspace created.",
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user: publicUser(profile),
    }, 201);
  }

  if (path === "auth/register" && request.method === "POST") {
    const name = asString(body.name, 100);
    const email = asString(body.email, 150).toLowerCase();
    const password = body.password;
    if (!name) return json({ error: "Valid name is required." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Valid email address is required." }, 400);
    if (typeof password !== "string" || password.length < 6) {
      return json({ error: "Password must be at least 6 characters long." }, 400);
    }

    const { data: existing, error: existingError } = await admin.from("users")
      .select("id").ilike("email", email).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return json({ error: "A user with this email already exists." }, 409);

    const auth = createPublicClient(url, anonKey);
    const { data, error } = await auth.auth.signUp({ email, password, options: { data: { name, role: "Student" } } });
    if (error || !data.user) return json({ error: error?.message || "Supabase could not create the account." }, 400);
    if (!data.user.identities?.length) return json({ error: "A user with this email already exists." }, 409);

    const profileId = makeId("usr");
    const { data: profile, error: profileError } = await admin.from("users").insert({
      id: profileId,
      auth_user_id: data.user.id,
      name,
      email,
      role: "Student",
      avatar_url: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80",
      storage_limit_bytes: 53_687_091_200,
      storage_used_bytes: 0,
    }).select("id,auth_user_id,name,email,role,avatar_url,storage_limit_bytes,storage_used_bytes,created_at").single();
    if (profileError || !profile) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw profileError || new Error("Could not save the new user profile.");
    }

    const { error: settingsError } = await admin.from("user_settings").insert({
      id: makeId("set"),
      user_id: profileId,
    });
    if (settingsError) {
      await admin.from("users").delete().eq("id", profileId);
      await admin.auth.admin.deleteUser(data.user.id);
      throw settingsError;
    }
    await admin.from("activities").insert({
      id: makeId("act"),
      user_id: profileId,
      title: "New Account Registered",
      description: "User registered new account",
      activity_type: "auth",
    });

    return json({
      message: data.session ? "User registered successfully." : "Check your email to confirm your account.",
      confirmationRequired: !data.session,
      ...(data.session ? { token: data.session.access_token, refreshToken: data.session.refresh_token } : {}),
      user: publicUser(profile),
    }, 201);
  }

  if (path === "auth/login" && request.method === "POST") {
    const email = asString(body.email, 150).toLowerCase();
    const password = body.password;
    if (!email || typeof password !== "string") return json({ error: "Email and password are required." }, 400);
    const auth = createPublicClient(url, anonKey);
    let signedIn = await auth.auth.signInWithPassword({ email, password });

    if (signedIn.error || !signedIn.data.user || !signedIn.data.session) {
      const { data: legacy, error: legacyError } = await admin.from("users")
        .select("id,name,role,password_hash,auth_user_id")
        .ilike("email", email)
        .maybeSingle();
      if (legacyError) throw legacyError;
      if (!legacy?.password_hash || legacy.auth_user_id ||
        !(await bcrypt.compare(password, String(legacy.password_hash)))) {
        return json({ error: "Invalid email or password." }, 401);
      }

      const { data: imported, error: importError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name: legacy.name, role: legacy.role },
      });
      if (importError || !imported.user) {
        console.error("[edge-api] Legacy Auth account could not be linked.", { code: importError?.code });
        return json({ error: "Could not migrate this account to Supabase Auth. Please try again later." }, 503);
      }
      const { error: linkError } = await admin.from("users")
        .update({ auth_user_id: imported.user.id, password_hash: null })
        .eq("id", legacy.id).is("auth_user_id", null);
      if (linkError) {
        await admin.auth.admin.deleteUser(imported.user.id);
        throw linkError;
      }
      signedIn = await auth.auth.signInWithPassword({ email, password });
    }
    if (signedIn.error || !signedIn.data.user || !signedIn.data.session) {
      return json({ error: "Invalid email or password." }, 401);
    }
    const profile = await profileForAuthUser(admin, signedIn.data.user.id);
    if (!profile) return json({ error: "Account profile is not linked. Contact support." }, 403);
    await admin.from("activities").insert({
      id: makeId("act"),
      user_id: profile.id,
      title: "Account Login",
      description: "User logged in successfully",
      activity_type: "auth",
    });
    return json({
      message: "Login successful.",
      token: signedIn.data.session.access_token,
      refreshToken: signedIn.data.session.refresh_token,
      user: publicUser(profile),
    });
  }

  if (path === "auth/refresh" && request.method === "POST") {
    const refreshToken = asString(body.refreshToken, 4096);
    if (!refreshToken) return json({ error: "Refresh token is required." }, 400);
    const auth = createPublicClient(url, anonKey);
    const { data, error } = await auth.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) return json({ error: "Refresh token is invalid or expired." }, 401);
    if (data.user) {
      const profile = await profileForAuthUser(admin, data.user.id);
      if (profile?.is_guest) {
        const expiresAt = Date.parse(String(profile.guest_expires_at || ""));
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
          await deleteGuestWorkspace(admin, {
            id: String(profile.id),
            authUserId: String(profile.auth_user_id),
          });
          return json({ error: "Your guest session expired and its workspace was deleted." }, 401);
        }
        const { error: expiryError } = await admin.from("users")
          .update({ guest_expires_at: new Date(Date.now() + GUEST_SESSION_TTL_MS).toISOString() })
          .eq("id", profile.id)
          .eq("is_guest", true);
        if (expiryError) throw expiryError;
      }
    }
    return json({ token: data.session.access_token, refreshToken: data.session.refresh_token });
  }

  if (path === "auth/end-guest" && request.method === "POST") {
    const user = await requireAppUser(context, { skipGuestQuota: true });
    if (!user.isGuest) return json({ error: "Only a guest session can be ended this way." }, 403);
    await deleteGuestWorkspace(admin, user);
    return json({ message: "Guest workspace and uploaded documents deleted." });
  }

  if (path === "auth/logout" && request.method === "POST") {
    const auth = await requireAppUser(context);
    const refreshToken = asString(body.refreshToken, 4096);
    if (refreshToken) {
      const client = createPublicClient(url, anonKey);
      const { error: sessionError } = await client.auth.setSession({
        access_token: context.accessToken || "",
        refresh_token: refreshToken,
      });
      if (sessionError) throw sessionError;
      const { error } = await client.auth.signOut();
      if (error) throw error;
    }
    return json({ message: "Logged out successfully.", userId: auth.id });
  }

  if (!path.startsWith("auth/")) return null;
  const user = await requireAppUser(context);
  if (path === "auth/me" && request.method === "GET") {
    const { data, error } = await admin.from("users")
      .select("id,auth_user_id,name,email,role,is_guest,guest_expires_at,avatar_url,storage_limit_bytes,storage_used_bytes,created_at")
      .eq("id", user.id).maybeSingle();
    if (error) throw error;
    return data ? json(publicUser(data)) : json({ error: "User not found." }, 404);
  }
  if (path === "auth/profile" && request.method === "PUT") {
    const updates: Record<string, string> = {};
    if (typeof body.name === "string") {
      const name = asString(body.name, 100);
      if (!name) return json({ error: "Name cannot be empty." }, 400);
      updates.name = name;
    }
    if (typeof body.avatarUrl === "string") updates.avatar_url = asString(body.avatarUrl, 255);
    if (!Object.keys(updates).length) return json({ error: "Provide a profile field to update." }, 400);
    const { data, error } = await admin.from("users")
      .update(updates)
      .eq("id", user.id)
      .select("id,auth_user_id,name,email,role,is_guest,guest_expires_at,avatar_url,storage_limit_bytes,storage_used_bytes,created_at")
      .single();
    if (error) throw error;
    if (typeof updates.name === "string") {
      const { error: authError } = await admin.auth.admin.updateUserById(user.authUserId, {
        user_metadata: { name: updates.name },
      });
      if (authError) throw authError;
    }
    return json({ message: "Profile updated successfully.", user: publicUser(data) });
  }
  if (path === "auth/password" && request.method === "PUT") {
    const currentPassword = body.currentPassword;
    const newPassword = body.newPassword;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return json({ error: "Both current and new password are required." }, 400);
    }
    if (newPassword.length < 6) return json({ error: "New password must be at least 6 characters long." }, 400);
    const client = createPublicClient(url, anonKey);
    const { error: verifyError } = await client.auth.signInWithPassword({ email: user.email, password: currentPassword });
    if (verifyError) return json({ error: "Current password does not match." }, 400);
    const { error } = await admin.auth.admin.updateUserById(user.authUserId, { password: newPassword });
    if (error) throw error;
    return json({ message: "Password updated successfully." });
  }
  if (path === "auth/account" && request.method === "DELETE") {
    const { data: docs, error: docsError } = await admin.from("documents")
      .select("file_path").eq("user_id", user.id);
    if (docsError) throw docsError;
    for (const document of docs || []) {
      if (document.file_path) {
        const { error } = await admin.storage.from(Deno.env.get("SUPABASE_STORAGE_BUCKET") || "documents")
          .remove([String(document.file_path)]);
        if (error) throw error;
      }
    }
    const { error: profileDeleteError } = await admin.from("users").delete().eq("id", user.id);
    if (profileDeleteError) throw profileDeleteError;
    const { error } = await admin.auth.admin.deleteUser(user.authUserId);
    if (error) throw error;
    return json({ message: "Account and owned data deleted successfully." });
  }
  return json({ error: "Authentication route not found." }, 404);
}

function storedName(fileName: string): string {
  return fileName.split(/[\\/]/).pop()!.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function documentResponse(document: Record<string, unknown>) {
  const size = Number(document.file_size_bytes) || 0;
  const tags = Array.isArray(document.tags_json) ? document.tags_json : [];
  return {
    id: document.id,
    title: document.title || document.file_name || "Document",
    fileName: document.file_name || "document",
    fileType: document.file_type || "TXT",
    fileSizeBytes: size,
    formattedSize: formatBytes(size),
    status: document.status || "Ready",
    category: document.category || "General",
    totalPages: Number(document.total_pages) || 1,
    totalChunks: Number(document.total_chunks) || 0,
    summary: document.summary || "",
    tags,
    createdAt: document.created_at,
  };
}

function relationObject(value: unknown): Record<string, unknown> | undefined {
  const record = Array.isArray(value) ? value[0] : value;
  return record && typeof record === "object" ? record as Record<string, unknown> : undefined;
}

async function cleanupExpiredUploadReservations(
  admin: SupabaseClient,
  bucket: string,
  userId?: string,
): Promise<void> {
  while (true) {
    const { data: expired, error } = await admin.rpc("claim_expired_document_uploads", {
      batch_size: 100,
      target_user_id: userId || null,
    });
    if (error) throw error;
    if (!expired?.length) return;

    for (const upload of expired) {
      const { data: document, error: documentError } = await admin.from("documents")
        .select("status")
        .eq("id", upload.document_id)
        .eq("user_id", upload.user_id)
        .maybeSingle();
      if (documentError) throw documentError;
      if (document?.status !== "Ready") {
        const { error: storageError } = await admin.storage.from(bucket).remove([upload.object_path]);
        if (storageError) throw storageError;
        const { error: documentDeleteError } = await admin.from("documents")
          .delete().eq("id", upload.document_id).eq("user_id", upload.user_id);
        if (documentDeleteError) throw documentDeleteError;
      }
      const { error: reservationError } = await admin.from("pending_document_uploads")
        .delete().eq("document_id", upload.document_id).eq("user_id", upload.user_id);
      if (reservationError) throw reservationError;
    }
  }
}

async function discardUploadReservation(
  admin: SupabaseClient,
  bucket: string,
  userId: string,
  documentId: string,
  objectPath: string,
): Promise<void> {
  if (objectPath.startsWith(`${userId}/`)) {
    const { error: storageError } = await admin.storage.from(bucket).remove([objectPath]);
    if (storageError) throw storageError;
  }
  const { error } = await admin.from("pending_document_uploads")
    .delete().eq("document_id", documentId).eq("user_id", userId);
  if (error) throw error;
}

async function handleDocuments(context: ApiContext): Promise<Response | null> {
  if (context.route[0] !== "documents") return null;
  const { admin, request, route, body, query } = context;
  const user = await requireAppUser(context);
  const bucket = Deno.env.get("SUPABASE_STORAGE_BUCKET") || "documents";

  if (route.length === 2 && route[1] === "upload" && request.method === "POST") {
    return json({
      error: "Direct multipart upload is no longer accepted. Use the signed upload-url and complete-upload flow, which extracts PDF/DOCX text in the browser.",
    }, 415);
  }

  if (route.length === 2 && route[1] === "upload-url" && request.method === "POST") {
    const fileName = asString(body.fileName, 255);
    const fileSizeBytes = Number(body.fileSizeBytes);
    const contentType = asString(body.contentType, 100);
    const extension = fileName.split(".").pop()?.toLowerCase() || "";
    if (!fileName || !ALLOWED_EXTENSIONS.has(extension) ||
      !Number.isSafeInteger(fileSizeBytes) || fileSizeBytes < 1 || fileSizeBytes > MAX_UPLOAD_BYTES ||
      (contentType && !ALLOWED_TYPES.has(contentType))) {
      return json({ error: "The file name, type, or size is not supported." }, 400);
    }
    await cleanupExpiredUploadReservations(admin, bucket, user.id);
    const documentId = makeId("doc");
    const objectPath = `${user.id}/${documentId}/${storedName(fileName)}`;
    const { error: reservationError } = await admin.rpc("reserve_document_upload", {
      target_user_id: user.id,
      target_document_id: documentId,
      target_object_path: objectPath,
      requested_bytes: fileSizeBytes,
    });
    if (reservationError) {
      if (reservationError.message.toLowerCase().includes("storage limit")) {
        return json({ error: "This upload exceeds your account storage limit." }, 413);
      }
      throw reservationError;
    }
    const { data, error } = await admin.storage.from(bucket).createSignedUploadUrl(objectPath, { upsert: false });
    if (error) {
      const { error: releaseError } = await admin.from("pending_document_uploads")
        .delete().eq("document_id", documentId).eq("user_id", user.id);
      if (releaseError) console.error("[edge-api] Failed to release a document-upload reservation.", { message: releaseError.message });
      throw error;
    }
    return json({ documentId, objectPath, token: data.token }, 201);
  }

  if (route.length === 2 && route[1] === "complete-upload" && request.method === "POST") {
    const documentId = asString(body.documentId, 100);
    const objectPath = asString(body.objectPath, 500);
    const fileName = asString(body.fileName, 255);
    const extension = fileName.split(".").pop()?.toLowerCase() || "";
    const fileSizeBytes = Number(body.fileSizeBytes);
    const contentType = asString(body.contentType, 100);
    const category = asString(body.category, 100) || "General";
    const expectedPath = `${user.id}/${documentId}/${storedName(fileName)}`;
    if (!/^doc-[a-zA-Z0-9-]{8,80}$/.test(documentId)) {
      return json({ error: "The uploaded document metadata is invalid." }, 400);
    }
    const { data: existing, error: existingError } = await admin.from("documents")
      .select("id").eq("id", documentId).eq("user_id", user.id).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return json({ error: "This document upload has already been processed." }, 409);

    const { data: reservation, error: reservationError } = await admin.from("pending_document_uploads")
      .select("object_path,file_size_bytes,expires_at")
      .eq("document_id", documentId).eq("user_id", user.id).maybeSingle();
    if (reservationError) throw reservationError;
    if (!reservation) return json({ error: "This upload link has expired or was not reserved." }, 410);
    if (new Date(reservation.expires_at).getTime() <= Date.now()) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      return json({ error: "This upload link has expired. Request a new upload link." }, 410);
    }

    if (!ALLOWED_EXTENSIONS.has(extension) || objectPath !== expectedPath ||
      reservation.object_path !== expectedPath ||
      !Number.isSafeInteger(fileSizeBytes) || fileSizeBytes < 1 || fileSizeBytes > MAX_UPLOAD_BYTES ||
      Number(reservation.file_size_bytes) !== fileSizeBytes ||
      (contentType && !ALLOWED_TYPES.has(contentType))) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      return json({ error: "The uploaded document metadata is invalid." }, 400);
    }
    const pages = body.pages;
    if (!Array.isArray(pages) || pages.length < 1 || pages.length > 500 ||
      pages.some(page => !page || !Number.isSafeInteger(page.pageNumber) || page.pageNumber < 1 ||
        typeof page.text !== "string")) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      return json({ error: "The browser did not provide valid extracted page text." }, 400);
    }
    const pageData = pages as ParsedPage[];
    const extractedBytes = new TextEncoder().encode(pageData.map(page => page.text).join("\n")).byteLength;
    if (extractedBytes > MAX_EXTRACTED_TEXT_BYTES) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      return json({ error: "Extracted text exceeds the indexing limit. Split the document and upload smaller files." }, 413);
    }
    if (!pageData.some(page => page.text.trim())) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      return json({ error: "No searchable text was extracted from this file." }, 422);
    }

    const { data: claimed, error: claimError } = await admin.rpc("claim_document_upload", {
      target_user_id: user.id,
      target_document_id: documentId,
      target_object_path: objectPath,
      requested_bytes: fileSizeBytes,
    });
    if (claimError) throw claimError;
    if (!claimed) return json({ error: "This upload is already processing or has expired." }, 409);

    const { data: file, error: fileError } = await admin.storage.from(bucket).download(objectPath);
    if (fileError) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      throw fileError;
    }
    if (file.size !== fileSizeBytes || file.size > MAX_UPLOAD_BYTES) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      return json({ error: "Uploaded file size does not match the requested size." }, 422);
    }

    const extensionUpper = extension.toUpperCase();
    const title = fileName.slice(0, fileName.lastIndexOf(".")).replace(/[_-]/g, " ").trim() || "Untitled Document";
    const summaryFallback = pageData.map(page => page.text).join("\n").trim().slice(0, 250);
    const { error: insertError } = await admin.from("documents").insert({
      id: documentId,
      user_id: user.id,
      title,
      file_name: fileName,
      file_type: extensionUpper,
      file_size_bytes: fileSizeBytes,
      file_path: objectPath,
      status: "Indexing",
      category,
      total_pages: pageData.length,
      total_chunks: 0,
      summary: summaryFallback,
    });
    if (insertError) {
      await discardUploadReservation(admin, bucket, user.id, documentId, reservation.object_path);
      throw insertError;
    }

    let uploadFinalized = false;
    try {
      const { totalChunks, embeddingsReady } = await indexDocumentChunks(admin, documentId, pageData, user.id);
      const { error: activityError } = await admin.from("activities").insert({
        id: makeId("act"),
        user_id: user.id,
        title: `Uploaded ${fileName}`,
        description: `Parsed ${pageData.length} page(s) and indexed ${totalChunks} text chunk(s) in Supabase`,
        activity_type: "upload",
      });
      if (activityError) throw activityError;
      const { error: notificationError } = await admin.from("notifications").insert({
        id: makeId("notif"),
        user_id: user.id,
        title: "Document Indexing Completed",
        message: `${fileName} (${totalChunks} chunks) is ready for document search.`,
        notification_type: "upload",
      });
      if (notificationError) throw notificationError;
      const { error: finalizeError } = await admin.rpc("finalize_document_upload", {
        target_user_id: user.id,
        target_document_id: documentId,
        target_object_path: objectPath,
        added_bytes: fileSizeBytes,
        target_total_chunks: totalChunks,
      });
      if (finalizeError) {
        const { data: currentDocument, error: checkError } = await admin.from("documents")
          .select("status").eq("id", documentId).eq("user_id", user.id).maybeSingle();
        if (checkError || currentDocument?.status === "Ready") uploadFinalized = true;
        throw finalizeError;
      }
      uploadFinalized = true;
      const { data: saved, error: savedError } = await admin.from("documents")
        .select("*").eq("id", documentId).single();
      if (savedError) throw savedError;
      return json({
        message: "Document uploaded and indexed successfully.",
        ...(embeddingsReady ? {} : { warning: "Text was saved, but Gemini embeddings were unavailable; semantic retrieval will be limited until reindexing." }),
        document: documentResponse(saved),
      }, 201);
    } catch (error) {
      if (uploadFinalized) throw error;
      const cleanupResults = await Promise.all([
        admin.from("documents").delete().eq("id", documentId).eq("user_id", user.id),
        admin.from("pending_document_uploads").delete().eq("document_id", documentId).eq("user_id", user.id),
        admin.storage.from(bucket).remove([objectPath]),
      ]);
      for (const result of cleanupResults) {
        if (result.error) console.error("[edge-api] Failed to clean up incomplete document upload.", { message: result.error.message });
      }
      throw error;
    }
  }

  if (route.length === 1 && request.method === "GET") {
    let builder = admin.from("documents").select("*", { count: "exact" }).eq("user_id", user.id);
    const category = query.get("category");
    const search = query.get("search")?.trim();
    if (category && category !== "All") builder = builder.ilike("category", category);
    if (search) builder = builder.or(`title.ilike.%${search}%,file_name.ilike.%${search}%,summary.ilike.%${search}%`);
    const page = Math.max(1, Number.parseInt(query.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.get("limit") || "50", 10) || 50));
    const { data, count, error } = await builder.order("created_at", { ascending: false })
      .range((page - 1) * limit, page * limit - 1);
    if (error) throw error;
    return json({
      documents: (data || []).map(documentResponse),
      total: count || 0,
      page,
      totalPages: Math.ceil((count || 0) / limit) || 1,
    });
  }

  if (route.length === 2 && request.method === "GET") {
    const documentId = route[1];
    const { data: document, error } = await admin.from("documents")
      .select("*").eq("id", documentId).eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (!document) return json({ error: "Document not found." }, 404);
    const page = Number.parseInt(query.get("page") || "", 10);
    let chunksQuery = admin.from("document_chunks")
      .select("id,chunk_index,page_number,content,token_count", { count: "exact" })
      .eq("document_id", documentId)
      .order("chunk_index", { ascending: true })
      .limit(25);
    if (Number.isInteger(page) && page > 0) chunksQuery = chunksQuery.eq("page_number", page);
    const { data: chunks, count, error: chunksError } = await chunksQuery;
    if (chunksError) throw chunksError;
    return json({
      document: documentResponse(document),
      chunksCount: count || 0,
      sampleChunks: (chunks || []).map(chunk => ({
        id: chunk.id,
        chunkIndex: chunk.chunk_index,
        pageNumber: chunk.page_number,
        content: chunk.content,
        tokenCount: chunk.token_count,
      })),
    });
  }

  if (route.length === 3 && route[2] === "download" && request.method === "GET") {
    const { data: document, error } = await admin.from("documents")
      .select("file_path,file_name").eq("id", route[1]).eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (!document?.file_path) return json({ error: "Original document file was not found." }, 404);
    const { data, error: downloadError } = await admin.storage.from(bucket).download(document.file_path);
    if (downloadError) throw downloadError;
    return new Response(data, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.file_name)}`,
      },
    });
  }

  if (route.length === 2 && request.method === "PATCH") {
    const updates: Record<string, unknown> = {};
    if (typeof body.title === "string" && asString(body.title, 255)) updates.title = asString(body.title, 255);
    if (typeof body.category === "string" && asString(body.category, 100)) updates.category = asString(body.category, 100);
    if (Array.isArray(body.tags)) updates.tags_json = body.tags.map(tag => asString(tag, 50)).filter(Boolean).slice(0, 20);
    if (!Object.keys(updates).length) return json({ error: "Provide a title, category, or tags to update." }, 400);
    const { data, error } = await admin.from("documents").update(updates)
      .eq("id", route[1]).eq("user_id", user.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "Document not found." }, 404);
    return json({ message: "Document updated successfully." });
  }

  if (route.length === 3 && route[2] === "reprocess" && request.method === "POST") {
    const pages = body.pages;
    if (!Array.isArray(pages) || pages.length < 1 || pages.length > 500 ||
      pages.some(page => !page || !Number.isSafeInteger(page.pageNumber) || page.pageNumber < 1 ||
        typeof page.text !== "string")) {
      return json({ error: "The browser did not provide valid extracted page text." }, 400);
    }
    const pageData = pages as ParsedPage[];
    const extractedBytes = new TextEncoder().encode(pageData.map(page => page.text).join("\n")).byteLength;
    if (extractedBytes > MAX_EXTRACTED_TEXT_BYTES) {
      return json({ error: "Extracted text exceeds the indexing limit. Split the document and upload smaller files." }, 413);
    }
    if (!pageData.some(page => page.text.trim())) return json({ error: "No searchable text was extracted from this file." }, 422);
    const { data: document, error: documentError } = await admin.from("documents")
      .select("id").eq("id", route[1]).eq("user_id", user.id).maybeSingle();
    if (documentError) throw documentError;
    if (!document) return json({ error: "Document not found." }, 404);
    const { error: clearError } = await admin.from("document_chunks").delete().eq("document_id", route[1]);
    if (clearError) throw clearError;
    const { error: statusError } = await admin.from("documents").update({ status: "Indexing" })
      .eq("id", route[1]).eq("user_id", user.id);
    if (statusError) throw statusError;
    try {
      const { totalChunks } = await indexDocumentChunks(admin, route[1], pageData, user.id);
      const { error } = await admin.from("documents").update({
        status: "Ready",
        total_pages: pageData.length,
        total_chunks: totalChunks,
      }).eq("id", route[1]).eq("user_id", user.id);
      if (error) throw error;
      return json({ message: "Document reprocessed successfully.", totalPages: pageData.length, totalChunks, status: "Ready" });
    } catch (error) {
      await admin.from("document_chunks").delete().eq("document_id", route[1]);
      await admin.from("documents").update({ status: "Failed" }).eq("id", route[1]).eq("user_id", user.id);
      throw error;
    }
  }

  if (route.length === 2 && request.method === "DELETE") {
    const { data: document, error } = await admin.from("documents")
      .select("file_path,file_size_bytes,file_name").eq("id", route[1]).eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (!document) return json({ error: "Document not found." }, 404);
    if (document.file_path) {
      const { error: storageError } = await admin.storage.from(bucket).remove([document.file_path]);
      if (storageError) throw storageError;
    }
    const { error: deleteError } = await admin.from("documents").delete().eq("id", route[1]).eq("user_id", user.id);
    if (deleteError) throw deleteError;
    const { error: storageUpdateError } = await admin.rpc("increment_user_storage", {
      target_user_id: user.id,
      added_bytes: -Number(document.file_size_bytes || 0),
    });
    if (storageUpdateError) throw storageUpdateError;
    await admin.from("activities").insert({
      id: makeId("act"),
      user_id: user.id,
      title: `Deleted ${document.file_name || "Document"}`,
      description: "Document and chunks deleted permanently",
      activity_type: "upload",
    });
    return json({ message: "Document and vector chunks deleted successfully." });
  }
  return json({ error: "Document route not found." }, 404);
}

interface RetrievedChunk {
  id: string;
  document_id: string;
  title: string;
  file_name: string;
  category: string | null;
  chunk_index: number;
  page_number: number;
  content: string;
  score: number;
}

async function getRetrievalScope(context: ApiContext): Promise<string[] | null> {
  const { admin, body, user } = context;
  const userId = user!.id;
  const documentId = asString(body.documentId, 120);
  const collectionId = asString(body.collectionId, 120);
  const knowledgeBaseId = asString(body.knowledgeBaseId, 120);
  if (documentId) {
    const { data, error } = await admin.from("documents").select("id")
      .eq("id", documentId).eq("user_id", userId).eq("status", "Ready").maybeSingle();
    if (error) throw error;
    if (!data) throw Object.assign(new Error("Document not found or not ready."), { status: 404 });
    return [documentId];
  }
  if (collectionId) {
    const { data: collection, error: collectionError } = await admin.from("collections")
      .select("id").eq("id", collectionId).eq("user_id", userId).maybeSingle();
    if (collectionError) throw collectionError;
    if (!collection) throw Object.assign(new Error("Collection not found."), { status: 404 });
    const { data: members, error } = await admin.from("collection_documents")
      .select("document_id").eq("collection_id", collectionId);
    if (error) throw error;
    return (members || []).map(row => String(row.document_id));
  }
  if (knowledgeBaseId) {
    const { data: knowledgeBase, error: knowledgeBaseError } = await admin.from("knowledge_bases")
      .select("id").eq("id", knowledgeBaseId).eq("user_id", userId).maybeSingle();
    if (knowledgeBaseError) throw knowledgeBaseError;
    if (!knowledgeBase) throw Object.assign(new Error("Knowledge base not found."), { status: 404 });
    const { data: members, error } = await admin.from("knowledge_base_documents")
      .select("document_id").eq("knowledge_base_id", knowledgeBaseId);
    if (error) throw error;
    return (members || []).map(row => String(row.document_id));
  }
  return null;
}

function lexicalRank(rows: RetrievedChunk[], query: string, limit: number): RetrievedChunk[] {
  const normalize = (value: string) => value.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const normalizedQuery = normalize(query);
  const terms = Array.from(new Set(normalizedQuery.split(/\s+/).filter(term => term.length >= 3)));
  if (!terms.length) return [];
  return rows.map(row => {
    const content = normalize(row.content);
    const title = normalize(row.title);
    const coverage = terms.filter(term => content.includes(term)).length / terms.length;
    const titleCoverage = terms.filter(term => title.includes(term)).length / terms.length;
    const phraseBoost = normalizedQuery.length > 7 && content.includes(normalizedQuery) ? 0.15 : 0;
    return { ...row, score: Math.min(1, coverage * 0.82 + titleCoverage * 0.05 + phraseBoost) };
  }).filter(row => row.score >= 0.12).sort((a, b) => b.score - a.score).slice(0, limit);
}

async function retrieveChunks(
  context: ApiContext,
  question: string,
  allowedDocumentIds: string[] | null,
  topK: number,
  hybridSearch: boolean,
  reranking: boolean,
): Promise<RetrievedChunk[]> {
  const { admin, user } = context;
  if (allowedDocumentIds && allowedDocumentIds.length === 0) return [];
  let vectorRows: RetrievedChunk[] = [];
  try {
    const embedding = await getEmbedding(question);
    const { data, error } = await admin.rpc("match_document_chunks", {
      query_embedding: embedding,
      target_user_id: user!.id,
      allowed_document_ids: allowedDocumentIds,
      result_limit: Math.min(100, topK * 5),
      target_embedding_model: getEmbeddingModel(),
    });
    if (error) throw error;
    vectorRows = (data || []) as RetrievedChunk[];
  } catch (error) {
    console.error("[edge-api] Semantic retrieval unavailable; attempting lexical retrieval.", {
      status: (error as { status?: unknown })?.status || 500,
    });
  }

  let rows: RetrievedChunk[] = [];
  if (hybridSearch || vectorRows.length === 0) {
    let query = context.admin.from("document_chunks")
      .select("id,document_id,chunk_index,page_number,content,documents!inner(id,user_id,title,file_name,category,status)")
      .eq("documents.user_id", user!.id)
      .eq("documents.status", "Ready")
      .limit(2000);
    if (allowedDocumentIds) query = query.in("document_id", allowedDocumentIds);
    const { data, error } = await query;
    if (error) throw error;
    rows = (data || []).map((row: Record<string, unknown>) => {
      const document = relationObject(row.documents);
      return {
        id: String(row.id),
        document_id: String(row.document_id),
        title: String(document?.title || document?.file_name || "Document"),
        file_name: String(document?.file_name || "Document"),
        category: typeof document?.category === "string" ? document.category : null,
        chunk_index: Number(row.chunk_index),
        page_number: Number(row.page_number) || 1,
        content: String(row.content),
        score: 0,
      };
    });
  }
  const lexicalRows = lexicalRank(rows, question, Math.max(topK * 5, 25));
  const candidates = new Map<string, { row: RetrievedChunk; vectorScore?: number; lexicalScore?: number }>();
  for (const row of vectorRows) candidates.set(row.id, { row, vectorScore: row.score });
  for (const row of lexicalRows) {
    const existing = candidates.get(row.id);
    if (existing) existing.lexicalScore = row.score;
    else candidates.set(row.id, { row, lexicalScore: row.score });
  }

  const normalize = (value: string) => value.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const normalizedQuestion = normalize(question);
  const terms = Array.from(new Set(normalizedQuestion.split(/\s+/).filter(term => term.length >= 3)));
  const ranked = Array.from(candidates.values()).map(candidate => {
    const combined = candidate.vectorScore !== undefined && candidate.lexicalScore !== undefined
      ? candidate.vectorScore * 0.62 + candidate.lexicalScore * 0.38
      : candidate.vectorScore ?? candidate.lexicalScore ?? 0;
    const content = normalize(candidate.row.content);
    const title = normalize(candidate.row.title);
    const termPositions = terms.map(term => content.indexOf(term)).filter(position => position >= 0);
    const proximityBoost = termPositions.length >= 2
      ? Math.max(0, 0.08 - (Math.max(...termPositions) - Math.min(...termPositions)) / 20_000)
      : 0;
    const titleCoverage = terms.filter(term => title.includes(term)).length / Math.max(1, terms.length);
    const phraseBoost = normalizedQuestion.length > 8 && content.includes(normalizedQuestion) ? 0.1 : 0;
    const score = Math.min(1, combined + (reranking ? phraseBoost + proximityBoost + titleCoverage * 0.04 : 0));
    return { ...candidate.row, score };
  }).filter(row => row.score >= 0.35
    && (terms.length === 0 || relevantChunk(row, terms, candidates.get(row.id))))
    .sort((a, b) => b.score - a.score);
  return selectDiverseChunks(ranked, topK);
}

function relevantChunk(
  row: RetrievedChunk,
  terms: string[],
  candidate: { row: RetrievedChunk; vectorScore?: number; lexicalScore?: number } | undefined,
): boolean {
  const content = row.content.toLowerCase().normalize("NFKC");
  const termCoverage = terms.filter(term => content.includes(term)).length / Math.max(1, terms.length);
  return termCoverage >= 0.2 || (candidate?.vectorScore || 0) >= 0.68 || (candidate?.lexicalScore || 0) >= 0.12;
}

function selectDiverseChunks(ranked: RetrievedChunk[], limit: number): RetrievedChunk[] {
  const selected: RetrievedChunk[] = [];
  const deferred: RetrievedChunk[] = [];
  const documentCounts = new Map<string, number>();
  const pageCounts = new Map<string, number>();
  const normalize = (value: string) => value.toLowerCase().normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
  const isRedundant = (content: string) => {
    const words = new Set(normalize(content).split(" ").filter(word => word.length >= 4));
    if (!words.size) return false;
    return selected.some(item => {
      const selectedWords = new Set(normalize(item.content).split(" ").filter(word => word.length >= 4));
      if (!selectedWords.size) return false;
      let overlap = 0;
      for (const word of words) if (selectedWords.has(word)) overlap += 1;
      return overlap / Math.max(words.size, selectedWords.size) >= 0.82;
    });
  };
  const add = (row: RetrievedChunk) => {
    selected.push(row);
    const pageKey = `${row.document_id}:${row.page_number}`;
    documentCounts.set(row.document_id, (documentCounts.get(row.document_id) || 0) + 1);
    pageCounts.set(pageKey, (pageCounts.get(pageKey) || 0) + 1);
  };

  for (const row of ranked) {
    const pageKey = `${row.document_id}:${row.page_number}`;
    if ((pageCounts.get(pageKey) || 0) >= 2 || (documentCounts.get(row.document_id) || 0) >= 3 || isRedundant(row.content)) {
      deferred.push(row);
      continue;
    }
    add(row);
    if (selected.length >= limit) return selected;
  }
  for (const row of deferred) {
    const pageKey = `${row.document_id}:${row.page_number}`;
    if ((pageCounts.get(pageKey) || 0) >= 2 || isRedundant(row.content)) continue;
    add(row);
    if (selected.length >= limit) break;
  }
  return selected;
}

async function runChat(context: ApiContext): Promise<Record<string, any>> {
  const { admin, body, user } = context;
  const userId = user!.id;
  const message = asString(body.message ?? body.content, 10_000);
  if (!message) throw Object.assign(new Error("Message content is required."), { status: 400 });
  let conversationId = asString(body.conversationId, 120);
  if (conversationId) {
    const { data, error } = await admin.from("conversations").select("id")
      .eq("id", conversationId).eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (!data) throw Object.assign(new Error("Conversation not found."), { status: 404 });
    const { error: updateError } = await admin.from("conversations")
      .update({ updated_at: new Date().toISOString() }).eq("id", conversationId).eq("user_id", userId);
    if (updateError) throw updateError;
  } else {
    conversationId = makeId("conv");
    const title = `${message.slice(0, 40)}${message.length > 40 ? "..." : ""}`;
    const { error } = await admin.from("conversations").insert({ id: conversationId, user_id: userId, title });
    if (error) throw error;
  }

  const allowedDocumentIds = await getRetrievalScope(context);
  const userMessageId = makeId("msg-u");
  const { error: userMessageError } = await admin.from("messages").insert({
    id: userMessageId,
    conversation_id: conversationId,
    role: "user",
    content: message,
  });
  if (userMessageError) throw userMessageError;
  const { data: historyRows, error: historyError } = await admin.from("messages")
    .select("role,content").eq("conversation_id", conversationId)
    .order("sequence_id", { ascending: false }).limit(20);
  if (historyError) throw historyError;
  const history = (historyRows || []).reverse().map(row =>
    `${row.role === "user" ? "User" : "Assistant"}: ${String(row.content).slice(0, 1200)}`
  );
  const { data: settings, error: settingsError } = await admin.from("user_settings")
    .select("top_k,llm_model,hybrid_search,reranking").eq("user_id", userId).maybeSingle();
  if (settingsError) throw settingsError;
  const topK = Math.min(20, Math.max(1, Number(settings?.top_k) || 6));
  const startedAt = Date.now();
  const intent = detectIntent(message, asString(body.documentId, 120) || undefined, history);
  const format = detectAnswerFormat(message);
  const requestedDocumentEvidence = intent.shouldRetrieve
    || intent.intent === "document_summary"
    || Boolean(body.documentId || body.collectionId || body.knowledgeBaseId);
  let chunks: RetrievedChunk[] = [];
  let answer: string;
  let relatedQuestions: string[] = [];

  if (/(?:previous|last|above).{0,30}second (?:point|step)|second (?:point|step).{0,30}(?:previous|last|above)/i.test(message)) {
    const point = getSecondNumberedPoint(mostRecentAssistantReply(history.slice(0, -1)));
    answer = point
      ? `The previous answer's second point is: ${point}`
      : "The immediately previous answer did not include a second numbered point. Please tell me which earlier list you mean.";
  } else if (intent.intent === "greeting") {
    answer = "Hello! How can I help you with your documents or research today?";
    relatedQuestions = ["Summarize my uploaded documents", "What can I ask from a document?", "Create a study plan"];
  } else if (intent.intent === "smalltalk") {
    answer = "You're welcome! If you have a document question, research task, or study request, I'm ready to help.";
  } else {
    if (requestedDocumentEvidence) {
      chunks = await retrieveChunks(
        context,
        intent.standaloneQuery || message,
        allowedDocumentIds,
        topK,
        settings?.hybrid_search !== false,
        settings?.reranking !== false,
      );
    }
    const evidence = chunks.map((chunk, index) =>
      `[S${index + 1}] ${chunk.file_name}, page ${chunk.page_number}: ${chunk.content}`
    ).join("\n\n");
    const priorMessages = history.slice(0, -1).join("\n");
    const formatInstruction = format.requestedCount
      ? `Return exactly ${format.requestedCount} ${format.format === "general" ? "numbered items" : format.format}. Do not add or omit items.`
      : "";
    const prompt = [
      intent.intent === "document_summary"
        ? "Summarize the supplied document evidence, emphasizing its main ideas and key details."
        : "Answer the user's question accurately and clearly.",
      chunks.length
        ? "Use the supplied document evidence as the source of truth. Cite evidence inline using [S1], [S2], etc. Use only source markers provided below. Do not invent document facts. If the evidence is insufficient, say so."
        : requestedDocumentEvidence
          ? "No matching indexed document passages were found. Explain that the requested document evidence is unavailable; do not invent facts about the document."
          : "Answer as a general-knowledge question without claiming the answer came from an uploaded document.",
      formatInstruction,
      priorMessages ? `Recent conversation:\n${priorMessages}` : "",
      `Question:\n${intent.standaloneQuery || message}`,
      evidence ? `Document evidence:\n${evidence}` : "",
    ].filter(Boolean).join("\n\n");
    const systemPrompt = "Be helpful, grounded, concise by default, and preserve the user's language.";
    const model = asString(settings?.llm_model, 80) || undefined;
    answer = await generateText(prompt, systemPrompt, model);
    const validation = validateAnswerFormat(answer, format);
    if (!validation.valid || answerContainsDuplicateItems(answer)) {
      answer = await generateText(
        `${prompt}\n\nRevise your previous response to satisfy the exact requested format and item count. Avoid duplicate points.`,
        systemPrompt,
        model,
      );
    }
  }
  const responseTime = Number(((Date.now() - startedAt) / 1000).toFixed(2));
  const assistantMessageId = makeId("msg-a");
  const citedIndexes = new Set<number>();
  answer = answer.replace(/\[S(\d+)\]/gi, (marker, rawIndex: string) => {
    const index = Number(rawIndex);
    if (index >= 1 && index <= chunks.length) {
      citedIndexes.add(index);
      return marker;
    }
    return "";
  });
  const citedChunks = chunks.filter((_chunk, index) => citedIndexes.has(index + 1));
  const confidence = citedChunks.length ? Math.min(0.99, Math.max(0.05, citedChunks[0].score)) : 0;
  const { error: assistantError } = await admin.from("messages").insert({
    id: assistantMessageId,
    conversation_id: conversationId,
    role: "assistant",
    content: answer,
    response_time_ms: Math.round(responseTime * 1000),
    confidence_score: Math.round(confidence * 10000) / 100,
  });
  if (assistantError) throw assistantError;

  const citations = citedChunks.map(chunk => ({
    id: makeId("cit"),
    document_id: chunk.document_id,
    chunk_id: chunk.id,
    message_id: assistantMessageId,
    page_number: chunk.page_number,
    relevance_score: Math.min(99.99, Math.max(0, chunk.score * 100)),
    snippet: chunk.content.slice(0, 400),
  }));
  if (citations.length) {
    const { error } = await admin.from("citations").insert(citations);
    if (error) throw error;
  }
  await admin.from("activities").insert({
    id: makeId("act"),
    user_id: userId,
    title: `RAG Query: "${message.slice(0, 30)}${message.length > 30 ? "..." : ""}"`,
    description: `Grounded synthesis (${citations.length} citations, ${responseTime}s)`,
    activity_type: "query",
  });
  await admin.from("search_history").insert({
    id: makeId("search"),
    user_id: userId,
    query: message.slice(0, 500),
    category: "RAG",
    results_count: citations.length,
    response_time_ms: Math.round(responseTime * 1000),
  });
  const publicCitations = citations.map((citation, index) => ({
    id: citation.id,
    documentId: citedChunks[index].document_id,
    documentTitle: citedChunks[index].title,
    fileName: citedChunks[index].file_name,
    pageNumber: citedChunks[index].page_number,
    chunkIndex: citedChunks[index].chunk_index,
    relevanceScore: citedChunks[index].score,
    snippet: citation.snippet,
  }));
  return {
    conversationId,
    message: {
      id: assistantMessageId,
      role: "assistant",
      content: answer,
      createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      citations: publicCitations,
      confidence,
      responseTime,
      relatedQuestions,
    },
  };
}

async function handleChat(context: ApiContext): Promise<Response | null> {
  const { admin, request, route, body, user } = context;
  if (route[0] === "chat" && (route[1] === "message" || route[1] === "stream") && request.method === "POST") {
    await requireAppUser(context);
    const result = await runChat(context);
    if (route[1] === "message") return json(result);
    const frames: string[] = [];
    const answer = String(result.message.content);
    for (let index = 0; index < answer.length; index += 24) {
      frames.push(`data: ${JSON.stringify({ delta: answer.slice(index, index + 24) })}\n\n`);
    }
    frames.push(`data: ${JSON.stringify({
      done: true,
      conversationId: result.conversationId,
      citations: result.message.citations,
      confidence: result.message.confidence,
      responseTime: result.message.responseTime,
      relatedQuestions: result.message.relatedQuestions,
    })}\n\n`);
    return new Response(frames.join(""), {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
    });
  }
  if (route[0] !== "conversations") return null;
  await requireAppUser(context);
  if (route.length === 1 && request.method === "GET") {
    const { data, error } = await admin.from("conversations").select("id,user_id,title,updated_at")
      .eq("user_id", user!.id).order("updated_at", { ascending: false });
    if (error) throw error;
    const conversations = await Promise.all((data || []).map(async conversation => {
      const { data: lastMessage, error: messageError } = await admin.from("messages")
        .select("content").eq("conversation_id", conversation.id)
        .order("sequence_id", { ascending: false }).limit(1).maybeSingle();
      if (messageError) throw messageError;
      return {
        id: conversation.id,
        user_id: conversation.user_id,
        title: conversation.title,
        updated_at: conversation.updated_at,
        last_message: lastMessage?.content || null,
      };
    }));
    return json(conversations);
  }
  if (route.length === 1 && request.method === "POST") {
    const title = asString(body.title, 255) || "New Research Chat";
    const id = makeId("conv");
    const { data, error } = await admin.from("conversations")
      .insert({ id, user_id: user!.id, title }).select("id,user_id,title,updated_at").single();
    if (error) throw error;
    return json(data, 201);
  }
  if (route.length === 3 && route[2] === "messages" && request.method === "GET") {
    const conversationId = route[1];
    const { data: conversation, error: conversationError } = await admin.from("conversations")
      .select("id").eq("id", conversationId).eq("user_id", user!.id).maybeSingle();
    if (conversationError) throw conversationError;
    if (!conversation) return json({ error: "Conversation not found." }, 404);
    const { data: messages, error } = await admin.from("messages")
      .select("id,role,content,created_at,confidence_score,response_time_ms")
      .eq("conversation_id", conversationId).order("sequence_id", { ascending: true });
    if (error) throw error;
    const messageIds = (messages || []).filter(item => item.role === "assistant").map(item => item.id);
    const citationRows = messageIds.length
      ? await admin.from("citations")
        .select("id,message_id,document_id,page_number,relevance_score,snippet,documents(title,file_name)")
        .in("message_id", messageIds)
      : { data: [], error: null };
    if (citationRows.error) throw citationRows.error;
    return json((messages || []).map(message => {
      const citations = (citationRows.data || []).filter(citation => citation.message_id === message.id)
        .map(citation => {
          const document = relationObject(citation.documents);
          return {
            id: citation.id,
            documentId: citation.document_id,
            documentTitle: document?.title || document?.file_name || "Document",
            fileName: document?.file_name || "Document",
            pageNumber: citation.page_number,
            relevanceScore: Number(citation.relevance_score) / 100,
            snippet: citation.snippet,
          };
        });
      return {
        id: message.id,
        role: message.role,
        content: message.content,
        createdAt: new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        ...(citations.length ? { citations } : {}),
        ...(message.confidence_score ? { confidence: Number(message.confidence_score) / 100 } : {}),
        ...(message.response_time_ms ? { responseTime: Number(message.response_time_ms) / 1000 } : {}),
      };
    }));
  }
  if (route.length === 2 && request.method === "PATCH") {
    const title = asString(body.title, 255);
    if (!title) return json({ error: "Conversation title is required." }, 400);
    const { data, error } = await admin.from("conversations").update({ title })
      .eq("id", route[1]).eq("user_id", user!.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "Conversation not found." }, 404);
    return json({ message: "Conversation renamed successfully.", title });
  }
  if (route.length === 2 && request.method === "DELETE") {
    const { data, error } = await admin.from("conversations").delete()
      .eq("id", route[1]).eq("user_id", user!.id).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "Conversation not found." }, 404);
    return json({ message: "Conversation deleted successfully." });
  }
  return json({ error: "Conversation route not found." }, 404);
}

async function handleCollections(context: ApiContext): Promise<Response | null> {
  const { admin, body, request, route, user } = context;
  if (route[0] !== "collections" && route[0] !== "knowledge-bases") return null;
  await requireAppUser(context);
  const userId = user!.id;

  if (route[0] === "collections") {
    if (route.length === 1 && request.method === "GET") {
      const { data: collections, error } = await admin.from("collections").select("*")
        .eq("user_id", userId).order("created_at", { ascending: false });
      if (error) throw error;
      const result = await Promise.all((collections || []).map(async collection => {
        const { count, error: countError } = await admin.from("collection_documents")
          .select("document_id", { count: "exact", head: true }).eq("collection_id", collection.id);
        if (countError) throw countError;
        return {
          id: collection.id,
          name: collection.name,
          description: collection.description || "",
          colorHex: collection.color_hex || "#8b5cf6",
          createdAt: collection.created_at,
          updatedAt: collection.updated_at,
          documentCount: count || 0,
        };
      }));
      return json(result);
    }
    if (route.length === 1 && request.method === "POST") {
      const name = asString(body.name, 100);
      if (!name) return json({ error: "Collection name is required." }, 400);
      const description = asString(body.description, 1000);
      const colorHex = /^#[\da-f]{6}$/i.test(asString(body.colorHex, 7)) ? asString(body.colorHex, 7) : "#8b5cf6";
      const { data, error } = await admin.from("collections").insert({
        id: makeId("col"), user_id: userId, name, description, color_hex: colorHex,
      }).select("id,name,description,color_hex,created_at").single();
      if (error) throw error;
      return json({
        id: data.id,
        name: data.name,
        description: data.description || "",
        colorHex: data.color_hex,
        documentCount: 0,
        createdAt: data.created_at,
      }, 201);
    }
    if (route.length === 3 && route[2] === "documents" && request.method === "GET") {
      const { data: collection, error: collectionError } = await admin.from("collections")
        .select("id").eq("id", route[1]).eq("user_id", userId).maybeSingle();
      if (collectionError) throw collectionError;
      if (!collection) return json({ error: "Collection not found." }, 404);
      const { data, error } = await admin.from("collection_documents")
        .select("added_at,documents!inner(id,title,file_name,file_type,file_size_bytes,status,category,total_pages,total_chunks,created_at)")
        .eq("collection_id", route[1]).order("added_at", { ascending: false });
      if (error) throw error;
      return json((data || []).map(row => documentResponse(relationObject(row.documents) || {})));
    }
    if (route.length === 2 && route[1] === "documents" && ["POST", "DELETE"].includes(request.method)) {
      const collectionId = asString(body.collectionId, 120);
      const documentId = asString(body.documentId, 120);
      if (!collectionId || !documentId) return json({ error: "Collection ID and Document ID are required." }, 400);
      const { data: collection, error: collectionError } = await admin.from("collections")
        .select("id").eq("id", collectionId).eq("user_id", userId).maybeSingle();
      if (collectionError) throw collectionError;
      if (!collection) return json({ error: "Collection not found." }, 404);
      const { data: document, error: documentError } = await admin.from("documents")
        .select("id").eq("id", documentId).eq("user_id", userId).maybeSingle();
      if (documentError) throw documentError;
      if (!document) return json({ error: "Document not found." }, 404);
      if (request.method === "POST") {
        const { error } = await admin.from("collection_documents")
          .upsert({ collection_id: collectionId, document_id: documentId }, { onConflict: "collection_id,document_id", ignoreDuplicates: true });
        if (error) throw error;
        return json({ message: "Document added to collection successfully." });
      }
      const { error } = await admin.from("collection_documents")
        .delete().eq("collection_id", collectionId).eq("document_id", documentId);
      if (error) throw error;
      return json({ message: "Document removed from collection successfully." });
    }
  }

  if (route[0] === "knowledge-bases") {
    if (route.length === 1 && request.method === "GET") {
      const { data: bases, error } = await admin.from("knowledge_bases").select("*")
        .eq("user_id", userId).order("updated_at", { ascending: false });
      if (error) throw error;
      const result = await Promise.all((bases || []).map(async base => {
        const { count, error: countError } = await admin.from("knowledge_base_documents")
          .select("document_id", { count: "exact", head: true }).eq("knowledge_base_id", base.id);
        if (countError) throw countError;
        return { ...base, documentCount: count || 0 };
      }));
      return json(result);
    }
    if (route.length === 1 && request.method === "POST") {
      const name = asString(body.name, 150);
      if (!name) return json({ error: "Knowledge base name is required." }, 400);
      const description = asString(body.description, 2000);
      const { data, error } = await admin.from("knowledge_bases")
        .insert({ id: makeId("kb"), user_id: userId, name, description })
        .select("id,name,description,created_at").single();
      if (error) throw error;
      return json({ ...data, documentCount: 0 }, 201);
    }
    if (route.length === 3 && route[2] === "documents" && request.method === "GET") {
      const { data: base, error: baseError } = await admin.from("knowledge_bases")
        .select("id").eq("id", route[1]).eq("user_id", userId).maybeSingle();
      if (baseError) throw baseError;
      if (!base) return json({ error: "Knowledge base not found." }, 404);
      const { data, error } = await admin.from("knowledge_base_documents")
        .select("documents!inner(id,title,file_name,file_type,category,status,created_at)")
        .eq("knowledge_base_id", route[1]).order("added_at", { ascending: false });
      if (error) throw error;
      return json((data || []).map(row => {
        const document = relationObject(row.documents) || {};
        return {
          id: document.id,
          title: document.title,
          fileName: document.file_name,
          fileType: document.file_type,
          category: document.category,
          status: document.status,
        };
      }));
    }
    if (route.length === 2 && route[1] === "documents" && ["POST", "DELETE"].includes(request.method)) {
      const baseId = asString(body.knowledgeBaseId, 120);
      const documentId = asString(body.documentId, 120);
      if (!baseId || !documentId) return json({ error: "Knowledge base and document IDs are required." }, 400);
      const { data: base, error: baseError } = await admin.from("knowledge_bases")
        .select("id").eq("id", baseId).eq("user_id", userId).maybeSingle();
      if (baseError) throw baseError;
      if (!base) return json({ error: "Knowledge base not found." }, 404);
      const { data: document, error: documentError } = await admin.from("documents")
        .select("id").eq("id", documentId).eq("user_id", userId).maybeSingle();
      if (documentError) throw documentError;
      if (!document) return json({ error: "Document not found." }, 404);
      if (request.method === "POST") {
        const { error } = await admin.from("knowledge_base_documents")
          .upsert({ knowledge_base_id: baseId, document_id: documentId }, { onConflict: "knowledge_base_id,document_id", ignoreDuplicates: true });
        if (error) throw error;
        return json({ message: "Document added." });
      }
      const { error } = await admin.from("knowledge_base_documents")
        .delete().eq("knowledge_base_id", baseId).eq("document_id", documentId);
      if (error) throw error;
      return json({ message: "Document removed." });
    }
    if (route.length === 2 && request.method === "PATCH") {
      const updates: Record<string, string> = {};
      if (typeof body.name === "string" && asString(body.name, 150)) updates.name = asString(body.name, 150);
      if (typeof body.description === "string") updates.description = asString(body.description, 2000);
      if (!Object.keys(updates).length) return json({ error: "Name or description is required." }, 400);
      const { data, error } = await admin.from("knowledge_bases").update(updates)
        .eq("id", route[1]).eq("user_id", userId).select("id").maybeSingle();
      if (error) throw error;
      return data ? json({ message: "Knowledge base updated successfully." }) : json({ error: "Knowledge base not found." }, 404);
    }
    if (route.length === 2 && request.method === "DELETE") {
      const { data, error } = await admin.from("knowledge_bases").delete()
        .eq("id", route[1]).eq("user_id", userId).select("id").maybeSingle();
      if (error) throw error;
      return data ? json({ message: "Knowledge base deleted successfully." }) : json({ error: "Knowledge base not found." }, 404);
    }
  }
  return json({ error: "Collection route not found." }, 404);
}

async function handleSettingsAndNotifications(context: ApiContext): Promise<Response | null> {
  const { admin, body, request, route, user } = context;
  if (route[0] !== "settings" && route[0] !== "notifications") return null;
  await requireAppUser(context);
  const userId = user!.id;

  if (route[0] === "settings" && route[1] === "model") {
    const { data, error } = await admin.from("user_settings").select("*").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (request.method === "GET") {
      return json({
        llmModel: data?.llm_model || Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest",
        embeddingModel: data?.embedding_model || Deno.env.get("GEMINI_EMBEDDING_MODEL") || "gemini-embedding-2-preview",
        vectorDatabase: data?.vector_database || "Supabase pgvector",
        hybridSearch: data ? Boolean(data.hybrid_search) : true,
        reranking: data ? Boolean(data.reranking) : true,
        citations: data ? Boolean(data.citations_enabled) : true,
        longContext: data ? Boolean(data.long_context_128k) : false,
        topK: Number(data?.top_k) || 6,
        temperature: Number(data?.temperature) || 0.2,
      });
    }
    if (request.method === "PUT") {
      const patch: Record<string, unknown> = {};
      if (typeof body.llmModel === "string") patch.llm_model = asString(body.llmModel, 50);
      if (typeof body.embeddingModel === "string") patch.embedding_model = asString(body.embeddingModel, 50);
      if (typeof body.vectorDatabase === "string") patch.vector_database = asString(body.vectorDatabase, 50);
      if (typeof body.hybridSearch === "boolean") patch.hybrid_search = body.hybridSearch;
      if (typeof body.reranking === "boolean") patch.reranking = body.reranking;
      if (typeof body.citations === "boolean") patch.citations_enabled = body.citations;
      if (typeof body.longContext === "boolean") patch.long_context_128k = body.longContext;
      if (body.topK !== undefined) patch.top_k = Math.min(20, Math.max(1, Number(body.topK) || 6));
      if (body.temperature !== undefined) patch.temperature = Math.min(1, Math.max(0, Number(body.temperature) || 0.2));
      if (!Object.keys(patch).length) return json({ error: "No model settings were provided." }, 400);
      const { error: saveError } = await admin.from("user_settings")
        .upsert({ id: makeId("set"), user_id: userId, ...patch }, { onConflict: "user_id" });
      if (saveError) throw saveError;
      return json({ message: "Settings updated successfully." });
    }
  }

  if (route[0] === "settings" && route[1] === "notifications") {
    const { data, error } = await admin.from("user_settings")
      .select("notification_system,notification_study,notification_upload")
      .eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (request.method === "GET") {
      return json({
        system: data ? Boolean(data.notification_system) : true,
        study: data ? Boolean(data.notification_study) : true,
        upload: data ? Boolean(data.notification_upload) : true,
      });
    }
    if (request.method === "PUT") {
      const updates = {
        notification_system: body.system !== false,
        notification_study: body.study !== false,
        notification_upload: body.upload !== false,
      };
      const { error: saveError } = await admin.from("user_settings")
        .upsert({ id: makeId("set"), user_id: userId, ...updates }, { onConflict: "user_id" });
      if (saveError) throw saveError;
      return json({ system: updates.notification_system, study: updates.notification_study, upload: updates.notification_upload });
    }
  }

  if (route[0] === "notifications" && route.length === 1 && request.method === "GET") {
    const { data: preferences, error: preferenceError } = await admin.from("user_settings")
      .select("notification_system,notification_study,notification_upload")
      .eq("user_id", userId).maybeSingle();
    if (preferenceError) throw preferenceError;
    const types = ["system", "study", "upload"].filter(type =>
      !preferences || Boolean(preferences[`notification_${type}` as keyof typeof preferences])
    );
    if (!types.length) return json([]);
    const { data, error } = await admin.from("notifications")
      .select("id,title,message,is_read,notification_type,created_at")
      .eq("user_id", userId).in("notification_type", types)
      .order("created_at", { ascending: false }).limit(20);
    if (error) throw error;
    return json((data || []).map(item => ({
      id: item.id,
      title: item.title,
      message: item.message,
      isRead: Boolean(item.is_read),
      type: item.notification_type || "system",
      timestamp: new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    })));
  }
  if (route[0] === "notifications" && route.length === 3 && route[2] === "read" && request.method === "PUT") {
    const { error } = await admin.from("notifications").update({ is_read: true })
      .eq("id", route[1]).eq("user_id", userId);
    if (error) throw error;
    return json({ message: "Notification marked as read." });
  }
  return json({ error: "Settings or notification route not found." }, 404);
}

async function loadStudyPassages(context: ApiContext, documentId?: string): Promise<StudyPassage[]> {
  const { admin, user } = context;
  if (documentId) {
    const { data: document, error: documentError } = await admin.from("documents")
      .select("id").eq("id", documentId).eq("user_id", user!.id).eq("status", "Ready").maybeSingle();
    if (documentError) throw documentError;
    if (!document) throw Object.assign(new Error("Document not found or not ready for study."), { status: 404 });
  }
  let query = admin.from("document_chunks")
    .select("content,page_number,documents!inner(title,file_name,user_id,status)")
    .eq("documents.user_id", user!.id).eq("documents.status", "Ready")
    .order("chunk_index", { ascending: true }).limit(300);
  if (documentId) query = query.eq("document_id", documentId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(row => {
    const document = relationObject(row.documents) || {};
    return {
      title: String(document.title || ""),
      file_name: String(document.file_name || "Document"),
      content: String(row.content),
      page_number: Number(row.page_number) || 1,
    };
  });
}

function parseModelJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.search(/[\[{]/);
  if (start < 0) throw new Error("AI response did not contain JSON.");
  const open = cleaned[start];
  const close = open === "[" ? "]" : "}";
  const end = cleaned.lastIndexOf(close);
  if (end < start) throw new Error("AI response contained incomplete JSON.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function handleStudy(context: ApiContext): Promise<Response | null> {
  const { admin, body, request, route, user } = context;
  if (route[0] !== "study") return null;
  await requireAppUser(context);
  const userId = user!.id;

  if (route[1] === "mcq" && request.method === "POST") {
    const topic = asString(body.topic, 255) || "Database Management Systems";
    const count = Math.min(20, Math.max(1, Number(body.count) || 3));
    const passages = selectStudyPassages(topic, await loadStudyPassages(context, asString(body.documentId, 120) || undefined), 30);
    const evidence = passages.map(row => `[${row.file_name}, page ${row.page_number}] ${row.content}`).join("\n\n");
    const prompt = `Create ${count} ${asString(body.difficulty, 30) || "medium"} multiple-choice exam questions for "${topic}". Use the indexed source passages below when available. Return only a JSON array with objects containing id, question, options (4 strings), correctIndex, explanation, and sourceDocument.\n\n${evidence || "No indexed passages are available; use general academic knowledge."}`;
    let questions: unknown[];
    try {
      const generated = parseModelJson(await generateText(prompt, "Return valid JSON only."));
      questions = Array.isArray(generated) ? generated : [];
    } catch (error) {
      console.error("[edge-api] MCQ generation fell back to source extraction.", {
        status: (error as { status?: unknown })?.status || 500,
      });
      questions = [];
    }
    if (!questions.length) {
      questions = buildExtractiveMCQs(topic, passages, count);
      if (!questions.length) {
        const options = ["Review the core concepts and definitions", "Skip the source material", "Study unrelated topics", "Memorize headings only"];
        questions = Array.from({ length: count }, (_, index) => ({
          id: `fallback-mcq-${index + 1}`,
          question: `What is a useful first step when studying ${topic}?`,
          options,
          correctIndex: 0,
          explanation: "Start with the key concepts, then verify them against your course material.",
          sourceDocument: "General topic",
        }));
      }
    }
    const { error } = await admin.from("study_modules").insert({
      id: makeId("mod"), user_id: userId, title: `${topic} MCQs`, topic, module_type: "mcq", content_json: questions,
    });
    if (error) throw error;
    return json(questions);
  }

  if (route[1] === "flashcards" && request.method === "POST") {
    const topic = asString(body.topic, 255) || "Computer Science Core";
    const passages = selectStudyPassages(topic, await loadStudyPassages(context), 30);
    const evidence = passages.map(row => `[${row.file_name}, page ${row.page_number}] ${row.content}`).join("\n\n");
    const prompt = `Create 4 high-yield study flashcards for "${topic}". Use indexed passages as the source when available. Return only a JSON array with id, front, back, and tag fields.\n\n${evidence || "No matching indexed passages; use standard academic knowledge."}`;
    let cards: unknown[] = [];
    try {
      const generated = parseModelJson(await generateText(prompt, "Return valid JSON only."));
      if (Array.isArray(generated)) cards = generated;
    } catch (error) {
      console.error("[edge-api] Flashcard generation fell back to source extraction.", {
        status: (error as { status?: unknown })?.status || 500,
      });
    }
    if (!cards.length) {
      cards = buildExtractiveFlashcards(topic, passages);
      if (!cards.length) cards = [{
        id: "fallback-fc-1",
        front: `What is the central idea of ${topic}?`,
        back: "State the key definition, explain its role, and include one relevant example.",
        tag: topic,
      }];
    }
    const { error } = await admin.from("study_modules").insert({
      id: makeId("mod"), user_id: userId, title: `${topic} Flashcards`, topic, module_type: "flashcards", content_json: cards,
    });
    if (error) throw error;
    return json(cards);
  }

  if (route[1] === "plan" && request.method === "POST") {
    const topic = asString(body.examName, 255) || "Semester Exam";
    const days = Math.min(21, Math.max(1, Number(body.days) || 7));
    const passages = selectStudyPassages(topic, await loadStudyPassages(context), 30);
    const evidence = passages.map(row => `[${row.file_name}, page ${row.page_number}] ${row.content}`).join("\n\n");
    const prompt = `Create a ${days}-day structured study plan for "${topic}", prioritizing the supplied indexed passages. Return only a JSON array with day, title, topics, and durationHours.\n\n${evidence || "No matching indexed passages are available."}`;
    let plan: unknown[] = [];
    try {
      const generated = parseModelJson(await generateText(prompt, "Return valid JSON only."));
      if (Array.isArray(generated)) plan = generated;
    } catch (error) {
      console.error("[edge-api] Study-plan generation fell back to source extraction.", {
        status: (error as { status?: unknown })?.status || 500,
      });
    }
    if (!plan.length) plan = buildExtractiveStudyPlan(topic, days, passages);
    const { error } = await admin.from("study_modules").insert({
      id: makeId("mod"), user_id: userId, title: `${topic} Revision Plan`, topic,
      module_type: "study_plan", content_json: plan,
    });
    if (error) throw error;
    return json(plan);
  }

  if (route[1] === "attempts" && request.method === "POST") {
    const attemptType = asString(body.attemptType, 20) || "mcq";
    if (!["mcq", "flashcard", "plan"].includes(attemptType)) return json({ error: "Invalid study attempt type." }, 400);
    const score = body.score == null ? null : Math.min(100, Math.max(0, Number(body.score) || 0));
    const { error } = await admin.from("study_attempts").insert({
      id: makeId("sat"), user_id: userId, attempt_type: attemptType, score,
      total_items: Math.max(0, Number(body.totalItems) || 0),
      correct_items: Math.max(0, Number(body.correctItems) || 0),
      content_json: body.content ?? null,
    });
    if (error) throw error;
    return json({ message: "Study attempt saved." }, 201);
  }

  if (route[1] === "history" && request.method === "GET") {
    const { data, error } = await admin.from("study_attempts")
      .select("id,attempt_type,score,total_items,correct_items,content_json,created_at")
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(100);
    if (error) throw error;
    return json((data || []).map(row => ({
      id: row.id,
      attemptType: row.attempt_type,
      score: row.score,
      totalItems: row.total_items,
      correctItems: row.correct_items,
      content: row.content_json,
      createdAt: row.created_at,
    })));
  }

  if (route[1] === "chapter-summary" && request.method === "POST") {
    const chapter = asString(body.chapter, 500);
    const passages = await loadStudyPassages(context, asString(body.documentId, 120) || undefined);
    if (!passages.length) return json({ error: "No indexed passages are available for a chapter summary." }, 422);
    const selected = selectStudyPassages(chapter, passages, 60);
    const evidence = (selected.length ? selected : passages.slice(0, 60))
      .map(row => `[${row.file_name}, page ${row.page_number}] ${row.content}`).join("\n\n");
    let summary: string;
    try {
      summary = await generateText(
        `Create a structured chapter summary for "${chapter || "the selected document"}". Use only supplied passages; include key concepts, terms, a concise explanation, and 3 exam takeaways.\n\n${evidence}`,
        "Return clear Markdown with headings and bullets. Do not invent facts.",
      );
    } catch (error) {
      console.error("[edge-api] Chapter summary generation fell back to extraction.", {
        status: (error as { status?: unknown })?.status || 500,
      });
      summary = buildExtractiveChapterSummary(chapter, selected.length ? selected : passages.slice(0, 60));
    }
    const { error } = await admin.from("study_modules").insert({
      id: makeId("mod"), user_id: userId, title: `${chapter || "Document"} Chapter Summary`,
      topic: chapter || "Document", module_type: "notes", content_json: { summary },
    });
    if (error) throw error;
    return json({ summary });
  }
  return json({ error: "Study route not found." }, 404);
}

async function loadResearchPassages(context: ApiContext, documentIds?: string[]) {
  const { admin, user } = context;
  let query = admin.from("document_chunks")
    .select("content,page_number,documents!inner(title,file_name,user_id,status,created_at)")
    .eq("documents.user_id", user!.id).eq("documents.status", "Ready")
    .order("chunk_index", { ascending: true }).limit(80);
  if (documentIds?.length) query = query.in("document_id", documentIds.slice(0, 10));
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(row => {
    const document = relationObject(row.documents) || {};
    return {
      title: String(document.title || ""),
      file_name: String(document.file_name || "Document"),
      content: String(row.content),
      page_number: Number(row.page_number) || 1,
    };
  });
}

async function handleResearch(context: ApiContext): Promise<Response | null> {
  const { admin, body, request, route, user } = context;
  if (route[0] !== "research") return null;
  await requireAppUser(context);
  const userId = user!.id;

  if (route[1] === "deep" && request.method === "POST") {
    const topic = asString(body.topic, 255) || "Vector Embeddings vs Sparse Keyword Inverted Index in RAG";
    const documentIds = Array.isArray(body.documentIds)
      ? body.documentIds.filter(id => typeof id === "string").map(id => String(id))
      : undefined;
    const passages = await loadResearchPassages(context, documentIds);
    if (!passages.length) return json({ error: "No indexed document passages are available for research." }, 422);
    const evidence = passages.map(row => `[${row.file_name}, page ${row.page_number}] ${row.content}`).join("\n\n");
    let result: Record<string, any>;
    try {
      const generated = parseModelJson(await generateText(
        `Perform an academic research synthesis about "${topic}" based only on the following indexed passages. Return a JSON object with executiveSummary, findings [{claim,evidenceSnippet,confidenceScore,sourceDocument}], and contradictions [{pointOfConflict,claimA,sourceA,claimB,sourceB,synthesis}].\n\n${evidence}`,
        "Return pure valid JSON. Do not invent evidence.",
      ));
      if (!generated || typeof generated !== "object" || Array.isArray(generated)) throw new Error("Invalid research response.");
      result = generated as Record<string, any>;
    } catch (error) {
      console.error("[edge-api] Research generation fell back to extractive evidence.", {
        status: (error as { status?: unknown })?.status || 500,
      });
      result = buildExtractiveResearch(topic, passages) as Record<string, any>;
    }
    const sources = Array.from(new Set(passages.map(row => row.file_name)));
    const { error } = await admin.from("research_sessions").insert({
      id: makeId("res"),
      user_id: userId,
      topic,
      summary: asString(result.executiveSummary, 5000) || "Research synthesis",
      findings_json: Array.isArray(result.findings) ? result.findings : [],
      contradictions_json: Array.isArray(result.contradictions) ? result.contradictions : [],
      sources_json: sources,
    });
    if (error) throw error;
    return json({ ...result, sourcesUsed: Array.isArray(result.sourcesUsed) ? result.sourcesUsed : sources });
  }

  if (route[1] === "contradictions" && request.method === "GET") {
    const passages = await loadResearchPassages(context);
    if (passages.length < 2) {
      return json({ contradictions: [], mode: "extractive", notice: "At least two indexed passages are required for a contradiction scan." });
    }
    const evidence = passages.map(row => `[${row.file_name}, page ${row.page_number}] ${row.content.slice(0, 1200)}`).join("\n\n");
    try {
      const generated = parseModelJson(await generateText(
        `Compare these passages and identify only genuine supported conflicts. Return a JSON array with pointOfConflict, claimA, sourceA, claimB, sourceB, synthesis. Return [] when none are found.\n\n${evidence}`,
        "Be conservative; do not infer conflicts unsupported by the passages.",
      ));
      if (!Array.isArray(generated)) throw new Error("Invalid contradiction response.");
      return json({ contradictions: generated, mode: "ai" });
    } catch (error) {
      console.error("[edge-api] Contradiction scan fell back to explicit opposing-language detection.", {
        status: (error as { status?: unknown })?.status || 500,
      });
      return json({
        contradictions: buildExtractiveContradictions(passages),
        mode: "extractive",
        notice: "AI analysis is unavailable. This conservative scan flags only explicit opposing language and may miss implicit conflicts.",
      });
    }
  }
  return json({ error: "Research route not found." }, 404);
}

async function handleAnalytics(context: ApiContext): Promise<Response | null> {
  const { admin, request, route, user } = context;
  const path = route.join("/");
  if (!["dashboard/stats", "citations", "knowledge-graph", "vector-db/status", "system/ai-status"].includes(path)) return null;
  await requireAppUser(context);
  const userId = user!.id;

  if (path === "vector-db/status" && request.method === "GET") {
    const { count, error } = await admin.from("document_chunks")
      .select("id", { count: "exact", head: true }).not("embedding", "is", null);
    if (error) throw error;
    return json({
      isReady: true,
      collection: "supabase_pgvector",
      pointsCount: count || 0,
      vectorsCount: count || 0,
      status: "ready",
    });
  }
  if (path === "system/ai-status" && request.method === "GET") {
    const [generationResult, embeddingResult] = await Promise.allSettled([
      generateText("Reply with the single word OK.", "Return only OK."),
      getEmbedding("Synthetic deployment availability check."),
    ]);
    const generation = generationResult.status === "fulfilled"
      ? { available: true, model: Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest" }
      : { available: false, model: Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest", error: "Text generation failed." };
    const embeddings = embeddingResult.status === "fulfilled"
      ? { available: true, model: getEmbeddingModel(), dimensions: embeddingResult.value.length }
      : { available: false, model: getEmbeddingModel(), error: "Embedding generation failed." };
    const available = generation.available && embeddings.available;
    return json({ available, generation, embeddings }, available ? 200 : 503);
  }
  if (path === "dashboard/stats" && request.method === "GET") {
    const [
      { count: totalDocs, error: docsCountError },
      { count: totalChunks, error: chunksCountError },
      { data: conversations, error: conversationsError },
      { data: account, error: accountError },
      { data: docs, error: docsError },
      { data: activities, error: activitiesError },
    ] = await Promise.all([
      admin.from("documents").select("id", { count: "exact", head: true }).eq("user_id", userId),
      admin.from("document_chunks").select("id,documents!inner(user_id)", { count: "exact", head: true }).eq("documents.user_id", userId),
      admin.from("conversations").select("id").eq("user_id", userId).limit(5000),
      admin.from("users").select("storage_used_bytes,storage_limit_bytes").eq("id", userId).single(),
      admin.from("documents").select("id,title,file_name,file_type,file_size_bytes,status,category,total_pages,total_chunks,created_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(5000),
      admin.from("activities").select("id,title,description,activity_type,created_at")
        .eq("user_id", userId).order("created_at", { ascending: false }).limit(6),
    ]);
    for (const error of [docsCountError, chunksCountError, conversationsError, accountError, docsError, activitiesError]) {
      if (error) throw error;
    }
    if (!account) throw new Error("User profile is not available for dashboard analytics.");
    const conversationIds = (conversations || []).map(item => item.id);
    const messageQuery = conversationIds.length
      ? admin.from("messages").select("id,role,response_time_ms,created_at").in("conversation_id", conversationIds)
      : null;
    const messagesResult = messageQuery ? await messageQuery : { data: [], error: null };
    if (messagesResult.error) throw messagesResult.error;
    const messages = messagesResult.data || [];
    const userMessages = messages.filter(message => message.role === "user");
    const assistantMessages = messages.filter(message => message.role === "assistant");
    const assistantIds = assistantMessages.map(message => message.id);
    const citationsResult = assistantIds.length
      ? await admin.from("citations").select("message_id").in("message_id", assistantIds)
      : { data: [], error: null };
    if (citationsResult.error) throw citationsResult.error;
    const citedMessages = new Set((citationsResult.data || []).map(citation => citation.message_id));
    const citedCount = citedMessages.size;
    const averageResponseTime = assistantMessages
      .map(message => Number(message.response_time_ms) || 0).filter(value => value > 0);
    const avgResponseTimeSec = averageResponseTime.length
      ? Number((averageResponseTime.reduce((sum, value) => sum + value, 0) / averageResponseTime.length / 1000).toFixed(2))
      : 0;
    const storageBytes = Number(account.storage_used_bytes) || (docs || []).reduce((sum, doc) => sum + Number(doc.file_size_bytes || 0), 0);
    const storageLimitBytes = Number(account.storage_limit_bytes) || 53_687_091_200;
    const fileTypeCounts = new Map<string, number>();
    const topicCounts = new Map<string, number>();
    for (const doc of docs || []) {
      const type = String(doc.file_type || "PDF").toUpperCase();
      fileTypeCounts.set(type, (fileTypeCounts.get(type) || 0) + 1);
      const topic = String(doc.category || "General");
      topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
    }
    const colorMap: Record<string, string> = {
      PDF: "#8b5cf6", DOCX: "#3b82f6", TXT: "#06b6d4", MD: "#ec4899", CSV: "#f59e0b",
    };
    const fileTypeDistribution = Array.from(fileTypeCounts.entries()).map(([type, count]) => ({
      type, count, percentage: Math.round(count / Math.max(1, totalDocs || 0) * 100), color: colorMap[type] || "#8b5cf6",
    }));
    const topicTotal = Array.from(topicCounts.values()).reduce((sum, value) => sum + value, 0) || 1;
    const mostSearchedTopics = Array.from(topicCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([topic, queries]) => ({ topic, queries, percentage: Math.round(queries / topicTotal * 100) }));
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const dailyCounts = new Map<string, number>();
    for (const message of userMessages) {
      const day = String(message.created_at).slice(0, 10);
      if (new Date(day) >= since) dailyCounts.set(day, (dailyCounts.get(day) || 0) + 1);
    }
    const recentDocuments = (docs || []).slice(0, 6).map(doc => ({
      id: doc.id,
      title: doc.title || doc.file_name,
      fileName: doc.file_name,
      fileType: doc.file_type,
      fileSizeBytes: Number(doc.file_size_bytes) || 0,
      status: doc.status || "Ready",
      category: doc.category || "General",
      totalPages: Number(doc.total_pages) || 1,
      totalChunks: Number(doc.total_chunks) || 0,
      createdAt: new Date(doc.created_at).toLocaleDateString(),
    }));
    const recentActivities = (activities || []).map(activity => ({
      id: activity.id,
      title: activity.title,
      description: activity.description,
      type: activity.activity_type,
      timestamp: new Date(activity.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    }));
    const groundedRate = assistantMessages.length ? Number((citedCount / assistantMessages.length * 100).toFixed(1)) : 0;
    return json({
      stats: {
        totalDocuments: totalDocs || 0,
        totalDocumentsChange: "Live",
        totalChunks: totalChunks || 0,
        totalChunksChange: "Live",
        totalQueries: userMessages.length,
        totalQueriesChange: "Live",
        groundedAnswersRate: groundedRate,
        groundedAnswersChange: "Cited answers",
        storageUsedGB: Number((storageBytes / 1024 ** 3).toFixed(1)),
        storageLimitGB: Number((storageLimitBytes / 1024 ** 3).toFixed(0)),
        storageUsedChange: "Live",
        searchAccuracyRate: groundedRate,
        responseQualityRate: groundedRate,
        avgResponseTimeSec,
        systemUptimeRate: null,
      },
      fileTypeDistribution,
      mostSearchedTopics,
      recentDocuments,
      recentActivities,
      dailyUsage: Array.from(dailyCounts.entries()).sort((a, b) => a[0].localeCompare(b[0]))
        .map(([day, queries]) => ({ day, queries })),
    });
  }
  if (path === "citations" && request.method === "GET") {
    const { data: conversations, error: conversationError } = await admin.from("conversations")
      .select("id").eq("user_id", userId).limit(5000);
    if (conversationError) throw conversationError;
    const conversationIds = (conversations || []).map(item => item.id);
    if (!conversationIds.length) return json([]);
    const { data: messages, error: messagesError } = await admin.from("messages")
      .select("id").in("conversation_id", conversationIds);
    if (messagesError) throw messagesError;
    const messageIds = (messages || []).map(item => item.id);
    if (!messageIds.length) return json([]);
    const { data: citations, error } = await admin.from("citations")
      .select("id,document_id,message_id,chunk_id,page_number,relevance_score,snippet,created_at")
      .in("message_id", messageIds).order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    const documentIds = Array.from(new Set((citations || []).map(item => item.document_id)));
    const [{ data: documents, error: docsError }, { data: chunks, error: chunksError }] = documentIds.length
      ? await Promise.all([
        admin.from("documents").select("id,title,file_name,category").eq("user_id", userId).in("id", documentIds),
        admin.from("document_chunks").select("id,document_id,chunk_index").in("document_id", documentIds),
      ])
      : [{ data: [], error: null }, { data: [], error: null }];
    if (docsError) throw docsError;
    if (chunksError) throw chunksError;
    const documentsById = new Map((documents || []).map(document => [document.id, document]));
    const chunksById = new Map((chunks || []).map(chunk => [chunk.id, chunk.chunk_index]));
    return json((citations || []).flatMap(citation => {
      const document = documentsById.get(citation.document_id);
      if (!document) return [];
      return [{
        id: citation.id,
        documentId: citation.document_id,
        documentTitle: document.title,
        fileName: document.file_name,
        documentCategory: document.category,
        pageNumber: citation.page_number,
        chunkIndex: citation.chunk_id ? chunksById.get(citation.chunk_id) ?? null : null,
        relevanceScore: Number(citation.relevance_score) / 100,
        snippet: citation.snippet,
        createdAt: citation.created_at,
      }];
    }));
  }
  if (path === "knowledge-graph" && request.method === "GET") {
    const [{ data: documents, error: docsError }, { data: entities, error: entitiesError }] = await Promise.all([
      admin.from("documents").select("id,category").eq("user_id", userId).limit(5000),
      admin.from("knowledge_entities").select("id,name,entity_type,mention_count")
        .eq("user_id", userId).order("mention_count", { ascending: false }).limit(24),
    ]);
    if (docsError) throw docsError;
    if (entitiesError) throw entitiesError;
    const docIds = (documents || []).map(doc => doc.id);
    const { data: chunks, error: chunksError } = docIds.length
      ? await admin.from("document_chunks").select("document_id").in("document_id", docIds).limit(10000)
      : { data: [], error: null };
    if (chunksError) throw chunksError;
    const counts = new Map<string, { docs: number; chunks: number }>();
    for (const document of documents || []) {
      const category = String(document.category || "General");
      const current = counts.get(category) || { docs: 0, chunks: 0 };
      current.docs += 1;
      counts.set(category, current);
    }
    for (const chunk of chunks || []) {
      const category = String((documents || []).find(doc => doc.id === chunk.document_id)?.category || "General");
      const current = counts.get(category) || { docs: 0, chunks: 0 };
      current.chunks += 1;
      counts.set(category, current);
    }
    const categoryRows = Array.from(counts.entries()).map(([category, value]) => ({ category, ...value }));
    const colors = ["#c084fc", "#818cf8", "#38bdf8", "#34d399", "#fb7185", "#f472b6", "#fbbf24", "#a78bfa"];
    const nodes: Record<string, unknown>[] = [{
      id: "cs-root",
      label: "Computer Science & Engineering",
      category: "Core Domain",
      chunksCount: categoryRows.reduce((sum, row) => sum + row.chunks, 0) || 12,
      documentsCount: categoryRows.reduce((sum, row) => sum + row.docs, 0) || 6,
      x: 240, y: 190, color: "#c084fc", glowColor: "rgba(192, 132, 252, 0.4)",
    }];
    const edges: Record<string, unknown>[] = [];
    categoryRows.forEach((row, index) => {
      const angle = index / Math.max(1, categoryRows.length) * Math.PI * 2;
      const color = colors[index % colors.length];
      const id = `cat-${index}`;
      nodes.push({
        id, label: row.category, category: row.category,
        chunksCount: row.chunks, documentsCount: row.docs,
        x: Math.round(240 + 140 * Math.cos(angle)), y: Math.round(190 + 140 * Math.sin(angle)),
        color, glowColor: `${color}4D`,
      });
      edges.push({ id: `e-${index}`, source: "cs-root", target: id, relation: "covers" });
    });
    (entities || []).forEach((entity, index) => {
      const angle = index / Math.max(1, entities.length) * Math.PI * 2;
      const color = colors[(index + 2) % colors.length];
      const id = `entity-${entity.id}`;
      nodes.push({
        id, label: entity.name, category: entity.entity_type,
        chunksCount: Number(entity.mention_count) || 0, documentsCount: 1,
        x: Math.round(240 + 210 * Math.cos(angle)), y: Math.round(190 + 210 * Math.sin(angle)),
        color, glowColor: `${color}4D`,
      });
      edges.push({ id: `entity-edge-${index}`, source: index % 2 === 0 ? "cs-root" : nodes[1]?.id || "cs-root", target: id, relation: "mentions" });
    });
    return json({ nodes, edges });
  }
  return json({ error: "Analytics route not found." }, 404);
}

async function hashText(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function randomToken(byteLength = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function handleWorkspace(context: ApiContext): Promise<Response | null> {
  const { admin, body, request, route, user } = context;
  if (route[0] !== "workspace") return null;
  await requireAppUser(context);
  const userId = user!.id;

  if (route.length === 1 && request.method === "POST") {
    const name = asString(body.name, 150);
    if (!name) return json({ error: "Workspace name is required." }, 400);
    const id = makeId("ws");
    const { error: workspaceError } = await admin.from("team_workspaces").insert({
      id, name, owner_id: userId, plan: "Pro",
    });
    if (workspaceError) throw workspaceError;
    const { error } = await admin.from("workspace_members").insert({
      workspace_id: id, user_id: userId, role: "Owner",
    });
    if (error) {
      await admin.from("team_workspaces").delete().eq("id", id).eq("owner_id", userId);
      throw error;
    }
    return json({ id, name, ownerId: userId }, 201);
  }

  if (route.length === 2 && route[1] === "members" && request.method === "GET") {
    const { data: owned, error: ownedError } = await admin.from("team_workspaces")
      .select("id,name,owner_id,created_at").eq("owner_id", userId).order("created_at", { ascending: true });
    if (ownedError) throw ownedError;
    const { data: memberships, error: membershipError } = await admin.from("workspace_members")
      .select("workspace_id").eq("user_id", userId);
    if (membershipError) throw membershipError;
    const workspaceIds = Array.from(new Set([
      ...(owned || []).map(workspace => workspace.id),
      ...(memberships || []).map(item => item.workspace_id),
    ]));
    if (!workspaceIds.length) return json({ workspaceName: "CS Honours & Research Lab", members: [] });
    const [{ data: workspaces, error: workspacesError }, { data: memberRows, error: membersError }] = await Promise.all([
      admin.from("team_workspaces").select("id,name,owner_id,created_at").in("id", workspaceIds),
      admin.from("workspace_members").select("workspace_id,user_id,role,joined_at").in("workspace_id", workspaceIds),
    ]);
    if (workspacesError) throw workspacesError;
    if (membersError) throw membersError;
    const workspaceById = new Map((workspaces || []).map(workspace => [workspace.id, workspace]));
    const userIds = new Set((workspaces || []).map(workspace => workspace.owner_id));
    for (const member of memberRows || []) userIds.add(member.user_id);
    const { data: profiles, error: profilesError } = userIds.size
      ? await admin.from("users").select("id,name,email,avatar_url").in("id", Array.from(userIds))
      : { data: [], error: null };
    if (profilesError) throw profilesError;
    const profileById = new Map((profiles || []).map(profile => [profile.id, profile]));
    const members = (memberRows || []).flatMap(member => {
      const workspace = workspaceById.get(member.workspace_id);
      const profile = profileById.get(member.user_id);
      if (!workspace || !profile) return [];
      return [{
        id: profile.id,
        name: profile.name,
        email: profile.email,
        role: workspace.owner_id === profile.id ? "Owner" : member.role || "Viewer",
        avatarUrl: profile.avatar_url || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
        joinedAt: new Date(member.joined_at || workspace.created_at).toLocaleDateString(),
      }];
    });
    const first = (workspaces || []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    return json({ workspaceName: first?.name || "CS Honours & Research Lab", members });
  }

  if (route.length === 2 && route[1] === "invite" && request.method === "POST") {
    const email = asString(body.email, 150).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "A valid email is required." }, 400);
    const [{ data: owned, error: ownedError }, { data: memberships, error: membershipError }] = await Promise.all([
      admin.from("team_workspaces").select("id").eq("owner_id", userId),
      admin.from("workspace_members").select("workspace_id").eq("user_id", userId),
    ]);
    if (ownedError) throw ownedError;
    if (membershipError) throw membershipError;
    const workspaceIds = Array.from(new Set([
      ...(owned || []).map(item => item.id),
      ...(memberships || []).map(item => item.workspace_id),
    ]));
    const { data: workspaces, error } = workspaceIds.length
      ? await admin.from("team_workspaces").select("id,owner_id,created_at")
        .in("id", workspaceIds).order("created_at", { ascending: true }).limit(1)
      : { data: [], error: null };
    if (error) throw error;
    const workspace = workspaces?.[0];
    if (!workspace) return json({ error: "Workspace not found." }, 404);
    if (workspace.owner_id !== userId) {
      const { data: membership, error: memberError } = await admin.from("workspace_members")
        .select("role").eq("workspace_id", workspace.id).eq("user_id", userId).maybeSingle();
      if (memberError) throw memberError;
      if (membership?.role !== "Admin") return json({ error: "Only workspace owners and admins can invite members." }, 403);
    }
    const token = randomToken();
    const role = ["Admin", "Editor", "Viewer"].includes(String(body.role)) ? String(body.role) : "Viewer";
    const { data: invite, error: inviteError } = await admin.from("workspace_invitations").insert({
      id: makeId("inv"),
      workspace_id: workspace.id,
      invited_by: userId,
      email,
      role,
      token_hash: await hashText(token),
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    }).select("id,role").single();
    if (inviteError) throw inviteError;
    return json({
      id: invite.id,
      name: email.split("@")[0],
      email,
      role: invite.role,
      avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
      invitationToken: token,
      pendingAcceptance: true,
      joinedAt: "Just now",
    }, 201);
  }

  if (route.length === 3 && route[1] === "invitations" && route[2] === "accept" && request.method === "POST") {
    const token = asString(body.token, 500);
    if (!token) return json({ error: "Invitation token is required." }, 400);
    const { data: invitation, error } = await admin.from("workspace_invitations")
      .select("id,workspace_id,email,role,expires_at")
      .eq("token_hash", await hashText(token)).eq("status", "Pending").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (error) throw error;
    if (!invitation) return json({ error: "Invitation is invalid or expired." }, 404);
    if (user!.email.toLowerCase() !== String(invitation.email).toLowerCase()) {
      return json({ error: "This invitation belongs to a different account." }, 403);
    }
    const { error: memberError } = await admin.from("workspace_members").upsert({
      workspace_id: invitation.workspace_id, user_id: userId, role: invitation.role,
    }, { onConflict: "workspace_id,user_id", ignoreDuplicates: true });
    if (memberError) throw memberError;
    const { error: updateError } = await admin.from("workspace_invitations")
      .update({ status: "Accepted", accepted_at: new Date().toISOString() }).eq("id", invitation.id);
    if (updateError) throw updateError;
    return json({ message: "Invitation accepted.", workspaceId: invitation.workspace_id });
  }

  if (route.length === 2 && route[1] === "members" && ["PATCH", "DELETE"].includes(request.method)) {
    const memberId = asString(body.userId, 120);
    if (!memberId) return json({ error: "Member user ID is required." }, 400);
    const { data: workspace, error: workspaceError } = await admin.from("team_workspaces")
      .select("id").eq("owner_id", userId).order("created_at", { ascending: true }).limit(1).maybeSingle();
    if (workspaceError) throw workspaceError;
    if (!workspace) return json({ error: "Workspace not found." }, 404);
    if (request.method === "PATCH") {
      const role = asString(body.role, 20);
      if (!["Admin", "Editor", "Viewer"].includes(role)) return json({ error: "Invalid member role." }, 400);
      const { data, error } = await admin.from("workspace_members").update({ role })
        .eq("workspace_id", workspace.id).eq("user_id", memberId).select("user_id").maybeSingle();
      if (error) throw error;
      return data ? json({ message: "Member role updated." }) : json({ error: "Workspace member not found." }, 404);
    }
    const { data, error } = await admin.from("workspace_members").delete()
      .eq("workspace_id", workspace.id).eq("user_id", memberId).select("user_id").maybeSingle();
    if (error) throw error;
    return data ? json({ message: "Member removed." }) : json({ error: "Workspace member not found." }, 404);
  }
  return json({ error: "Workspace route not found." }, 404);
}

async function executeAutomation(admin: SupabaseClient, userId: string, actionType: string): Promise<string> {
  if (/contradiction/i.test(actionType)) {
    const { data, error } = await admin.from("document_chunks")
      .select("content,page_number,documents!inner(title,file_name,user_id,status)")
      .eq("documents.user_id", userId).eq("documents.status", "Ready")
      .order("chunk_index", { ascending: true }).limit(80);
    if (error) throw error;
    const passages = (data || []).map(row => {
      const document = relationObject(row.documents) || {};
      return {
        title: String(document.title || ""),
        file_name: String(document.file_name || "Document"),
        page_number: Number(row.page_number) || 1,
        content: String(row.content),
      };
    });
    const findings = buildExtractiveContradictions(passages);
    return `Conservative extractive contradiction scan completed with ${findings.length} explicit finding(s).`;
  }
  if (/study|digest/i.test(actionType)) {
    const [{ data: docs, error: docsError }, { data: modules, error: modulesError }] = await Promise.all([
      admin.from("documents").select("title,summary,file_name").eq("user_id", userId).eq("status", "Ready")
        .order("created_at", { ascending: false }).limit(20),
      admin.from("study_modules").select("title,topic").eq("user_id", userId)
        .order("created_at", { ascending: false }).limit(20),
    ]);
    if (docsError) throw docsError;
    if (modulesError) throw modulesError;
    if (!docs?.length && !modules?.length) throw new Error("Cannot prepare a study digest until you have indexed documents or saved study modules.");
    const digest = [
      "# Study digest",
      ...(docs || []).map(doc => `## ${doc.title || doc.file_name}\n${doc.summary || "No summary is available yet."}`),
      ...(modules || []).map(module => `## ${module.title}\nTopic: ${module.topic}`),
    ].join("\n\n");
    const { error } = await admin.from("study_modules").insert({
      id: makeId("mod"), user_id: userId, title: "Automated Study Digest", topic: "Study digest",
      module_type: "notes", content_json: { summary: digest },
    });
    if (error) throw error;
    return `Study digest saved from ${docs?.length || 0} document(s) and ${modules?.length || 0} existing module(s).`;
  }

  const { data: chunks, error } = await admin.from("document_chunks")
    .select("id,content,documents!inner(user_id)").eq("documents.user_id", userId)
    .not("content", "is", null).limit(1000);
  if (error) throw error;
  if (!chunks?.length) return "No document passages were available to refresh.";
  let updated = 0;
  for (let offset = 0; offset < chunks.length; offset += 32) {
    const batch = chunks.slice(offset, offset + 32);
    const embeddings = await getEmbeddings(batch.map(chunk => chunk.content));
    for (let index = 0; index < batch.length; index += 1) {
      const { error: updateError } = await admin.from("document_chunks").update({
        embedding: embeddings[index],
        embedding_json: embeddings[index],
        embedding_model: getEmbeddingModel(),
      }).eq("id", batch[index].id);
      if (updateError) throw updateError;
      updated += 1;
    }
  }
  return `Index pipeline refreshed ${updated} text passage(s).`;
}

function frequencyMs(frequency: string): number {
  if (/hour/i.test(frequency)) return 60 * 60 * 1000;
  if (/week/i.test(frequency)) return 7 * 24 * 60 * 60 * 1000;
  return 24 * 60 * 60 * 1000;
}

async function runAutomation(admin: SupabaseClient, task: { id: string; user_id: string; name: string; action_type: string }) {
  const executionId = makeId("aex");
  const { error: insertError } = await admin.from("automation_executions").insert({
    id: executionId, automation_id: task.id, user_id: task.user_id, status: "Running",
  });
  if (insertError) throw insertError;
  try {
    const actionSummary = await executeAutomation(admin, task.user_id, task.action_type);
    const now = new Date().toISOString();
    const [{ error: taskError }, { error: executionError }, { error: notificationError }] = await Promise.all([
      admin.from("automations").update({ last_run: now }).eq("id", task.id).eq("user_id", task.user_id),
      admin.from("automation_executions").update({ status: "Completed", completed_at: now }).eq("id", executionId),
      admin.from("notifications").insert({
        id: makeId("notif"), user_id: task.user_id, title: "Automation Completed",
        message: `${task.name}: ${actionSummary}`, notification_type: "system",
      }),
    ]);
    if (taskError) throw taskError;
    if (executionError) throw executionError;
    if (notificationError) throw notificationError;
    return { executionId, actionSummary };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Automation failed.";
    await admin.from("automation_executions").update({
      status: "Failed", error_message: message.slice(0, 2000), completed_at: new Date().toISOString(),
    }).eq("id", executionId);
    await admin.from("notifications").insert({
      id: makeId("notif"), user_id: task.user_id, title: "Automation Failed",
      message: `${task.name}: ${message.slice(0, 1000)}`, notification_type: "system",
    });
    throw error;
  }
}

async function handleAutomations(context: ApiContext): Promise<Response | null> {
  const { admin, body, request, route, user } = context;
  if (route[0] !== "automation") return null;
  if (route[1] === "cron" && request.method === "POST") {
    const expected = Deno.env.get("AUTOMATION_CRON_SECRET") || "";
    if (!expected || request.headers.get("x-cron-secret") !== expected) return json({ error: "Unauthorized scheduler request." }, 401);
    await cleanupExpiredUploadReservations(admin, Deno.env.get("SUPABASE_STORAGE_BUCKET") || "documents");
    const { data: tasks, error } = await admin.from("automations")
      .select("id,user_id,name,action_type,frequency,last_run").eq("is_active", true).limit(500);
    if (error) throw error;
    let executed = 0;
    for (const task of tasks || []) {
      const lastRun = task.last_run ? new Date(task.last_run).getTime() : 0;
      if (lastRun && Date.now() - lastRun < frequencyMs(task.frequency || "Daily")) continue;
      await runAutomation(admin, task);
      executed += 1;
    }
    return json({ executed });
  }
  await requireAppUser(context);
  const userId = user!.id;
  if (route[1] === "tasks" && route.length === 2 && request.method === "GET") {
    const { data, error } = await admin.from("automations")
      .select("id,name,trigger_type,action_type,frequency,is_active,last_run")
      .eq("user_id", userId).order("created_at", { ascending: false });
    if (error) throw error;
    return json((data || []).map(task => ({
      id: task.id, name: task.name, trigger: task.trigger_type, status: task.is_active ? "active" : "idle",
      lastRun: task.last_run ? new Date(task.last_run).toLocaleString() : "Never", action: task.action_type,
    })));
  }
  if (route[1] === "history" && request.method === "GET") {
    const { data, error } = await admin.from("automation_executions")
      .select("id,status,error_message,started_at,completed_at,automations!inner(name)")
      .eq("user_id", userId).order("started_at", { ascending: false }).limit(100);
    if (error) throw error;
    return json((data || []).map(row => ({
      id: row.id, status: row.status, errorMessage: row.error_message,
      startedAt: row.started_at, completedAt: row.completed_at,
      automationName: relationObject(row.automations)?.name || "",
    })));
  }
  if (route[1] === "tasks" && route.length === 2 && request.method === "POST") {
    const name = asString(body.name, 150);
    if (!name) return json({ error: "Automation name is required." }, 400);
    const triggerType = asString(body.triggerType, 100) || "Schedule";
    const actionType = asString(body.actionType, 100) || "Index Documents";
    const frequency = asString(body.frequency, 50) || "Daily";
    const isActive = body.isActive !== false;
    const { data, error } = await admin.from("automations").insert({
      id: makeId("auto"), user_id: userId, name, trigger_type: triggerType,
      action_type: actionType, frequency, is_active: isActive,
    }).select("id").single();
    if (error) throw error;
    return json({ id: data.id, name, trigger: triggerType, action: actionType, frequency, status: isActive ? "active" : "idle" }, 201);
  }
  if (route[1] === "tasks" && route.length === 3 && request.method === "PATCH") {
    const updates: Record<string, unknown> = {};
    if (typeof body.name === "string") updates.name = asString(body.name, 150);
    if (typeof body.triggerType === "string") updates.trigger_type = asString(body.triggerType, 100);
    if (typeof body.actionType === "string") updates.action_type = asString(body.actionType, 100);
    if (typeof body.frequency === "string") updates.frequency = asString(body.frequency, 50);
    if (typeof body.isActive === "boolean") updates.is_active = body.isActive;
    if (!Object.keys(updates).length) return json({ error: "No automation fields provided." }, 400);
    const { data, error } = await admin.from("automations").update(updates)
      .eq("id", route[2]).eq("user_id", userId).select("id").maybeSingle();
    if (error) throw error;
    return data ? json({ message: "Automation updated successfully." }) : json({ error: "Automation not found." }, 404);
  }
  if (route[1] === "tasks" && route.length === 3 && request.method === "DELETE") {
    const { data, error } = await admin.from("automations").delete()
      .eq("id", route[2]).eq("user_id", userId).select("id").maybeSingle();
    if (error) throw error;
    return data ? json({ message: "Automation deleted successfully." }) : json({ error: "Automation not found." }, 404);
  }
  if (route[1] === "tasks" && route.length === 4 && route[3] === "run" && request.method === "POST") {
    const { data: task, error } = await admin.from("automations")
      .select("id,user_id,name,action_type").eq("id", route[2]).eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (!task) return json({ error: "Automation task not found." }, 404);
    return json({ message: "Automation task completed.", ...await runAutomation(admin, task) });
  }
  return json({ error: "Automation route not found." }, 404);
}

const integrationProviders = [
  { id: "gdrive", name: "Google Drive", description: "Index shared folders and PDF documents." },
  { id: "github", name: "GitHub Repositories", description: "Index repositories, READMEs and Markdown." },
  { id: "notion", name: "Notion Workspace", description: "Import study notes and databases." },
  { id: "onedrive", name: "Microsoft OneDrive", description: "Synchronize Word and PowerPoint files." },
];

function bytesToBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function base64ToBytes(value: string): Uint8Array {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function tokenEncryptionKey(): Promise<CryptoKey> {
  const secret = Deno.env.get("APP_ENCRYPTION_KEY")?.trim() || "";
  if (secret.length < 32) throw new Error("APP_ENCRYPTION_KEY must be configured with at least 32 characters in Supabase Function secrets.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptToken(token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: copyToArrayBuffer(iv) },
    await tokenEncryptionKey(),
    copyToArrayBuffer(new TextEncoder().encode(token)),
  );
  return JSON.stringify({ iv: bytesToBase64(iv), value: bytesToBase64(new Uint8Array(encrypted)) });
}

async function decryptToken(payload: unknown): Promise<string> {
  const parsed = typeof payload === "string" ? JSON.parse(payload) : payload as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || typeof parsed.iv !== "string" || typeof parsed.value !== "string") {
    throw new Error("Stored GitHub credential is invalid.");
  }
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: copyToArrayBuffer(base64ToBytes(parsed.iv)) },
    await tokenEncryptionKey(),
    copyToArrayBuffer(base64ToBytes(parsed.value)),
  );
  return new TextDecoder().decode(decrypted);
}

async function handleIntegrations(context: ApiContext): Promise<Response | null> {
  const { admin, body, query, request, route, url, anonKey, user } = context;
  if (route[0] !== "integrations") return null;
  const callback = route.length === 3 && route[1] === "github" && route[2] === "callback" && request.method === "GET";
  if (callback) {
    const frontend = Deno.env.get("FRONTEND_URL") || "https://nexus-rag-ai-six.vercel.app";
    const redirect = (status: string) => Response.redirect(`${frontend}/?integration=github&status=${encodeURIComponent(status)}`, 302);
    const code = query.get("code") || "";
    const state = query.get("state") || "";
    if (!code || !state) return redirect("error");
    const { data: oauthState, error: stateError } = await admin.from("github_oauth_states")
      .select("state_hash,user_id,expires_at").eq("state_hash", await hashText(state)).maybeSingle();
    if (stateError) throw stateError;
    if (!oauthState || new Date(oauthState.expires_at).getTime() < Date.now()) return redirect("error");
    const { error: deleteStateError } = await admin.from("github_oauth_states").delete().eq("state_hash", oauthState.state_hash);
    if (deleteStateError) throw deleteStateError;
    const clientId = Deno.env.get("GITHUB_CLIENT_ID") || "";
    const clientSecret = Deno.env.get("GITHUB_CLIENT_SECRET") || "";
    const redirectUri = Deno.env.get("GITHUB_REDIRECT_URI") || `${url}/functions/v1/api/integrations/github/callback`;
    if (!clientId || !clientSecret) return redirect("not-configured");
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
      signal: AbortSignal.timeout(15_000),
    });
    const tokenData = await tokenResponse.json() as { access_token?: string; error?: string };
    if (!tokenResponse.ok || !tokenData.access_token) return redirect("error");
    const encryptedToken = await encryptToken(tokenData.access_token);
    const { error } = await admin.from("integration_connections").upsert({
      id: makeId("int"),
      user_id: oauthState.user_id,
      provider: "github",
      status: "Connected",
      config_json: { encryptedToken },
      secret_reference: "github-oauth",
      last_sync: new Date().toISOString(),
      last_error: null,
    }, { onConflict: "user_id,provider" });
    if (error) throw error;
    return redirect("connected");
  }

  await requireAppUser(context);
  const userId = user!.id;
  if (route.length === 1 && request.method === "GET") {
    const { data, error } = await admin.from("integration_connections")
      .select("provider,status,last_sync,last_error").eq("user_id", userId);
    if (error) throw error;
    const byProvider = new Map((data || []).map(connection => [connection.provider, connection]));
    return json(integrationProviders.map(provider => {
      const connection = byProvider.get(provider.id);
      return {
        ...provider,
        configured: false,
        connected: connection?.status === "Connected",
        status: connection?.status || "Disconnected",
        lastSync: connection?.last_sync ? new Date(connection.last_sync).toLocaleString() : "Never",
        error: connection?.last_error || null,
      };
    }));
  }
  if (route.length === 3 && route[1] === "github" && route[2] === "authorize" && request.method === "GET") {
    const clientId = Deno.env.get("GITHUB_CLIENT_ID") || "";
    const redirectUri = Deno.env.get("GITHUB_REDIRECT_URI") || `${url}/functions/v1/api/integrations/github/callback`;
    if (!clientId) return json({ error: "GitHub OAuth is not configured in Supabase Function secrets." }, 503);
    const state = randomToken(24);
    const { error } = await admin.from("github_oauth_states").insert({
      state_hash: await hashText(state),
      user_id: userId,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (error) throw error;
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, scope: "read:user repo", state });
    return json({ url: `https://github.com/login/oauth/authorize?${params}` });
  }
  if (route.length === 3 && route[2] === "disconnect" && request.method === "POST") {
    const provider = route[1];
    if (!integrationProviders.some(item => item.id === provider)) return json({ error: "Unknown integration provider." }, 404);
    const { error } = await admin.from("integration_connections").upsert({
      id: makeId("int"), user_id: userId, provider, status: "Disconnected",
      config_json: null, secret_reference: null, last_error: null,
    }, { onConflict: "user_id,provider" });
    if (error) throw error;
    return json({ message: "Integration disconnected.", provider, status: "Disconnected" });
  }
  if (route.length === 3 && route[2] === "configure" && request.method === "POST") {
    const provider = route[1];
    if (!integrationProviders.some(item => item.id === provider)) return json({ error: "Unknown integration provider." }, 404);
    const credential = asString(body.credential, 4096);
    if (!credential) return json({ error: "An OAuth configuration or credential is required." }, 400);
    const reference = `env:${provider.toUpperCase()}_OAUTH_HASH_${(await hashText(credential)).slice(0, 12)}`;
    const { error } = await admin.from("integration_connections").upsert({
      id: makeId("int"), user_id: userId, provider, status: "Configured",
      secret_reference: reference, last_error: "Provider OAuth handshake not configured",
    }, { onConflict: "user_id,provider" });
    if (error) throw error;
    return json({ provider, status: "Configured", message: "Credential reference stored. Live OAuth connection is still required." }, 202);
  }
  if (route.length === 3 && route[2] === "test" && request.method === "POST") {
    const provider = route[1];
    if (!integrationProviders.some(item => item.id === provider)) return json({ error: "Unknown integration provider." }, 404);
    if (provider !== "github") return json({ error: "OAuth credentials or provider access are not configured.", provider, status: "Disconnected" }, 503);
    const { data: connection, error } = await admin.from("integration_connections")
      .select("id,config_json").eq("user_id", userId).eq("provider", provider).eq("status", "Connected").maybeSingle();
    if (error) throw error;
    if (!connection) return json({ error: "GitHub is not connected.", provider, status: "Disconnected" }, 503);
    try {
      const config = relationObject(connection.config_json) || {};
      const token = await decryptToken(config.encryptedToken);
      const response = await fetch("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "Nexus-RAG-AI" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);
      const account = await response.json() as { login?: string };
      const { error: updateError } = await admin.from("integration_connections")
        .update({ last_sync: new Date().toISOString(), last_error: null }).eq("id", connection.id);
      if (updateError) throw updateError;
      return json({ provider, status: "Connected", account: account.login || null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "GitHub API request failed.";
      await admin.from("integration_connections").update({ status: "Error", last_error: message.slice(0, 500) })
        .eq("id", connection.id);
      return json({ error: "GitHub connection test failed.", provider, status: "Error" }, 502);
    }
  }
  return json({ error: "Integration route not found." }, 404);
}

export async function handleApi(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  try {
    const { admin, anonKey, url } = clients();
    const parsedUrl = new URL(request.url);
    const parts = parsedUrl.pathname.split("/").filter(Boolean);
    const functionIndex = parts.lastIndexOf("api");
    const route = (functionIndex >= 0 ? parts.slice(functionIndex + 1) : parts).map(decodeURIComponent);
    const context: ApiContext = {
      admin,
      anonKey,
      url,
      request,
      route,
      body: {},
      query: parsedUrl.searchParams,
    };
    const bodyRoutes = ["POST", "PUT", "PATCH"].includes(request.method) ||
      (request.method === "DELETE" && request.headers.get("content-type")?.includes("application/json"));
    const legacyMultipartUpload = route.join("/") === "documents/upload" &&
      request.headers.get("content-type")?.toLowerCase().includes("multipart/form-data");
    if (bodyRoutes && !legacyMultipartUpload) {
      context.body = await readJson(request, ["documents/complete-upload"].includes(route.join("/")) ||
        (route[0] === "documents" && route[2] === "reprocess")
        ? MAX_EXTRACTED_TEXT_BYTES + 100_000
        : 1_000_000);
    }

    if (route.join("/") === "health" && request.method === "GET") {
      const { error } = await admin.from("users").select("id", { head: true, count: "exact" }).limit(1);
      if (error) return json({
        status: "unhealthy",
        ready: false,
        backend: "supabase-edge-functions",
        services: { database: false, gemini: Boolean(Deno.env.get("GEMINI_API_KEY")) },
      }, 503);
      const geminiConfigured = Boolean(Deno.env.get("GEMINI_API_KEY")?.trim());
      const ready = geminiConfigured;
      return json({
        status: ready ? "healthy" : "degraded",
        ready,
        backend: "supabase-edge-functions",
        services: { database: true, gemini: geminiConfigured },
      }, ready ? 200 : 503);
    }
    const authResponse = await handleAuth(context);
    if (authResponse) return authResponse;
    const documentResponseResult = await handleDocuments(context);
    if (documentResponseResult) return documentResponseResult;
    const chatResponse = await handleChat(context);
    if (chatResponse) return chatResponse;
    const collectionResponse = await handleCollections(context);
    if (collectionResponse) return collectionResponse;
    const settingsResponse = await handleSettingsAndNotifications(context);
    if (settingsResponse) return settingsResponse;
    const studyResponse = await handleStudy(context);
    if (studyResponse) return studyResponse;
    const researchResponse = await handleResearch(context);
    if (researchResponse) return researchResponse;
    const analyticsResponse = await handleAnalytics(context);
    if (analyticsResponse) return analyticsResponse;
    const workspaceResponse = await handleWorkspace(context);
    if (workspaceResponse) return workspaceResponse;
    const automationResponse = await handleAutomations(context);
    if (automationResponse) return automationResponse;
    const integrationsResponse = await handleIntegrations(context);
    if (integrationsResponse) return integrationsResponse;
    return json({ error: "This API endpoint has not yet been migrated to Supabase Edge Functions." }, 501);
  } catch (error) {
    const route = new URL(request.url).pathname;
    console.error("[edge-api] Request failed.", {
      route,
      status: (error as { status?: unknown })?.status || 500,
      message: error instanceof Error ? error.message.slice(0, 300) : "Unknown error",
    });
    return errorResponse(error);
  }
}

if (typeof Deno !== "undefined") Deno.serve(handleApi);
