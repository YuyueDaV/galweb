<script setup lang="ts">
import type {ForumPost,Work} from '~/types/forum'
const route = useRoute()
const auth=useAuth()
function coverUpdated(value:Work){work.value=value}
const { composerOpen,composerWorkId } = useForum()
const api=useRequestFetch()
const {data:work,error:workError}=await useAsyncData(()=>`catalog-work:${route.params.id}`,()=>api<Work>(`/api/works/${encodeURIComponent(String(route.params.id))}`))
if(workError.value)throw createError({statusCode:workError.value.statusCode||503,statusMessage:workError.value.statusCode===404?'作品不存在':'作品资料暂时不可用'})
const synopsisExpanded = ref(false)
const synopsisSection = ref<HTMLElement | null>(null)
async function toggleSynopsis() {
  synopsisExpanded.value = !synopsisExpanded.value
  if (synopsisExpanded.value) return
  await nextTick()
  synopsisSection.value?.scrollIntoView({ block: 'nearest' })
}
const synopsisPreviewLength = 240
const synopsis = computed(() => work.value?.description?.trim() || '')
const synopsisCharacters = computed(() => Array.from(synopsis.value))
const hasLongSynopsis = computed(() => synopsisCharacters.value.length > synopsisPreviewLength)
const shownSynopsis = computed(() => hasLongSynopsis.value && !synopsisExpanded.value
  ? synopsisCharacters.value.slice(0, synopsisPreviewLength).join('').trimEnd() + '…'
  : synopsis.value,
)
const normalizeSynopsis = (value: string) => value.replace(/\s+/g, ' ').trim()
const bangumiSummary = computed(() => {
  const summary = work.value?.bangumi?.summary?.trim() || ''
  return normalizeSynopsis(summary) === normalizeSynopsis(synopsis.value) ? '' : summary
})
watch(() => work.value?.rank, () => { synopsisExpanded.value = false })
const relatedPage=ref(1)
const {data:relatedData}=await useAsyncData(()=>`work-posts:${route.params.id}:${relatedPage.value}`,()=>api<{items:ForumPost[],total:number}>(`/api/posts?workId=${encodeURIComponent(String(route.params.id))}&page=${relatedPage.value}&limit=12`))
const related=computed(()=>relatedData.value?.items||[])
function compose(){composerWorkId.value=work.value?.rank||null;composerOpen.value=true}
useSeoMeta({ title: () => `${work.value?.title || '未找到作品'} · 澄之响作品书架` })
</script>

