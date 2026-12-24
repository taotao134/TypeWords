<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useSettingStore } from '@/core/stores/setting'
import { useLearningStore, type LearningSentence } from '@/core/stores/learning'
import { getDefaultWord, PracticeArticleWordType, type Sentence, type Word } from '@/core/types'
import { articleAnswerGroups, articlePartsOfSpeech, articleWordKey, articleWordMetadata, loadLocalArticleDictionary } from '@/core/utils/articleWordFeedback'
import WordLearningActions from '@/components/learning/WordLearningActions.vue'

export type PracticePanel = 'settings' | 'tree' | 'vocabulary' | 'shuffle' | 'reset' | 'exit' | 'pause' | 'report'
const props = defineProps<{
  panel: PracticePanel
  sentence: Sentence
  source?: LearningSentence
  glossary: Word[]
  pronunciations?: Map<string, string>
  shuffled: boolean
  current: number
  first: boolean
  last: boolean
}>()
const emit = defineEmits<{
  close: []
  reset: []
  leave: [destination: 'home' | 'articles' | 'prev' | 'next']
  play: []
  word: [text: string]
}>()
const setting = useSettingStore()
const learning = useLearningStore()
const dialog = ref<HTMLDialogElement>()
const tab = ref('播放')
const issue = ref<string[]>([])
const note = ref('')
const busy = ref(false)
const error = ref('')
const titles = {
  settings: '练习设置', tree: '句子树', vocabulary: '生词', shuffle: props.shuffled ? '恢复顺序练习' : '切换到乱序练习',
  reset: '重置当前课程进度', exit: '退出练习', pause: '练习已暂停', report: '报告错误',
}
const shortcuts = [
  ['设置', 'Ctrl + ,'], ['暂停 / 继续', 'Ctrl + P'], ['播放整句', "Ctrl + '"], ['逐词播放', "Ctrl + Shift + '"],
  ['播放当前词', "Alt + '"], ['上一句 / 下一句', 'Shift + ← / →'], ['切换单词', '← / →'], ['提交 / 下一题', 'Enter'],
  ['显示答案 / 重答', 'Ctrl + ; / F2'], ['免练此句', 'Ctrl + M'], ['生词', 'Alt + N'], ['写笔记', 'Ctrl + J'],
  ['学习内容', 'Ctrl + Shift + 1'], ['句子树', 'Ctrl + Shift + 2'], ['切换模式', 'Ctrl + G'],
  ['收起快捷键', 'Ctrl + Shift + B'], ['简易模式', 'Ctrl + Shift + X'], ['关闭 / 退出', 'Esc'],
]
const parts = computed(() => articlePartsOfSpeech(props.sentence))
const groups = computed(() => articleAnswerGroups(props.sentence, parts.value).map(group => ({
  role: group.role,
  indexes: props.sentence.words.flatMap((w, i) =>
    i >= group.start && i < group.end && w.type === PracticeArticleWordType.Word ? [i] : []),
})).filter(group => group.indexes.length))
const selected = ref(props.current)
const dictionary = shallowRef<Map<string, Word>>()
const selectedWord = computed(() => {
  const text = props.sentence.words[selected.value]?.word
  if (!text) return
  const key = articleWordKey(text)
  const item = props.glossary.find(w => articleWordKey(w.word) === key) ?? dictionary.value?.get(key)
  if (item) return item
  return getDefaultWord({ word: text, phonetic1: props.pronunciations?.get(key)?.split(',')[0]?.replace(/^\/|\/$/g, '') ?? '' })
})
const metadata = computed(() => selectedWord.value && articleWordMetadata(
  props.sentence.words[selected.value], selectedWord.value, setting.soundType, props.pronunciations))
