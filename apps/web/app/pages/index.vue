<script setup lang="ts">
import { categories } from '~/data/forum'
import type { Category } from '~/types/forum'
import { animateMotion } from '~/utils/animate-motion'
import { readSearchQuery } from '~/utils/catalog-search'
const route = useRoute()
const auth = useAuth()
const {settings}=useSiteSettings()
const { category, query, composerOpen,loadFeed,hasMore,feedPosts,feedTotal,loadingFeed,feedLoaded,feedError } = useForum()
const { overlayVisible } = usePageLoading()
const heroPolaroid = ref<HTMLElement | null>(null)
const heroIntroPlayed = useState('home-hero-intro-played', () => false)
let heroIntro: Animation | undefined
let heroDecode: { image: HTMLImageElement; source: string } | undefined

async function revealHero() {
  const photo = heroPolaroid.value
  if (!photo || overlayVisible.value || heroIntroPlayed.value) return

  const image = photo.querySelector('img')
  if (!image?.complete || !image.naturalWidth) return

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    heroIntroPlayed.value = true
    return
  }

  const source = image.currentSrc
  if (heroDecode?.image === image && heroDecode.source === source) return

  const request = { image, source }
  heroDecode = request
  const decoded = await image.decode().then(() => true, () => false)
  if (heroDecode !== request) return
  heroDecode = undefined
  if (overlayVisible.value || !photo.contains(image) || image.currentSrc !== source ||
    !image.complete || !image.naturalWidth) return

  if (decoded) {
    const start = getComputedStyle(photo)
    heroIntro = animateMotion(photo, [
      { opacity: start.opacity, translate: start.translate, scale: start.scale, rotate: start.rotate },
      { opacity: 1, translate: 'none', scale: 'none', rotate: 'none' },
    ], {
      duration: window.matchMedia('(max-width: 54.6875rem)').matches ? 320 : 480,
      easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)',
    })
  }
  heroIntroPlayed.value = true
}

watch([heroPolaroid, overlayVisible], revealHero, { flush: 'post' })

const tabs = ['最新回响', '精选好文', '等你回复']
const tab = ref('最新回响')
const tabRail = ref<HTMLDivElement | null>(null)
const tabHighlight = ref<HTMLSpanElement | null>(null)
const feedResults = ref<HTMLDivElement | null>(null)
useTabHighlight(tabRail, tabHighlight, tab)
const sort = ref('latest')
const pending=ref(true)
const keepList = ref(false)
const selectedTopic=computed(()=>typeof route.query.tag==='string'?route.query.tag:'')
const allowedCategories = categories.map(item => item.name)
watch([() => route.query.category, () => route.query.q, () => route.query.saved, () => route.query.tag], ([section, term, saved, tag]) => {
  category.value = typeof section === 'string' && allowedCategories.includes(section as Category) ? section as Category : '全部'
  query.value = saved || tag ? '' : readSearchQuery(term)
  tab.value = '最新回响'
}, { immediate: true })
const visiblePosts=feedPosts
const searchTerm = computed(() => readSearchQuery(query.value))
const filters = computed(() => ({
  ...(searchTerm.value ? { q: searchTerm.value } : {}),
  ...(category.value !== '全部' ? { category: category.value } : {}),
  ...(selectedTopic.value ? { tag: selectedTopic.value } : {}),
  ...(route.query.saved ? { saved: 'true' } : {}),
  sort: sort.value,
}))
const options = computed(() => ({
  ...filters.value,
  tab: tab.value === '精选好文' ? 'featured' : tab.value === '等你回复' ? 'unanswered' : 'latest',
}))
function chooseCategory(value: Category | '全部') { category.value = value }
let feedTimer:ReturnType<typeof setTimeout>|undefined
let requestVersion=0
let listFade: Animation | undefined
watch([filters, tab, () => auth.user.value?.id], ([nextFilters, nextTab, userId], [previousFilters, previousTab, previousUserId]) => {
  clearTimeout(feedTimer)
  listFade?.cancel()
  const version = ++requestVersion
  const selected = options.value
  const switchedTab = nextFilters === previousFilters && nextTab !== previousTab && userId === previousUserId
  const switchedCategory = !!previousFilters && nextFilters.category !== previousFilters.category && userId === previousUserId
  keepList.value = switchedTab && feedLoaded.value && !feedError.value && (!pending.value || keepList.value)
  pending.value = true
  if (!import.meta.client) return

  const run = async () => {
    await auth.initialize()
    if (version !== requestVersion) return
    await loadFeed(selected)
    if (version !== requestVersion) return
    pending.value = false
    keepList.value = false

    if ((!switchedTab && !switchedCategory) || feedError.value) return
    await nextTick()
    if (version !== requestVersion) return
    listFade = animateMotion(feedResults.value, [{ opacity: 0.25 }, { opacity: 1 }], {
      duration: 160,
      easing: 'ease-out',
    })
  }
  // Only typing needs a debounce; first visits, filters and account changes load immediately.
  if (previousFilters && nextFilters.q !== previousFilters.q) feedTimer = setTimeout(() => void run(), 200)
  else void run()
}, { immediate: true })
onBeforeUnmount(() => {
  clearTimeout(feedTimer)
  heroDecode = undefined
  heroIntro?.cancel()
  listFade?.cancel()
  requestVersion++
})
async function more(){if(!pending.value)await loadFeed(options.value,true)}
async function retry(){clearTimeout(feedTimer);const version=++requestVersion;pending.value=true;await loadFeed(options.value);if(version===requestVersion)pending.value=false}
useSeoMeta({ title:()=>settings.value.title+' · 澄之响',description:()=>settings.value.description })
</script>

