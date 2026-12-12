<script setup lang="ts">
const auth = useAuth()
const { loginOpen, notify } = useForum()
const mode = ref<'login' | 'register' | 'reset'>('login')
const authContent = ref<HTMLDivElement | null>(null)
useTabPanelMotion(mode, () => authContent.value, { resize: true })
const username = ref('')
const nickname = ref('')
const email = ref('')
const password = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const showConfirmPassword = ref(false)
const code = ref('')
const challengeId = ref('')
const error = ref('')
const success = ref('')
const busy = ref(false)
const cooldown = ref(0)
const mismatched = computed(() => mode.value !== 'login' && !!confirmPassword.value && password.value !== confirmPassword.value)
const panelTitle = computed(() => {
  if (mode.value === 'register') return '创建你的账号'
  if (mode.value === 'reset') return '找回你的账号'
  return auth.loginNotice.value ? '请先登录' : '很高兴，再次遇见你。'
})
let timer: ReturnType<typeof setInterval> | undefined

onBeforeUnmount(() => clearInterval(timer))
watch([email, mode, loginOpen], () => {
  challengeId.value = ''
  code.value = ''
  error.value = ''
  success.value = ''
}, { flush: 'sync' })
watch(mode, () => {
  password.value = ''
  confirmPassword.value = ''
  showPassword.value = false
  showConfirmPassword.value = false
})
watch(loginOpen, (open) => {
  if (open && auth.loginNotice.value) mode.value = 'login'
  if (!open) {
    showPassword.value = false
    showConfirmPassword.value = false
  }
}, { flush: 'sync' })

async function send() {
  if (busy.value || cooldown.value > 0) return
  busy.value = true
  error.value = ''
  success.value = ''
  const requestedEmail = email.value
  const requestedMode = mode.value
  try {
    const data = await auth.request<{ challengeId: string; retryAfter: number; message: string }>(
      requestedMode === 'reset' ? '/auth/password-reset/request' : '/auth/registration-code',
      { email: requestedEmail },
    )
    if (email.value !== requestedEmail || mode.value !== requestedMode || !loginOpen.value) return
    challengeId.value = data.challengeId
    cooldown.value = data.retryAfter
    success.value = data.message
    clearInterval(timer)
    if (cooldown.value > 0) {
      timer = setInterval(() => {
        cooldown.value--
        if (cooldown.value === 0) clearInterval(timer)
      }, 1000)
    }
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    busy.value = false
  }
}

async function submit() {
  if (busy.value) return
  error.value = ''
  success.value = ''
  if (mismatched.value) return
  busy.value = true
  try {
    if (mode.value === 'login') {
      await auth.login(username.value, password.value)
      loginOpen.value = false
      password.value = ''
      notify('登录成功。')
    } else {
      const registering = mode.value === 'register'
      const displayName = nickname.value.trim()
      await auth.request(registering ? '/auth/register' : '/auth/password-reset/confirm', {
        email: email.value,
        password: password.value,
        confirmPassword: confirmPassword.value,
        code: code.value,
        challengeId: challengeId.value,
        ...(registering ? { username: username.value, ...(displayName ? { nickname: displayName } : {}) } : {}),
      })
      if (registering) nickname.value = ''
      mode.value = 'login'
      success.value = registering
        ? '注册成功，请使用用户名或邮箱和密码登录。'
        : '密码已重置，请使用用户名或邮箱和新密码登录。'
    }
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    busy.value = false
  }
}

