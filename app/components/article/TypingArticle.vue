<script setup lang="ts">
import { BaseButton, Toast, VolumeIcon } from '@/base'
import { openWordCollectPicker } from '@/core/hooks/useWordCollectPicker.ts'
import { usePlayBeep, usePlayKeyboardAudio } from '@/core/hooks/sound'
import ArticlePracticeDialog, { type PracticePanel } from './ArticlePracticeDialog.vue'
import ArticleModePicker from './ArticleModePicker.vue'
import ArticlePracticeKeyboard from './ArticlePracticeKeyboard.vue'
import ArticleSentenceAnswer from './ArticleSentenceAnswer.vue'
import ArticleSentenceDirectory from './ArticleSentenceDirectory.vue'
import ArticleStudyMode from './ArticleStudyMode.vue'
import SentenceLearningActions from '@/components/learning/SentenceLearningActions.vue'
import QuestionForm from './QuestionForm.vue'
import Space from './Space.vue'
import TypingWord from './TypingWord.vue'
import ClickableEnglishText from '@/components/word/ClickableEnglishText.vue'
import WordLookupPopover from '@/components/word/WordLookupPopover.vue'
import { articlePracticeModes } from '@/core/config/articlePractice'
import { closeWordLookup, lookupWord } from '@/core/hooks/useWordLookup.ts'
import { loadLessonMeanings } from '@/core/utils/articleLessonNotes'
import { articlePartsOfSpeech, articleWordKey, articleWordMetadata, loadArticlePronunciations, loadLocalArticleDictionary } from '@/core/utils/articleWordFeedback'
import { useBaseStore } from '@/core/stores/base'
import { usePracticeStore } from '@/core/stores/practice'
import { useRuntimeStore } from '@/core/stores/runtime'
import { useSettingStore } from '@/core/stores/setting'
import { toLearningSentence, useLearningStore } from '@/core/stores/learning'
import { getDefaultArticle, getDefaultWord } from '@/core/types'
import type { Article, ArticlePracticeMode, ArticleSentencePlayback, ArticleWord, Sentence, Word } from '@/core/types'
import { _dateFormat, _nextTick, isMobile, msToHourMinute, total } from '@/core/utils'
import { emitter, EventKey, useEvents } from '@/core/utils/eventBus'
import ContextMenu from '@imengyu/vue3-context-menu'
import '@imengyu/vue3-context-menu/lib/vue3-context-menu.css'
import nlp from 'compromise/three'
import { nanoid } from 'nanoid'
import { inject, nextTick, onMounted, onUnmounted, watch } from 'vue'

import { usePracticeArticlePersistence } from '@/core/composables/usePracticePersistence'
import { PracticeArticleWordType, ShortcutKey } from '@/core/types'
import type { PracticeArticleCache } from '@/core/utils/cache'

interface IProps {
  article: Article
  sectionIndex?: number
  sentenceIndex?: number
  wordIndex?: number
  stringIndex?: number
}

const props = withDefaults(defineProps<IProps>(), {
  article: () => getDefaultArticle(),
  sectionIndex: 0,
  sentenceIndex: 0,
  wordIndex: 0,
  stringIndex: 0,
})

const emit = defineEmits<{
  ignore: []
  wrong: [val: Word]
  play: [val: ArticleSentencePlayback]
  playWords: [words: string[]]
  stopAudio: []
  playArticleTextAudio: [
    val: {
      text: string
      start?: number
      end?: number
    },
  ]
  nextWord: [val: ArticleWord]
  complete: []
  switchLesson: [direction: number]
  resetSession: []
  pauseChange: [paused: boolean]
  next: []
  replay: []
}>()
const { t: $t } = useI18n()

let typeArticleRef = $ref<HTMLDivElement>()
let mobileInputRef = $ref<HTMLInputElement>()
let articleWrapperRef = $ref<HTMLInputElement>(null)
let sectionIndex = $ref(0)
let sentenceIndex = $ref(0)
let wordIndex = $ref(0)
let stringIndex = $ref(0)
let input = $ref('')
let wrong = $ref('')
//是否是输入空格
let isSpace = $ref(false)
let isEnd = $ref(false)
let sentenceReady = $ref(false)
let sentenceTyped = $ref(false)
let sentenceHadError = $ref(false)
let progressivePhase = $ref<'words' | 'sentence'>('words')
let stepWordReady = $ref(false)
let feedbackIndex = $ref(-1)
let pronunciations = $shallowRef<Map<string, string>>()
let directoryOpen = $ref(false)
let modePickerOpen = $ref(false)
let studyRef = $ref<InstanceType<typeof ArticleStudyMode>>()
let studySection = $ref(0)
let studySentence = $ref(0)
let hoverIndex = $ref({
  sectionIndex: -1,
  sentenceIndex: -1,
  wordIndex: -1,
})
let cursor = $ref({
  top: 0,
  left: 0,
})

const activeSentence = $computed(() => props.article.sections[sectionIndex]?.[sentenceIndex])
const sentenceCount = $computed(() => props.article.sections.reduce((count, section) => count + section.length, 0))

const playBeep = usePlayBeep()
const playKeyboardAudio = usePlayKeyboardAudio()

const store = useBaseStore()
const learning = useLearningStore()
const settingStore = useSettingStore()
const statStore = usePracticeStore()
const runtimeStore = useRuntimeStore()
const articlePersistence = usePracticeArticlePersistence()
const isMob = isMobile()
const studyMode = $computed(() => settingStore.articleStudyMode)
const displaySection = $computed(() => studyMode ? studySection : sectionIndex)
const displaySentence = $computed(() => studyMode ? studySentence : sentenceIndex)
const learningSentence = $computed(() => toLearningSentence(store.sbook, props.article, displaySection, displaySentence))
const currentLearningSkip = $computed(() => !studyMode && learningSentence && Boolean(learning.sentenceRecord(learningSentence)?.skippedAt))
const sentenceNumber = $computed(() =>
  props.article.sections.slice(0, displaySection).reduce((count, section) => count + section.length, 0) + displaySentence + 1
)
const focusedDictation = $computed(() => !studyMode && settingStore.dictation && !isEnd)
let panel = $ref<PracticePanel>()
let actions = $ref<InstanceType<typeof SentenceLearningActions>>()
let simple = $ref(false)
let footerHidden = $ref(false)
let peek = $ref<boolean>()
let shuffle = $ref<number[]>([])
const positions = $computed(() => props.article.sections.flatMap((list, section) =>
  list.map((_, sentence) => ({ section, sentence }))))
const practiceNumber = $computed(() =>
  focusedDictation && shuffle.length ? shuffle.indexOf(sentenceNumber - 1) + 1 : sentenceNumber)
const router = useRouter()
watch(() => settingStore.articleShowAnswer, () => { peek = undefined })
watch(() => panel, value => {
  emit('pauseChange', Boolean(value))
  emit('stopAudio')
  closeWordLookup()
  if (!value) void nextTick(focusPractice)
})
watch(() => focusedDictation, value => {
  if (!value) {
    panel = undefined
    simple = footerHidden = false
    shuffle = []
  }
})
watch(() => settingStore.ignoreSymbol, () => {
  if (!focusedDictation || !activeSentence || sentenceReady) return
  activeSentence.words.forEach(w => {
    if (w.type !== PracticeArticleWordType.Word || namePatterns.includes(normalize(w.word))) w.input = ''
  })
  if (!dictationIndexes.includes(wordIndex)) wordIndex = dictationIndexes[0] ?? 0
  positionAtInputWord()
  save()
})

function resetLesson() {
  if (panel === 'shuffle') {
    if (shuffle.length) shuffle = []
    else {
      const order = positions.map((_, i) => i)
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      if (order.length > 1 && order.every((v,i) => v === i)) order.push(order.shift()!)
      shuffle = order
    }
  }
  panel = undefined
  const first = positions[shuffle[0] ?? 0]
  if (!first) return
  emit('resetSession')
  jump(first.section, first.sentence, 0)
  void nextTick(startCurrentSentence)
  void savePracticeData()
}