<template>
  <div>
    <section class="home-hero" aria-labelledby="hero-title">
      <div class="hero-grid" aria-hidden="true"></div><div class="hero-copy"><p class="hero-kicker"><span class="small-spark"><DecorativeSpark /></span> NJIT · VISUAL NOVEL CLUB</p><h1 id="hero-title">故事之外，<br>总有新的<span class="hero-echo">回响<span class="title-spark" aria-hidden="true"><DecorativeSpark /></span></span>。</h1><p class="hero-description">{{ settings.title }}<br>{{ settings.description }}</p><div class="hero-links"><a href="#discussions" class="button hero-button">去听听大家的故事<AppIcon name="arrowUpRight" :size="17" /></a><NuxtLink to="/about" class="hero-about">认识澄之响<AppIcon name="arrowRight" :size="15" /></NuxtLink><NuxtLink to="/about#join-club" class="hero-about">加入 QQ 群<AppIcon name="users" :size="15" /></NuxtLink></div><div class="hero-caption"><span class="tiny-line"></span> FOR EVERY STORY, AND EVERY ONE OF YOU.</div></div>
      <div class="hero-art" aria-hidden="true">
        <div class="hero-orbit orbit-one"></div><div class="hero-orbit orbit-two"></div><div class="hero-sun"></div><div class="art-word">RESONATE</div>
        <figure
          ref="heroPolaroid"
          class="hero-polaroid"
          :class="{ 'awaiting-intro': !heroIntroPlayed }"
          @load.capture="revealHero"
        >
          <div class="polaroid-top"><span>THE STORIES WE SHARE</span><span>NO. 001</span></div>
          <WorkCover :rank="9" variant="hero" alt="" loading="eager" fetchpriority="high" />
          <figcaption><span>喜欢的故事，想和你一起聊。</span><span class="handwriting">with you.</span></figcaption>
        </figure>
        <div class="art-sticker sticker-top"><span><DecorativeSpark /></span> 欢迎来到我们的故事</div><div class="art-sticker sticker-bottom"><span class="status-dot"></span>下一段故事，等你加入。</div><div class="art-cross"><DecorativeSpark /></div><span class="art-label">CHENG ZHI XIANG<br>EST. IN OUR STORIES</span>
      </div>
    </section>

    <div v-if="settings.announcement" class="site-announcement" role="status"><AppIcon name="bell" :size="16" />{{ settings.announcement }}</div><div class="home-intro-line"><span><span class="status-dot"></span>一个属于视觉小说爱好者的温柔角落</span><span>HELLO, FELLOW READER <AppIcon name="leaf" :size="14" /></span></div>

    <div class="community-grid">
      <div class="feed-column">
        <section class="category-grid" aria-label="选择讨论分区"><button v-for="item in categories" :key="item.name" :class="['category-card', item.color, { active: category === item.name }]" :aria-pressed="category === item.name" @click="chooseCategory(category === item.name ? '全部' : item.name)"><span class="category-icon"><AppIcon :name="item.icon" :size="19" /></span><span><strong>{{ item.name }}</strong><small>{{ item.description }}</small></span><AppIcon name="arrowUpRight" :size="14" class="category-arrow" /></button></section>
        <section id="discussions" class="feed-section" aria-labelledby="feed-title">
          <div class="section-heading"><div><p class="eyebrow" v-if="!searchTerm">OUR COMMUNITY</p><h2 id="feed-title">{{ route.query.saved ? '我的收藏' : searchTerm ? '搜索结果' : '广场里的新鲜事' }}<span class="heading-dot">。</span></h2></div><button class="write-link" @click="composerOpen = true"><AppIcon name="pen" :size="15" />发起讨论</button></div>
          <LazyCatalogSearchResults v-if="searchTerm && !route.query.saved" :query="searchTerm" />
          <h3 v-if="searchTerm" class="search-post-heading">帖子</h3>
          <div class="feed-toolbar">
            <div ref="tabRail" class="feed-tabs" role="group" aria-label="帖子类型">
              <button v-for="item in tabs" :key="item" :class="{ active: tab === item }" :aria-pressed="tab === item" @click="tab = item">
                <AppIcon v-if="item === '最新回响'" name="clock" :size="15" />{{ item }}
              </button>
              <span ref="tabHighlight" class="feed-tab-highlight" aria-hidden="true" />
            </div>
            <label class="feed-sort"><AppIcon name="filter" :size="14" /><span class="sr-only">帖子排序</span><select v-model="sort"><option value="latest">最新发布</option><option value="hot">最多回复</option></select></label>
          </div>
          <div v-if="query || selectedTopic || category !== '全部' || route.query.saved || tab !== '最新回响'" class="active-filters"><span v-if="query">搜索：{{ query }}</span><span v-if="selectedTopic">话题：#{{ selectedTopic }}</span><span v-if="category !== '全部'">{{ category }}</span><span v-if="tab !== '最新回响'">{{ tab }}</span><span>{{ pending||!feedLoaded?'正在查找…':`共 ${feedTotal} 篇帖子` }}</span><button @click="query = ''; category = '全部'; tab = '最新回响'; navigateTo('/#discussions')">清除筛选<AppIcon name="close" :size="13" /></button></div>
          <div v-if="(pending && !keepList) || !feedLoaded" class="feed-skeleton" role="status">
            <span class="sr-only">正在寻找新的回响…</span>
            <div v-for="row in 3" :key="row" class="feed-skeleton-row" aria-hidden="true">
              <span class="feed-skeleton-avatar"></span>
              <div class="feed-skeleton-body">
                <span class="feed-skeleton-meta"></span>
                <span class="feed-skeleton-title"></span>
                <span class="feed-skeleton-excerpt"></span>
                <span class="feed-skeleton-tags"></span>
              </div>
            </div>
          </div>
          <div v-else-if="feedError&&!visiblePosts.length" class="empty-state" role="alert"><p>{{ feedError }}</p><button class="button secondary" @click="retry">重试加载</button></div>
          <div v-else ref="feedResults" class="post-list" :aria-busy="pending">
            <PostCard v-for="post in visiblePosts" :key="post.id" :post="post" />
            <div v-if="!visiblePosts.length" class="empty-state">
              <AppIcon :name="route.query.saved ? 'bookmark' : 'comment'" :size="32" />
              <h3>{{ searchTerm ? '没有找到相关帖子' : route.query.saved ? '把喜欢的故事收进来' : '这里还在等第一声回响' }}</h3>
              <p>{{ route.query.saved ? '点击帖子旁的收藏图标，就能在这里找到它。' : '换个关键词，或者由你来开启这场讨论。' }}</p>
              <button class="button secondary" @click="composerOpen = true">写一篇帖子<AppIcon name="plus" :size="15" /></button>
            </div>
          </div>
          <p v-if="feedError&&visiblePosts.length" class="form-error" role="alert">{{ feedError }}</p><button v-if="hasMore&&!pending" class="load-more" :disabled="loadingFeed" @click="more">{{ loadingFeed?'正在加载…':'再听听更多故事' }}<AppIcon name="chevronDown" :size="16" /></button><p v-else-if="visiblePosts.length&&!pending&&!loadingFeed" class="feed-end"><span></span>故事还在继续，等你写下下一页。<span></span></p>
        </section>
        <NuxtLink to="/awards" class="awards-banner"><div><span class="small-kicker">THE TWELVE ORANGES / VOL. 02</span><h2>新一届十二橙器，等你的喜欢。</h2><p>参与作品提名与投票，也可以重温第一届书单</p></div><span class="awards-banner-mark">12<span><DecorativeSpark /></span></span><span class="round-arrow"><AppIcon name="arrowUpRight" :size="22" /></span></NuxtLink>
      </div>
      <CommunityRail />
    </div>
  </div>
