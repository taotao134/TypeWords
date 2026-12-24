<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { Toast } from '@/base'
import { useBaseStore } from '@/core/stores/base'
import { useDataSyncPersistence } from '@/core/composables/useDataSyncPersistence'
import { validateArticleBook } from '@/core/utils/articleImport'
import { withAppBaseURL } from '@/core/utils/base-url'

const store = useBaseStore()
const { importArticleBook } = useDataSyncPersistence()
const dialog = ref<HTMLDialogElement>()
const folder = ref<HTMLInputElement>()
const files = ref<HTMLInputElement>()
const result = shallowRef<Awaited<ReturnType<typeof validateArticleBook>>>()
const busy = ref('')
const error = ref('')
let request = 0

function reset() {
  request++
  result.value = undefined
  error.value = busy.value = ''
}

function close() {
  if (busy.value !== '正在保存') dialog.value?.close()
}

async function select(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = Array.from(input.files ?? [])
  input.value = ''
  if (!selected.length) return
  reset()
  const current = request
  busy.value = '正在校验教材和录音'
  try {
    const checked = await validateArticleBook(selected)
    if (current !== request) return
    if (store.article.bookList.some(item => item.name === checked.book.name)) {
      throw new Error('书架上已有同名教材，请修改 book.json 中的 name 后再导入。')
    }
    result.value = checked
  } catch (e) {
    if (current === request) error.value = e instanceof Error ? e.message : '读取失败，请重新选择文件'
  } finally {
    if (current === request) busy.value = ''
  }
}

async function save() {
  if (!result.value || busy.value) return
  busy.value = '正在保存'
  const { book, recordings } = result.value
  try {
    await importArticleBook(book, recordings)
    dialog.value?.close()
    Toast.success('《' + book.name + '》已加入我的书籍')
  } catch (e) {
    error.value = e instanceof DOMException ? '保存失败，请检查本地剩余空间和文件是否可读。' : String(e)
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <button type="button" class="color-link cursor-pointer" @click="dialog?.showModal()">导入教材</button>
  <dialog ref="dialog" data-native-keyboard aria-label="导入教材"
    @cancel.prevent="close" @keydown.esc.prevent="close" @close="reset">
    <header><strong>导入教材</strong><button aria-label="关闭" @click="close">×</button></header>
    <p>每次选择一本书。文件夹内放 book.json 和对应的 MP3，也可以只导入双语文本。</p>
    <div class="actions">
      <a :href="withAppBaseURL('/book.json')" download="book.json">下载文本模板</a>
      <a :href="withAppBaseURL('/article-import.txt')" download="教材格式与AI转换说明.txt">下载格式与 AI 转换说明</a>
    </div>
    <input ref="folder" type="file" hidden webkitdirectory multiple @change="select" />
    <input ref="files" type="file" hidden multiple accept=".json,.mp3" @change="select" />
    <div class="actions">
      <button class="pick" :disabled="!!busy" @click="folder?.click()">选择教材文件夹</button>
      <button class="pick" :disabled="!!busy" @click="files?.click()">选择文件</button>
    </div>
    <p v-if="busy" role="status">{{ busy }}…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <section v-if="result">
      <strong>校验通过 · {{ result.book.name }}</strong>
      <div>{{ result.book.length }} 篇 · {{ result.sentenceCount }} 句 · {{ result.recordings.length }} 个录音</div>
      <ol>
        <li v-for="item in result.book.articles" :key="item.id">
          第 {{ item.lessonNumber }} 课　{{ item.title }}
          <small>{{ item.ukAudio ? '双音源' : item.audioFileId ? '单音源' : '纯文本' }}</small>
        </li>
      </ol>
    </section>
    <footer>
      <small>仅存于本机，请保留原文件。</small>
      <button class="primary" :disabled="!result || !!busy" @click="save">确认导入</button>
    </footer>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(32rem, 94%); max-height: 90dvh; margin: auto; padding: 1.4rem; border: none;
  background: var(--bg-card-primary); color: inherit;
  border-radius: 1rem; line-height: 1.6; overflow-wrap: anywhere;
}
dialog::backdrop { background: #15142466; }
header, footer, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: .8rem; }
header, footer { justify-content: space-between; }
header { font-size: 1.2rem; }
header button { font-size: 1.5rem; }
p, section, .actions { margin: .85rem 0; }
a { color: var(--color-link, #7450cc); font-size: .9rem; }
button { cursor: pointer; }
.pick, .primary { border-radius: .5rem; padding: .45rem .85rem; }
.pick { background: #8056d91a; }
.primary { color: white; background: #7041c8; }
button:disabled { cursor: default; opacity: .45; }
[role=alert] { color: #ce4040; }
section { border-block: 1px solid #8883; padding-block: .75rem; }
ol { max-height: 23dvh; overflow-y: auto; margin: .5rem 0 0; padding: 0; list-style: none; }
small { opacity: .8; }
</style>
