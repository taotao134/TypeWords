<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { createEmptyCard, Rating } from 'ts-fsrs'
import { Toast } from '@/base'
import ArticleAudio from '@/components/article/ArticleAudio.vue'
import { useDataSyncPersistence } from '@/core/composables/useDataSyncPersistence'
import { parseSentence, usePlaySentenceAudio } from '@/core/hooks/article'
import { useNextCard } from '@/core/hooks/fsrs'
import { useBaseStore } from '@/core/stores/base'
import { useSettingStore } from '@/core/stores/setting'
import { learningWordKey, useLearningStore, type LearningSentence } from '@/core/stores/learning'
import { getDefaultArticle, getDefaultSentence, PracticeArticleWordType, type Word } from '@/core/types'

type Question = { type: 'sentence'; sentence: LearningSentence } | { type: 'word'; word: Word }
const props = defineProps<{ questions: Question[] }>()
const emit = defineEmits<{ close: [] }>()
const base = useBaseStore()
const settings = useSettingStore()
const learning = useLearningStore()
const { saveDictState } = useDataSyncPersistence()
const { nextCard } = useNextCard()
const { t } = useI18n()
const { playSentenceAudio, stopSentenceAudio } = usePlaySentenceAudio()
const audio = ref<HTMLAudioElement>()
const answerField = ref<HTMLInputElement>()
const mode = ref<'translation' | 'listening' | 'copy'>('translation')
const cursor = ref(0)
const input = ref('')
const result = ref<boolean | null>(null)
const correctCount = ref(0)
const busy = ref(false)
const playable = ref(true)
let elapsed = 0
let startedAt = 0

const question = computed(() => props.questions[cursor.value])
const source = computed(() => (question.value?.type === 'sentence' ? question.value.sentence : undefined))
const expected = computed(() =>
  question.value?.type === 'word' ? question.value.word.word : (source.value?.text ?? '')
)
const translation = computed(() =>
  question.value?.type === 'word'
    ? (question.value.word.trans
        ?.map(meaning => meaning.cn)
        .filter(Boolean)
        .slice(0, 3)
        .join('；') ?? '')
    : (source.value?.translation ?? '')
)
const promptMode = computed(() => (mode.value === 'translation' && !translation.value ? 'copy' : mode.value))
const audioArticle = computed(
  () => source.value && getDefaultArticle({ audioSrc: source.value.audioSrc, audioFileId: source.value.audioFileId })
)

function compareText(value: string) {
  let normalized = value.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim().replace(/\s+/g, ' ')
  if (settings.ignoreSymbol) {
    normalized =
      parseSentence(normalized)
        .filter(word => word.type !== PracticeArticleWordType.Symbol)
        .map(word => word.word)
        .join(' ') || normalized
  }
  return settings.ignoreCase ? normalized.toLowerCase() : normalized
}

function stopAudio() {
  stopSentenceAudio(audio.value)
  window.speechSynthesis?.cancel()
}

function selectMode(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value !== 'translation' && value !== 'listening' && value !== 'copy') return
  mode.value = value
  playable.value = true
  stopAudio()
}

function play() {
  stopAudio()
  playable.value = true
  const position = source.value?.audioPosition ?? []
  const [start, end] = position
  if (audio.value?.src && Number.isFinite(start) && (end === -1 || end > start)) {
    audio.value.playbackRate = settings.articleSoundSpeed
    audio.value.volume = settings.articleSoundVolume / 100
    playSentenceAudio(getDefaultSentence({ text: expected.value, audioPosition: position }), audio.value)
    return
  }

  const speech = window.speechSynthesis
  const language = settings.soundType === 'uk' ? 'en-GB' : 'en-US'
  const voices = speech?.getVoices().filter(voice => voice.localService && /^en\b/i.test(voice.lang)) ?? []
  const voice = voices.find(voice => voice.lang === language) ?? voices[0]
  if (!voice) {
    playable.value = false
    return
  }
  const utterance = new SpeechSynthesisUtterance(expected.value)
  utterance.voice = voice
  utterance.lang = voice.lang
  utterance.rate = settings.articleSoundSpeed
  utterance.volume = settings.articleSoundVolume / 100
  speech.resume()
  speech.speak(utterance)
}

function stopTiming() {
  if (!startedAt) return
  elapsed += Math.max(0, Date.now() - startedAt)
  startedAt = 0
}

function visibility() {
  if (document.hidden) stopTiming()
  else if (question.value && result.value === null && !busy.value && !startedAt) startedAt = Date.now()
}

