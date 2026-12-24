<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { ArticleSentencePlayback, ArticleStudyMode, Sentence } from '@/core/types'
import { useSettingStore } from '@/core/stores/setting'
import ClickableEnglishText from '@/components/word/ClickableEnglishText.vue'
import ArticleSpeakingRecorder from './ArticleSpeakingRecorder.vue'

const props = defineProps<{
  mode: ArticleStudyMode
  sections: Sentence[][]
  sectionIndex: number
  sentenceIndex: number
}>()
const emit = defineEmits<{
  play: [request: ArticleSentencePlayback]
  stop: []
  select: [section: number, sentence: number]
  lookup: [event: MouseEvent, word: string]
}>()
const settings = useSettingStore()
const stage = ref<'blind' | 'slow' | 'compare'>('blind')
const rate = ref(settings.articleSoundSpeed)
const repeats = ref(1)
const readView = ref<'all' | 'sentence'>('all')
const recorder = ref<InstanceType<typeof ArticleSpeakingRecorder>>()
const studyArea = ref<HTMLElement>()

const stages = [
  { id: 'blind', key: 'article_listen_blind', label: 'Listen without text' },
  { id: 'slow', key: 'article_listen_slow', label: 'Slow listening' },
  { id: 'compare', key: 'article_listen_compare', label: 'Compare with text' },
] as const
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2]
const entries = computed(() =>
  props.sections.flatMap((section, i) => section.map((sentence, j) => ({ sentence, i, j })))
)
const index = computed(() =>
  entries.value.findIndex(entry => entry.i === props.sectionIndex && entry.j === props.sentenceIndex)
)
const current = computed(() => entries.value[index.value]?.sentence)
const displayedSections = computed(() =>
  props.mode === 'reading' && readView.value === 'all' ? props.sections : current.value ? [[current.value]] : []
)

watch(stage, value => {
  emit('stop')
  rate.value = value === 'slow' ? 0.75 : settings.articleSoundSpeed
})

watch([index, readView], async () => {
  if (props.mode !== 'reading' || readView.value !== 'all') return
  await nextTick()
  studyArea.value?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
}, { immediate: true })

function playSentence() {
  if (!current.value) return
  const focused = props.mode === 'listening-review'
  emit('play', {
    sentence: current.value,
    handle: true,
    dictation: true,
    rate: focused ? rate.value : undefined,
    repeats: focused ? repeats.value : settings.articleRepeats,
  })
}

function play() {
  if (props.mode === 'speaking') recorder.value?.playReference()
  else playSentence()
}

function move(offset: number) {
  const next = entries.value[index.value + offset]
  if (next) emit('select', next.i, next.j)
}

defineExpose({ move, play, pauseForOverview: () => recorder.value?.pauseForOverview() })
</script>

<template>
  <section v-if="current" ref="studyArea" class="article-study">
    <div v-if="mode === 'listening-review'" class="study-controls" @keydown.stop>
      <div class="control-group" :aria-label="$t('article_listening_stages', 'Listening stage')" role="group">
        <button
          v-for="item in stages"
          :key="item.id"
          type="button"
          :aria-pressed="stage === item.id"
          @click="stage = item.id"
        >
          {{ $t(item.key, item.label) }}
        </button>
      </div>
      <div class="control-group audio-controls">
        <label>
          {{ $t('article_listening_speed', 'Speed') }}
          <select v-model.number="rate" @change="emit('stop')">
            <option v-if="!speeds.includes(rate)" :value="rate">{{ rate }}×</option>
            <option v-for="speed in speeds" :key="speed" :value="speed">{{ speed }}×</option>
          </select>
        </label>
        <label>
          {{ $t('article_listening_repeats', 'Plays') }}
          <select v-model.number="repeats" @change="emit('stop')">
            <option v-for="count in 3" :key="count" :value="count">{{ count }}</option>
          </select>
        </label>
        <button type="button" @click="play">{{ $t('play_sentence', 'Play sentence') }}</button>
        <button type="button" @click="emit('stop')">{{ $t('article_stop_playing', 'Stop audio') }}</button>
      </div>
    </div>

    <div v-if="mode === 'reading'" class="control-group study-controls" @keydown.stop>
      <button type="button" :aria-pressed="readView === 'all'" @click="readView = 'all'">
        {{ $t('article_read_full', 'Full lesson') }}
      </button>
      <button type="button" :aria-pressed="readView === 'sentence'" @click="readView = 'sentence'">
        {{ $t('article_read_sentence', 'One sentence') }}
      </button>
    </div>

    <div
      v-if="mode !== 'listening-review' || stage === 'compare'"
      class="study-text"
      :class="{ 'reading-full': mode === 'reading' && readView === 'all' }"
    >
      <div v-for="(section, i) in displayedSections" :key="i" class="paragraph">
        <div
          v-for="(sentence, j) in section"
          :key="j"
          class="reading-sentence"
          :aria-current="sentence === current ? 'true' : undefined"
        >
          <ClickableEnglishText
            :text="sentence.text.trim()"
            :dictation="false"
            word=""
            :lookup="(event, word) => emit('lookup', event, word)"
          />
          <div v-if="settings.translate && sentence.translate" class="study-translation">{{ sentence.translate }}</div>
        </div>
      </div>
    </div>
    <p v-else class="listen-prompt" role="status">
      {{
        stage === 'slow'
          ? $t('article_listen_slow_prompt', 'Replay at a lower speed and listen for missed words.')
          : $t('article_listen_blind_prompt', 'Listen to the sentence before revealing the text.')
      }}
    </p>

    <ArticleSpeakingRecorder
      v-if="mode === 'speaking'"
      :key="`${sectionIndex}-${sentenceIndex}-${current.text}`"
      ref="recorder"
      @reference="playSentence"
      @stop-reference="emit('stop')"
    />

  </section>
</template>

<style scoped lang="scss">
.article-study {
  margin: auto;
  width: min(100%, 68rem);
  padding: 1.5rem var(--edge);
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
}

.article-study:has(.reading-full) {
  min-height: 0;
  grid-template-rows: auto minmax(0, 1fr);
  padding-block: 0.75rem;
}

.study-controls,
.control-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
  justify-content: center;
  font:
    0.9rem/1.45 system-ui,
    sans-serif;
}

.study-controls {
  gap: 0.65rem;
}

button,
select {
  min-height: 2.15rem;
  padding: 0.32rem 0.6rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.35rem;
  color: inherit;
  @apply bg-second;
  font: inherit;
  cursor: pointer;

  &[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}

.study-text,
.listen-prompt {
  padding: clamp(1rem, 4vw, 2.3rem);
  text-align: center;
}

.study-text {
  font: clamp(1.3rem, 3.2vw, 2rem)/1.6 var(--en-article-family);
  word-break: normal;
  overflow-wrap: anywhere;
}

.reading-full {
  box-sizing: border-box;
  min-height: 0;
  max-height: 58dvh;
  padding-block: 0.25rem;
  overscroll-behavior: contain;
  overflow-y: auto;
  text-align: start;
  font-size: clamp(1.1rem, 2vw, 1.45rem);

  .paragraph + .paragraph {
    margin-top: 1rem;
  }
  .reading-sentence[aria-current] {
    border-inline-start: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }
  .reading-sentence {
    padding: 0.2rem 0.65rem;
  }
}

.study-translation,
.listen-prompt {
  color: var(--color-font-2);
  font:
    0.95rem/1.5 system-ui,
    sans-serif;
}
.listen-prompt {
  font-size: clamp(1.4rem, 2.25vw, 2.25rem);
  color: var(--color-article);
}
</style>
