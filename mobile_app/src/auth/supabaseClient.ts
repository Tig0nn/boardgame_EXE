import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()

let cachedClient: SupabaseClient | null = null

export function isSupabaseAuthConfigured(): boolean {
  return supabaseUrl.length > 0 && supabaseAnonKey.length > 0
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseAuthConfigured()) return null
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  }
  return cachedClient
}

export async function signInWithGoogle(): Promise<void> {
  const client = getSupabaseClient()
  if (!client) {
    throw new Error('Đăng nhập Google chưa được cấu hình trên môi trường này.')
  }
  const redirectTo =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : undefined

  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        prompt: 'select_account',
      },
    },
  })
  if (error) {
    throw new Error(error.message || 'Không thể mở đăng nhập Google.')
  }
}

export async function signOutGoogle(): Promise<void> {
  const client = getSupabaseClient()
  if (!client) return
  const { error } = await client.auth.signOut()
  if (error) {
    throw new Error(error.message || 'Không thể đăng xuất.')
  }
}

export async function getCurrentAccessToken(): Promise<string | null> {
  const client = getSupabaseClient()
  if (!client) return null
  try {
    const { data } = await client.auth.getSession()
    return data.session?.access_token ?? null
  } catch {
    return null
  }
}