const lessonKey = $computed(() => JSON.stringify([store.sbook.id, props.article.id, store.sbook.lastLearnIndex]))
// Retain unfinished drafts while navigating between lessons in the same practice window.
const suspended = new Map<string, PracticeArticleCache>()
async function leaveLesson(destination: 'home' | 'articles' | 'prev' | 'next') {
  clearTimeout(saveTimer)
  await savePracticeData()
  panel = undefined
  if (document.fullscreenElement) await document.exitFullscreen()
  if (destination === 'prev' || destination === 'next') {
    suspended.set(lessonKey, currentCache())
    emit('switchLesson', destination === 'prev' ? -1 : 1)
  } else await router.push(destination === 'articles' ? '/articles' : '/words')
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    focusPractice()
  } catch {
    Toast.warning('当前窗口无法切换全屏')
  }
}
function togglePreview() {
  if (sentenceReady) restartSentence()
  else peek = !answerRevealed
}
function previousQuestion() {
  if (previousSentence) selectSentence(previousSentence.section, previousSentence.sentence)
}
function practiceShortcut(event: KeyboardEvent) {
  if (!focusedDictation || modePickerOpen || directoryOpen || event.isComposing || event.metaKey) return
  const key = (event.ctrlKey ? 'Ctrl+' : '') + (event.altKey ? 'Alt+' : '') + (event.shiftKey ? 'Shift+' : '') + event.code
  if (panel) {
    if (key === 'Escape' || (key === 'Ctrl+KeyP' && panel === 'pause') || (key === 'Ctrl+Comma' && panel === 'settings')) {
      event.stopImmediatePropagation()
      event.preventDefault()
      if (!event.repeat) panel = undefined
    } else if (!(event.target instanceof Element && event.target.closest('dialog.practice-dialog'))) {
      event.stopImmediatePropagation()
    }
    return
  }
  if (event.target instanceof Element && event.target.closest('textarea,select,dialog,[contenteditable=true],input:not(.mobile-input)')) return
  if (key === 'Escape' && (document.fullscreenElement || document.querySelector('.word-lookup-popover'))) return
  if (!event.ctrlKey && !event.altKey && !event.shiftKey && key !== 'Escape') return
  const handlers: Record<string, () => void> = {
    'Ctrl+Comma': () => { panel = 'settings' },
    'Ctrl+KeyP': () => { panel = 'pause' },
    'Ctrl+Quote': play,
    'Ctrl+Shift+Quote': playWords,
    'Alt+Quote': () => { if (activeSentence?.words[wordIndex]) playLessonWord(activeSentence.words[wordIndex].word) },
    'Shift+ArrowLeft': previousQuestion,
    'Shift+ArrowRight': () => nextSentence(),
    'Ctrl+KeyM': () => actions?.toggleSkip(),
    'Alt+KeyN': () => { panel = 'vocabulary' },
    'Ctrl+KeyJ': () => { simple = footerHidden = false; void actions?.edit() },
    'Ctrl+Shift+Digit1': openLearningContent,
    'Ctrl+Shift+Digit2': () => { panel = 'tree' },
    'Ctrl+KeyG': () => { modePickerOpen = true },
    'Ctrl+Shift+KeyB': () => { footerHidden = !footerHidden },
    'Ctrl+Shift+KeyX': () => { simple = !simple },
    'Ctrl+Semicolon': togglePreview,
    'Ctrl+Enter': () => { panel = 'reset' },
    Escape: () => { if (simple) simple = false; else panel = 'exit' },
  }
  const action = handlers[key]
  if (!action) return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (!event.repeat) action()
}
const elapsedTime = $computed(() => {
  const seconds = Math.floor(statStore.spend / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
})
const previousSentence = $computed(() => {
  if (!focusedDictation) return
  if (shuffle.length) {
    for (let i = practiceNumber - 2; i >= 0; i--) {
      const pos = positions[shuffle[i]]
      if (!sentenceIsSkipped(pos.section, pos.sentence)) return pos
    }
    return
  }
  for (let i = sectionIndex; i >= 0; i--) {
    const start = i === sectionIndex ? sentenceIndex - 1 : props.article.sections[i].length - 1
    for (let j = start; j >= 0; j--) {
      if (!sentenceIsSkipped(i, j)) return { section: i, sentence: j }
    }
  }
})
const answerRevealed = $computed(() => focusedDictation && (peek ?? settingStore.articleShowAnswer))
const typingMode = $computed(() => {
  if (settingStore.dictation) return settingStore.translate ? 'translation' : 'listening'
  return settingStore.articleProgressive ? 'progressive' : 'follow'
})
const practiceMode = $computed<ArticlePracticeMode>(() => studyMode || typingMode)
const modeLabel = $computed(() => {
  const mode = articlePracticeModes[practiceMode]
  return $t(mode.title, mode.label)
})
const progressive = $computed(() => typingMode === 'progressive' && !isEnd)
const wordStage = $computed(() => progressive && progressivePhase === 'words')
const confirmationReady = $computed(() => stepWordReady || sentenceReady)
const practiceWordIndexes = $computed(() =>
  activeSentence?.words.flatMap((word, index) =>
    word.type === PracticeArticleWordType.Word && !isSkipped(word) ? [index] : []
  ) ?? []
)
let rejectedSlots = $ref<number[]>([])
let correctionTimer: ReturnType<typeof setTimeout> | undefined
function cancelCorrection() {
  clearTimeout(correctionTimer)
  rejectedSlots = []
}
const dictationIndexes = $computed(() => activeSentence?.words.flatMap((word, i) => isSkipped(word) ? [] : [i]) ?? [])
const dictationWordsTyped = $computed(() => focusedDictation && activeSentence
  ? practiceWordIndexes.filter(index => {
    const word = activeSentence.words[index]
    return Boolean(word.input.length)
  }).length
  : 0)
const sentencePartsOfSpeech = $computed(() => activeSentence ? articlePartsOfSpeech(activeSentence) : [])
const wordStepLabel = $computed(() => practiceWordIndexes[practiceWordIndexes.length - 1] === wordIndex
  ? $t('article_progressive_start_sentence', 'Type the full sentence')
  : $t('article_progressive_next_word', 'Next word'))
const feedback = $computed(() => {
  const word = activeSentence?.words[feedbackIndex]
  if (!word || word.input?.length !== word.word.length) return
  const key = articleWordKey(word.word)
  const entry = props.article.newWords?.find(item => articleWordKey(item.word) === key)
  const metadata = articleWordMetadata(word, entry, settingStore.soundType, pronunciations)
  return {
    word: word.word,
    ...metadata,
    partOfSpeech: sentencePartsOfSpeech[feedbackIndex],
    dictionaryPos: metadata.translations.map(meaning => meaning.pos).filter(Boolean).join(' / '),
  }
})
const keyboardOpen = $computed(() => !studyMode && settingStore.articlePracticeKeyboard && !!activeSentence && !isEnd)

function currentCache(): PracticeArticleCache {
  return {
    practiceData: {
      lessonKey,
      sectionIndex,
      sentenceIndex,
      wordIndex,
      sentenceReady,
      sentenceTyped,
      sentenceHadError,
      ...(shuffle.length && { shuffle: shuffle.slice() }),
      ...(focusedDictation && activeSentence && { drafts: activeSentence.words.map(word => word.input) }),
      ...(progressive && { progressivePhase, progressiveReady: confirmationReady }),
    },
    statStoreData: { ...statStore.$state },
  }
}
const savePracticeData = async () => {
  if (runtimeStore.globalLoading || isEnd) return
  runtimeStore.globalLoading = true
  try {
    await articlePersistence.save(currentCache())
  } finally {
    runtimeStore.globalLoading = false
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void savePracticeData(), 1500)
}

watch([() => sectionIndex, () => sentenceIndex, () => wordIndex, () => progressivePhase, () => confirmationReady], ([a, b, c]) => {
  if (a !== 0 || b !== 0 || c !== 0 || progressive || sentenceReady) {
    save()
  }
})

watch([() => sectionIndex, () => sentenceIndex, () => wordIndex, () => stringIndex], ([a, b, c]) => {
  checkCursorPosition(a, b, c)
})

watch(() => confirmationReady, () => checkTranslateLocation().then(() => checkCursorPosition()))
watch(() => !!feedback, () => {
  void checkTranslateLocation().then(() => checkCursorPosition())
})

// watch(() => props.article.id, init, {immediate: true})

watch([() => settingStore.translate, () => focusedDictation, () => keyboardOpen, () => progressive], () => {
  checkTranslateLocation().then(() => checkCursorPosition())
})

watch(() => typingMode, (mode, previous) => {
  hideSentence()
  if (isEnd || studyMode) return
  if (mode === 'progressive' || previous === 'progressive' || mode === 'follow' || previous === 'follow') {
    restartSentence()
  } else {
    emit('stopAudio')
    if (mode === 'listening') playCurrentSentence()
  }
})

function resetStudyPosition() {
  studySection = activeSentence ? sectionIndex : props.article.sections.findIndex(section => section.length > 0)
  studySentence = activeSentence ? sentenceIndex : 0
}

watch(() => studyMode, (mode, previous) => {
  emit('stopAudio')
  closeWordLookup()
  if (mode && !previous) resetStudyPosition()
  if (!mode) {
    void checkTranslateLocation().then(() => checkCursorPosition())
    if (sentenceIsSkipped()) void nextSentence(false)
    else if (typingMode === 'listening') playCurrentSentence()
  }
})

watch(() => !!activeSentence, async hasSentence => {
  if (hasSentence && !pronunciations && import.meta.client) {
    pronunciations = await loadArticlePronunciations()
  }
}, { immediate: true })

watch(() => keyboardOpen, open => {
  if (open) mobileInputRef?.blur()
})

watch([() => directoryOpen, () => modePickerOpen], ([directory, picker], [wasDirectory]) => {
  if (directory || picker) return
  _nextTick(() => {
    if (wasDirectory && currentLearningSkip) void nextSentence(false)
    else focusMobileInput()
  })
})

watch(
  () => isEnd,
  n => {
    if (n) {
      _nextTick(() => {
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: 'smooth',
        })
      })
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }
)

async function init() {
  if (!props.article.id) return
  clearTimeout(saveTimer)
  const key = lessonKey
  emit('stopAudio')
  directoryOpen = false
  shuffle = []
  hideSentence()
  isEnd = false
  resetSentenceInput()
  const cached = await articlePersistence.load()
  const d = cached && (!cached.practiceData.lessonKey || cached.practiceData.lessonKey === key)
    ? cached : suspended.get(key)
  await learning.load().catch(() => Toast.error($t('learning_storage_error', 'The learning library could not be saved or loaded.')))
  if (key !== lessonKey) return
  suspended.delete(key)
  if (d) {
    restorePosition(d.practiceData)
    statStore.$patch(d.statStoreData)
  } else {
    wrong = input = ''
    sectionIndex = 0
    sentenceIndex = 0
    wordIndex = 0
    stringIndex = 0
    //todo 这在直接修改不太合理
    props.article.sections.map(v => {
      v.map(w => {
        w.words.map(s => {
          s.input = ''
        })
      })
    })
    positionAtInputWord()
    window.scrollTo({ top: 0 })
  }
  resetStudyPosition()
  if (cached && cached !== d) void savePracticeData()
  if (!studyMode) _nextTick(startCurrentSentence)
  checkTranslateLocation().then(() => checkCursorPosition())
  focusMobileInput()
}

function checkCursorPosition(a = sectionIndex, b = sentenceIndex, c = wordIndex) {
  // console.log('checkCursorPosition')
  _nextTick(() => {
    if (focusedDictation) return
    // 选中目标元素
    const currentWord = document.querySelector(
      `.section:nth-of-type(${a + 1}) .sentence:nth-of-type(${b + 1}) .word:nth-of-type(${c + 1})`
    )
    if (currentWord) {
      // 在 currentWord 内找 .word-end
      const end = currentWord.querySelector('.word-end') ?? currentWord
      if (end) {
        // 获取 articleWrapper 的位置
        const articleRect = articleWrapperRef?.getBoundingClientRect()
        if (!articleRect || !end.getClientRects().length) return
        const endRect = end.getBoundingClientRect()
        const dock = keyboardOpen ? document.getElementById('article-practice-keyboard-dock') : null
        const visibleBottom = dock?.getBoundingClientRect().top ?? window.innerHeight
        // 判断元素是否在视口内
        const isInViewport = endRect.top >= 0 && endRect.bottom <= visibleBottom
        if (isInViewport) {
          // 如果在视口内且位置大于屏幕的0.7高度，就滚动屏幕的1/3
          if (!dock && endRect.y > window.innerHeight * 0.7) {
            window.scrollTo({
              top: document.documentElement.scrollTop + window.innerHeight * 0.3,
              behavior: 'smooth',
            })
          }
        } else {
          // 如果不在视口内，滚动到屏幕中间
          window.scrollTo({
            top: document.documentElement.scrollTop + endRect.top - visibleBottom / 2,
            behavior: 'smooth',
          })
        }
        // 计算相对位置
        cursor = {
          top: endRect.top - articleRect.top,
          left: endRect.left - articleRect.left,
        }
      }
    }
  })
}