async function logout() {
  try {
    await auth.logout()
    loginOpen.value = false
    notify('已退出登录。')
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
</script>

<template>
  <div class="auth-panel">
    <header class="auth-heading">
      <ClubMark />
      <h2 id="auth-panel-title">{{ auth.user.value ? `你好，${auth.user.value.nickname}。` : panelTitle }}</h2>
    </header>
    <template v-if="auth.user.value">
      <div class="account-summary">
        <UserAvatar :src="auth.user.value.avatarUrl" :name="auth.user.value.nickname" size="4rem" />
        <p>{{ auth.user.value.signature || '故事之外，期待与你相遇。' }}</p>
        <NuxtLink to="/account" class="button primary auth-submit" @click="loginOpen = false">
          进入用户中心<AppIcon name="arrowRight" :size="16" />
        </NuxtLink>
      </div>
      <div class="account-actions">
        <NuxtLink v-if="auth.user.value.role !== 'member'" to="/admin" @click="loginOpen = false">进入管理中心</NuxtLink>
        <button type="button" class="button secondary" @click="logout">退出登录</button>
      </div>
      <div v-if="error" class="auth-feedback is-error" role="alert">{{ error }}</div>
    </template>
    <template v-else>
      <p v-if="mode === 'login' && auth.loginNotice.value" class="login-required-notice" role="status">
        <AppIcon name="info" :size="18" />{{ auth.loginNotice.value }}
      </p>
      <div class="auth-tabs tab-rail" role="group" aria-label="账号操作">
        <button type="button" :disabled="busy" :aria-pressed="mode === 'login'" @click="mode = 'login'">登录</button>
        <button type="button" :disabled="busy" :aria-pressed="mode === 'register'" @click="mode = 'register'">邮箱注册</button>
        <button type="button" :disabled="busy" :aria-pressed="mode === 'reset'" @click="mode = 'reset'">找回密码</button>
        <TabHighlight :selected="mode" />
      </div>
      <div v-if="error || success" class="auth-feedback" :class="{ 'is-error': error }" :role="error ? 'alert' : 'status'" aria-atomic="true">
        {{ error || success }}
      </div>
      <div ref="authContent" class="auth-content">
        <form class="auth-form" :aria-busy="busy" @submit.prevent="submit">
          <div v-if="mode !== 'reset'" class="auth-fields" :class="{ 'auth-fields-paired': mode === 'register' }">
            <div class="auth-field">
              <label for="auth-username">{{ mode === 'register' ? '用户名' : '用户名或邮箱' }}</label>
              <input
                id="auth-username" v-model="username" required autofocus
                :minlength="mode === 'register' ? 3 : 1" :maxlength="mode === 'register' ? 24 : 254"
                :aria-describedby="mode === 'register' ? 'username-help' : undefined"
                autocomplete="username" autocapitalize="none" spellcheck="false"
                :placeholder="mode === 'register' ? '3–24 位中文、字母、数字或下划线' : '输入用户名或注册邮箱'"
              />
              <small v-if="mode === 'register'" id="username-help">用于登录，注册后不可修改。</small>
            </div>
            <div v-if="mode === 'register'" class="auth-field">
              <label for="auth-nickname">昵称 <small>选填</small></label>
              <input id="auth-nickname" v-model="nickname" maxlength="24" autocomplete="nickname" placeholder="输入社区显示的名字" aria-describedby="nickname-help" />
              <small id="nickname-help">留空则使用用户名，之后可以修改。</small>
            </div>
          </div>
          <div v-if="mode !== 'login'" class="auth-field">
            <label for="auth-email">邮箱</label>
            <input id="auth-email" v-model="email" type="email" required autocomplete="email" maxlength="254" placeholder="输入邮箱地址" />
          </div>
          <div class="auth-fields" :class="{ 'auth-fields-paired': mode !== 'login' }">
            <div class="auth-field">
              <label for="auth-password">{{ mode === 'reset' ? '新密码' : '密码' }}</label>
              <div class="auth-password">
                <input
                  id="auth-password" v-model="password" :type="showPassword ? 'text' : 'password'" required
                  :minlength="mode === 'login' ? 1 : 12" maxlength="128"
                  :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
                  :placeholder="mode === 'login' ? '输入密码' : '12–128 个字符'"
                />
                <button type="button" aria-controls="auth-password" :aria-label="showPassword ? '隐藏密码' : '显示密码'" @click="showPassword = !showPassword">
                  <AppIcon :name="showPassword ? 'eyeOff' : 'eye'" :size="18" />
                </button>
              </div>
            </div>
            <div v-if="mode !== 'login'" class="auth-field">
              <label for="auth-confirm-password">确认密码</label>
              <div class="auth-password">
                <input id="auth-confirm-password" v-model="confirmPassword" :type="showConfirmPassword ? 'text' : 'password'" required minlength="12" maxlength="128" autocomplete="new-password" :aria-invalid="mismatched" placeholder="再次输入密码" />
                <button type="button" aria-controls="auth-confirm-password" :aria-label="showConfirmPassword ? '隐藏确认密码' : '显示确认密码'" @click="showConfirmPassword = !showConfirmPassword">
                  <AppIcon :name="showConfirmPassword ? 'eyeOff' : 'eye'" :size="18" />
                </button>
              </div>
            </div>
          </div>
          <p v-if="mismatched" class="form-error" role="alert">两次输入的密码不一致。</p>
          <div v-if="mode !== 'login'" class="auth-field">
            <label for="auth-code">验证码</label>
            <div class="verification-row">
              <input id="auth-code" v-model="code" required pattern="[0-9]{6}" maxlength="6" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位邮箱验证码" />
              <button type="button" class="button secondary" :disabled="busy || cooldown > 0 || !email" @click="send">
                {{ cooldown ? `${cooldown} 秒后重发` : '发送验证码' }}
              </button>
            </div>
          </div>
          <button type="submit" class="button primary auth-submit" :disabled="busy || mismatched || (mode !== 'login' && !challengeId)">
            {{ busy ? '处理中…' : mode === 'register' ? '注册账号' : mode === 'reset' ? '重置密码' : '登录' }}
          </button>
        </form>
        <SocialLoginButtons v-if="mode === 'login'" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.auth-panel {
  --auth-accent: #a64823;
  --auth-action: var(--orange);
  --auth-action-hover: #e48553;
  --auth-action-ink: #2b1b12;
  --auth-error: #992f24;
  text-align: left;
}
html[data-theme='dark'] .auth-panel {
  --auth-accent: #f2aa7d;
  --auth-action: #e99d73;
  --auth-action-hover: #f4b591;
  --auth-error: #ffa799;
}
.auth-heading {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding-right: 32px;
  margin-bottom: 20px;
}
.auth-heading .club-mark {
  width: 42px;
  height: 42px;
  color: var(--orange);
  filter: drop-shadow(0 5px 9px rgb(153 69 26 / 20%));
}
.auth-heading h2 {
  margin: 0;
  font-family: var(--serif);
  font-size: clamp(21px, 4.7vw, 30px);
  font-weight: 650;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.auth-tabs {
  --tab-highlight-border: var(--line);
  --tab-highlight-radius: 10px;
  --tab-highlight-background: var(--surface);
  --tab-highlight-shadow: 0 2px 6px rgb(0 0 0 / 5%);
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  margin-bottom: 18px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg);
}
.auth-tabs button {
  min-height: 40px;
  padding: 4px;
  border: 1px solid transparent;
  border-radius: 10px;
  color: var(--subtle);
  font-size: 14px;
  line-height: 1.4;
}
.auth-tabs button:hover {
  color: var(--auth-accent);
}
.auth-tabs button[aria-pressed='true'] {
  border-color: var(--line);
  background: var(--surface);
  color: var(--auth-accent);
  font-weight: 650;
  box-shadow: 0 2px 6px rgb(0 0 0 / 5%);
}
.auth-form, .auth-fields {
  display: grid;
  gap: 13px;
}
.auth-field {
  display: grid;
  align-content: start;
  gap: 5px;
  min-width: 0;
}
.auth-field label {
  margin: 0;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}
.auth-field small {
  color: var(--subtle);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
}
.auth-field label small {
  margin-inline-start: 4px;
}
.auth-form .auth-field input {
  box-sizing: border-box;
  width: 100%;
  min-height: 46px;
  min-width: 0;
  margin: 0;
  padding: 9px 12px;
  border: 1px solid color-mix(in srgb, var(--line) 78%, var(--subtle));
  border-radius: 12px;
  background: var(--bg);
  color: var(--ink);
  font-size: 16px;
  line-height: 1.5;
}
.auth-field input::placeholder {
  color: var(--subtle);
}
.auth-password {
  position: relative;
}
.auth-form .auth-password input {
  padding-inline-end: 54px;
}
.auth-password input::-ms-reveal {
  display: none;
}
.auth-password button {
  position: absolute;
  inset-block: 1px;
  inset-inline-end: 1px;
  display: grid;
  place-items: center;
  width: 44px;
  padding: 0;
  border-radius: 10px;
  color: var(--subtle);
}
.auth-password button:hover {
  background: var(--hero);
  color: var(--ink);
}
.auth-panel .button {
  margin: 0;
}
.auth-panel .auth-submit {
  width: 100%;
  min-height: 48px;
  margin-top: 3px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--auth-action);
  color: var(--auth-action-ink);
  font-size: 15px;
}
.auth-panel .auth-submit:hover:not(:disabled) {
  background: var(--auth-action-hover);
  color: var(--auth-action-ink);
}
.verification-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}
.verification-row > .button, .account-actions > .button {
  width: auto;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 12px;
  font-size: 13px;
}
.login-required-notice, .auth-feedback {
  margin: 0 0 14px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--hero);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.login-required-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  background: var(--orange-soft);
}
.login-required-notice .app-icon {
  flex: none;
  margin-top: 2px;
  color: var(--auth-accent);
}
.auth-feedback.is-error {
  border-color: color-mix(in srgb, var(--auth-error) 30%, var(--line));
  background: color-mix(in srgb, var(--auth-error) 7%, var(--surface));
  color: var(--auth-error);
}
.auth-form .form-error {
  margin: 0;
  color: var(--auth-error);
  font-size: 13px;
}
.account-summary {
  display: grid;
  justify-items: center;
  gap: 12px;
}
.account-summary p {
  color: var(--subtle);
  font-size: 14px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.account-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-block: 14px;
  font-size: 14px;
}
@media (min-width: 580px) {
  .auth-fields-paired {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