</template>

<style scoped>
.active-filters {
  padding: 4px 12px;
  margin-block: 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: rgb(var(--liquid-rgb) / 92%);
  overflow-wrap: anywhere;
}
.active-filters, .active-filters > button {
  font-size: 14px;
  color: var(--subtle);
}
.active-filters > button {
  min-height: 40px;
}
.search-post-heading {
  margin-bottom: 10px;
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
}
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .hero-polaroid.awaiting-intro:has(> img) {
    opacity: 0;
    translate: 0 12px;
    scale: 0.96;
    rotate: 1deg;
  }
}
@media (max-width: 54.6875rem) and (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .hero-polaroid.awaiting-intro:has(> img) {
    translate: 0 5px;
    scale: none;
    rotate: none;
  }
}
.hero-links {
  flex-wrap: wrap;
}
.feed-skeleton-row {
  --skeleton-fill: color-mix(in srgb, var(--muted) 20%, transparent);
  display: flex;
  gap: 0.75rem;
  padding: 1.35rem 0;
  border-bottom: 1px solid var(--line);
}
.feed-skeleton-avatar {
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: var(--skeleton-fill);
  flex: none;
}
.feed-skeleton-body {
  flex: 1;
  display: grid;
  gap: 0.5rem;
  min-width: 0;
}
.feed-skeleton-body > span {
  height: 0.5rem;
  border-radius: 0.25rem;
  background: var(--skeleton-fill);
}
.feed-skeleton-body .feed-skeleton-meta {
  width: min(38%, 7rem);
}
.feed-skeleton-body .feed-skeleton-title {
  width: 68%;
  height: 0.75rem;
}
.feed-skeleton-body .feed-skeleton-excerpt {
  width: 88%;
}
.feed-skeleton-body .feed-skeleton-tags {
  width: min(28%, 5rem);
}
.feed-skeleton-row:nth-child(2) .feed-skeleton-title {
  width: 54%;
}
.feed-skeleton-row:nth-child(3) .feed-skeleton-excerpt {
  width: 72%;
}