function checkTranslateLocation() {
  // console.log('checkTranslateLocation')
  return new Promise<void>(resolve => {
    if (isMob || studyMode || progressive || focusedDictation || !settingStore.translate) {
      resolve()
      return
    }
    _nextTick(() => {
      let articleRect = articleWrapperRef?.getBoundingClientRect()
      if (!articleRect) return resolve()
      props.article.sections.map((v, i) => {
        v.map((w, j) => {
          let location = i + '-' + j
          let wordClassName = `.word${location}`
          let word = document.querySelector(wordClassName)
          let translateClassName = `.translate${location}`
          let translate: HTMLDivElement = document.querySelector(translateClassName)
          if (!word || !translate) return
          let wordRect = word.getBoundingClientRect()

          translate.style.opacity = '1'
          translate.style.top = wordRect.top - articleRect.top + 24 + 'px'
          // @ts-ignore
          translate.firstChild.style.width = wordRect.left - articleRect.left + 'px'
          // console.log(word, wordRect.left - articleRect.left)
          // console.log('word-wordRect', wordRect)
        })
      })
      resolve()
    }, 300)
  })
}

function focusMobileInput() {
  if (!isMob || studyMode || keyboardOpen || directoryOpen || modePickerOpen || isEnd || !activeSentence) return
  mobileInputRef?.focus({ preventScroll: true })
}

function focusPractice() {
  if (isMob && !keyboardOpen) focusMobileInput()
  else typeArticleRef?.focus({ preventScroll: true })
}

function typeCharacter(char: string) {
  if (!char) return
  const code = char === ' ' ? 'Space' : char === '\n' ? 'Enter' : `Key${char.toUpperCase()}`
  const fakeEvent = {
    key: char,
    code,
    preventDefault() {},
    stopPropagation() {},
  } as unknown as KeyboardEvent
  onTyping(fakeEvent)
}

function handleMobileInput(event: Event) {
  if (!isMob) return
  const target = event.target as HTMLInputElement
  const value = target?.value ?? ''
  if (!value) return
  for (const char of value) {
    typeCharacter(char)
  }
  target.value = ''
}

function handleMobileBeforeInput(event: InputEvent) {
  if (!isMob) return
  if (event.inputType === 'deleteContentBackward') {
    event.preventDefault()
    del()
  }
}

const normalize = (s: string) => s.toLowerCase().trim()
const namePatterns = $computed(() => {
  return Array.from(
    new Set(
      (props.article?.nameList ?? [])
        .map(normalize)
        .filter(Boolean)
        .map(s => s.split(/\s+/).filter(Boolean))
        .flat()
        .concat(['Mr', 'Mrs', 'Ms', 'Dr', 'Miss'].map(normalize))
    )
  )
})

function isSkipped(word: ArticleWord) {
  return settingStore.ignoreSymbol && (
    word.type !== PracticeArticleWordType.Word || namePatterns.includes(normalize(word.word))
  )
}

function nextInputWordIndex(from: number) {
  return activeSentence?.words.findIndex((word, index) => index >= from && !isSkipped(word)) ?? -1
}

function fillWord(word: ArticleWord) {
  const prefix = word.input ?? ''
  word.input = prefix + word.word.slice(prefix.length)
}

function resetSentenceInput() {
  cancelCorrection()
  peek = undefined
  progressivePhase = 'words'
  sentenceReady = stepWordReady = isSpace = false
  input = wrong = ''
  stringIndex = wordIndex = 0
  feedbackIndex = -1
  sentenceTyped = sentenceHadError = false
}

function positionAtInputWord() {
  if (!activeSentence) return
  if (wordStage) {
    const firstWord = practiceWordIndexes.find(index => index >= wordIndex)
    if (firstWord !== undefined) {
      wordIndex = firstWord
      return
    }
    progressivePhase = 'sentence'
    wordIndex = 0
  }
  const words = activeSentence.words
  const target = nextInputWordIndex(wordIndex)
  words.slice(wordIndex, target < 0 ? words.length : target).forEach(fillWord)
  if (target >= 0) {
    wordIndex = target
  } else {
    wordIndex = Math.max(0, words.length - 1)
    stringIndex = words[wordIndex]?.word.length ?? 0
    sentenceReady = true
  }
}

function startCurrentSentence() {
  if (sentenceIsSkipped()) {
    void nextSentence(false)
  } else if (sentenceReady && !focusedDictation && settingStore.articleAutoAdvanceSentence) {
    void nextSentence()
  } else {
    playCurrentSentence()
  }
}

function sentenceIsSkipped(i = sectionIndex, j = sentenceIndex) {
  const entry = toLearningSentence(store.sbook, props.article, i, j)
  return Boolean(entry && learning.sentenceRecord(entry)?.skippedAt)
}

function playCurrentSentence(handle = false) {
  if (!activeSentence || studyMode || (!handle && (typingMode === 'translation' || (focusedDictation && !settingStore.articleAutoListen)))) return
  emit('play', { sentence: activeSentence, handle, repeats: focusedDictation ? settingStore.articleRepeats : 1, dictation: typingMode !== 'follow' })
}

let isTyping = false
//专用锁，因为这个方法父级要调用
let lock = false

async function nextSentence(completed = sentenceReady) {
  if (studyMode) return studyRef?.move(1)
  if (lock || isEnd || !activeSentence) return
  lock = true
  try {
    if (completed && sentenceTyped && learningSentence) {
      void learning.recordPractice(learningSentence, sentenceHadError)
        .catch(() => Toast.error($t('learning_storage_error', 'The learning library could not be saved or loaded.')))
    }
    emit('stopAudio')
    hideSentence()
    do {
      activeSentence.words.forEach(fillWord)
      resetSentenceInput()
      if (shuffle.length) {
        const next = positions[shuffle[practiceNumber]]
        sectionIndex = next?.section ?? props.article.sections.length
        sentenceIndex = next?.sentence ?? 0
        activeSentence?.words.forEach(word => { word.input = '' })
      } else {
        sentenceIndex++
        while (props.article.sections[sectionIndex] && !activeSentence) {
          sectionIndex++
          sentenceIndex = 0
        }
      }
      if (!activeSentence) {
        isEnd = true
        runtimeStore.globalLoading = true
        try {
          await articlePersistence.clear()
        } finally {
          runtimeStore.globalLoading = false
        }
        emit('complete')
        return
      }
      positionAtInputWord()
    } while (sentenceIsSkipped() || (sentenceReady && settingStore.articleAutoAdvanceSentence))

    playCurrentSentence()
    void checkTranslateLocation().then(() => checkCursorPosition())
  } finally {
    lock = false
    focusMobileInput()
  }
}

function completeWord(target = nextInputWordIndex(wordIndex + 1)) {
  if (!activeSentence) return
  isSpace = false
  wrong = ''
  if (target < 0) {
    if (settingStore.articleAutoAdvanceSentence) {
      void nextSentence(true)
    } else {
      sentenceReady = true
    }
    return
  }
  activeSentence.words.slice(wordIndex + 1, target).forEach(fillWord)
  wordIndex = target
  input = ''
  stringIndex = 0
  emit('nextWord', activeSentence.words[wordIndex])
}

function confirmSentence() {
  if (stepWordReady && wordStage && activeSentence) {
    const nextWord = practiceWordIndexes.find(index => index > wordIndex)
    stepWordReady = false
    feedbackIndex = -1
    stringIndex = 0
    input = wrong = ''
    if (nextWord !== undefined) {
      wordIndex = nextWord
    } else {
      progressivePhase = 'sentence'
      wordIndex = 0
      activeSentence.words.forEach(word => { word.input = '' })
      positionAtInputWord()
      playCurrentSentence()
    }
    focusMobileInput()
    return
  }
  if (sentenceReady) void nextSentence()
}

function moveDraft(direction: number) {
  if (sentenceReady || rejectedSlots.length) return
  const target = dictationIndexes[dictationIndexes.indexOf(wordIndex) + direction]
  if (target !== undefined) wordIndex = target
}

function matchesDraft(word: ArticleWord) {
  return settingStore.ignoreCase ? normalize(word.input) === normalize(word.word) : word.input === word.word
}

function submitDraft() {
  if (!activeSentence || rejectedSlots.length) return
  if (sentenceReady) return confirmSentence()
  const words = activeSentence.words
  const errors = dictationIndexes.filter(i => words[i].input && !matchesDraft(words[i]))
  if (errors.length) {
    sentenceHadError = true
    rejectedSlots = errors
    errors.forEach(i => { if (words[i].type === PracticeArticleWordType.Word) emit('wrong', words[i]) })
    correctionTimer = setTimeout(() => {
      errors.forEach(i => { words[i].input = '' })
      wordIndex = errors[0]
      rejectedSlots = []
      save()
    }, 420)
    return
  }
  const empty = dictationIndexes.find(i => !words[i].input)
  if (empty !== undefined) {
    wordIndex = empty
    return
  }
  practiceWordIndexes.forEach(i => emit('nextWord', words[i]))
  sentenceReady = true
  if (settingStore.articleReadAnswer) playCurrentSentence(true)
  save()
}

