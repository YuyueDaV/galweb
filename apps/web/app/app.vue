<script setup lang="ts">
import type { RouteLocationNormalized } from 'vue-router'
import { animateMotion } from '~/utils/animate-motion'
import { readSearchQuery, SEARCH_QUERY_LIMIT } from '~/utils/catalog-search'
import { categories } from '~/data/forum'

const forum = useForum()
const site=useSiteSettings(),inbox=useNotifications()
const footerLinks = computed(() =>
  site.settings.value.links.flatMap((link) => {
    try {
      const url = new URL(link.url)
      return url.protocol === 'https:' || url.protocol === 'http:' ? [{ ...link, host: url.host }] : []
    } catch {
      return []
    }
  }),
)
const identity = usePreviewIdentity()
const auth=useAuth()
const socialLogin = useSocialLogin()
if(import.meta.server)useResponseHeader('Cache-Control').value='private, no-store'
await Promise.all([
  useAsyncData('initial-site-settings',()=>site.load()),
  ...(import.meta.server ? [auth.initialize(), socialLogin.load()] : []),
])
const route = useRoute()
const router = useRouter()
const mobileOpen = ref(false)
const mobileToggle = ref<HTMLButtonElement | null>(null)
function closeMobileNav() {
  if (!mobileOpen.value) return
  mobileOpen.value = false
  mobileToggle.value?.focus({ preventScroll: true })
}

let touchPress: { control: HTMLElement; pointerId: number } | null = null
function releaseTouchPress(event?: PointerEvent) {
  if (!touchPress || (event && touchPress.pointerId !== event.pointerId)) return
  delete touchPress.control.dataset.touchPressed
  touchPress = null
}
function startTouchPress(event: PointerEvent) {
  if (event.pointerType === 'mouse' || !event.isPrimary || !(event.target instanceof Element)) return
  const control = event.target.closest<HTMLElement>('button:not(:disabled), a[href]')
  if (!control || control.matches('[aria-disabled="true"]')) return
  releaseTouchPress()
  control.dataset.touchPressed = ''
  touchPress = { control, pointerId: event.pointerId }
}
const themeCookie=useCookie<'light'|'dark'>('czx-theme',{sameSite:'lax',maxAge:31536000})
const dark = ref(themeCookie.value==='dark')
const booting=ref(true)
const loadingIndicator = useLoadingIndicator({ throttle: 0, hideDelay: 0 })
const { pending: pageRequestsPending, overlayVisible } = usePageLoading()
const pageBusy = computed(() => pageRequestsPending.value ||
  (loadingIndicator.isLoading.value && !loadingIndicator.error.value))
const pageLoading = ref(false)
const screenLoading = computed(() => booting.value || pageLoading.value)
const initialLoad = ref(true)
const pageContent = ref<HTMLElement | null>(null)
const pageExitOpacity = 0.8
let pageFade: Animation | undefined
let leavingPage: { destination: RouteLocationNormalized; animation: Animation } | undefined

function cancelPageExit() {
  leavingPage?.animation.cancel()
  leavingPage = undefined
}