<template>
  <div v-if="work" class="work-detail-page">
    <NuxtLink to="/works" class="back-link"><AppIcon name="arrowLeft" :size="16" />回到作品书架</NuxtLink>
    <section class="work-detail-hero">
      <WorkAwardBadge :work="work" expanded class="work-detail-honors" />
      <div class="work-detail-cover">
        <WorkCover :rank="work.rank" :src="work.coverUrl || (work.rank>12 ? work.bangumi?.coverUrl || '/images/work-placeholder.svg' : undefined)" variant="cover" :alt="`${work.title}封面`" loading="eager" />
      </div>
      <div class="work-detail-intro">
        <p class="eyebrow">{{ work.subtitle }}</p>
        <h1>{{ work.title }}</h1>
        <p class="work-studio">{{ work.studio }}</p>
        <div class="work-detail-actions">
          <button class="button primary" @click="compose">聊聊这部作品<AppIcon name="comment" :size="17" /></button>
          <div v-if="work.addedBy || work.nominator" class="work-credit">
            <UserAvatar :name="work.addedBy?.name" size="2rem" />
            <div>
              <p class="work-credit-label">{{ work.addedBy ? '收录人' : '推荐来源' }}</p>
              <NuxtLink v-if="work.addedBy?.id" :to="`/user/${work.addedBy.id}`" class="work-credit-link">
                {{ work.addedBy.name }}<AppIcon name="arrowUpRight" :size="14" />
              </NuxtLink>
              <span v-else class="work-credit-name">{{ work.addedBy?.name || work.nominator }}</span>
            </div>
          </div>
        </div>
      </div>
      <section v-if="synopsis" ref="synopsisSection" class="work-detail-synopsis" aria-labelledby="work-synopsis-title">
        <h2 id="work-synopsis-title">作品简介</h2>
        <p id="work-synopsis" class="work-description">{{ shownSynopsis }}</p>
        <button
          v-if="hasLongSynopsis" type="button" class="text-link synopsis-toggle"
          aria-controls="work-synopsis" :aria-expanded="synopsisExpanded" @click="toggleSynopsis"
        >
          {{ synopsisExpanded ? '收起简介' : '展开完整简介' }}
          <AppIcon :name="synopsisExpanded ? 'chevronRight' : 'chevronDown'" :size="16" />
        </button>
      </section>
    </section>
    <p v-if="work.catalogDeleted" class="experience-card catalog-help" role="status">此作品已移出公共书库，页面保留用于查看关联历史记录。</p>
    <WorkCoverEditor v-if="!work.catalogDeleted && auth.user.value && (auth.user.value.role==='super_admin'||(!work.submittedForAwards&&(auth.user.value.role==='admin'||work.addedBy?.id===auth.user.value.id)))" :work="work" @updated="coverUpdated" />
    <section v-if="work.bangumi" class="experience-card">
      <p class="eyebrow">BANGUMI / 作品资料</p>
      <h2>{{ work.bangumi.originalTitle }}</h2>
      <p class="catalog-help">{{ work.bangumi.date || '发售日期待补充' }} · {{ work.bangumi.score ? `Bangumi ${work.bangumi.score.toFixed(1)} / 10 · ${work.bangumi.ratingCount} 人评分` : '暂无评分' }}</p>
      <p v-if="bangumiSummary" class="entry-copy">{{ bangumiSummary }}</p>
      <p v-if="work.bangumi.tags.length" class="catalog-help">{{ work.bangumi.tags.join(' · ') }}</p>
      <a class="text-link" :href="`https://bgm.tv/subject/${work.bangumi.id}`" target="_blank" rel="noopener noreferrer">资料来源：Bangumi ↗</a>
      <p class="catalog-help">资料更新于 {{ new Date(work.bangumi.syncedAt).toLocaleDateString('zh-CN') }}</p>
    </section>
    <LibraryEditor :work-id="work.rank" />
    <section class="work-discussions">
      <div class="section-heading"><div><p class="eyebrow">AFTER THE STORY</p><h2>读完之后，还有话想说<span class="heading-dot">。</span></h2></div></div>
      <div v-if="related.length" class="post-list"><PostCard v-for="post in related" :key="post.id" :post="post" /></div>
      <div v-else class="empty-state"><AppIcon name="comment" :size="30" /><h3>这部故事，还在等你的第一篇手记</h3><p>留下喜欢的理由，也给下一位读者一点期待。</p><button class="button secondary" @click="compose">发起作品讨论<AppIcon name="pen" :size="15" /></button></div>
      <div class="page-controls"><button :disabled="relatedPage===1" @click="relatedPage--">上一页</button><span>{{ relatedPage }}</span><button :disabled="relatedPage*12>=(relatedData?.total||0)" @click="relatedPage++">下一页</button></div>
    </section>
    <NuxtLink to="/ranking" class="text-link">翻开完整的十二橙器书单<AppIcon name="arrowRight" :size="16" /></NuxtLink>
  </div>
  <div v-else class="empty-state"><AppIcon name="book" :size="36" /><h1>这页故事还没有被写下</h1><NuxtLink to="/works" class="button primary">回到作品书架</NuxtLink></div>
</template>

<style scoped>
.work-detail-hero {
  grid-template-areas: 'cover honors' 'cover intro' 'cover synopsis';
  grid-template-rows: auto auto 1fr;
  align-items: start;
  row-gap: 0.85rem;
}
.work-detail-cover {
  grid-area: cover;
  align-self: start;
}
.work-detail-honors {
  grid-area: honors;
  align-self: end;
}
.work-detail-intro {
  grid-area: intro;
  min-width: 0;
  overflow-wrap: anywhere;
}
.work-detail-intro > .eyebrow,
.work-detail-intro .work-studio,
.work-detail-page > .back-link {
  color: var(--subtle);
  font-size: 14px;
  line-height: 1.5;
}
.work-detail-intro > .eyebrow {
  font-size: 13px;
  letter-spacing: 0.04em;
}
.work-detail-page > .back-link:hover {
  color: var(--orange-hover);
}
.work-detail-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 18px;
  margin-top: 14px;
}
.work-detail-actions > .button {
  max-width: 100%;
  padding-inline: 12px;
  font-size: 14px;
  white-space: normal;
}
.work-detail-synopsis {
  grid-area: synopsis;
  min-width: 0;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.work-detail-synopsis h2 {
  font-size: 16px;
  font-weight: 600;
}
.work-detail-synopsis .work-description {
  max-width: 42rem;
  margin-top: 6px;
  font-size: 16px;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.synopsis-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  font-size: 14px;
}
.work-credit {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  max-width: 100%;
  min-height: 44px;
}
.work-credit-label {
  color: var(--subtle);
  font-size: 12px;
}
.work-credit-link,
.work-credit-name {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.work-credit-link {
  text-decoration: underline;
  text-underline-offset: 0.22em;
}
.work-credit-link::after {
  position: absolute;
  inset: 0;
  content: '';
}
.work-credit-link .app-icon {
  display: inline-block;
  margin-inline-start: 4px;
  vertical-align: middle;
}
.work-credit-link:hover {
  color: var(--orange-hover);
}
@media (max-width: 600px) {
  .work-detail-hero {
    grid-template-areas: 'honors honors' 'cover intro' 'synopsis synopsis';
    grid-template-rows: auto auto auto;
  }
}
</style>