function confirmWithEnter(e: KeyboardEvent) {
  if (panel) return true
  if (focusedDictation && !modePickerOpen && !directoryOpen && !e.ctrlKey && !e.metaKey && !e.altKey && ['ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault()
    moveDraft(e.key === 'ArrowLeft' ? -1 : 1)
    return true
  }
  if (studyMode || modePickerOpen || directoryOpen || isEnd || !activeSentence || e.key !== 'Enter' || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false
  if (!confirmationReady && !focusedDictation && !progressive && !keyboardOpen) return false
  e.preventDefault()
  if (!e.repeat) focusedDictation ? submitDraft() : confirmSentence()
  return true
}

function onTyping(e: KeyboardEvent) {
  if (lock || panel || studyMode || isEnd || modePickerOpen || directoryOpen || !activeSentence || currentLearningSkip || e.isComposing) return
  if (focusedDictation) {
    if (rejectedSlots.length) return
    if (e.code === 'Enter') return submitDraft()
    if (e.code === 'Space') {
      e.preventDefault()
      if (e.repeat) return
      if (sentenceReady) confirmSentence()
      else if (settingStore.articleSpaceSubmit && wordIndex === dictationIndexes.at(-1)) submitDraft()
      else moveDraft(1)
      return
    }
    if (sentenceReady) return
    if (e.code === 'Backspace') return del()
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      playKeyboardAudio()
      activeSentence.words[wordIndex].input += e.key
      sentenceTyped = true
      save()
    }
    return
  }
  if (e.code === 'Backspace') return del()
  if (confirmationReady) {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault()
      if (!e.repeat) confirmSentence()
    }
    return
  }
  if (isTyping || e.key.length !== 1) return
  isTyping = true
  e.preventDefault()
  try {
    wrong = ''

    if (isSpace) {
      completeWord()
      if (e.code !== 'Space') {
        // 保持允许省略词间空格的输入方式。
        isTyping = false
        return onTyping(e)
      }
    } else {
      const currentWord = activeSentence.words[wordIndex]
      const letter = e.key
      const expected = currentWord.word[stringIndex]
      const isRight = settingStore.ignoreCase ? expected.toLowerCase() === letter.toLowerCase() : expected === letter

      if (!isRight) {
        wrong = letter
        if (currentWord.type === PracticeArticleWordType.Word) {
          sentenceHadError = true
          emit('wrong', currentWord)
        }
        playBeep()
        return
      }

      input += letter
      currentWord.input = input
      stringIndex++
      if (!wordStage) sentenceTyped = true
      //单词输入完毕
      if (!currentWord.word[stringIndex]) {
        input = ''
        if (currentWord.type === PracticeArticleWordType.Word) feedbackIndex = wordIndex
        if (wordStage) {
          stepWordReady = true
        } else {
          const target = nextInputWordIndex(wordIndex + 1)
          if (currentWord.nextSpace && target >= 0) {
            isSpace = true
          } else {
            completeWord(target)
          }
        }
      }
    }
    playKeyboardAudio()
  } catch (e) {
    //todo 上报
    articlePersistence.clear()
    init()
  } finally {
    isTyping = false
  }
}

function play() {
  if (studyMode) studyRef?.play()
  else playCurrentSentence(true)
}

function playWords() {
  const words = activeSentence?.words
    .filter(word => word.type !== PracticeArticleWordType.Symbol)
    .map(word => word.word) ?? []
  if (words.length) emit('playWords', words)
}

function selectMode(mode: ArticlePracticeMode) {
  if (mode === 'listening-review' || mode === 'speaking' || mode === 'reading') {
    settingStore.articleStudyMode = mode
    mobileInputRef?.blur()
    return
  }

  settingStore.articleStudyMode = null
  const dictation = mode === 'translation' || mode === 'listening'
  if (dictation) settingStore.translate = mode === 'translation'
  settingStore.articleProgressive = mode === 'progressive'
  settingStore.dictation = dictation
  void nextTick(focusPractice)
}

function restartSentence() {
  if (lock || !activeSentence || isEnd) return
  emit('stopAudio')
  hideSentence()
  activeSentence.words.forEach(word => { word.input = '' })
  resetSentenceInput()
  positionAtInputWord()
  playCurrentSentence()
  save()
  void checkTranslateLocation().then(() => checkCursorPosition())
  focusPractice()
}

function selectSentence(i: number, j: number) {
  if (!props.article.sections[i]?.[j] || lock) return
  if (studyMode) {
    emit('stopAudio')
    closeWordLookup()
    studySection = i
    studySentence = j
    return
  }
  if (isEnd) return
  if (sentenceIsSkipped(i, j)) return
  jump(i, j, 0)
  playCurrentSentence()
  save()
  void checkTranslateLocation().then(() => checkCursorPosition())
  void nextTick(focusPractice)
}

function openLearningContent() {
  studyRef?.pauseForOverview()
  emit('stopAudio')
  closeWordLookup()
  directoryOpen = true
}

function playLessonSentence(sentence: Sentence) {
  emit('play', { sentence, handle: true, dictation: true })
}

function playLessonWord(word: string) {
  emit('playWords', [word])
}

function toggleKeyboard() {
  settingStore.articlePracticeKeyboard = !settingStore.articlePracticeKeyboard
  void nextTick(focusPractice)
}

function playArticleTitleAudio() {
  emit('playArticleTextAudio', { text: props.article?.title ?? '' })
}

function playArticleQuestionAudio() {
  if (!props.article?.question?.text) return
  emit('playArticleTextAudio', {
    text: props.article.question.text,
    start: props.article.question.start,
    end: props.article.question.end,
  })
}

function playArticleQuoteAudio() {
  if (!props.article?.quote?.text) return
  emit('playArticleTextAudio', {
    text: props.article.quote.text,
    start: props.article.quote.start,
    end: props.article.quote.end,
  })
}

function del() {
  if (lock || studyMode || isEnd || modePickerOpen || directoryOpen || !activeSentence) return
  if (focusedDictation) {
    if (!sentenceReady && !rejectedSlots.length) {
      const word = activeSentence.words[wordIndex]
      if (!word.input) return moveDraft(-1)
      word.input = word.input.slice(0, -1)
      save()
    }
    return
  }
  if (wordStage) {
    if (wrong) {
      wrong = ''
    } else if (stringIndex > 0) {
      stepWordReady = false
      stringIndex--
      const word = activeSentence.words[wordIndex]
      input = word.input = word.input.slice(0, stringIndex)
    }
    return
  }
  if (sentenceReady) {
    const words = activeSentence.words
    let previous = Math.min(wordIndex, words.length - 1)
    while (previous >= 0 && isSkipped(words[previous])) previous--
    if (previous < 0) return
    wordIndex = previous
    words.slice(wordIndex + 1).forEach(word => {
      word.input = ''
    })
    stringIndex = words[wordIndex].word.length
    sentenceReady = false
  }
  if (wrong) {
    wrong = ''
  } else {
    if (isEnd) return
    if (isSpace) {
      isSpace = false
    }
    let endSentence = false
    let endWord = false
    let endString = false
    if (stringIndex === 0) {
      if (wordIndex === 0) {
        if (focusedDictation || progressive) return
        if (sentenceIndex === 0) {
          if (sectionIndex === 0) {
            return
          } else {
            endSentence = endString = endWord = true
            sectionIndex--
          }
        } else {
          endString = endWord = true
          sentenceIndex--
        }
      } else {
        endString = true
        wordIndex--
      }
    } else stringIndex--
    let currentSection = props.article.sections[sectionIndex]
    if (endSentence) sentenceIndex = currentSection.length - 1
    let currentSentence = currentSection[sentenceIndex]
    if (endWord) wordIndex = currentSentence.words.length - 1
    let currentWord: ArticleWord = currentSentence.words[wordIndex]
    if (endString) {
      checkTranslateLocation()
      if (currentWord.nextSpace) {
        isSpace = true
        stringIndex = currentWord.word.length
      } else {
        stringIndex = currentWord.word.length - 1
      }
    }
    input = currentWord.input = currentWord.input.slice(0, stringIndex)
    checkCursorPosition()
    focusMobileInput()
  }
}

function onArticleWordClick(e: MouseEvent, wordText: string) {
  lookupStudyWord(e, wordText)
}

function lookupStudyWord(e: MouseEvent, wordText: string) {
  const key = articleWordKey(wordText)
  const word = props.article.newWords?.find(item => articleWordKey(item.word) === key)
  const entry = word ?? loadLocalArticleDictionary().then(async dictionary => {
    const known = dictionary.get(key)
    if (known) return known
    const meanings = (await loadLessonMeanings()).get(key)
    if (!meanings?.length) return
    return getDefaultWord({
      word: wordText,
      phonetic1: pronunciations?.get(key)?.split(',')[0]?.replace(/^\/|\/$/g, '') ?? '',
      trans: meanings.map(([pos, cn]) => ({ pos, cn })),
    })
  })
  void lookupWord(e, wordText, text => emit('playWords', [text]), entry, learningSentence)
}

function showSentence(i1: number = sectionIndex, i2: number = sentenceIndex, i3: number = wordIndex) {
  if (focusedDictation && arguments.length) return
  hoverIndex = { sectionIndex: i1, sentenceIndex: i2, wordIndex: i3 }
}

function hideSentence() {
  hoverIndex = { sectionIndex: -1, sentenceIndex: -1, wordIndex: -1 }
}

function jump(i: number, j: number, w: number, phase: typeof progressivePhase = 'words') {
  if (!props.article.sections[i]?.[j]) {
    i = j = w = 0
  }
  sectionIndex = i
  sentenceIndex = j
  emit('stopAudio')
  hideSentence()
  resetSentenceInput()
  progressivePhase = phase
  wordIndex = Math.max(0, Math.min(w, activeSentence?.words.length ?? 0))
  isEnd = false
  props.article.sections.map((v, i) => {
    v.map((w, j) => {
      w.words.map((v, k) => {
        if (i < sectionIndex || (i === sectionIndex && (j < sentenceIndex || (j === sentenceIndex && k < wordIndex)))) {
          v.input = v.word
        } else {
          v.input = ''
        }
      })
    })
  })
  positionAtInputWord()
}

function restorePosition(data: PracticeArticleCache['practiceData']) {
  const order = data.shuffle
  shuffle = focusedDictation && order?.length === sentenceCount && new Set(order).size === sentenceCount &&
    order.every(i => Number.isInteger(i) && i >= 0 && i < sentenceCount) ? order.slice() : []
  const { sectionIndex: i = 0, sentenceIndex: j = 0, wordIndex: w = 0 } = data
  jump(i, j, progressive && !data.progressivePhase ? 0 : w, data.progressivePhase)
  if (sectionIndex !== i || sentenceIndex !== j || (progressive && !data.progressivePhase)) return
  sentenceTyped = data.sentenceTyped ?? false
  sentenceHadError = data.sentenceHadError ?? false
  if (focusedDictation && activeSentence && data.drafts?.length === activeSentence.words.length) {
    activeSentence.words.forEach((word, index) => { word.input = data.drafts![index] })
    sentenceReady = Boolean(data.sentenceReady && dictationIndexes.every(i => matchesDraft(activeSentence.words[i])))
    return
  }
  if (!(progressive ? data.progressiveReady : data.sentenceReady) || wordIndex !== w) return
  const word = activeSentence?.words[wordIndex]
  if (word) {
    fillWord(word)
    stringIndex = word.word.length
    if (word.type === PracticeArticleWordType.Word && !isSkipped(word)) feedbackIndex = wordIndex
  }
  if (wordStage) stepWordReady = true
  else sentenceReady = true
}

