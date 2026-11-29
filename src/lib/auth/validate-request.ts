// ============================================================
// validate-request — Server-side auth validation
// ============================================================
// Used by API routes to verify the user is authenticated.
// Returns the user's ID and profile info from the session.
// ============================================================

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getAdminClient } from '@/lib/supabase/admin';

export async function validateRequest() {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    console.log('[ValidateRequest] No user found:', error?.message || 'No user in session');
    return { request: null };
  }

  // Fetch user profile from profiles table using admin client if available, else user client
  let profile = null;
  const adminClient = getAdminClient();
  const clientToUse = adminClient || supabase;

  try {
    const { data, error: profileErr } = await clientToUse
      .from('profiles')
      .select('id, full_name, email, role, company_id')
      .eq('id', user.id)
      .maybeSingle();

    if (profileErr) {
      console.warn('[ValidateRequest] Profile query issue:', profileErr.message);
    }
    profile = data;
  } catch (err: any) {
    console.warn('[ValidateRequest] Error fetching profile:', err?.message);
  }

  if (!profile) {
    console.warn('[ValidateRequest] Profile not found for user:', user.id, user.email);
  }

  return {
    request: {
      userId: user.id,
      user,
      profile: profile || null,
    },
  };
}