onMounted(() => {
  dialog.value?.showModal()
  if (props.panel === 'tree' || props.panel === 'vocabulary') {
    if (!groups.value.some(g => g.indexes.includes(selected.value))) selected.value = groups.value[0]?.indexes[0] ?? -1
    void loadLocalArticleDictionary().then(data => { dictionary.value = data }).catch(() => {})
  }
})
async function report() {
  if (!props.source || busy.value) return
  busy.value = true
  try {
    const old = learning.sentenceRecord(props.source)?.note
    const details = ['【纠错】', issue.value.join('、'), note.value.trim()].filter(Boolean).join(' ')
    await learning.saveNote(props.source, [old, details].filter(Boolean).join('\n'))
    emit('close')
  } catch {
    error.value = '未能保存，请重试。'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="practice-dialog" :class="panel" data-native-keyboard aria-labelledby="practice-dialog-title"
      @cancel.prevent="emit('close')" @keydown.esc.prevent="emit('close')" @click.stop @keydown.stop @keyup.stop>
      <header>
        <h2 id="practice-dialog-title">{{ titles[panel] }}</h2>
        <button aria-label="关闭" class="close" @click="emit('close')">×</button>
      </header>
      <template v-if="panel === 'settings'">
        <nav>
          <button v-for="name in ['播放','声音','答题','学习','快捷键']" :key="name" :aria-pressed="tab === name" @click="tab = name">{{ name }}</button>
        </nav>
        <section v-if="tab === '播放'">
          <label>播放速度<select v-model.number="setting.articleSoundSpeed"><option v-for="n in [0.5,0.75,1,1.25,1.5,2]" :key="n" :value="n">{{ n }}×</option></select></label>
          <label>整句播放次数<select v-model.number="setting.articleRepeats"><option v-for="n in 5" :key="n" :value="n">{{ n }} 次</option></select></label>
          <label>听写出题时自动播放<input v-model="setting.articleAutoListen" type="checkbox"></label>
          <label>答对后朗读原句<input v-model="setting.articleReadAnswer" type="checkbox"></label>
        </section>
        <section v-else-if="tab === '声音'">
          <label>课文音量 · {{ setting.articleSoundVolume }}%<input v-model.number="setting.articleSoundVolume" type="range" min="0" max="100"></label>
          <label>单词发音<select v-model="setting.soundType"><option value="us">美式</option><option value="uk">英式</option></select></label>
          <label>键盘音效<input v-model="setting.keyboardSound" type="checkbox"></label>
          <label>按键音量 · {{ setting.keyboardSoundVolume }}%<input v-model.number="setting.keyboardSoundVolume" type="range" min="0" max="100"></label>
        </section>
        <section v-else-if="tab === '答题'">
          <label>忽略大小写<input v-model="setting.ignoreCase" type="checkbox"></label>
          <label>忽略标点<input v-model="setting.ignoreSymbol" type="checkbox"></label>
          <label>最后一个词按空格提交<input v-model="setting.articleSpaceSubmit" type="checkbox"></label>
        </section>
        <section v-else-if="tab === '学习'">
          <label>看答案模式<input v-model="setting.articleShowAnswer" type="checkbox"></label>
          <label>显示练习键盘<input v-model="setting.articlePracticeKeyboard" type="checkbox"></label>
        </section>
        <section v-else><div v-for="[name, keys] in shortcuts" :key="name" class="key">{{ name }}<kbd>{{ keys }}</kbd></div></section>
      </template>
      <template v-else-if="panel === 'pause'">
        <p>计时和播放已暂停，已输入的内容会保留。</p>
        <footer><button class="primary" @click="emit('close')">继续练习</button></footer>
      </template>
      <template v-else-if="panel === 'exit'">
        <p>{{ source?.lessonTitle }}</p>
        <div class="destinations">
          <button @click="emit('leave','home')">返回首页</button><button @click="emit('leave','articles')">返回课程列表</button>
          <button :disabled="first" @click="emit('leave','prev')">上一课</button><button :disabled="last" @click="emit('leave','next')">下一课</button>
        </div>
        <footer><button class="primary" @click="emit('close')">继续练习</button></footer>
      </template>
      <template v-else-if="panel === 'reset' || panel === 'shuffle'">
        <p>将清空本次输入和计时，从本课第一题重新开始。已保存的复习记录、生词和笔记会保留。</p>
        <footer><button @click="emit('close')">取消</button><button class="primary" @click="emit('reset')">{{ panel === 'reset' ? '重置本次进度' : '确认切换' }}</button></footer>
      </template>
      <template v-else-if="panel === 'report'">
        <strong>{{ sentence.text }}</strong><p>{{ sentence.translate }}</p>
        <div class="issues">
          <label v-for="name in ['音频','拼写','翻译','其他']" :key="name"><input v-model="issue" type="checkbox" :value="name">{{ name }}</label>
        </div>
        <textarea v-model="note" aria-label="补充说明" placeholder="补充说明（选填）" rows="4" />
        <p>{{ error || '仅追加到本句的本地笔记，不会上传。' }}</p>
        <footer><button class="primary" :disabled="busy || !source || (!note.trim() && !issue.length)" @click="report">保存到笔记</button></footer>
      </template>
      <template v-else>
        <div class="root"><button @click="emit('play')">{{ sentence.text }} <IconFluentSpeakerEdit20Regular /></button><p>{{ sentence.translate }}</p></div>
        <div class="branches">
          <div v-for="group in groups" :key="group.indexes[0]" class="branch">
            <small v-if="panel === 'tree'">{{ group.role ? $t('article_role_' + group.role) : '句中词语' }}</small>
            <div class="leaves">
              <button v-for="i in group.indexes" :key="i" :aria-pressed="selected === i" @click="selected = i; emit('word', sentence.words[i].word)">
                {{ sentence.words[i].word }}<small v-if="parts[i]">{{ $t('article_pos_' + parts[i]) }}</small>
              </button>
            </div>
          </div>
        </div>
        <div v-if="selectedWord" class="detail">
          <strong>{{ sentence.words[selected].word }}</strong> {{ metadata?.phonetic }}
          <p v-for="(trans,i) in metadata?.translations.slice(0,3)" :key="i">{{ trans.pos }} {{ trans.cn }}</p>
          <WordLearningActions :key="selected" :word="selectedWord" :source="source" />
        </div>
      </template>
    </dialog>
  </Teleport>
</template>

<style scoped lang="scss">
.practice-dialog {
  box-sizing: border-box;
  overflow-wrap: anywhere;
  margin: auto;
  width: min(92vw, 30rem);
  max-height: 85dvh;
  padding: clamp(0.85rem, 3vw, 1.5rem);
  border: 1px solid var(--color-item-border);
  border-radius: 1rem;
  color: var(--color-article);
  background: var(--color-reverse-white, white);
  box-shadow: 0 20px 70px #0c102126;
  font: 0.95rem/1.6 system-ui, sans-serif;
  &::backdrop { background: #11182745; backdrop-filter: blur(4px); }
  &.settings { width: min(92vw, 36rem); }
  &.tree, &.vocabulary { width: min(92vw, 52rem); }
  header, nav, footer, label, .key, .issues, .branches, .leaves { display: flex; gap: 0.6rem; align-items: center; }
  header, section label, .key { justify-content: space-between; }
  header { margin-bottom: 1.1rem; }
  h2 { margin: 0; font-size: 1.25rem; font-weight: 650; }
  p { margin: 0.45rem 0; opacity: 0.78; }
  nav, .issues, .branches, .leaves { flex-wrap: wrap; }
  nav { margin-bottom: 0.75rem; }
  button, select, textarea {
    color: inherit; background: transparent; border: 1px solid var(--color-item-border);
    padding: 0.45rem 0.8rem; border-radius: 0.55rem; font: inherit;
  }
  button, select, input { cursor: pointer; }
  button:disabled { opacity: 0.45; cursor: default; }
  button:hover:enabled, button[aria-pressed=true] { color: #9151eb; background: #9955ff10; border-color: #9955ff80; }
  button.primary { background: #8342dd; color: white; &:hover { background: #7132ca; color: white; } }
  button.close, nav button, .root button { border: 0; }
  button.close { font-size: 1.5rem; line-height: 1; }
  section label, .key { padding: 0.8rem 0; border-bottom: 1px solid var(--color-item-border); }
  input { accent-color: #8342dd; }
  input[type=checkbox] { width: 1.1rem; height: 1.1rem; }
  .destinations { display: grid; grid-template-columns: 1fr 1fr; gap: 0.7rem; }
  footer { justify-content: end; margin-top: 1.3rem; }
  .issues { margin: 1.1rem 0; }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; }
  .root, .branch { text-align: center; }
  .root button { font-size: 1.3rem; font-weight: 600; svg { display: inline; vertical-align: middle; } }
  .branches, .leaves { justify-content: center; }
  .branches { margin: 1.4rem 0; align-items: flex-start; }
  &.tree .branch { border-top: 1px solid #a492bc; position: relative;
    &::before { content: ''; position: absolute; bottom: 100%; left: 50%; height: 1rem; border-left: 1px solid #a492bc; }
  }
  small { display: block; opacity: 0.72; padding: 0.2rem; }
  .detail { padding-top: 1rem; border-top: 1px solid var(--color-item-border); }
}
</style>