async function submit(reveal = false) {
  const item = question.value
  if (!item || busy.value || result.value !== null || (!reveal && !input.value.trim())) return
  busy.value = true
  stopTiming()
  const correct = !reveal && compareText(input.value) === compareText(expected.value)
  try {
    if (item.type === 'sentence') await learning.reviewSentence(item.sentence, correct, elapsed)
    else {
      const text = item.word.word
      const word = base.fsrsData[text] ? text : base.fsrsData[learningWordKey(text)] ? learningWordKey(text) : text
      const card = nextCard(base.fsrsData[word] ?? createEmptyCard(), correct ? Rating.Good : Rating.Again)
      base.fsrsData[word] = card
      await saveDictState()
      await learning
        .recordWordReview(elapsed)
        .catch(error => console.error('Word review activity could not be saved', error))
    }
    result.value = correct
    correctCount.value += Number(correct)
  } catch (error) {
    console.error('Learning review could not be saved', error)
    Toast.error(t('learning_storage_error', 'The learning library could not be saved or loaded.'))
  } finally {
    busy.value = false
    visibility()
  }
}

async function advance() {
  stopAudio()
  cursor.value++
  input.value = ''
  result.value = null
  playable.value = true
  elapsed = 0
  visibility()
  await nextTick()
  answerField.value?.focus()
}

onMounted(() => {
  document.addEventListener('visibilitychange', visibility)
  visibility()
  answerField.value?.focus()
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibility)
  stopAudio()
})
</script>

<template>
  <section class="learning-review" :aria-label="$t('learning_review', 'Review')">
    <header>
      <h2>
        {{
          question
            ? $t('learning_review_progress', { current: cursor + 1, total: questions.length }, '{current} of {total}')
            : $t('learning_review_complete', 'Review complete')
        }}
      </h2>
      <button type="button" :disabled="busy" @click="emit('close')">
        {{ $t('learning_back_to_list', 'Back to list') }}
      </button>
    </header>
    <template v-if="question">
      <div class="review-controls">
        <select
          :value="promptMode"
          :aria-label="$t('article_practice_mode', 'Practice mode')"
          :disabled="busy || result !== null"
          @change="selectMode"
        >
          <option value="translation" :disabled="!translation">
            {{ $t('article_mode_translation', 'Chinese to English') }}
          </option>
          <option value="listening">{{ $t('article_mode_dictation', 'Dictation') }}</option>
          <option value="copy">{{ $t('article_follow_typing', 'Copy text') }}</option>
        </select>
        <button type="button" @click="play">{{ $t('learning_play_audio', 'Play audio') }}</button>
      </div>
      <ArticleAudio
        v-if="audioArticle && (source?.audioSrc || source?.audioFileId)"
        v-show="false"
        :key="source?.id"
        ref="audio"
        :article="audioArticle"
      />
      <p v-if="!playable" role="status">
        {{ $t('learning_review_no_voice', 'No local audio is available. You can use the translation or copy mode.') }}
      </p>
      <form v-if="result === null" @submit.prevent="submit()">
        <label>
          <span class="review-prompt">{{
            promptMode === 'translation'
              ? translation
              : promptMode === 'copy'
                ? expected
                : $t('article_listening_prompt', 'Listen and type what you hear.')
          }}</span>
          <input
            ref="answerField"
            v-model="input"
            :placeholder="$t('learning_type_answer', 'Type the English answer')"
            autocomplete="off"
            autocapitalize="none"
            :spellcheck="false"
          />
        </label>
        <div class="review-controls">
          <button type="submit" :disabled="busy || !input.trim()" class="review-primary">
            {{ $t('learning_check_answer', 'Check answer') }}
          </button>
          <button type="button" :disabled="busy" @click="submit(true)">
            {{ $t('article_show_answer', 'Show answer') }}
          </button>
        </div>
      </form>
      <div v-else class="review-result" role="status">
        <strong>{{
          result ? $t('learning_correct', 'Correct') : $t('learning_review_again', 'Scheduled to review again')
        }}</strong>
        <p>{{ expected }}</p>
        <span v-if="translation">{{ translation }}</span>
        <button type="button" class="review-primary" @click="advance">
          {{
            cursor + 1 === questions.length
              ? $t('article_finish_practice', 'Finish')
              : $t('learning_next_item', 'Next item')
          }}
        </button>
      </div>
    </template>
    <p v-else role="status">
      {{
        $t('learning_review_result', { correct: correctCount, total: questions.length }, '{correct} of {total} correct')
      }}
    </p>
  </section>
</template>

<style scoped lang="scss">
.learning-review {
  display: grid;
  gap: 0.9rem;
  padding: clamp(0.8rem, 3vw, 1.5rem);
  border: 1px solid var(--color-item-border);
  border-radius: 0.75rem;
  @apply bg-primary;
}
header,
.review-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}
header {
  justify-content: space-between;
}
h2,
p {
  margin: 0;
}
h2 {
  font-size: 1.12rem;
  font-weight: 650;
}
button,
select,
input {
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.38rem;
  @apply bg-second;
  color: inherit;
  font: inherit;
}
button,
select {
  cursor: pointer;
}
button:disabled {
  opacity: 0.58;
  cursor: default;
}
.review-primary {
  color: #fff;
  background: var(--btn-primary, #4b5563);
}
.review-prompt {
  display: block;
  font-size: 1.16rem;
}
input {
  box-sizing: border-box;
  width: 100%;
  margin-block: 0.55rem;
}
.review-result {
  display: grid;
  justify-items: start;
  gap: 0.4rem;
}
</style>