function applyPracticeCache(cache: PracticeArticleCache) {
  if (!cache?.practiceData) return
  if (cache.practiceData.lessonKey && cache.practiceData.lessonKey !== lessonKey) return
  statStore.$patch(cache.statStoreData ?? {})
  restorePosition(cache.practiceData)
  _nextTick(() => {
    if (!studyMode) startCurrentSentence()
    checkTranslateLocation().then(() => checkCursorPosition())
    focusMobileInput()
  })
}

function onContextMenu(e: MouseEvent, sentence: Sentence, i, j, w) {
  if (focusedDictation) {
    e.preventDefault()
    return
  }
  const selectedText = window.getSelection().toString()
  console.log(selectedText)
  //prevent the browser's default menu
  e.preventDefault()
  //show your menu
  ContextMenu.showContextMenu({
    x: e.x,
    y: e.y,
    items: [
      {
        label: $t('collect_word'),
        onClick: () => {
          let word = props.article.sections[i][j].words[w]
          let text = word.word
          let doc = nlp(text)
          // 优先判断是不是动词
          if (doc.verbs().found) {
            text = doc.verbs().toInfinitive().text()
          }
          // 如果是名词（复数 → 单数）
          if (doc.nouns().found) {
            text = doc.nouns().toSingular().text()
          }
          if (!text.length) text = word.word
          setTimeout(() => {
            openWordCollectPicker(getDefaultWord({ word: text, id: nanoid() }), { x: e.x, y: e.y })
          },300)
        },
      },
      {
        label: $t('copy'),
        children: [
          {
            label: $t('copy_sentence'),
            onClick: () => {
              navigator.clipboard.writeText(sentence.text).then(r => {
                Toast.success($t('copied'))
              })
            },
          },
          {
            label: $t('copy_word'),
            onClick: () => {
              let word = props.article.sections[i][j].words[w]
              navigator.clipboard.writeText(word.word).then(r => {
                Toast.success($t('copied'))
              })
            },
          },
        ],
      },
      {
        label: $t('start_from_here'),
        onClick: () => {
          jump(i, j, w + 1)
          startCurrentSentence()
        },
      },
      {
        label: $t('play_sentence'),
        onClick: () => {
          emit('play', { sentence: sentence, handle: true })
        },
      },
      {
        label: $t('grammar_analysis'),
        onClick: () => {
          navigator.clipboard.writeText(sentence.text).then(r => {
            Toast.success($t('copied_open_grammar'))
            setTimeout(() => {
              window.open('https://enpuz.com/')
            }, 1000)
          })
        },
      },
      {
        label: $t('youdao_translate'),
        children: [
          {
            label: $t('translate_word'),
            onClick: () => {
              let word = props.article.sections[i][j].words[w]
              window.open(`https://www.youdao.com/result?word=${word.word}&lang=en`, '_blank')
            },
          },
          {
            label: $t('translate_sentence'),
            onClick: () => {
              window.open(`https://www.youdao.com/result?word=${sentence.text}&lang=en`, '_blank')
            },
          },
        ],
      },
    ],
  })
}

onMounted(() => {
  window.addEventListener('keydown', practiceShortcut, true)
  emitter.on(EventKey.resetWord, () => {
    wrong = input = ''
  })
  emitter.on(EventKey.onTyping, onTyping)
  if (isMob) {
    focusMobileInput()
  }
})

onUnmounted(() => {
  clearTimeout(saveTimer)
  window.removeEventListener('keydown', practiceShortcut, true)
  cancelCorrection()
  emitter.off(EventKey.resetWord)
  emitter.off(EventKey.onTyping, onTyping)
})

useEvents([
  [EventKey.keydown, confirmWithEnter],
  [ShortcutKey.ChooseA, onTyping],
  [ShortcutKey.ChooseB, onTyping],
  [ShortcutKey.ChooseC, onTyping],
  [ShortcutKey.ChooseD, onTyping],
])

defineExpose({
  showSentence,
  play,
  del,
  hideSentence,
  nextSentence,
  confirmWithEnter,
  init,
  applyPracticeCache,
  getIndex: () => {
    return {
      sectionIndex,
      sentenceIndex,
      wordIndex,
      stringIndex,
    }
  },
})

function isCurrent(i: number, j: number, w: number, targetWord: number = wordIndex) {
  return i === sectionIndex && j === sentenceIndex && w === targetWord
}

let showQuestions = $ref(false)

const currentPractice = inject('currentPractice', [])
</script>

