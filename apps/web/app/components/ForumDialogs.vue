<script setup lang="ts">
import type {Category,Work} from '~/types/forum'
import {categories} from '~/data/forum'
const {composerOpen,loginOpen,createPost,composerWorkId}=useForum(),auth=useAuth()
const composeDialog=ref<HTMLDialogElement|null>(null),loginDialog=ref<HTMLDialogElement|null>(null)
const composeMounted=ref(false)
const title=ref(''),content=ref(''),postCategory=ref<Category>('作品讨论'),spoiler=ref(false),workId=ref<number|null>(null),assetIds=ref<string[]>([])
const tags=ref<string[]>([]),{load:refreshTopics}=useTopics()
const works=ref<Work[]>([]),uploading=ref(false),publishing=ref(false),loading=ref(false),error=ref(''),draftStatus=ref('')
let timer:ReturnType<typeof setTimeout>|undefined,pendingSave:Promise<void>|null=null
let recoveryOwner=''
const payload=()=>({title:title.value,content:content.value,category:postCategory.value,spoiler:spoiler.value,tags:[...tags.value],workId:workId.value,assetIds:[...assetIds.value]})
function reset(){tags.value=[];title.value='';content.value='';spoiler.value=false;assetIds.value=[];workId.value=null;postCategory.value='作品讨论'}
async function saveDraft(){
 clearTimeout(timer);if(!auth.user.value||loading.value||publishing.value)return
 if(pendingSave){await pendingSave;return saveDraft()}
 draftStatus.value='正在保存草稿…'
 const data=payload(),id=auth.user.value.id
 pendingSave=(async()=>{try{await auth.request('/forum/draft',data,'PUT');if(auth.user.value?.id===id)draftStatus.value='草稿已保存到当前账号'}catch(e){if(auth.user.value?.id===id)draftStatus.value='草稿未保存：'+(e as Error).message}finally{pendingSave=null}})()
 await pendingSave
}
async function discard(){clearTimeout(timer);if(pendingSave)await pendingSave;loading.value=true;try{await auth.request('/forum/draft',{},'DELETE');reset();draftStatus.value='草稿已清除'}catch(e){error.value=(e as Error).message}finally{loading.value=false}}
watch([title,content,postCategory,spoiler,workId,assetIds,tags],()=>{if(loading.value||publishing.value||!composerOpen.value)return;clearTimeout(timer);draftStatus.value='有尚未保存的修改';timer=setTimeout(saveDraft,2000)},{deep:true,flush:'sync'})
watch(composerOpen,async open=>{
 if(!open){composeDialog.value?.close();if(!publishing.value)await saveDraft();return}
 await auth.initialize();if(!composerOpen.value)return;if(!auth.user.value){composerOpen.value=false;auth.promptLogin('请先登录后发表帖子。');return}
 composeMounted.value=true;error.value='';loading.value=true;composeDialog.value?.showModal();const actorId=auth.user.value.id
 try{const [response,list]=await Promise.all([auth.request<{draft:{data:ReturnType<typeof payload>}|null}>('/forum/draft'),auth.request<Work[]>('/works')]);if(auth.user.value?.id!==actorId)return;works.value=list;reset();const draft=response.draft;if(draft){title.value=draft.data.title;content.value=draft.data.content;postCategory.value=draft.data.category;spoiler.value=draft.data.spoiler;workId.value=draft.data.workId;assetIds.value=draft.data.assetIds;tags.value=draft.data.tags||[];draftStatus.value='已恢复当前账号的草稿'}else draftStatus.value='输入后自动保存草稿';if(composerWorkId.value){workId.value=composerWorkId.value;composerWorkId.value=null}}catch(e){error.value=(e as Error).message}finally{loading.value=false}
})
watch(loginOpen,open=>{if(open){loginDialog.value?.showModal()}else{loginDialog.value?.close();auth.loginNotice.value=''}})
watch(()=>auth.user.value?.id,(id,previous)=>{
 if(previous&&!id&&auth.loginNotice.value){recoveryOwner=previous;clearTimeout(timer);return}
 const changedOwner=!!id&&!!recoveryOwner&&id!==recoveryOwner
 if(id&&recoveryOwner&&!changedOwner){recoveryOwner='';error.value='';draftStatus.value='登录已恢复，可继续编辑或提交。';return}
 if(!changedOwner&&(!previous||id===previous))return
 recoveryOwner='';clearTimeout(timer);loading.value=true;reset();loading.value=false;draftStatus.value='';error.value='';composerOpen.value=false
})
onBeforeUnmount(()=>clearTimeout(timer))
async function submitPost(){
 if(publishing.value||uploading.value)return
 if(title.value.trim().length<4||content.value.trim().length<10){error.value='标题至少 4 字，正文至少 10 字。';return}
 clearTimeout(timer);if(pendingSave)await pendingSave;publishing.value=true;error.value=''
 try{const id=await createPost(title.value,content.value,postCategory.value,spoiler.value,undefined,{format:'markdown',assetIds:assetIds.value,workId:workId.value,tags:tags.value});reset();draftStatus.value='';await refreshTopics(true);await navigateTo('/post/'+id)}catch(e){error.value=(e as Error).message}finally{publishing.value=false}
}
</script>
<template>
 <dialog ref="composeDialog" class="modal compose-modal" aria-labelledby="compose-title" @close="composerOpen=false">
  <div class="modal-heading"><div><p class="eyebrow">LET YOUR STORY RESONATE</p><h2 id="compose-title">把你的故事，留在这里。</h2></div><button type="button" class="icon-button" aria-label="关闭发帖窗口" :disabled="publishing||uploading" @click="composerOpen=false"><AppIcon name="close" :size="22" /></button></div>
  <form v-if="composeMounted" class="compose-form" @submit.prevent="submitPost"><fieldset class="plain-fieldset" :disabled="publishing||loading">
   <div class="form-line"><label>发布到<select v-model="postCategory"><option v-for="item in categories" :key="item.name">{{ item.name }}</option></select></label><label class="spoiler-checkbox"><input v-model="spoiler" type="checkbox" />整篇包含剧透</label></div>
   <label class="community-field">关联作品<select v-model="workId"><option :value="null">不关联作品</option><option v-for="item in works" :key="item.rank" :value="item.rank">{{ item.title }}</option></select></label>
   <LazyTopicPicker v-model="tags" :disabled="publishing||loading" />
   <label class="sr-only" for="post-title">帖子标题</label><input id="post-title" v-model="title" class="compose-title-input" required minlength="4" maxlength="80" placeholder="一个值得点开的标题……" />
   <LazyMarkdownEditor v-model="content" :asset-ids="assetIds" :disabled="publishing||loading" @assets="assetIds=$event" @busy="uploading=$event" />
   <p v-if="error" class="form-error" role="alert">{{ error }}</p><div class="draft-status" role="status"><span>{{ draftStatus }}</span><div class="draft-actions" role="group" aria-label="草稿操作"><button type="button" class="button secondary" :disabled="uploading" @click="saveDraft"><AppIcon name="check" :size="16" />保存草稿</button><button type="button" class="button secondary draft-clear" :disabled="uploading" @click="discard">清除草稿</button></div></div>
   <div class="compose-bottom"><p>请标记剧透，尊重彼此的阅读体验。</p><button type="submit" class="button primary" :disabled="uploading||publishing">{{ publishing?'发布中…':'发布帖子' }}<AppIcon name="send" :size="16" /></button></div>
  </fieldset></form>
 </dialog>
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
.compose-modal {
  box-sizing: border-box;
  width: min(46rem, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  padding: 0;
  overflow: hidden;
  border-radius: 24px;
}
.compose-modal[open] {
  display: flex;
  flex-direction: column;
}
.compose-modal > .modal-heading {
  flex: 0 0 auto;
  align-items: flex-start;
  gap: 16px;
  margin: 0;
  padding: 24px 28px;
  border-bottom: 1px solid var(--line);
}
.compose-modal .modal-heading h2 {
  font-size: clamp(22px, 2vw, 30px);
  line-height: 1.5;
}
.compose-modal .modal-heading .eyebrow {
  font-size: 11px;
  line-height: 1.6;
}
.compose-modal .modal-heading > .icon-button {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 50%;
  color: var(--ink);
  background-color: rgb(var(--liquid-rgb) / 88%);
}
.compose-modal .modal-heading > .icon-button:hover {
  border-color: var(--orange);
  color: var(--orange);
}
.compose-modal > .compose-form {
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--muted) 60%, transparent) transparent;
  padding: 20px 28px 24px;
}
.compose-form::-webkit-scrollbar { width: 8px; }
.compose-form::-webkit-scrollbar-track { background: transparent; margin-block: 12px; }
.compose-form::-webkit-scrollbar-thumb { border: 2px solid transparent; border-radius: 999px; background: color-mix(in srgb, var(--muted) 60%, transparent); background-clip: padding-box; }
.compose-modal .draft-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 16px 0;
  margin-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 14px;
  line-height: 1.6;
  color: var(--subtle);
}
.compose-modal .draft-status > span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.draft-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
}
.compose-modal .draft-actions > .button {
  box-sizing: border-box;
  justify-content: center;
  min-height: 44px;
  padding: 10px 16px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background-color: rgb(var(--liquid-rgb) / 80%);
  font-size: 14px;
  line-height: 1.5;
  white-space: nowrap;
}
.compose-modal .draft-actions > .draft-clear { color: var(--subtle); }
@media (max-width: 599px) {
  .compose-modal > .modal-heading { padding: 20px 16px; gap: 12px; }
  .compose-modal > .compose-form { padding: 16px; }
  .compose-modal .modal-heading .eyebrow { font-size: 10px; letter-spacing: 0.08em; }
  .compose-modal .draft-status { flex-direction: column; align-items: stretch; }
  .draft-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .compose-modal .draft-actions > .button { width: 100%; padding-inline: 10px; }
}
</style>
