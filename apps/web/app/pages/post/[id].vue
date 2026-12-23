<script setup lang="ts">
import type {ForumPost,Reply,Work} from '~/types/forum'
import {coverUrl} from '~/data/forum'
import {renderMarkdown} from '~/utils/markdown'
import {groupReplyThreads, type ReplyOrder} from '~/utils/reply-threads'
const route=useRoute(),api=useRequestFetch(),auth=useAuth(),forum=useForum(),config=useRuntimeConfig()
const {load:refreshTopics}=useTopics()
const {bookmarks,likes,username,toggleBookmark,toggleLike,replyCount,recordView,reactionPending,notify}=forum
const id=computed(()=>String(route.params.id))
const {data:detail,error:loadError,refresh}=await useAsyncData(()=> 'post-page:'+id.value,async()=>{
 const [post,replies]=await Promise.all([api<ForumPost>('/api/posts/'+encodeURIComponent(id.value)),api<(Reply&{createdAt:number})[]>('/api/posts/'+encodeURIComponent(id.value)+'/replies')]);return {post,replies}
})
const {data:catalogWorks}=await useAsyncData('work-catalog',()=>api<Work[]>('/api/works'))
const post=computed(()=>detail.value?.post),postReplies=computed(()=>detail.value?.replies||[]),relatedWork=computed(()=>catalogWorks.value?.find(w=>w.rank===(post.value?.workId||post.value?.image)))
const backgrounds = { default: '跟随主题', paper: '暖纸', sage: '青绿', night: '夜读' }
const background = ref<keyof typeof backgrounds>('default')
const replyOrder = ref<ReplyOrder>('oldest')
const replyThreads = computed(() => groupReplyThreads(postReplies.value, replyOrder.value))
const postActionError=ref('')
const reply=ref(''),replyTarget=ref<{id:string,author:string,content:string}|null>(null),replyInput=ref<HTMLTextAreaElement|null>(null),replyBusy=ref(false),error=ref('')
const spoilerVisible=ref(false),editing=ref(false),editTitle=ref(''),editContent=ref(''),editAssets=ref<string[]>([]),editBusy=ref(false),editUploading=ref(false),deleteConfirm=ref(false),deleteBusy=ref(false),editTags=ref<string[]>([])
const canEdit=computed(()=>post.value?.status!=='deleted'&&!!auth.user.value&&(auth.user.value.id===post.value?.userId||auth.user.value.role!=='member'))
const article=ref<HTMLElement|null>(null),progress=ref(0),fontSize=ref(18),wide=ref(false)
const headings=computed(()=>post.value?.format==='markdown'?renderMarkdown(post.value.body||post.value.content.join('\n\n')).toc:[])
const canonical=computed(()=>new URL('/post/'+encodeURIComponent(id.value),config.public.siteUrl).href)
useSeoMeta({title:()=>post.value?post.value.title+' · 澄之响':'帖子暂不可用 · 澄之响',description:()=>post.value?.excerpt||'这篇故事暂时无法打开。',ogTitle:()=>post.value?.title,ogDescription:()=>post.value?.excerpt,ogType:'article',robots:()=>loadError.value?'noindex,nofollow':'index,follow'})
useHead({link:[{rel:'canonical',href:canonical}]})
if(import.meta.server){useResponseHeader('Cache-Control').value='private, no-store';if(loadError.value){const status=(loadError.value as {statusCode?:number}).statusCode;setResponseStatus(status===404?404:503)}}
watch(detail,value=>{if(!value)return;const index=forum.posts.value.findIndex(p=>p.id===value.post.id);if(index<0)forum.posts.value.push(value.post);else forum.posts.value[index]=value.post},{immediate:true})
function updateProgress(){const node=article.value;if(!node)return;const rect=node.getBoundingClientRect();progress.value=Math.max(0,Math.min(100,Math.round((120-rect.top)/Math.max(1,node.offsetHeight-innerHeight+120)*100)))}
async function scrollToHash(){await nextTick();const hash=route.hash;if(/^#(replies|reply-[a-f0-9-]+|read-section-\d+)$/.test(hash))document.getElementById(hash.slice(1))?.scrollIntoView({block:'start'})}
async function replyFromLink(){const targetId=route.query.replyTo;if(typeof targetId!=='string')return;await auth.initialize();const target=postReplies.value.find(item=>item.id===targetId);if(target)await targetReply(target);else error.value='这条留言已不可用，请重新选择回复对象。'}
async function entered(){spoilerVisible.value=false;reply.value='';replyTarget.value=null;deleteConfirm.value=false;editing.value=false;await scrollToHash();if(post.value){try{await recordView(id.value);const cached=forum.posts.value.find(p=>p.id===id.value);if(cached)post.value.views=cached.views}catch(e){error.value=(e as Error).message}}updateProgress();await replyFromLink()}
onMounted(() => {
  try {
    const settings = JSON.parse(localStorage.getItem('czx-reader-settings') || '{}')
    if ([16,18,20,22].includes(settings.fontSize)) fontSize.value = settings.fontSize
    wide.value = settings.wide === true
    if (Object.hasOwn(backgrounds, settings.background)) background.value = settings.background
    if (['oldest', 'newest', 'most-replied'].includes(settings.replyOrder)) replyOrder.value = settings.replyOrder
  } catch {}
  window.addEventListener('scroll', updateProgress, { passive: true })
  window.addEventListener('resize', updateProgress)
  void entered()
})
onBeforeUnmount(()=>{window.removeEventListener('scroll',updateProgress);window.removeEventListener('resize',updateProgress)})
watch([fontSize, wide, background, replyOrder], () => {
  try {
    localStorage.setItem('czx-reader-settings', JSON.stringify({
      fontSize: fontSize.value, wide: wide.value, background: background.value, replyOrder: replyOrder.value,
    }))
  } catch {}
  nextTick(updateProgress)
})
watch(id,()=>{spoilerVisible.value=false;reply.value='';replyTarget.value=null;editing.value=false});watch(()=>detail.value?.post.id,()=>entered());watch(()=>route.hash,scrollToHash);watch(()=>route.query.replyTo,replyFromLink)
function startEdit(){postActionError.value='';deleteConfirm.value=false;editTags.value=[...post.value?.tags||[]];editTitle.value=post.value?.title||'';editContent.value=post.value?.body||post.value?.content.join('\n\n')||'';editAssets.value=[...post.value?.assetIds||[]];editing.value=true}
async function saveEdit(){if(editBusy.value||editUploading.value||deleteBusy.value)return;editBusy.value=true;postActionError.value='';try{await auth.request('/posts/'+id.value,{title:editTitle.value,content:editContent.value,format:'markdown',assetIds:editAssets.value,tags:editTags.value},'PATCH');await refresh();await refreshTopics(true);editing.value=false;notify('修改已保存。')}catch(e){postActionError.value=(e as Error).message}finally{editBusy.value=false}}
async function likePost(event: MouseEvent) {
  const button = event.currentTarget
  const postId = id.value
  const activated = await toggleLike(postId)
  if (id.value !== postId) return
  if (activated) playReactionFeedback(button)
  const cached = forum.posts.value.find(post => post.id === postId)
  if (detail.value?.post.id === postId && cached)
    detail.value.post = { ...detail.value.post, likes: cached.likes }
}
async function bookmarkPost(event: MouseEvent) {
  const button = event.currentTarget
  const postId = id.value
  if (await toggleBookmark(postId) && id.value === postId) playReactionFeedback(button)
}
async function deletePost(){if(deleteBusy.value||editBusy.value||editUploading.value)return;if(!deleteConfirm.value){deleteConfirm.value=true;return}deleteBusy.value=true;postActionError.value='';try{await auth.request('/posts/'+id.value,{},'DELETE');forum.forgetPost(id.value);await refreshTopics(true);notify('帖子已删除。');await navigateTo('/')}catch(e){postActionError.value=(e as Error).message}finally{deleteBusy.value=false}}
async function targetReply(item:Reply){if(!auth.requireLogin('请先登录后回复帖子。'))return;replyTarget.value={id:item.id,author:item.author,content:item.content};await nextTick();replyInput.value?.focus({preventScroll:true});replyInput.value?.scrollIntoView({block:'center'})}
async function submitReply(){if(!auth.requireLogin('请先登录后回复帖子。'))return;if(replyBusy.value||!reply.value.trim())return;replyBusy.value=true;error.value='';try{const created=await forum.addReply(id.value,reply.value,replyTarget.value?.id);reply.value='';replyTarget.value=null;await refresh();await navigateTo({path:route.path,hash:'#reply-'+created.id},{replace:true});await scrollToHash()}catch(e){error.value=(e as Error).message}finally{replyBusy.value=false}}
</script>
<template>
 <div v-if="post" class="detail-grid" :class="{'reader-wide':wide}">
  <Teleport to="#teleports">
    <div class="reading-progress" role="progressbar" aria-label="阅读进度" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100"><span :style="{width:progress+'%'}"></span></div>
  </Teleport>
  <div><NuxtLink to="/#discussions" class="back-link"><AppIcon name="arrowLeft" :size="16" />回到社区广场</NuxtLink>
   <article ref="article" class="post-detail" :data-paper="background" :style="{'--reading-font-size':fontSize+'px'}"><div class="detail-tags"><span class="post-category">{{ post.category }}</span><span v-if="post.pinned" class="post-label pinned">置顶</span><span v-if="post.spoiler" class="post-label spoiler">包含剧透</span></div><h1>{{ post.title }}</h1>
    <div class="detail-author"><NuxtLink v-if="post.userId" :to="'/user/'+post.userId" :aria-label="'查看'+post.author+'的主页'"><UserAvatar class="post-avatar" :src="post.userId===auth.user.value?.id?auth.user.value?.avatarUrl:post.avatarUrl" :name="post.author" /></NuxtLink><UserAvatar v-else class="post-avatar" :src="post.avatarUrl" :name="post.author" /><div><strong><NuxtLink v-if="post.userId" :to="'/user/'+post.userId">{{ post.author }}</NuxtLink><template v-else>{{ post.author }}</template></strong><span>{{ post.time }} · {{ post.views }} 次阅读</span></div><button class="icon-button" :aria-label="bookmarks.includes(post.id)?'取消收藏':'收藏帖子'" :aria-pressed="bookmarks.includes(post.id)" :disabled="reactionPending(post.id,'bookmark')" @click="toggleBookmark(post.id)"><AppIcon name="bookmark" /></button></div>
    <div class="reader-toolbar">
      <label>字号<select v-model="fontSize"><option v-for="size in [16,18,20,22]" :key="size" :value="size">{{ size }}</option></select></label>
      <label>阅读背景<select v-model="background"><option v-for="(label,key) in backgrounds" :key="key" :value="key">{{ label }}</option></select></label>
      <button type="button" :aria-pressed="wide" @click="wide=!wide">{{ wide?'恢复标准宽度':'宽屏阅读' }}</button>
      <span>{{ progress }}%</span>
    </div>
    <div v-if="canEdit" class="detail-actions"><button class="text-link" :disabled="deleteBusy||editBusy||editUploading" @click="startEdit">编辑帖子</button><button class="text-link" :disabled="deleteBusy||editBusy||editUploading" @click="deletePost">{{ deleteBusy?'删除中…':deleteConfirm?'确认删除':'删除帖子' }}</button><button v-if="deleteConfirm" class="text-link" :disabled="deleteBusy" @click="deleteConfirm=false">取消</button></div>
    <p v-if="postActionError" class="form-error" role="alert">{{ postActionError }}</p><form v-if="editing" class="settings-form" @submit.prevent="saveEdit"><label class="community-field">修改标题<input v-model="editTitle" required minlength="4" maxlength="80" :disabled="editBusy||deleteBusy" /></label><LazyTopicPicker v-model="editTags" :disabled="editBusy||deleteBusy" /><LazyMarkdownEditor v-model="editContent" :asset-ids="editAssets"  :disabled="editBusy||deleteBusy" @assets="editAssets=$event" @busy="editUploading=$event" /><div class="field-pair"><button class="button primary" :disabled="editBusy||editUploading||deleteBusy">保存修改</button><button type="button" class="button secondary" :disabled="editBusy||editUploading||deleteBusy" @click="editing=false">取消编辑</button></div></form>
    <div v-if="post.spoiler&&!spoilerVisible" class="spoiler-gate"><AppIcon name="eye" :size="28" /><h2>接下来，可能会读到关键剧情。</h2><p>确认已通关，或愿意阅读剧透后，再展开正文。</p><button class="button secondary" @click="spoilerVisible=true;nextTick(updateProgress)">我已知晓，展开正文</button></div>
    <div v-else class="post-prose"><ReadingImage v-if="post.uploadedImage" :src="post.uploadedImage" alt="帖子配图" /><ReadingImage v-if="post.image" :src="coverUrl(post.image)" :alt="relatedWork?.title||'作品配图'" /><MarkdownContent v-if="post.format==='markdown'" :source="post.body||post.content.join('\n\n')" /><template v-else><p v-for="(paragraph,index) in post.content" :key="index">{{ paragraph }}</p></template><PostAttachments :source="post.body||post.content.join('\n\n')" :asset-ids="post.assetIds||[]" :exclude="post.uploadedImage" /><NuxtLink v-if="post.id==='orange-awards'" to="/ranking" class="inline-feature-link"><AppIcon name="trophy" />翻开完整的十二橙器书单</NuxtLink></div>
    <div class="detail-post-tags"><NuxtLink v-for="tag in post.tags" :key="tag" :to="{path:'/',query:{tag},hash:'#discussions'}"># {{ tag }}</NuxtLink></div><div class="detail-actions"><button :class="['button',likes.includes(post.id)?'liked':'secondary']" :aria-pressed="likes.includes(post.id)" :disabled="reactionPending(post.id,'like')" @click="likePost"><AppIcon name="heart" :size="17" />{{ likes.includes(post.id)?'已送出回响':'送出一声回响' }} {{ post.likes }}</button><button class="text-link" :aria-pressed="bookmarks.includes(post.id)" :disabled="reactionPending(post.id,'bookmark')" @click="bookmarkPost"><AppIcon name="bookmark" :size="15" />{{ bookmarks.includes(post.id)?'已收藏':'收藏这篇故事' }}</button></div>
   </article>
   <section id="replies" class="replies-section"><div class="section-heading"><h2>故事的回响 <span class="reply-total">{{ replyCount(post) }}</span></h2>
      <label class="reply-sort"><span class="sr-only">评论排序</span><AppIcon name="filter" :size="15" />
        <select v-model="replyOrder">
          <option value="oldest">最早发布</option>
          <option value="newest">最新发布</option>
          <option value="most-replied">回复最多</option>
        </select>
      </label>
    </div><p v-if="!postReplies.length" class="reply-empty">想到了什么？留一句话给作者吧。</p><ReplyThread v-for="thread in replyThreads" :key="thread.id" :thread="thread" @reply="targetReply" />
    <form class="reply-form" @submit.prevent="submitReply">
      <label for="reply-content" class="sr-only">{{ username||'新来的同好' }}，也来说两句</label>
      <UserAvatar class="reply-composer-avatar" :src="auth.user.value?.avatarUrl" :name="username||'同好'" size="2.25rem" />
      <div class="reply-compose-main" :class="{'has-target':replyTarget}">
        <div v-if="replyTarget" class="reply-target"><span class="reply-target-label">回复 {{ replyTarget.author }}</span><span class="reply-target-excerpt">{{ replyTarget.content.slice(0,120) }}</span><button type="button" @click="replyTarget=null">取消</button></div>
        <div class="reply-input-row">
          <textarea id="reply-content" ref="replyInput" v-model="reply" rows="2" required maxlength="3000" :disabled="replyBusy" :placeholder="replyTarget?'回复 @'+replyTarget.author+'……':'发一条友善的评论……'"></textarea>
          <button class="button primary" :disabled="replyBusy||!reply.trim()">{{ replyBusy?'发送中…':'发布回复' }}</button>
        </div>
        <div class="reply-compose-tools"><EmojiPicker v-model="reply" :target="replyInput" :disabled="replyBusy" /><span>{{ reply.length }} / 3000</span></div>
      </div>
    </form><p v-if="error" class="form-error" role="alert">{{ error }}</p>
   </section>
  </div>
  <aside class="detail-rail"><section v-if="headings.length&&(!post.spoiler||spoilerVisible)" class="rail-card reading-toc"><h2>这篇故事的目录</h2><a v-for="heading in headings" :key="heading.id" :href="'#'+heading.id" :class="{'toc-child':heading.level>2}">{{ heading.text }}</a></section><section v-if="relatedWork" class="rail-card related-work"><p class="eyebrow">STORY IN THIS POST</p><WorkCover :rank="relatedWork.rank" :src="relatedWork.rank>12 ? relatedWork.bangumi?.coverUrl || '/images/work-placeholder.svg' : undefined" variant="cover" :alt="relatedWork.title+'封面'" /><h2>{{ relatedWork.title }}</h2><p>{{ relatedWork.description }}</p><NuxtLink :to="'/works/'+relatedWork.rank" class="text-link">前往作品书架<AppIcon name="arrowRight" :size="15" /></NuxtLink></section><section class="rail-card conversation-note"><AppIcon name="leaf" :size="23" /><h2>让讨论，多一点温柔。</h2><p>尊重不同感受，标记关键剧透。</p><NuxtLink to="/post/welcome" class="text-link">社区小约定</NuxtLink></section></aside>
 </div>
 <div v-else class="empty-state"><h1>这篇故事暂时找不到了</h1><p>{{ loadError?'帖子可能已隐藏、删除，或服务暂不可用。':'' }}</p><button class="button secondary" @click="refresh()">重试加载</button><NuxtLink to="/" class="text-link">回到社区广场</NuxtLink></div>
</template>

<style scoped>.detail-post-tags{flex-wrap:wrap}.detail-post-tags>a{font-size:.5625rem;color:var(--muted);border:1px solid var(--line);border-radius:.25rem;padding:.1875rem .5rem;overflow-wrap:anywhere}.detail-post-tags>a:hover{color:var(--orange)}
.replies-section{padding:1.3rem;border:1px solid var(--line);border-radius:var(--radius-card);background:var(--surface)}
@media(max-width:600px){.replies-section{padding:1rem .8rem}}
.replies-section .reply-form{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:.85rem;margin-top:.8rem;padding:1rem 0 0;border:0;border-radius:0;background:transparent;box-shadow:none}
.reply-form>.reply-compose-main{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'input send' 'tools tools';gap:.45rem .65rem;min-width:0;margin:0}
.reply-form>.reply-compose-main.has-target{grid-template-areas:'target target' 'input send' 'tools tools'}
.reply-input-row{display:contents}.reply-input-row>textarea{grid-area:input;min-width:0;min-height:4rem;max-height:12rem;resize:vertical;padding:.65rem .8rem;border-radius:.55rem;font-size:max(14px,.75rem);line-height:1.7}
.reply-input-row>.button{grid-area:send;align-self:stretch;min-width:4.2rem;font-size:.65rem;border-radius:.55rem}
.reply-compose-tools{grid-area:tools;display:flex;align-items:center;justify-content:space-between;gap:.6rem;min-width:0;color:var(--muted);font-size:.55rem}
.reply-compose-tools :deep(.emoji-picker){margin:0}.reply-compose-tools :deep(.emoji-picker>button){border:0;background:transparent;box-shadow:none;padding:.25rem 0;font-size:.65rem;color:var(--muted)}
.reply-compose-main .reply-target{grid-area:target;display:flex;align-items:center;justify-content:flex-start;gap:.5rem;padding:.35rem .55rem;border-radius:.35rem;background:var(--orange-soft);min-width:0;font-size:.65rem;line-height:1.7}
.reply-target-label{flex-shrink:0;color:var(--orange)}.reply-target-excerpt{min-width:0;color:var(--subtle);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.reply-target>button{flex-shrink:0;margin-left:auto;color:var(--muted)}
@media(max-width:600px){.replies-section .reply-form{gap:.6rem}.reply-form>.reply-compose-main{grid-template-areas:'input input' 'tools send';gap:.4rem}.reply-form>.reply-compose-main.has-target{grid-template-areas:'target target' 'input input' 'tools send'}.reply-input-row>.button{min-height:2rem;padding:.3rem .65rem;font-size:12px;min-width:4rem}.reply-compose-tools>span{display:none}.reply-target-excerpt{display:none}.reply-compose-tools :deep(.emoji-picker>button){font-size:12px}}

.post-detail[data-paper="paper"] {
  --surface: #f8efd9;
  --ink: #483620;
  --subtle: #625038;
  --line: #ddceb0;
  --orange: #a64820;
  color-scheme: light;
}
.post-detail[data-paper="sage"] {
  --surface: #e5efe5;
  --ink: #22392d;
  --subtle: #425f4e;
  --line: #c0d3c4;
  --orange: #8d461b;
  color-scheme: light;
}
.post-detail[data-paper="night"] {
  --surface: #202632;
  --ink: #e3e6ee;
  --subtle: #bdc6d8;
  --line: #40485a;
  --orange: #ffac7b;
  color-scheme: dark;
}
.post-detail:not([data-paper="default"]) {
  --bg: var(--surface);
  color: var(--ink);
  background: var(--surface);
}
.reader-toolbar label, .reply-sort {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.reader-toolbar select, .reader-toolbar button, .reply-sort select {
  min-height: 40px;
  font-size: 14px;
}
.reply-sort { color: var(--subtle); }
.reply-sort select {
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: inherit;
}
.replies-section .section-heading { flex-wrap: wrap; gap: 8px; }
@media (max-width: 600px) {
  .reader-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 4px 14px;
    font-size: 14px;
  }
  .reader-toolbar label { flex-direction: column; align-items: stretch; gap: 4px; }
  .reader-toolbar button { justify-self: start; }
  .reader-toolbar > span { color: var(--subtle); }
  .reader-toolbar select, .reader-toolbar button, .reply-sort select { min-height: 44px; }
}
</style>
