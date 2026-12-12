<script setup lang="ts">
import { workMatchesQuery } from '~/utils/catalog-search'

const props = defineProps<{ query: string }>()
const { data: works, status, refresh } = useWorkCatalog({ lazy: true })
const previewLimit = 4
const matches = computed(() => (works.value || []).filter(work => workMatchesQuery(work, props.query)))
const catalogLink = computed(() => ({ path: '/works', query: { q: props.query }, hash: '#work-catalog' }))
</script>

<template>
  <section class="catalog-search-results" aria-labelledby="catalog-search-title" :aria-busy="status === 'pending'">
    <h3 id="catalog-search-title">书库作品</h3>
    <p v-if="status === 'idle' || status === 'pending'" role="status">正在查找书库作品…</p>
    <p v-else-if="status === 'error'" role="alert">
      书库结果暂时无法加载。<button type="button" class="text-link" @click="refresh()">重试</button>
    </p>
    <template v-else-if="matches.length">
      <ul>
        <li v-for="work in matches.slice(0, previewLimit)" :key="work.rank">
          <NuxtLink :to="`/works/${work.rank}`">
            <span><strong>{{ work.title }}</strong><small v-if="work.studio">{{ work.studio }}</small></span>
            <AppIcon name="arrowUpRight" :size="15" />
          </NuxtLink>
        </li>
      </ul>
      <NuxtLink v-if="matches.length > previewLimit" :to="catalogLink" class="text-link">
        在书架查看全部 {{ matches.length }} 部<AppIcon name="arrowRight" :size="15" />
      </NuxtLink>
    </template>
    <p v-else>书库没有找到匹配这条关键词的作品。</p>
  </section>
</template>

<style scoped>
.catalog-search-results {
  display: grid;
  gap: 10px;
  margin-block: 0 16px;
  padding: clamp(12px, 2vw, 18px);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--bg);
}
.catalog-search-results h3 {
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
}
.catalog-search-results p,
.catalog-search-results small {
  color: var(--subtle);
  font-size: 14px;
}
.catalog-search-results ul {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.catalog-search-results li a {
  box-sizing: border-box;
  display: flex;
  min-height: 46px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  font-size: 15px;
  overflow-wrap: anywhere;
}
.catalog-search-results li small {
  display: block;
}
.catalog-search-results :is(li a:hover, .app-icon) {
  color: var(--orange-hover);
}
.catalog-search-results .app-icon {
  flex: none;
}
@media (max-width: 600px) {
  .catalog-search-results ul {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
