import { createClient } from '@supabase/supabase-js'

// Read credentials from Vite environment variables
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)

let supabaseClient = null

if (isSupabaseConfigured) {
  // Create the Supabase client with normal browser authentication
  supabaseClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  })
} else {
  // Graceful fallback mock client so the public website never crashes if .env is missing
  if (import.meta.env.DEV) {
    console.warn(
      'Notice: VITE_SUPABASE_URL and/or VITE_SUPABASE_PUBLISHABLE_KEY are not defined in .env. Running in offline/fallback mode.'
    )
  }
  supabaseClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithPassword: async () => ({
        data: null,
        error: new Error('Supabase is not configured. Please add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your .env file.'),
      }),
      signOut: async () => ({ error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: new Error('Supabase is not configured.') }),
        }),
      }),
    }),
  }
}

export const supabase = supabaseClient

// Helper: get the current user ID asynchronously
export async function getUserId() {
  if (!isSupabaseConfigured) return null
  const { data } = await supabase.auth.getUser()
  return data?.user?.id ?? null
}

// Helper: check if current user is authenticated asynchronously
export async function isAuthenticated() {
  if (!isSupabaseConfigured) return false
  const { data } = await supabase.auth.getSession()
  return Boolean(data?.session)
}

// Helper: get the current session
export function getSession() {
  return supabase.auth.getSession()
}