if (import.meta.client) {
  const removeResolveGuard = router.beforeResolve((to, from) => {
    if (to.path.replace(/\/$/, '') === from.path.replace(/\/$/, '')) return
    const content = pageContent.value
    const style = content ? getComputedStyle(content) : undefined
    const opacity = Number(style?.opacity ?? '1')
    const translate = style?.translate || 'none'
    cancelPageExit()
    if (overlayVisible.value || screenLoading.value) return

    pageFade?.cancel()
    // Run the exit while Nuxt prepares the destination.
    const animation = animateMotion(content, [
      { opacity, translate },
      { opacity: Math.min(opacity, pageExitOpacity), translate: 'none' },
    ], {
      duration: 140,
      easing: 'ease-out',
      fill: 'forwards',
    })
    if (animation) leavingPage = { destination: to, animation }
  })
  const removeAfterHook = router.afterEach((to, _from, failure) => {
    if (failure && leavingPage?.destination === to) cancelPageExit()
  })
  const removeErrorHook = router.onError((_error, to) => {
    if (leavingPage?.destination === to) cancelPageExit()
  })
  onBeforeUnmount(() => {
    removeResolveGuard()
    removeAfterHook()
    removeErrorHook()
    cancelPageExit()
  })

  watch(pageBusy, (busy, _, onCleanup) => {
    if (!busy || booting.value) {
      pageLoading.value = busy
      return
    }
    const timer = window.setTimeout(() => { pageLoading.value = true }, 220)
    onCleanup(() => window.clearTimeout(timer))
  }, { immediate: true })
  watch(screenLoading, (loading) => {
    if (loading) overlayVisible.value = true
    else initialLoad.value = false
  })

  let pageChanged = false
  let showedLoader = false
  watch([() => route.path, pageBusy, pageRequestsPending, overlayVisible], ([path, busy, pending, covered], [previousPath]) => {
    if (path !== previousPath) pageChanged = !booting.value
    if (covered) {
      showedLoader = true
      cancelPageExit()
      pageFade?.cancel()
      return
    }

    if (pageChanged && !pending && (!leavingPage || leavingPage.destination.path === path)) {
      cancelPageExit()
      pageFade?.cancel()
      if (!showedLoader) {
        pageFade = animateMotion(pageContent.value, [
          { opacity: 0.45, translate: '0 var(--page-enter-offset)' },
          { opacity: 1, translate: 'none' },
        ], {
          duration: 550,
          easing: 'ease',
        })
      }
      pageChanged = false
    }
    if (!busy) showedLoader = false
  }, { flush: 'post' })
}
const headerScrolled = ref(false)
const searchInput = ref<HTMLInputElement | null>(null)
const searchExpanded = ref(false)
const { username, query, category, composerOpen, loginOpen, bookmarks, toast } = forum
const activeSection = computed(() => {
  const section = route.path.split('/')[1]
  if (!section || section === 'post') return 'home'
  if (section === 'awards') return 'ranking'
  return section
})
const activeCategory = computed(() => route.path === '/' && !route.query.saved ? category.value : '全部')
const savedSelected = computed(() => route.path === '/' && !!route.query.saved)
const plazaSelected = computed(() => activeSection.value === 'home' && !savedSelected.value && activeCategory.value === '全部')
if(import.meta.server)useHead({htmlAttrs:{'data-theme':dark.value?'dark':'light'}})

