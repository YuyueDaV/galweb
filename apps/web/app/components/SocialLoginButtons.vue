<script setup lang="ts">
import type { SocialProvider } from '~/composables/useSocialLogin'
const social = useSocialLogin()
const route = useRoute()
const enabled = computed(() => social.options.value.filter((option) => option.enabled))
const busy = ref<SocialProvider | null>(null)
const error = ref('')
async function login(provider: SocialProvider) {
  if (busy.value) return
  busy.value = provider
  error.value = ''
  try {
    await social.start(provider, 'login', route.fullPath)
  } catch (cause) {
    error.value = (cause as Error).message
    busy.value = null
  }
}
</script>
<template>
  <section
    v-if="social.status.value !== 'ready' || enabled.length"
    class="social-login-buttons"
    aria-label="其他登录方式"
  >
    <p class="social-divider">其他登录方式</p>
    <template v-if="enabled.length">
      <div class="social-options">
        <button
          v-for="option in enabled"
          :key="option.provider"
          type="button"
          class="button social-option"
          :class="'social-' + option.provider"
          :disabled="busy !== null"
          @click="login(option.provider)"
        >
          {{ busy === option.provider ? '正在跳转…' : option.label + ' 登录' }}
        </button>
      </div>
      <small>首次授权会自动创建账号，已有账号可在用户中心绑定。</small>
    </template>
    <div v-else-if="social.status.value === 'error'" class="social-status">
      <span role="status">登录方式暂时无法加载</span>
      <button type="button" @click="social.load()">重试</button>
    </div>
    <p v-else class="social-status" role="status">正在加载登录方式…</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </section>
</template>
<style scoped>
.social-login-buttons {
  margin-top: 20px;
}
.social-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--subtle);
}
.social-divider::before, .social-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line);
}
.social-options {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.social-login-buttons .social-option {
  flex: 1 1 118px;
  width: auto;
  min-height: 44px;
  margin: 0;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--provider-ink) 28%, var(--line));
  border-radius: 12px;
  background: color-mix(in srgb, var(--provider-ink) 7%, var(--surface));
  color: var(--provider-ink);
  font-size: 14px;
}
.social-login-buttons .social-option:hover:not(:disabled) {
  border-color: var(--provider-ink);
  background: color-mix(in srgb, var(--provider-ink) 14%, var(--surface));
  color: var(--provider-ink);
}
.social-qq, .social-qq-xinyue {
  --provider-ink: #076883;
}
.social-discord {
  --provider-ink: #4b4fc7;
}
html[data-theme='dark'] :is(.social-qq, .social-qq-xinyue) {
  --provider-ink: #82dffd;
}
html[data-theme='dark'] .social-discord {
  --provider-ink: #b9baff;
}
.social-login-buttons small {
  display: block;
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--subtle);
  text-align: center;
}
.social-status {
  display: flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--subtle);
  font-size: 13px;
}
.social-status button {
  min-height: 44px;
  padding: 0 8px;
  color: var(--auth-accent);
  text-decoration: underline;
}
.social-login-buttons .form-error {
  margin: 8px 0 0;
  color: var(--auth-error);
  text-align: center;
}
</style>
