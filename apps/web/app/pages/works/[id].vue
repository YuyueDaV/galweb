<script setup lang="ts">
import type {ForumPost,Work} from '~/types/forum'
const route = useRoute()
const auth=useAuth()
function coverUpdated(value:Work){work.value=value}
const { composerOpen,composerWorkId } = useForum()
const api=useRequestFetch()
const {data:work,error:workError}=await useAsyncData(()=>`catalog-work:${route.params.id}`,()=>api<Work>(`/api/works/${encodeURIComponent(String(route.params.id))}`))
if(workError.value)throw createError({statusCode:workError.value.statusCode||503,statusMessage:workError.value.statusCode===404?'作品不存在':'作品资料暂时不可用'})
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
        <p class="work-description">{{ work.description }}</p>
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
        <button class="button primary" @click="compose">聊聊这部作品<AppIcon name="comment" :size="17" /></button>
      </div>
    </section>
    <p v-if="work.catalogDeleted" class="experience-card catalog-help" role="status">此作品已移出公共书库，页面保留用于查看关联历史记录。</p>
    <WorkCoverEditor v-if="!work.catalogDeleted && auth.user.value && (auth.user.value.role==='super_admin'||(!work.submittedForAwards&&(auth.user.value.role==='admin'||work.addedBy?.id===auth.user.value.id)))" :work="work" @updated="coverUpdated" />
    <section v-if="work.bangumi" class="experience-card"><p class="eyebrow">BANGUMI / 作品资料</p><h2>{{ work.bangumi.originalTitle }}</h2><p class="catalog-help">{{ work.bangumi.date || '发售日期待补充' }} · {{ work.bangumi.score ? `Bangumi ${work.bangumi.score.toFixed(1)} / 10 · ${work.bangumi.ratingCount} 人评分` : '暂无评分' }}</p><p class="entry-copy">{{ work.bangumi.summary }}</p><p class="catalog-help">{{ work.bangumi.tags.join(' · ') }}</p><a class="text-link" :href="`https://bgm.tv/subject/${work.bangumi.id}`" target="_blank" rel="noopener noreferrer">资料来源：Bangumi ↗</a><p class="catalog-help">资料更新于 {{ new Date(work.bangumi.syncedAt).toLocaleDateString('zh-CN') }}</p></section><LibraryEditor :work-id="work.rank" /><section class="work-discussions"><div class="section-heading"><div><p class="eyebrow">AFTER THE STORY</p><h2>读完之后，还有话想说<span class="heading-dot">。</span></h2></div></div><div v-if="related.length" class="post-list"><PostCard v-for="post in related" :key="post.id" :post="post" /></div><div v-else class="empty-state"><AppIcon name="comment" :size="30" /><h3>这部故事，还在等你的第一篇手记</h3><p>留下喜欢的理由，也给下一位读者一点期待。</p><button class="button secondary" @click="compose">发起作品讨论<AppIcon name="pen" :size="15" /></button></div><div class="page-controls"><button :disabled="relatedPage===1" @click="relatedPage--">上一页</button><span>{{ relatedPage }}</span><button :disabled="relatedPage*12>=(relatedData?.total||0)" @click="relatedPage++">下一页</button></div></section>
    <NuxtLink to="/ranking" class="text-link">翻开完整的十二橙器书单<AppIcon name="arrowRight" :size="16" /></NuxtLink>
  </div>
  <div v-else class="empty-state"><AppIcon name="book" :size="36" /><h1>这页故事还没有被写下</h1><NuxtLink to="/works" class="button primary">回到作品书架</NuxtLink></div>
</template>

<style scoped>
.work-detail-hero {
  grid-template-areas: 'cover honors' 'cover intro';
  align-items: start;
  row-gap: 0.85rem;
}
.work-detail-cover {
  grid-area: cover;
  align-self: center;
}
.work-detail-honors {
  grid-area: honors;
  align-self: end;
}
.work-detail-intro {
  grid-area: intro;
  min-width: 0;
}
.work-credit {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  max-width: 100%;
  min-height: 44px;
  margin-block: 20px;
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
    grid-template-areas: 'honors honors' 'cover intro';
  }
  .work-detail-cover {
    align-self: start;
  }
}
</style>