@media (max-width: 600px) {
  .home-hero {
    min-height: 0;
  }
  .hero-copy {
    padding: 1.375rem clamp(1rem, 5vw, 1.5rem);
  }
  .hero-copy h1 {
    margin-block: 0.75rem;
    font-size: clamp(1.875rem, 8.25vw, 2.25rem);
    line-height: 1.3;
    white-space: normal;
  }
  .hero-kicker {
    font-size: 0.625rem;
    line-height: 1.5;
  }
  .hero-description {
    max-width: 24em;
    font-size: 0.875rem;
    line-height: 1.65;
    overflow-wrap: anywhere;
  }
  .hero-art::after {
    background: linear-gradient(
      90deg,
      var(--hero) 35%,
      color-mix(in srgb, var(--hero) 70%, transparent) 75%,
      transparent
    );
  }
  .hero-links {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, max-content));
    gap: 0.375rem 1rem;
    margin-top: 1rem;
  }
  .hero-links .hero-button {
    justify-self: start;
    grid-column: 1 / -1;
  }
  .hero-about {
    min-height: 2.75rem;
  }
  .hero-caption {
    margin-top: 0.75rem;
    color: var(--subtle);
    text-wrap: balance;
  }
  .home-intro-line {
    color: var(--subtle);
  }
  .feed-section .section-heading {
    gap: 0.5rem;
  }
  .feed-section .section-heading h2 {
    font-size: clamp(1.375rem, 6vw, 1.625rem);
    line-height: 1.4;
  }
  .feed-section .section-heading .eyebrow {
    font-size: 0.625rem;
  }
  .feed-section .write-link {
    padding-inline: 0.55rem;
  }
  .feed-tabs button:not(.active),
  .feed-end {
    color: var(--subtle);
  }
  .active-filters,
  .active-filters > button,
  .feed-end {
    font-size: 0.8125rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .feed-section :is(.load-more, .empty-state p, .empty-state .button),
  .awards-banner p {
    font-size: 0.875rem;
    line-height: 1.6;
  }
  .awards-banner h2 {
    font-size: 1.25rem;
    line-height: 1.45;
  }
  .awards-banner .small-kicker {
    font-size: 0.625rem;
  }
}
</style>
