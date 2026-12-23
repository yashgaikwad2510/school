import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase.client'

// Context type definition
const AuthContext = createContext({
  user: null,
  session: null,
  profile: null,
  loading: true,
  error: null,
  role: null,
  isActive: false,
  permissions: [],
  isSuperAdmin: false,
  isAdmin: false,
  isStaff: false,
  hasPermission: () => false,
  login: async () => ({ success: false }),
  logout: async () => true,
  fetchUserProfile: async () => null,
})

// AuthProvider - manages authentication state, profile, and session
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [role, setRole] = useState(null) // 'super_admin', 'admin', 'editor', 'staff', 'viewer'
  const [isActive, setIsActive] = useState(false) // from profiles table
  const [permissions, setPermissions] = useState([]) // granular permission keys

  // Prevent duplicate concurrent profile fetches
  const inFlightFetch = useRef(null)

  // Fetch user profile and role from the public.profiles database table
  const fetchUserProfile = useCallback(async (userIdToFetch) => {
    let uid = userIdToFetch

    // If no explicit user ID is provided, look up the current session
    if (!uid) {
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        uid = sessionData?.session?.user?.id ?? null
      } catch {
        uid = null
      }
    }

    if (!uid) {
      if (import.meta.env.DEV) {
        console.log('[Auth] fetchUserProfile: No user ID available; clearing profile state.')
      }
      setProfile(null)
      setRole(null)
      setIsActive(false)
      setLoading(false)
      return null
    }

    // Reuse in-flight promise if a fetch for this user is already active
    if (inFlightFetch.current && inFlightFetch.current.uid === uid) {
      return inFlightFetch.current.promise
    }

    setLoading(true)
    setError(null)

    if (import.meta.env.DEV) {
      console.log(`[Auth] Executing profiles query for user ID: ${uid}`)
    }

    const fetchPromise = (async () => {
      try {
        // Query profiles table: supabase.from('profiles').select('*').eq('id', user.id).single()
        const { data: profileData, error: dbError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', uid)
          .single()

        if (dbError) {
          if (import.meta.env.DEV) {
            console.error('[Auth] Profiles query error:', dbError.message, dbError)
          }
          setError(dbError.message)
          setProfile(null)
          setRole('viewer')
          setIsActive(false)
          return null
        }

        if (import.meta.env.DEV) {
          console.log('[Auth] Profile query succeeded:', {
            id: profileData?.id,
            role: profileData?.role,
            is_active: profileData?.is_active,
            full_name: profileData?.full_name,
            email: profileData?.email,
          })
        }

        setProfile(profileData)
        const userRole = profileData?.role ?? 'viewer'
        setRole(userRole)
        setIsActive(Boolean(profileData?.is_active))

        // Derive permissions cleanly from the active role (avoids 404 queries on optional tables)
        let resolvedPerms = []
        if (userRole === 'super_admin' || userRole === 'admin') {
          resolvedPerms = [
            'users.view', 'users.create', 'users.edit', 'users.delete', 'users.assign_roles',
            'notices.view', 'notices.create', 'notices.edit', 'notices.publish', 'notices.delete',
            'media.view', 'media.upload', 'media.edit', 'media.delete',
            'videos.upload', 'videos.publish', 'videos.delete',
            'events.manage', 'events.publish', 'reports.view', 'settings.manage', 'audit.view',
          ]
        } else if (userRole === 'editor' || userRole === 'staff') {
          resolvedPerms = [
            'notices.view', 'notices.create', 'notices.edit',
            'media.view', 'media.upload', 'media.edit',
            'videos.upload', 'events.manage', 'reports.view',
          ]
        } else {
          resolvedPerms = ['notices.view', 'media.view']
        }
        setPermissions(resolvedPerms)

        return profileData
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Unknown error fetching profile'
        if (import.meta.env.DEV) {
          console.error('[Auth] Exception in fetchUserProfile:', errMsg, err)
        }
        setError(errMsg)
        setProfile(null)
        setRole('viewer')
        setIsActive(false)
        return null
      } finally {
        setLoading(false)
        inFlightFetch.current = null
      }
    })()

    inFlightFetch.current = { uid, promise: fetchPromise }
    return fetchPromise
  }, [])

  // Restore session on mount (handles page refresh)
  useEffect(() => {
    let isMounted = true

    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (!isMounted) return

      const currentSession = data?.session ?? null
      const currentUser = currentSession?.user ?? null

      setSession(currentSession)
      setUser(currentUser)

      if (currentUser?.id) {
        if (import.meta.env.DEV) {
          console.log('[Auth] Active session restored on mount. User ID:', currentUser.id)
        }
        await fetchUserProfile(currentUser.id)
      } else {
        if (import.meta.env.DEV) {
          console.log('[Auth] No active session on mount.')
        }
        setLoading(false)
      }
    }).catch((err) => {
      if (import.meta.env.DEV) {
        console.error('[Auth] getSession on mount error:', err)
      }
      if (isMounted) setLoading(false)
    })

    return () => {
      isMounted = false
    }
  }, [fetchUserProfile])

  // Listen for authentication changes (session changes, login, logout, token refresh)
  useEffect(() => {
    if (!isSupabaseConfigured) return

    const { data } = supabase.auth.onAuthStateChange(
      async (event, nextSession) => {
        if (import.meta.env.DEV) {
          console.log(`[Auth] onAuthStateChange event: ${event}`, {
            userId: nextSession?.user?.id ?? null,
          })
        }

        const nextUser = nextSession?.user ?? null
        setSession(nextSession)
        setUser(nextUser)

        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          if (nextUser?.id) {
            await fetchUserProfile(nextUser.id)
          }
        } else if (event === 'SIGNED_OUT') {
          setProfile(null)
          setRole(null)
          setIsActive(false)
          setLoading(false)
        }
      }
    )

    return () => data?.subscription?.unsubscribe?.()
  }, [fetchUserProfile])

  // Login function - sign in with email and password
  const login = useCallback(async (email, password) => {
    setError(null)
    setLoading(true)

    if (import.meta.env.DEV) {
      console.log(`[Auth] Attempting signInWithPassword for: ${email}`)
    }

    try {
      const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) {
        if (import.meta.env.DEV) {
          console.error('[Auth] signInWithPassword error:', signInError.message)
        }
        setError(signInError.message || 'Login failed')
        setLoading(false)
        return { success: false, error: signInError.message }
      }

      const loggedInUser = authData?.user ?? null
      const loggedInSession = authData?.session ?? null

      if (import.meta.env.DEV) {
        console.log('[Auth] signInWithPassword succeeded (HTTP 200). User ID:', loggedInUser?.id)
      }

      setUser(loggedInUser)
      setSession(loggedInSession)

      // Fetch user profile immediately using the authenticated user ID
      const userProfile = await fetchUserProfile(loggedInUser?.id)
      const userRole = userProfile?.role ?? 'viewer'
      const userActive = Boolean(userProfile?.is_active)

      if (import.meta.env.DEV) {
        console.log(`[Auth] Post-login profile resolved: role="${userRole}", isActive=${userActive}`)
      }

      return {
        success: true,
        user: loggedInUser,
        profile: userProfile,
        role: userRole,
        isActive: userActive,
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Login failed'
      if (import.meta.env.DEV) {
        console.error('[Auth] Exception during login:', errMsg)
      }
      setError(errMsg)
      setLoading(false)
      return { success: false, error: errMsg }
    }
  }, [fetchUserProfile])

  // Logout function
  const logout = useCallback(async () => {
    setError(null)
    if (import.meta.env.DEV) {
      console.log('[Auth] Logging out user...')
    }
    try {
      await supabase.auth.signOut()
      setUser(null)
      setSession(null)
      setProfile(null)
      setRole(null)
      setIsActive(false)
      setPermissions([])
      setLoading(false)
      return true
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Logout failed'
      if (import.meta.env.DEV) {
        console.error('[Auth] Exception during logout:', errMsg)
      }
      setError(errMsg)
      return false
    }
  }, [])

  const isSuperAdmin = role === 'super_admin'
  const isAdmin = role === 'super_admin' || role === 'admin'
  const isStaff = ['super_admin', 'admin', 'editor', 'staff'].includes(role)

  const hasPermission = useCallback(
    (permName) => {
      if (!isActive) return false
      if (role === 'super_admin') return true
      if (permissions.includes(permName)) return true

      // Default fallback permission sets if permissions table is not populated yet
      if (role === 'admin') {
        return permName !== 'roles.manage'
      }
      if (role === 'editor') {
        return [
          'notices.view',
          'notices.create',
          'notices.edit',
          'media.view',
          'media.upload',
          'media.edit',
          'videos.upload',
          'events.manage',
          'reports.view',
        ].includes(permName)
      }
      if (role === 'staff') {
        return ['notices.view', 'notices.create', 'media.view', 'media.upload', 'events.manage'].includes(
          permName
        )
      }
      return ['notices.view', 'media.view'].includes(permName)
    },
    [isActive, role, permissions]
  )

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        error,
        role,
        isActive,
        permissions,
        isSuperAdmin,
        isAdmin,
        isStaff,
        hasPermission,
        login,
        logout,
        fetchUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// Hook to consume the auth context
export const useAuth = () => useContext(AuthContext)
