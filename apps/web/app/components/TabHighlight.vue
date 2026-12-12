<script setup lang="ts">
const props = defineProps<{ selected: string }>()
const marker = ref<HTMLSpanElement | null>(null)
const rail = computed(() => marker.value?.parentElement ?? null)
useTabHighlight(rail, marker, toRef(props, 'selected'))
</script>

<template>
  <span ref="marker" class="tab-highlight" aria-hidden="true" />
</template>
