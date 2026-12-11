export type SocialProvider = 'qq' | 'discord' | 'qq-xinyue'
export type SocialOption = { provider: SocialProvider; label: string; enabled: boolean }
export type SocialBinding = SocialOption & { bound: boolean; displayName: string; boundAt: number | null }

export function useSocialLogin() {
  const auth = useAuth()
  const options = useState<SocialOption[]>('social-login-options', () => [])
  const status = useState<'idle' | 'loading' | 'ready' | 'error'>('social-login-status', () => 'idle')
  async function load() {
    if (status.value === 'loading' || status.value === 'ready') return
    status.value = 'loading'
    try {
      options.value = await $fetch<SocialOption[]>('/api/auth/oauth/providers', { timeout: 2500, retry: 0 })
      status.value = 'ready'
    } catch {
      status.value = 'error'
    }
  }
  async function start(provider: SocialProvider, mode: 'login' | 'bind', returnTo: string) {
    await auth.initialize()
    const result = await auth.request<{ url: string }>(`/auth/oauth/${provider}/start`, { mode, returnTo })
    window.location.assign(result.url)
  }
  return { options, status, load, start }
}
