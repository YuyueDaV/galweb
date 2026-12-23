<script setup lang="ts">
const { composerOpen, loginOpen } = useForum()
const auth = useAuth()
const loginDialog = ref<HTMLDialogElement | null>(null)
// Keep the editor mounted after the first open so saves and session recovery survive a close.
const composerRequested = ref(false)
watch(composerOpen, (open) => {
  if (open) composerRequested.value = true
}, { immediate: true })
watch(loginOpen, (open) => {
  if (open) loginDialog.value?.showModal()
  else {
    loginDialog.value?.close()
    auth.loginNotice.value = ''
  }
})
</script>
<template>
 <LazyComposerDialog v-if="composerRequested" />
 <dialog ref="loginDialog" class="modal login-modal" aria-labelledby="auth-panel-title" @close="loginOpen=false">
  <button type="button" class="icon-button modal-close" aria-label="关闭登录窗口" @click="loginOpen=false"><AppIcon name="close" :size="20" /></button>
  <AuthPanel />
 </dialog>
</template>

<style scoped>
.login-modal {
  box-sizing: border-box;
  width: min(28.5rem, calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  padding: clamp(20px, 5vw, 36px);
  border: 1px solid var(--line);
  border-radius: 24px;
  color: var(--ink);
  background: radial-gradient(ellipse at 7% 0%, var(--orange-soft), transparent 58%), var(--surface);
  box-shadow: 0 24px 80px rgb(21 20 15 / 25%);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--muted) transparent;
}
.login-modal::backdrop {
  background: rgb(25 27 22 / 42%);
  backdrop-filter: blur(6px);
}
.login-modal > .modal-close {
  display: grid;
  place-items: center;
  inset: 14px 14px auto auto;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--surface);
  color: var(--subtle);
}
.login-modal > .modal-close:hover {
  border-color: var(--orange);
  color: var(--ink);
}
</style>
