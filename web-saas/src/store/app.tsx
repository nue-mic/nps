import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { fetchDiscovery } from '@/services/auth'
import type { Discovery } from '@/services/types'
import { getToken } from '@/services/api'

interface AppState {
  discovery?: Discovery
  loading: boolean
  refresh: () => Promise<void>
  authenticated: boolean
}

const AppContext = createContext<AppState>({
  loading: true,
  refresh: async () => {},
  authenticated: false,
})

export function AppProvider({ children }: { children: ReactNode }) {
  const [discovery, setDiscovery] = useState<Discovery>()
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    setLoading(true)
    try {
      const d = await fetchDiscovery()
      setDiscovery(d)
    } catch {
      setDiscovery(undefined)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  const authenticated = !!getToken() && !!discovery?.session?.authenticated

  return (
    <AppContext.Provider value={{ discovery, loading, refresh, authenticated }}>
      {children}
    </AppContext.Provider>
  )
}

export function useApp() {
  return useContext(AppContext)
}