<template>
  <div class="typing-article" :class="{ 'focused-dictation': focusedDictation, 'compact-practice': focusedDictation }" ref="typeArticleRef" tabindex="-1" @click="focusMobileInput">
    <input
      v-if="isMob && !studyMode && !modePickerOpen && !keyboardOpen"
      ref="mobileInputRef"
      class="mobile-input"
      type="text"
      inputmode="text"
      autocomplete="off"
      autocorrect="off"
      autocapitalize="none"
      @beforeinput="handleMobileBeforeInput"
      @input="handleMobileInput"
    />
    <ArticlePracticeDialog v-if="panel && activeSentence" :panel="panel" :sentence="activeSentence"
      :glossary="article.newWords ?? []" :source="learningSentence" :current="wordIndex" :shuffled="!!shuffle.length" :pronunciations="pronunciations"
      :first="store.sbook.lastLearnIndex <= 0" :last="store.sbook.lastLearnIndex >= store.sbook.length - 1"
      @close="panel = undefined" @reset="resetLesson" @leave="leaveLesson" @play="play" @word="playLessonWord" />
    <header v-if="focusedDictation" class="lesson-header" @keydown.enter.stop @keydown.space.stop @mousedown.prevent>
      <div v-show="!simple" class="lesson-bar">
        <button aria-label="退出练习" title="退出练习" class="lesson-back" @click.stop="panel = 'exit'">
          <IconFluentArrowExit20Regular />
        </button>
        <span class="sentence-progress">
          {{ $t('article_lesson_number', { number: store.sbook.lastLearnIndex + 1 }, 'Lesson {number}') }}
          <span>{{ practiceNumber }} / {{ sentenceCount }}</span>
        </span>
        <button aria-label="设置" title="设置 (Ctrl + ,)" aria-haspopup="dialog" @click.stop="panel = 'settings'">
          <IconFluentSettings20Regular />
        </button>
        <button aria-label="看答案模式" title="看答案模式" :aria-pressed="settingStore.articleShowAnswer" @click.stop="peek = undefined; settingStore.articleShowAnswer = !settingStore.articleShowAnswer">
          <IconFluentBookOpen20Regular />
        </button>
        <button :aria-label="$t('article_learning_content')" :title="$t('article_learning_content')" aria-haspopup="dialog" @click.stop="openLearningContent">
          <IconFluentBook20Regular />
        </button>
        <button aria-label="查看句子树" title="查看句子树" @click.stop="panel = 'tree'"><IconFluentOrganization20Regular /></button>
        <button class="mode-switch" :aria-label="[$t('article_practice_mode'), modeLabel].join(' · ')" :title="modeLabel + ' · 切换练习模式'" aria-haspopup="dialog" :aria-expanded="modePickerOpen" @click.stop="modePickerOpen = true">
          <IconFluentGames20Regular /><span>{{ modeLabel }}</span>
        </button>
        <button :aria-label="shuffle.length ? '恢复顺序练习' : '切换到乱序练习'" :title="shuffle.length ? '恢复顺序练习' : '切换到乱序练习'" :aria-pressed="!!shuffle.length" :disabled="sentenceCount < 2" @click.stop="panel = 'shuffle'"><IconFluentArrowShuffle20Regular /></button>
        <button aria-label="暂停练习" title="暂停练习 (Ctrl + P)" @click.stop="panel = 'pause'"><IconFluentPause20Regular /></button>
        <button aria-label="重置当前课程进度" title="重置当前课程进度" @click.stop="panel = 'reset'"><IconFluentArrowReset20Regular /></button>
        <button aria-label="简易模式" title="简易模式" @click.stop="simple = true"><IconFluentSquareHint20Regular /></button>
        <button aria-label="报告错误" title="报告错误（保存到本地笔记）" @click.stop="panel = 'report'"><IconFluentErrorCircle20Regular /></button>
        <button aria-label="全屏模式" title="切换全屏" @click.stop="toggleFullscreen"><IconFluentFullScreenMaximize20Regular /></button>
      </div>
      <button v-if="simple" class="leave-simple" aria-label="退出简易模式" title="退出简易模式 (Esc)" @click.stop="simple = false"><IconFluentSquareHint20Regular /></button>
      <div class="lesson-track" role="progressbar" :aria-label="$t('article_practice_mode')" aria-valuemin="1" :aria-valuemax="sentenceCount" :aria-valuenow="practiceNumber"><div :style="{ width: (100 * practiceNumber / sentenceCount) + '%' }"></div></div>
      <div v-show="!simple" class="lesson-meta">
        <div class="lesson-stats">
          <IconFluentClock20Regular /> <time>{{ elapsedTime }}</time>
          <span class="dictation-word-count" aria-live="polite" v-if="practiceWordIndexes.length">
            {{ $t('article_dictation_words_typed', { done: dictationWordsTyped, total: practiceWordIndexes.length }) }}
          </span>
        </div>
        <button class="play-words" title="逐词播放" @click.stop="playWords"><IconFluentSpeakerEdit20Regular />{{ $t('article_play_words') }}</button>
        <select v-model.number="settingStore.articleSoundSpeed" :aria-label="$t('article_speed')" title="播放速度" @mousedown.stop @change="focusPractice" @click.stop @keydown.stop>
          <option v-for="rate in [0.5, 0.75, 1, 1.25, 1.5, 2]" :key="rate" :value="rate">{{ rate }}×</option>
        </select>
        <select v-model.number="settingStore.articleRepeats" aria-label="播放次数" title="整句播放次数" @mousedown.stop @change="focusPractice" @click.stop @keydown.stop>
          <option v-for="n in 5" :key="n" :value="n">{{ n }} 次</option>
        </select>
        <button :aria-label="$t('article_keyboard')" :title="$t('article_keyboard')" :aria-pressed="keyboardOpen" @click.stop="toggleKeyboard">
          <IconFluentKeyboardLayoutFloat20Regular />
        </button>
        <button :aria-label="$t('article_restart_sentence')" :title="$t('article_restart_sentence')" @click.stop="restartSentence">
          <IconFluentReplay20Regular />
        </button>
      </div>
    </header>
    <header v-else class="md:pt-10 pb-6">
      <div v-if="!focusedDictation && studyMode !== 'listening-review'" class="text-center">
        <span class="text-3xl">{{ store.sbook.lastLearnIndex + 1 }}. </span>
        <span class="inline-flex items-center gap-1">
          <ClickableEnglishText
            class="text-3xl"
            :text="props.article?.title ?? ''"
            word=""
            :dictation="false"
            :high-light="false"
          />
          <VolumeIcon :simple="true" :title="$t('play')" :cb="playArticleTitleAudio" />
        </span>
        <span class="ml-6 text-2xl" v-if="settingStore.translate">{{ props.article?.titleTranslate }}</span>
      </div>

      <div class="mt-2 text-2xl" v-if="!focusedDictation && studyMode !== 'listening-review' && props.article?.question?.text">
        <div class="inline-flex items-center gap-1 flex-wrap">
          <span>Question:</span>
          <ClickableEnglishText :text="props.article?.question?.text" word="" :dictation="false" :high-light="false" />
          <VolumeIcon :simple="true" :title="$t('play')" :cb="playArticleQuestionAudio" />
        </div>
        <div class="text-xl color-translate-second" v-if="settingStore.translate">
          问题: {{ props.article?.question?.translate }}
        </div>
      </div>
      <div v-if="sentenceCount" class="practice-tools" @keydown.enter.stop @keydown.space.stop>
        <span v-if="!studyMode && !isEnd" class="sentence-progress">
          {{ $t('article_lesson_position', { current: sentenceNumber, total: sentenceCount }, 'Sentence {current} / {total}') }}
        </span>
        <button
          type="button"
          :aria-label="`${$t('article_practice_mode', 'Practice mode')} · ${modeLabel}`"
          aria-haspopup="dialog"
          :aria-expanded="modePickerOpen"
          @click.stop="modePickerOpen = true"
        >
          {{ modeLabel }} <span aria-hidden="true">▾</span>
        </button>
        <button type="button" aria-haspopup="dialog" :aria-expanded="directoryOpen" @click.stop="openLearningContent">
          {{ $t('article_learning_content', 'Learning content') }}
        </button>
        <button v-if="!studyMode && !isEnd" type="button" :aria-pressed="keyboardOpen" @pointerdown.prevent @click.stop="toggleKeyboard">
          {{ $t('article_keyboard', 'Practice keyboard') }}
        </button>
      </div>
      <div v-if="!studyMode && activeSentence && !isEnd" class="practice-tools sentence-tools" @keydown.enter.stop @keydown.space.stop>
        <button type="button" @pointerdown.prevent @click.stop="play">{{ $t('play_sentence') }}</button>
        <button type="button" @pointerdown.prevent @click.stop="playWords">
          {{ $t('article_play_words', 'Play word by word') }}
        </button>
        <button type="button" @pointerdown.prevent @click.stop="restartSentence">
          {{ $t('article_restart_sentence', 'Retry sentence') }}
        </button>
      </div>
      <SentenceLearningActions
        v-if="!focusedDictation && learningSentence && (studyMode || !isEnd)"
        :sentence="learningSentence"
        @skipped="!studyMode && nextSentence(false)"
      />
    </header>

    <ArticleModePicker v-model="modePickerOpen" :mode="practiceMode" @select="selectMode" />

    <ArticleSentenceDirectory
      v-model="directoryOpen"
      :article="article"
      :book="store.sbook"
      :section-index="displaySection"
      :sentence-index="displaySentence"
      :pronunciations="pronunciations"
      :can-practice="Boolean(studyMode) || !isEnd"
      @play="playLessonSentence"
      @play-word="playLessonWord"
      @stop="emit('stopAudio')"
      @select="selectSentence"
    />

    <div id="lesson-keys"></div>
    <Teleport v-if="keyboardOpen" defer :to="focusedDictation ? '#lesson-keys' : '#article-practice-keyboard-dock'">
      <ArticlePracticeKeyboard
        :ready="confirmationReady"
        :draft="focusedDictation"
        @move="moveDraft"
        :last="practiceNumber === sentenceCount"
        :word-step-label="wordStage ? wordStepLabel : undefined"
        @type="typeCharacter"
        @delete="del"
        @submit="focusedDictation ? submitDraft() : confirmSentence()"
        @close="toggleKeyboard"
      />
    </Teleport>

    <ArticleStudyMode
      v-if="studyMode"
      :key="`${article.id}-${studyMode}`"
      ref="studyRef"
      :mode="studyMode"
      :sections="article.sections"
      :section-index="studySection"
      :sentence-index="studySentence"
      @play="emit('play', $event)"
      @stop="emit('stopAudio')"
      @select="selectSentence"
      @lookup="lookupStudyWord"
    />

    <div
      v-if="!studyMode"
      id="article-content"
      class="article-content"
      :class="[
        settingStore.translate && !focusedDictation && !progressive && !isMob && 'tall',
        focusedDictation && 'dictation',
        progressive && 'progressive-practice',
      ]"
      ref="articleWrapperRef"
    >
      <template v-if="focusedDictation && activeSentence">
        <p class="dictation-prompt">
          {{
            typingMode === 'listening'
              ? $t('article_listening_prompt', 'Play the sentence and type what you hear.')
              : activeSentence.translate || $t('article_missing_translation', 'No translation for this sentence. Play it to hear the English.')
          }}
        </p>
      </template>
      <div v-if="progressive && activeSentence" class="progressive-stage">
        <span v-if="wordStage">
          {{ $t('article_progressive_word_step', { current: practiceWordIndexes.indexOf(wordIndex) + 1, total: practiceWordIndexes.length }, 'Word {current} of {total}') }}
        </span>
        <span v-else>{{ $t('article_progressive_sentence_step', 'Full sentence') }}</span>
      </div>
      <div v-if="wordStage" class="word-step-phonetic" aria-live="polite">
        <template v-if="feedback?.phonetic">
          {{ feedback.phonetic }} <small v-if="feedback.alternateAccent">{{ feedback.alternateAccent }}</small>
        </template>
      </div>
      <article v-if="focusedDictation && activeSentence" class="draft-exercise">
        <ArticleSentenceAnswer v-if="sentenceReady" :sentence="activeSentence" :glossary="article.newWords ?? []" :pronunciations="pronunciations" @lookup="lookupStudyWord" />
        <div v-else class="draft-slots">
          <span v-for="(word, i) in activeSentence.words" :key="i" class="draft-token"
            v-show="!settingStore.ignoreSymbol || word.type !== PracticeArticleWordType.Symbol"
            :style="isSkipped(word) ? undefined : { minWidth: 'min(100%, ' + Math.max(1.5, word.word.length) + 'ch)' }">
            <span v-if="isSkipped(word)">{{ word.word }}</span>
            <span v-else class="dictation-slot" :class="{ 'slot-current': wordIndex === i, 'slot-error': rejectedSlots.includes(i) }"
              @click="!rejectedSlots.length && (wordIndex = i)">{{ word.input || ' ' }}</span>
          </span>
        </div>
      </article>
      <article v-else>
        <div class="section" v-for="(section, indexI) in props.article.sections" v-show="(!focusedDictation && !progressive) || indexI === sectionIndex">
          <span
            v-for="(sentence, indexJ) in section"
            v-show="(!focusedDictation && !progressive) || indexJ === sentenceIndex"
            class="sentence"
            :aria-current="!isEnd && indexI === sectionIndex && indexJ === sentenceIndex ? 'step' : undefined"
          >
            <span
              v-for="(word, indexW) in sentence.words"
              v-show="!wordStage || indexW === wordIndex"
              @contextmenu="e => onContextMenu(e, sentence, indexI, indexJ, indexW)"
              class="word"
              :class="[
                sectionIndex > indexI
                  ? 'wrote'
                  : sectionIndex >= indexI && sentenceIndex > indexJ
                    ? 'wrote'
                    : sectionIndex >= indexI && sentenceIndex >= indexJ && wordIndex > indexW
                      ? 'wrote'
                      : sectionIndex >= indexI &&
                          sentenceIndex >= indexJ &&
                          wordIndex >= indexW &&
                          stringIndex >= word.word.length
                        ? 'wrote'
                        : '',
                indexW === 0 && `word${indexI}-${indexJ}`,
              ]"
            >
              <span
                class="word-wrap"
                @mouseenter="showSentence(indexI, indexJ, indexW)"
                @mouseleave="hideSentence"
                :class="[
                  hoverIndex.sectionIndex === indexI &&
                    hoverIndex.sentenceIndex === indexJ &&
                    hoverIndex.wordIndex === indexW &&
                    'hover-show',
                  word.type === PracticeArticleWordType.Number && 'font-family text-xl',
                ]"
                @click.stop="!focusedDictation && onArticleWordClick($event, word.word)"
              >
                <TypingWord :word="word" :is-typing="true" v-if="isCurrent(indexI, indexJ, indexW) && !isSpace" />
                <TypingWord :word="word" :is-typing="false" v-else />
              </span>
              <Space
                v-if="word.nextSpace && !wordStage"
                class="word-end"
                :is-wrong="false"
                :is-wait="!focusedDictation && isCurrent(indexI, indexJ, indexW) && isSpace"
                :is-shake="!focusedDictation && isCurrent(indexI, indexJ, indexW) && isSpace && wrong !== ''"
              />
            </span>
            <span v-if="feedback && indexI === sectionIndex && indexJ === sentenceIndex" class="word-feedback" aria-live="polite">
              <strong v-if="!wordStage">{{ feedback.word }}</strong>
              <span v-if="!wordStage && feedback.phonetic">
                {{ feedback.phonetic }} <small v-if="feedback.alternateAccent">{{ feedback.alternateAccent }}</small>
              </span>
              <span v-if="feedback.partOfSpeech">{{ $t(`article_pos_${feedback.partOfSpeech}`, feedback.partOfSpeech) }}</span>
              <span v-else-if="feedback.dictionaryPos">{{ feedback.dictionaryPos }}</span>
            </span>
            <span
              v-if="!wordStage && !focusedDictation && settingStore.translate && sentence.translate && (isMob || progressive)"
              class="sentence-translate-mobile"
            >
              {{ sentence.translate }}
            </span>
            <span v-if="confirmationReady && indexI === sectionIndex && indexJ === sentenceIndex" class="sentence-confirmation">
              <span v-if="sentenceReady" role="status">{{ $t('article_sentence_ready', 'Sentence complete') }}</span>
              <button v-if="!keyboardOpen" type="button" @pointerdown.prevent @click.stop="confirmSentence">
                {{
                  stepWordReady ? wordStepLabel : sentenceNumber < sentenceCount
                    ? $t('article_next_sentence', 'Next sentence')
                    : $t('article_finish_practice', 'Finish practice')
                }}
              </button>
              <span v-if="!isMob && !keyboardOpen" aria-hidden="true"><kbd>Enter</kbd> / <kbd>Space</kbd></span>
            </span>
          </span>
        </div>
        <div class="text-right italic mt-4" v-if="!progressive && !focusedDictation && props.article?.quote?.text">
          <div class="inline-flex items-center gap-1 justify-end flex-wrap">
            <ClickableEnglishText
              class="text-2xl"
              :text="props.article.quote.text"
              word=""
              :dictation="false"
              :high-light="false"
            />
            <VolumeIcon :simple="true" :title="$t('play')" :cb="playArticleQuoteAudio" />
          </div>
          <div
            class="text-xl color-translate-second mt-1"
            v-if="settingStore.translate && props.article.quote.translate"
          >
            {{ props.article.quote.translate }}
          </div>
        </div>
      </article>
      <div class="translate" v-if="settingStore.translate && !focusedDictation && !progressive && !isMob">
        <template v-for="(v, indexI) in props.article.sections">
          <div
            class="row"
            :class="[
              `translate${indexI + '-' + indexJ}`,
              sectionIndex > indexI ? 'wrote' : sectionIndex >= indexI && sentenceIndex > indexJ ? 'wrote' : '',
            ]"
            v-for="(item, indexJ) in v"
          >
            <span class="space"></span>
            <Transition name="fade">
              <span class="text" v-if="item.translate">{{ item.translate }}</span>
            </Transition>
          </div>
        </template>
      </div>
      <div
        v-if="!isEnd && !focusedDictation && !confirmationReady"
        class="cursor"
        :class="{ 'typing-error': wrong !== '' }"
        :style="{ top: cursor.top + 'px', left: cursor.left + 'px' }"
      ></div>
    </div>

    <ArticleSentenceAnswer
      v-if="answerRevealed && !sentenceReady && activeSentence"
      :sentence="activeSentence"
      :glossary="article.newWords ?? []"
      :pronunciations="pronunciations"
      @lookup="lookupStudyWord"
    />
    <footer v-if="focusedDictation" v-show="!simple" class="lesson-footer" :class="{ folded: footerHidden }" @keydown.enter.stop @keydown.space.stop>
      <button class="step-back" :disabled="!previousSentence" :aria-label="$t('article_previous_sentence')" :title="$t('article_previous_sentence')" @pointerdown.prevent @click.stop="previousSentence && selectSentence(previousSentence.section, previousSentence.sentence)">
        <IconFluentChevronLeft20Filled />
      </button>
      <div class="lesson-commands">
        <button @pointerdown.prevent @click.stop="play"><kbd>Ctrl + '</kbd>{{ $t('play_sentence') }}</button>
        <SentenceLearningActions v-if="learningSentence" @resume="focusPractice" ref="actions" :sentence="learningSentence" @skipped="nextSentence(false)" />
        <button aria-label="生词" @pointerdown.prevent @click.stop="panel = 'vocabulary'"><kbd>Alt + N</kbd>生词</button>
        <button :aria-pressed="answerRevealed && !sentenceReady" @pointerdown.prevent @click.stop="togglePreview"><kbd>Ctrl + ;</kbd>{{ sentenceReady ? '重答' : answerRevealed ? '隐藏答案' : '显示答案' }}</button>
        <button v-if="!keyboardOpen" class="check-draft" @pointerdown.prevent @click.stop="submitDraft">
          <kbd>Enter</kbd>
          {{ sentenceReady ? (practiceNumber === sentenceCount ? $t('article_finish_practice') : $t('article_next_sentence')) : $t('article_submit_sentence') }}
        </button>
      </div>
      <button class="step-forward" :aria-label="$t('article_next_sentence')" :title="$t('article_next_sentence')" @pointerdown.prevent @click.stop="nextSentence()">
        <IconFluentChevronLeft20Filled />
      </button>
      <button class="fold-commands" :aria-label="footerHidden ? '展开快捷键' : '收起快捷键'" @pointerdown.prevent @click.stop="footerHidden = !footerHidden"><IconFluentChevronDown20Regular /></button>
    </footer>
    <div class="options flex justify-center" v-if="isEnd && !studyMode">
      <BaseButton @click="emit('replay')">{{ $t('restart_practice') }} </BaseButton>
      <BaseButton v-if="store.sbook.lastLearnIndex < store.sbook.articles.length - 1" @click="emit('next')"
        >{{ $t('next_article') }}
      </BaseButton>
    </div>

    <div class="font-family text-base pr-2 mb-50 mt-10" v-if="currentPractice.length && isEnd && !studyMode">
      <div class="text-2xl font-bold">{{ $t('learning_record') }}</div>
      <div class="mt-1 mb-3">
        {{ $t('total_learning_time') }}：{{ msToHourMinute(total(currentPractice, 'spend')) }}
      </div>
      <div
        class="item border border-item border-solid mt-2 p-2 bg-[var(--bg-history)] rounded-md flex justify-between"
        :class="i === currentPractice.length - 1 && 'color-red!'"
        v-for="(item, i) in currentPractice"
      >
        <span :class="i === currentPractice.length - 1 ? 'color-red' : 'color-gray'"
          >{{ i === currentPractice.length - 1 ? $t('current') : i + 1 }}.&nbsp;&nbsp;{{
            _dateFormat(item.startDate)
          }}</span
        >
        <span>{{ msToHourMinute(item.spend) }}</span>
      </div>
    </div>

    <template v-if="false">
      <div class="center">
        <BaseButton @click="showQuestions = !showQuestions">{{ $t('show_questions') }}</BaseButton>
      </div>
      <div class="toggle" v-if="showQuestions">
        <QuestionForm :questions="article?.questions" :duration="300" :immediateFeedback="false" :randomize="true" />
      </div>
    </template>
    <WordLookupPopover />
  </div>
