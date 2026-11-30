<script setup lang="ts">
import { changelog } from '~/data/changelog'

useSeoMeta({
  title: '更新日志 · 澄之响',
  description: '查看澄之响社区、作品书库与十二橙器的版本历史和站点更新。',
})
</script>

<template>
  <div class="changelog-page">
    <header class="changelog-hero">
      <div>
        <h1>更新日志<span class="heading-dot" aria-hidden="true">。</span></h1>
        <p>澄之响的功能更新、体验改进和问题修复，按日期从新到旧排列。</p>
      </div>
      <a class="text-link changelog-link" href="https://github.com/YuyueDaV/galweb/releases">
        GitHub 发行记录 <AppIcon name="arrowUpRight" :size="16" />
      </a>
    </header>

    <nav class="changelog-index" aria-label="更新目录">
      <span aria-hidden="true">跳转到</span>
      <ul>
        <li v-for="entry in changelog" :key="entry.id">
          <a
            :href="`#update-${entry.id}`"
            :aria-label="`查看${entry.version || entry.date} · ${entry.title}`"
          >
            {{ entry.version || entry.date.replaceAll('-', '.') }}
          </a>
        </li>
      </ul>
    </nav>

    <ol class="changelog-timeline" aria-label="更新记录">
      <li v-for="entry in changelog" :id="`update-${entry.id}`" :key="entry.id" class="changelog-entry">
        <time :datetime="entry.date">{{ entry.date.replaceAll('-', '.') }}</time>
        <article class="changelog-card" :aria-labelledby="`title-${entry.id}`">
          <header class="changelog-card-heading">
            <span class="changelog-version" :class="{ 'is-release': entry.version }">
              {{ entry.version || '站点更新' }}
            </span>
            <h2 :id="`title-${entry.id}`">{{ entry.title }}</h2>
            <p>{{ entry.summary }}</p>
          </header>
          <ul class="changelog-items">
            <li v-for="change in entry.changes" :key="change.text">
              <span class="changelog-kind" :data-kind="change.kind">{{ change.kind }}</span>
              <span>{{ change.text }}</span>
            </li>
          </ul>
          <a v-if="entry.releaseUrl" :href="entry.releaseUrl" class="text-link changelog-link">
            {{ entry.version }} 发布说明 <AppIcon name="arrowUpRight" :size="15" />
          </a>
        </article>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.changelog-page {
  max-width: 55rem;
  margin-inline: auto;
  padding-bottom: 2rem;
}
.changelog-hero {
  display: flex;
  align-items: end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.8rem 1.5rem;
  padding: clamp(1.1rem, 3vw, 2rem);
  border: 1px solid var(--line);
  border-radius: 1.2rem;
  background: linear-gradient(120deg, var(--orange-soft), var(--hero));
}
.changelog-hero h1,
.changelog-card h2 {
  font-family: var(--serif);
  line-height: 1.35;
}
.changelog-hero h1 {
  font-size: clamp(30px, 4vw, 58px);
  margin: 0 0 0.5rem;
}
.changelog-hero p,
.changelog-card-heading p {
  color: var(--subtle);
  font-size: 15px;
  line-height: 1.8;
}
.changelog-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  width: fit-content;
  min-height: 36px;
  font-size: 14px;
}
.changelog-index {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
  margin-block: 1.15rem 1.4rem;
  color: var(--subtle);
  font-size: 14px;
}
.changelog-index ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  list-style: none;
  margin: 0;
  padding: 0;
}
.changelog-index a {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding-inline: 0.6rem;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 999px;
}
.changelog-index a:hover,
.changelog-index a:focus-visible {
  color: var(--ink);
  border-color: var(--orange);
}
.changelog-timeline {
  --date-width: 6.4rem;
  display: grid;
  gap: 1.15rem;
  position: relative;
  padding: 0;
  margin: 0;
  list-style: none;
}
.changelog-timeline::before {
  position: absolute;
  inset: 0.95rem auto 0 var(--date-width);
  width: 1px;
  background: var(--line);
  content: '';
}
.changelog-entry {
  display: grid;
  grid-template-columns: var(--date-width) minmax(0, 1fr);
  gap: 1.15rem;
  scroll-margin-top: calc(var(--header-top) + var(--header-height) + 1rem);
}
.changelog-entry > time {
  position: relative;
  color: var(--subtle);
  padding-top: 0.9rem;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.changelog-entry > time::after {
  position: absolute;
  inset: 1.03rem -5px auto auto;
  width: 9px;
  height: 9px;
  border: 2px solid var(--surface);
  box-sizing: content-box;
  border-radius: 50%;
  background: var(--orange);
  content: '';
}
.changelog-card {
  min-width: 0;
  padding: clamp(1rem, 2.5vw, 1.45rem);
  border: 1px solid var(--line);
  border-radius: 1rem;
  background: var(--surface);
  box-shadow: var(--shadow);
  overflow-wrap: anywhere;
}
.changelog-entry:target .changelog-card {
  border-color: var(--orange);
}
.changelog-version,
.changelog-kind {
  display: inline-block;
  width: fit-content;
  padding: 0.1rem 0.42rem;
  border: 1px solid var(--line);
  border-radius: 0.4rem;
  color: var(--subtle);
  font-size: 13px;
  white-space: nowrap;
}
.is-release,
.changelog-kind[data-kind='新增'] {
  background: var(--orange-soft);
  color: var(--ink);
}
.changelog-card h2 {
  margin: 0.45rem 0 0.42rem;
  font-size: clamp(23px, 2.3vw, 32px);
}
.changelog-items {
  display: grid;
  gap: 0.48rem;
  list-style: none;
  padding: 0.8rem 0 0;
  margin: 0.85rem 0 0;
  border-top: 1px solid var(--line);
}
.changelog-items li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 0.55rem;
  font-size: 15px;
  line-height: 1.75;
}
.changelog-card > .changelog-link {
  margin-top: 0.75rem;
}
@media (max-width: 42rem) {
  .changelog-timeline::before {
    inset-inline-start: 6px;
  }
  .changelog-entry {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.5rem;
    padding-left: 1.3rem;
  }
  .changelog-entry > time {
    padding-top: 0;
  }
  .changelog-entry > time::after {
    inset: 5px auto auto calc(-1.3rem + 1px);
  }
}
</style>