function updateHeaderScroll() { headerScrolled.value = window.scrollY > 16 }
onMounted(() => {
  updateHeaderScroll()
  window.addEventListener('scroll', updateHeaderScroll, { passive: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', updateHeaderScroll)
  pageFade?.cancel()
})

onMounted(async () => {
  dark.value=document.documentElement.dataset.theme==='dark'
  themeCookie.value=dark.value?'dark':'light'
  if (!auth.user.value) void socialLogin.load()
  try {await auth.initialize()}catch(e){forum.notify((e as Error).message)}finally{booting.value=false}
})
watch(()=>auth.user.value?.id,()=>{
  if(import.meta.client)void Promise.all([forum.syncMine(),inbox.load()]).catch(e=>forum.notify((e as Error).message))
},{immediate:true})
watch(() => route.fullPath, () => {
  mobileOpen.value = false
  releaseTouchPress()
})
let notificationTimer:ReturnType<typeof setInterval>|undefined
onMounted(()=>{notificationTimer=setInterval(()=>{if(document.visibilityState==='visible')void inbox.load(1,true).catch(()=>{})},60000)})
onBeforeUnmount(()=>clearInterval(notificationTimer))
function toggleTheme() {
  dark.value = !dark.value
  document.documentElement.dataset.theme=dark.value?'dark':'light'
  themeCookie.value=dark.value?'dark':'light'
  try { localStorage.setItem('chengzhixiang-theme', dark.value ? 'dark' : 'light') } catch {}
}
async function search() {
  const term = readSearchQuery(query.value)
  query.value = term
  category.value = '全部'
  searchExpanded.value = false
  await navigateTo({ path: '/', query: term ? { q: term } : {}, hash: '#discussions' })
  nextTick(() => document.getElementById('discussions')?.scrollIntoView({ block: 'start' }))
}
function openSearch() {
  searchExpanded.value = true
  nextTick(() => searchInput.value?.focus({ preventScroll: true }))
}
function resetFeed() { query.value = ''; category.value = '全部' }
</script>

<template>
  <div
    class="site-wrap"
    @pointerdown.passive="startTouchPress"
    @pointerup.passive="releaseTouchPress"
    @pointercancel.passive="releaseTouchPress"
    @lostpointercapture.passive="releaseTouchPress"
  >
    <Transition name="app-loading" @after-leave="overlayVisible = screenLoading">
      <AppLoading v-if="screenLoading" :initial="initialLoad" />
    </Transition>
    <SiteBackground />
    <a class="skip-link" href="#main-content">跳转到正文</a>
    <LiquidGlass as="header" class="site-header" :class="{ 'is-scrolled': headerScrolled }" :radius="30" :scale="24" :bevel-depth="12" :aberration="1.2" :tint="0.64" :frost="0.6">
      <div class="header-inner">
        <button ref="mobileToggle" class="icon-button mobile-toggle" :aria-expanded="mobileOpen" aria-controls="community-nav" aria-label="展开社区导航" @click="mobileOpen = !mobileOpen" @keydown.esc="closeMobileNav"><AppIcon :name="mobileOpen ? 'close' : 'menu'" /></button>
        <NuxtLink to="/" class="brand" aria-label="澄之响首页" @click="resetFeed"><ClubMark /><span class="brand-name">澄之响<span class="brand-english">CHENG ZHI XIANG</span></span><span class="brand-divider"></span><span class="brand-school">南京工程学院<br>视觉小说同好会</span></NuxtLink>
        <nav class="top-nav" aria-label="主导航">
          <NuxtLink to="/" :class="{ active: activeSection === 'home' }" @click="resetFeed">社区首页</NuxtLink>
          <NuxtLink to="/works" :class="{ active: activeSection === 'works' || activeSection === 'tiers' }">作品书架</NuxtLink>
          <NuxtLink to="/awards" :class="{ active: activeSection === 'ranking' }">十二橙器 <span class="tiny-orange"><DecorativeSpark /></span></NuxtLink>
        </nav>
        <div class="header-actions">
          <form class="header-search" :class="{ 'search-open': searchExpanded }" role="search" @submit.prevent="search"><button type="button" class="search-trigger" aria-label="打开搜索" @click="openSearch"><AppIcon name="search" :size="16" /></button><input ref="searchInput" v-model="query" aria-label="搜索帖子和作品" placeholder="搜索帖子、书库作品" :maxlength="SEARCH_QUERY_LIMIT" @keydown.esc="searchExpanded = false" /><kbd>↵</kbd><button v-if="searchExpanded" type="button" class="search-close" aria-label="关闭搜索" @click="searchExpanded = false"><AppIcon name="close" :size="14" /></button></form>
          <NuxtLink v-if="auth.user.value" to="/notifications" class="notification-link" :aria-label="`消息通知，${inbox.unread.value} 条未读`"><AppIcon name="bell" :size="19" /><span v-if="inbox.unread.value" class="notification-badge">{{ inbox.unread.value>99?'99+':inbox.unread.value }}</span></NuxtLink><button class="icon-button theme-toggle" :aria-label="dark ? '切换浅色模式' : '切换深色模式'" @click="toggleTheme"><AppIcon :name="dark ? 'sun' : 'moon'" :size="19" /></button>
          <NuxtLink v-if="auth.user.value" to="/account" class="login-button" aria-label="进入用户中心"><UserAvatar class="mini-user" :src="auth.user.value.avatarUrl" :name="username" /><span>{{ username }}</span></NuxtLink><template v-else-if="!auth.ready.value"><button v-if="auth.restoreError.value" class="login-button" @click="auth.refresh()">重试登录状态</button><span v-else class="login-button auth-pending" role="status" aria-label="正在确认登录状态"><AppIcon name="users" :size="16" /><span>正在确认…</span></span></template><button v-else class="login-button" aria-label="登录 / 加入" @click="loginOpen = true"><AppIcon name="login" :size="16" /><span>登录 / 加入</span></button>
        </div>
      </div>
    </LiquidGlass>
    <div v-if="!booting&&auth.ready.value&&forum.feedLoaded.value&&!forum.online.value" class="service-notice" role="status">社区服务暂时不可用，部分内容可能尚未更新。<button @click="forum.loadFeed()">重试连接</button></div>

    <div class="layout shell">
      <aside id="community-nav" class="left-sidebar" :class="{ 'mobile-open': mobileOpen }" aria-label="社区导航" @keydown.esc="closeMobileNav">
        <div class="sidebar-section">
          <p class="sidebar-caption">一起，把故事继续。</p>
          <NuxtLink to="/" class="sidebar-link" :class="{ selected: plazaSelected }" :aria-current="plazaSelected ? 'page' : undefined" @click="resetFeed"><AppIcon name="home" /><span>社区广场</span><span class="nav-dot"></span></NuxtLink>
          <NuxtLink to="/works" class="sidebar-link" :class="{ selected: activeSection === 'works' }"><AppIcon name="library" /><span>作品书架</span></NuxtLink>
          <NuxtLink to="/tiers" class="sidebar-link" :class="{ selected: route.path.startsWith('/tiers') && route.path !== '/tiers/mine' }"><AppIcon name="star" /><span>Tier 榜单</span></NuxtLink><NuxtLink to="/awards" class="sidebar-link" :class="{ selected: activeSection === 'ranking' }"><AppIcon name="trophy" /><span>十二橙器</span><span class="sidebar-new">活动</span></NuxtLink>
          <NuxtLink to="/community" class="sidebar-link" :class="{ selected: activeSection === 'community' }"><AppIcon name="calendar" /><span>社团动态与相册</span></NuxtLink>
        </div>
        <div class="sidebar-section">
          <p class="sidebar-label">讨论分区 <span>04</span></p>
          <NuxtLink
            v-for="item in categories"
            :key="item.name"
            :to="{ path: '/', query: { category: item.name }, hash: '#discussions' }"
            class="sidebar-link category-link"
            :class="{ selected: activeCategory === item.name }"
            :aria-current="activeCategory === item.name ? 'page' : undefined"
            @click="query = ''"
          >
            <span :class="['category-dot', item.color]"></span><span>{{ item.name }}</span><span class="link-end">↗</span>
          </NuxtLink>
        </div>
        <div class="sidebar-section personal-section">
          <p class="sidebar-label">我的小角落</p>
          <NuxtLink v-if="auth.user.value" :to="'/user/'+auth.user.value.id" class="sidebar-link" :class="{ selected: route.path === '/user/'+auth.user.value.id }"><AppIcon name="home" /><span>我的个人空间</span></NuxtLink>
          <NuxtLink to="/tiers/mine" class="sidebar-link" :class="{ selected: route.path === '/tiers/mine' }"><AppIcon name="star" /><span>我的个人 Tier 榜</span></NuxtLink><NuxtLink to="/library" class="sidebar-link" :class="{ selected: activeSection === 'library' }"><AppIcon name="book" /><span>我的书单</span></NuxtLink><NuxtLink to="/account" class="sidebar-link" :class="{ selected: activeSection === 'account' }"><AppIcon name="users" /><span>用户中心</span></NuxtLink>
          <NuxtLink to="/?saved=1#discussions" class="sidebar-link" :class="{ selected: savedSelected }" :aria-current="savedSelected ? 'page' : undefined" @click="resetFeed"><AppIcon name="bookmark" /><span>我的收藏</span><span v-if="bookmarks.length" class="bookmark-count">{{ bookmarks.length }}</span></NuxtLink>
          <button class="sidebar-link" @click="composerOpen = true"><AppIcon name="pen" /><span>写点什么</span></button>
        </div>
        <div v-if="identity.can('campaign.manage')" class="sidebar-section staff-nav">
          <p class="sidebar-label">{{ identity.roleNames[identity.role.value] }}</p><NuxtLink to="/admin" class="sidebar-link"><AppIcon name="filter" /><span>社区内容管理</span></NuxtLink>
          <NuxtLink to="/admin/awards" class="sidebar-link" :class="{ selected: route.path === '/admin/awards' }"><AppIcon name="filter" /><span>活动管理</span></NuxtLink>
          <NuxtLink to="/admin/notifications" class="sidebar-link" :class="{ selected: route.path === '/admin/notifications' }"><AppIcon name="bell" /><span>站点通知</span></NuxtLink>
          <NuxtLink to="/admin/works" class="sidebar-link" :class="{ selected: route.path === '/admin/works' }"><AppIcon name="library" /><span>书库管理</span></NuxtLink><NuxtLink to="/admin/tiers" class="sidebar-link" :class="{ selected: route.path === '/admin/tiers' }"><AppIcon name="star" /><span>共同 Tier 榜设置</span></NuxtLink><NuxtLink v-if="identity.can('account.view')" to="/admin/accounts" class="sidebar-link" :class="{ selected: route.path === '/admin/accounts' }"><AppIcon name="users" /><span>账号权限</span></NuxtLink>
        </div>
        <div class="sidebar-bottom">
          <div class="sidebar-flower" aria-hidden="true"><DecorativeSpark /></div>
          <p>因为喜欢，<br>所以在这里相遇。</p>
          <NuxtLink to="/about">关于澄之响 <AppIcon name="arrowUpRight" :size="14" /></NuxtLink>
          <span class="preview-label">澄之响 · 同好社区</span>
        </div>
      </aside>

      <main
        id="main-content"
        ref="pageContent"
        class="page-content"
        :aria-busy="booting || pageBusy"
      >
        <NuxtPage />
      </main>
    </div>

    <footer class="site-footer shell">
      <nav v-if="footerLinks.length" class="footer-friends" aria-labelledby="footer-friends-title">
        <h2 id="footer-friends-title">友情链接</h2>
        <ul>
          <li v-for="(link, index) in footerLinks" :key="`${link.url}:${index}`">
            <a :href="link.url" target="_blank" rel="noopener noreferrer">
              <span>{{ link.name }}</span>
              <span class="footer-friend-host">{{ link.host }}</span>
              <AppIcon name="arrowUpRight" :size="14" />
            </a>
          </li>
        </ul>
      </nav>
      <span><span class="footer-mark"><DecorativeSpark /></span> 澄之响 <span class="footer-separator">/</span> 南京工程学院视觉小说同好会</span>
      <span><NuxtLink to="/about#join-club" class="footer-club-link">加入 QQ 群<AppIcon name="arrowUpRight" :size="12" /></NuxtLink><NuxtLink to="/changelog" class="footer-changelog-link">更新日志</NuxtLink>故事有终章，热爱有回响。<span class="footer-year">© {{ new Date().getFullYear() }}</span></span>
    </footer>
    <ForumDialogs />
    <OAuthResultNotice />
    <Transition name="toast"><div v-if="toast" role="status" class="toast-message"><AppIcon name="check" :size="18" />{{ toast }}</div></Transition>
  </div>
</template>
<style scoped>.service-notice{padding:.6rem 1rem;font-size:.65rem;text-align:center;background:var(--hero);color:var(--subtle)}.service-notice button{color:var(--orange);margin-left:.8rem}</style>

<style scoped>
.page-content {
  --page-enter-offset: 14px;
}
@media (max-width: 54.6875rem) {
  .page-content {
    --page-enter-offset: 8px;
  }
}
.footer-club-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--orange);
}
.footer-changelog-link {
  color: var(--subtle);
  white-space: nowrap;
}
.footer-changelog-link:hover,
.footer-changelog-link:focus-visible {
  color: var(--orange-hover);
}
.site-footer:has(.footer-friends) {
  flex-wrap: wrap;
}
.footer-friends {
  flex: 0 0 100%;
  min-width: 0;
}
.footer-friends h2 {
  margin: 0 0 0.25rem;
  color: var(--subtle);
  font-size: 0.75rem;
  font-weight: 600;
}
.footer-friends ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0 1.2rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.footer-friends li {
  max-width: 100%;
}
.footer-friends a {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.125rem 0.35rem;
  min-height: 36px;
  padding-block: 0.2rem;
  color: var(--ink);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.footer-friends a:hover {
  color: var(--orange);
}
.footer-friend-host {
  color: var(--subtle);
  font-size: 0.6875rem;
  font-weight: 400;
}
.footer-friends .app-icon {
  flex: none;
  color: var(--orange);
}
</style>