</template>

<style scoped lang="scss">
.cursor.typing-error {
  animation: none;
  border-left: 0.12rem solid #dc2626;
}

.practice-tools {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.65rem;
  font: 0.85rem/1.4 system-ui, sans-serif;

  button {
    min-height: 2.05rem;
    padding: 0.28rem 0.6rem;
    border: 1px solid var(--color-item-border);
    border-radius: 0.35rem;
    @apply bg-second;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  button[aria-pressed='true'],
  button[aria-expanded='true'] {
    border-color: var(--color-select-bg);
    color: var(--color-select-bg);
  }
}

.sentence-progress {
  padding-inline: 0.3rem;
  color: var(--color-font-2);
  font-variant-numeric: tabular-nums;
}

.dictation-prompt {
  max-width: 32em;
  margin: 0 auto 0.5rem;
  font: 600 clamp(1.15rem, 3vw, 1.65rem)/1.5 system-ui, sans-serif;
  overflow-wrap: anywhere;
}

.dictation-word-count {
  margin: 0 0 1rem;
  color: var(--color-font-2);
  font: 0.86rem/1.5 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
}

.sentence-confirmation {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin: 0.4rem 0;
  font: 0.875rem/1.5 system-ui, sans-serif;
  color: var(--color-font-2);
  white-space: normal;

  button {
    padding: 0.28rem 0.8rem;
    border: 0;
    border-radius: 0.35rem;
    background: var(--btn-primary, #4b5563);
    color: white;
    cursor: pointer;
  }
}

.progressive-practice {
  max-width: 48rem;
  margin-inline: auto;
  padding-block: clamp(1.25rem, 6vh, 4rem);
  text-align: center;

  .sentence {
    font-size: clamp(1.65rem, 4.5vw, 2.75rem);
    line-height: 1.5;
  }

  .wrote {
    color: var(--color-article);
  }

  .sentence-confirmation {
    justify-content: center;
    margin-top: 1rem;
  }
}

.progressive-stage,
.word-step-phonetic,
.word-feedback {
  color: var(--color-font-2);
  font: 0.9rem/1.5 system-ui, sans-serif;
}

.progressive-stage {
  margin-bottom: 0.85rem;
}

.word-step-phonetic {
  min-height: 1.35rem;
  font-size: 1rem;
}

.word-feedback {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.15rem 0.65rem;
  margin: 0.35rem 0;
  white-space: normal;
}

.progressive-practice .word-feedback {
  justify-content: center;
}

.wrote {
  color: grey;
}

$translate-lh: 3.2;
$article-lh: 2.4;

.typing-article {
  color: var(--color-article);
  width: var(--article-width);
  font-size: 1.6rem;
  margin-bottom: 20rem;

  .mobile-input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
    height: 0;
    width: 0;
  }

  .article-content {
    position: relative;
  }

  &.focused-dictation:focus { outline: none; }
  .draft-slots {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: 0.5em 0.38em;
    margin-block: 1em;
  }
  .draft-token {
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .slot-error { color: #d33; animation: draft-shake 0.4s ease-in-out; }
  @keyframes draft-shake { 25%, 75% { transform: translateX(-4px); } 50% { transform: translateX(4px); } }
  .draft-exercise {
    :deep(.sentence-answer) { border: 0; background: transparent; padding: 0; }
    :deep(.answer-groups) { justify-content: center; gap: 1rem 0.85rem; align-items: baseline; }
    :deep(.answer-group), :deep(.answer-words) { display: contents; }
    :deep(.group-label) { display: none; }
    :deep(.answer-word) { text-align: center; gap: 0.25rem; max-width: 100%; overflow-wrap: anywhere; }
    :deep(.answer-word strong) { font-size: clamp(1.35rem, 3vw, 2rem); }
    .sentence-confirmation { margin-block: 1.5rem; }
  }
  .dictation {
    padding: clamp(1.5rem, 5vh, 4rem) 0.75rem 0;
    text-align: center;

    article {
      font-size: clamp(1.4rem, 3.5vw, 2.1rem);
      line-height: 1.85;
    }

    .wrote {
      color: inherit;
    }

    .word .word-wrap {
      cursor: text;
    }

    .dictation-slot {
      display: inline-block;
      width: 100%;
      padding-inline: 0.16em;
      border-bottom: 2px solid var(--color-sub-text);
      max-width: 100%;
      box-sizing: border-box;

      :deep(.hide) {
        user-select: none;
      }

      &.slot-current {
        border-color: var(--color-select-bg);
        box-shadow: 0 1px 0 var(--color-select-bg);
      }
    }

    .word-feedback,
    .sentence-confirmation {
      justify-content: center;
    }
  }

  .tall {
    article {
      line-height: $article-lh;
    }
  }

  article {
    word-break: keep-all;
    word-wrap: break-word;
    white-space: pre-wrap;
    font-family: var(--en-article-family);
    //@apply bg-green!;

    .wrote,
    .hover-show {
      :deep(.hide) {
        opacity: 1 !important;
      }
    }

    .hover-show {
      border-radius: 0.2rem;
      @apply bg-green/70!;

      :deep(.hide) {
        opacity: 1 !important;
      }
    }

    .section {
      margin-bottom: 1.5rem;

      .sentence {
        transition: all 0.3s;
      }

      .word {
        display: inline-block;

        .word-wrap {
          position: relative;
          transition: background-color 0.3s;
          cursor: pointer;
        }
      }
    }
  }

  .translate {
    pointer-events: none;
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    width: 100%;
    font-size: 1.2rem;
    line-height: $translate-lh;
    letter-spacing: 0.2rem;
    font-family: var(--zh-article-family);
    font-weight: bold;
    color: #818181;

    .row {
      position: absolute;
      left: 0;
      width: 100%;
      opacity: 0;
      transition: all 0.3s;

      .space {
        transition: all 0.3s;
        display: inline-block;
      }
    }
  }
}

.sentence-translate-mobile {
  display: block;
  margin: 0.3rem 0;
  color: var(--color-font-2);
  font: 0.95rem/1.5 system-ui, sans-serif;
}


@media (max-width: 768px) {
  .typing-article {
    max-width: 100%;

    header:not(.lesson-header) {
      padding-top: 1.6rem;
    }
  }
}

.typing-article.compact-practice {
  --ink: var(--color-main-text);
  --accent: #7453dc;
  --edge: clamp(0.85rem, 2.4vw, 2.6rem);
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 100dvh;
  margin: 0;
  background: var(--color-reverse-white);
  color: var(--color-article);
  font: 1rem/1.5 system-ui, sans-serif;
  box-sizing: border-box;

  .lesson-header { padding: 0; }
  .lesson-header, .lesson-footer {
    button, select, a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      padding: 0.4rem;
      color: inherit;
      background: transparent;
      border: 0;
      font: inherit;
      cursor: pointer;
      text-decoration: none;
      white-space: nowrap;
      border-radius: 0.5rem;
      &:hover:enabled, &[aria-pressed='true'] { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
      &:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      &:disabled { opacity: 0.35; cursor: default; }
    }
    svg { width: 1.32rem; height: 1.32rem; }
  }

  .lesson-bar, .lesson-meta, .lesson-footer, .lesson-commands {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .lesson-bar {
    padding: 0.75rem var(--edge);
    .mode-switch {
      font-size: 0.87rem;
      font-weight: 550;
      color: var(--accent);
      gap: 0.3rem;
    }
    .mode-switch::before, .mode-switch::after {
      content: '';
      height: 1.05rem;
      width: 1px;
      margin: 0 0.35rem;
      background: var(--color-item-border);
    }
    flex-wrap: wrap;
    gap: clamp(0.1rem, 0.6vw, 0.6rem);
    .sentence-progress {
      margin-right: auto;
      white-space: nowrap;
      font-weight: 550;
      font-variant-numeric: tabular-nums;
      border-left: 1px solid var(--color-item-border);
      padding-left: 1rem;
      color: inherit;
      span { margin-left: 0.55rem; color: var(--color-font-3); font-size: 0.9em; font-weight: 400; }
    }
  }

  .leave-simple { position: absolute; right: 1rem; top: 1rem; opacity: 0.6; z-index: 1; }
  .lesson-track {
    height: 3px;
    background: var(--color-line);
    div { height: 100%; background: var(--accent); transition: width 0.2s; }
  }

  .lesson-meta {
    padding: 0.55rem var(--edge);
    color: var(--color-font-3);
    font-size: 0.86rem;
    font-variant-numeric: tabular-nums;
    svg { width: 1.08rem; height: 1.08rem; }
    flex-wrap: wrap;
    .play-words { margin-left: auto; }
    .lesson-stats { display: flex; align-items: center; gap: 0.45rem; }
    time { font-weight: 550; }
    .dictation-word-count { border-left: 1px solid var(--color-item-border); padding-left: 0.85rem; }
    select { color-scheme: light dark; }
    option { color: var(--color-article); background: var(--color-reverse-white); }
    .dictation-word-count { margin: 0 0 0 0.7rem; color: inherit; }
  }

  .dictation {
    margin: auto;
    box-sizing: border-box;
    width: min(100%, 76rem);
    padding: 2rem var(--edge);
    .dictation-prompt {
      margin: 0 auto;
      font: 400 clamp(1.48rem, 2.25vw, 2.25rem)/1.55 system-ui, sans-serif;
      color: var(--color-article);
    }
    .draft-exercise {
      font: 400 clamp(2rem, 3.5vw, 3.55rem)/1.4 system-ui, sans-serif;
      margin-top: clamp(1.6rem, 5.2vh, 4rem);
    }
    .draft-slots { margin: 0; gap: 0.45em 0.23em; color: var(--ink); }
    .draft-token:has(.dictation-slot) { box-sizing: border-box; }
    .draft-token:not(:has(.dictation-slot)) { font-size: 0.8em; }
    .dictation-slot {
      border-bottom: 2px solid color-mix(in srgb, var(--color-article) 33%, transparent);
      box-shadow: none;
      cursor: text;
      &.slot-current { border-color: var(--accent); color: var(--color-article); }
      &.slot-error { border-color: currentColor; }
    }
    :deep(.answer-word strong) {
      font-size: clamp(1.65rem, 3vw, 3.2rem);
      font-weight: 500;
      border-bottom: 2px solid var(--accent);
    }
    :deep(.answer-word) { font-size: 1rem; gap: 0.4rem; }
  }

  > .sentence-answer { width: min(92%, 60rem); margin: 0 auto 1rem; box-sizing: border-box; }
  .sentence-learning {
    margin: 0;
    font: inherit;
    :deep(.sentence-note-editor) {
      width: min(88vw, 30rem);
      position: absolute;
      left: 50%;
      bottom: 100%;
      transform: translateX(-50%);
      padding: 1rem;
      box-sizing: border-box;
      background: var(--color-reverse-white);
      border: 1px solid var(--color-item-border);
      border-radius: 0.8rem;
    }
    :deep(.sentence-learning-buttons) { justify-content: center; gap: 0.8rem; }
    :deep(button) { border: 0; background: transparent; color: var(--ink); }
    :deep(button:hover) { color: var(--accent); }
  }
  .lesson-footer {
    position: relative;
    order: 2;
    width: min(94%, 75rem);
    justify-content: space-between;
    color: var(--ink);
    font-size: 0.92rem;
    margin: 0 auto;
    padding-bottom: clamp(1rem, 4vh, 3rem);
    flex-wrap: wrap;
    .lesson-commands { flex: 1; }
    .fold-commands { flex-basis: 100%; padding: 0; opacity: 0.55; }
    &.folded {
      > :not(.fold-commands) { display: none; }
      .fold-commands svg { transform: rotate(180deg); }
    }
    .step-forward svg { transform: rotate(180deg); }
    .lesson-commands { flex-wrap: wrap; justify-content: center; gap: clamp(0.35rem, 1.4vw, 1.4rem); }
    kbd {
      padding: 0.2rem 0.48rem;
      border: 1px solid var(--color-item-border);
      border-radius: 0.38rem;
      background: var(--color-second);
      font: 0.8rem/1.35 monospace;
    }
    .check-draft {
      color: var(--accent);
      font-weight: 600;
      kbd { border-color: color-mix(in srgb, var(--accent) 30%, transparent); background: transparent; }
    }
    .step-forward, .step-back { min-width: 2.3rem; min-height: 2.3rem; }
    .sentence-learning :deep(.sentence-learning-buttons) { gap: 0.15rem; }
    .sentence-learning :deep(button:hover:enabled) { background: color-mix(in srgb, var(--accent) 8%, transparent); }
  }
  #lesson-keys { order: 3; width: min(100%, 42rem); margin: 0 auto; }
  &:has(#lesson-keys > *) {
    .lesson-footer { padding-bottom: 0.3rem; }
    .dictation { padding-block: 0.8rem; }
  }

  @media (max-width: 1020px) {
    .lesson-commands button:not(.check-draft) kbd { display: none; }
    .lesson-footer .lesson-commands { gap: 0.4rem; }
  }
  @media (max-width: 850px) {
    .lesson-bar, .lesson-meta, .lesson-footer, .lesson-commands { gap: 0.2rem; }
    .lesson-bar {
      font-size: 0.85rem;
      padding: 0.55rem 0.45rem;
      .mode-switch::before, .mode-switch::after { display: none; }
      .sentence-progress span { margin-left: 0.15rem; }
      .sentence-progress { padding-inline: 0.3rem; border: 0; white-space: nowrap; }
      button { padding: 0.32rem; }
    }
    .lesson-meta { font-size: 0.78rem; padding: 0.45rem 0.6rem; }
    .lesson-meta .dictation-word-count { font-size: inherit; margin-left: 0.35rem; }
    .lesson-footer { width: 100%; font-size: 0.82rem; }
    .lesson-commands kbd { display: none; }
    .lesson-commands, .lesson-bar { flex-wrap: wrap; justify-content: center; }
    .dictation .draft-exercise { margin-top: 1.4rem; }
    .lesson-footer .lesson-commands { gap: 0.18rem; }
    .lesson-footer .sentence-learning :deep(button) { padding-inline: 0.35rem; }
  }
  @media (max-width: 640px) {
    .lesson-bar .sentence-progress { flex: 1 0 calc(100% - 5rem); }
    .lesson-bar { gap: 0.12rem; }
    .lesson-bar button { padding-inline: clamp(0.24rem, 1.5vw, 0.65rem); }
    .lesson-bar .mode-switch span { display: none; }
    .lesson-meta { justify-content: center; }
    .lesson-meta .lesson-stats { width: 100%; justify-content: center; }
    .lesson-meta .play-words { margin-left: 0; }
    .lesson-footer .lesson-commands { min-width: 0; }
    .sentence-learning { order: -1; width: 100%; }
    .lesson-footer { padding-bottom: 0.6rem; }
  }
}

:global(html.dark .typing-article.compact-practice) { --accent: #bba9ff; }

</style>
