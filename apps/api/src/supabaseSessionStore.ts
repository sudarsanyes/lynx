import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ProviderId, SessionSnapshot, SessionStatus, Track } from "@lynx/contracts";

export interface SessionOwnerContext {
  userId: string;
  accessToken: string;
  client: SupabaseClient;
}

export interface PersistedPlaybackSession {
  user_id: string;
  session_id: string;
  provider_id: ProviderId;
  mood_prompt: string;
  status: SessionStatus;
  snapshot: SessionSnapshot;
  queue: Track[];
  selected_device_id: string | null;
  last_advanced_at: string;
  created_at: string;
  updated_at: string;
}

export function isSessionDatabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

export async function authenticateSessionOwner(accessToken: string): Promise<SessionOwnerContext> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error("Supabase session persistence is not configured in the Lynx API.");
  }

  const client = createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user) {
    throw new Error("Your Supabase sign-in has expired. Sign in again to sync this session.");
  }
  return { userId: data.user.id, accessToken, client };
}

export async function savePlaybackSession(
  owner: SessionOwnerContext,
  session: {
    snapshot: SessionSnapshot;
    queue: Track[];
    selectedDeviceId: string | null;
    lastAdvancedAt: number;
  },
): Promise<void> {
  const timestamp = new Date().toISOString();
  const { error } = await owner.client.from("playback_sessions").upsert({
    user_id: owner.userId,
    session_id: session.snapshot.id,
    provider_id: session.snapshot.providerId,
    mood_prompt: session.snapshot.moodPrompt,
    status: session.snapshot.status,
    snapshot: session.snapshot,
    queue: session.queue,
    selected_device_id: session.selectedDeviceId,
    last_advanced_at: new Date(session.lastAdvancedAt).toISOString(),
    created_at: session.snapshot.createdAt,
    updated_at: timestamp,
  }, { onConflict: "user_id" });

  if (error) throw new Error(`Could not save the session to Supabase: ${error.message}`);
}

export async function loadPlaybackSession(
  owner: SessionOwnerContext,
  sessionId?: string,
): Promise<PersistedPlaybackSession | null> {
  let query = owner.client.from("playback_sessions").select("*").eq("user_id", owner.userId);
  if (sessionId) query = query.eq("session_id", sessionId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`Could not load the session from Supabase: ${error.message}`);
  return data as unknown as PersistedPlaybackSession | null;
}

export async function deletePlaybackSession(owner: SessionOwnerContext): Promise<void> {
  const { error } = await owner.client.from("playback_sessions").delete().eq("user_id", owner.userId);
  if (error) throw new Error(`Could not clear the session from Supabase: ${error.message}`);
}
