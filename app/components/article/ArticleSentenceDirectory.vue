<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Article, Dict, Sentence } from '@/core/types'
import { toLearningSentence } from '@/core/stores/learning'
import ArticleLessonDetail from './ArticleLessonDetail.vue'

const open = defineModel<boolean>({ default: false })
const props = defineProps<{
  article: Article
  book: Pick<Dict, 'id' | 'name'>
  sectionIndex: number
  sentenceIndex: number
  pronunciations?: Map<string, string>
  canPractice: boolean
}>()
const emit = defineEmits<{
  select: [sectionIndex: number, sentenceIndex: number]
  play: [sentence: Sentence]
  playWord: [word: string]
  stop: []
}>()

const dialog = ref<HTMLDialogElement>()
const search = ref('')
const previewNumber = ref(1)
const detailArea = ref<HTMLElement>()

const entries = computed(() =>
  props.article.sections
    .flatMap((section, i) => section.map((sentence, j) => ({ sentence, i, j })))
    .map((entry, index) => ({ ...entry, number: index + 1 }))
)
const practiceEntry = computed(() =>
  entries.value.find(entry => entry.i === props.sectionIndex && entry.j === props.sentenceIndex)
)
const filteredEntries = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return entries.value
  return entries.value.filter(({ sentence }) =>
    `${sentence.text} ${sentence.translate ?? ''}`.toLowerCase().includes(query)
  )
})
const preview = computed(
  () => filteredEntries.value.find(entry => entry.number === previewNumber.value) ?? filteredEntries.value[0]
)
const learningSentence = computed(() => preview.value && toLearningSentence(props.book, props.article, preview.value.i, preview.value.j))

watch(open, async value => {
  if (!value) {
    dialog.value?.close()
    return
  }

  search.value = ''
  previewNumber.value = practiceEntry.value?.number ?? 1
  dialog.value?.showModal()
  await nextTick()
  if (!open.value) return
  dialog.value?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  if (detailArea.value) detailArea.value.scrollTop = 0
})

watch(
  () => preview.value?.number,
  () => {
    if (!open.value) return
    emit('stop')
    if (detailArea.value) detailArea.value.scrollTop = 0
  }
)

function close() {
  if (!open.value) return
  emit('stop')
  open.value = false
}

function onClose() {
  if (!dialog.value?.open) close()
}

function practicePreview() {
  if (!preview.value || !props.canPractice) return
  const { i, j } = preview.value
  close()
  emit('select', i, j)
}
</script>

<template>
  <dialog
    ref="dialog"
    class="lesson-overview"
    data-native-keyboard
    aria-labelledby="lesson-overview-title"
    @cancel.prevent="close"
    @close="onClose"
    @click.stop
    @keydown.esc.prevent="close"
    @keydown.stop
    @keyup.stop
  >
    <header class="overview-header">
      <div>
        <h2 id="lesson-overview-title">{{ $t('article_learning_content', 'Learning content') }}</h2>
        <p>
          {{ article.title }} <span aria-hidden="true">·</span>
          {{ $t('article_lesson_sentence_count', { count: entries.length }, '{count} sentences') }}
        </p>
      </div>
      <button type="button" class="close-overview" :aria-label="$t('close', 'Close')" autofocus @click="close">
        ×
      </button>
    </header>

    <div class="overview-grid">
      <nav class="lesson-index" :aria-label="$t('article_sentence_directory', 'Sentence list')">
        <input
          v-model="search"
          type="search"
          :placeholder="$t('article_find_sentence', 'Find by text or translation')"
          :aria-label="$t('article_find_sentence', 'Find by text or translation')"
        />
        <ol v-if="filteredEntries.length" class="index-scroll">
          <li v-for="entry in filteredEntries" :key="entry.number">
            <button
              type="button"
              :aria-current="entry.number === preview?.number ? 'true' : undefined"
              @click="previewNumber = entry.number"
            >
              <span class="sentence-number">{{ entry.number }}</span>
              <span>
                <strong>{{ entry.sentence.text }}</strong>
                <span v-if="entry.sentence.translate" class="index-translation">{{ entry.sentence.translate }}</span>
              </span>
            </button>
          </li>
        </ol>
        <p v-else class="empty-note" role="status">{{ $t('article_no_sentences', 'No matching sentences') }}</p>
      </nav>

      <div ref="detailArea" class="lesson-detail-scroll">
        <ArticleLessonDetail
          v-if="open && preview"
          :number="preview.number"
          :sentence="preview.sentence"
          :learning-sentence="learningSentence"
          :glossary="article.newWords ?? []"
          :pronunciations="pronunciations"
          :previous="entries[preview.number - 2]?.sentence"
          :next="entries[preview.number]?.sentence"
          :can-practice="canPractice"
          @play="emit('play', preview.sentence)"
          @play-word="emit('playWord', $event)"
          @practice="practicePreview"
        />
      </div>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
.lesson-overview {
  width: min(61rem, calc(100vw - 1.25rem));
  height: min(45rem, calc(100dvh - 1.25rem));
  padding: 0;
  margin: auto;
  box-sizing: border-box;
  border: 1px solid var(--color-item-border);
  border-radius: 0.75rem;
  color: var(--color-article);
  @apply bg-primary;
  font:
    0.93rem/1.5 system-ui,
    sans-serif;
  overflow: hidden;

  &[open] {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
  }

  &::backdrop {
    background: rgb(0 0 0 / 46%);
  }
}

.overview-header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.9rem 1.2rem;
  border-bottom: 1px solid var(--color-item-border);

  h2 {
    margin: 0;
    font-size: 1.18rem;
    font-weight: 650;
  }
  p {
    margin: 0.2rem 0 0;
    color: var(--color-font-2);
  }
}

.close-overview {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 1px solid var(--color-item-border);
  border-radius: 0.4rem;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font:
    1.2rem/1 system-ui,
    sans-serif;
}

.overview-grid {
  display: grid;
  grid-template-columns: minmax(12rem, 31%) minmax(0, 1fr);
  min-height: 0;
}

.lesson-index {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  padding: 0.65rem;
  gap: 0.6rem;
  border-inline-end: 1px solid var(--color-item-border);
  @apply bg-second;

  input {
    width: 100%;
    box-sizing: border-box;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--color-item-border);
    border-radius: 0.35rem;
    color: inherit;
    @apply bg-primary;
    font: inherit;
  }
}

.index-scroll,
.lesson-detail-scroll {
  min-height: 0;
  min-width: 0;
  overflow: auto;
  overscroll-behavior: contain;
}

.index-scroll {
  padding: 0;
  margin: 0;
  list-style: none;

  button {
    display: grid;
    grid-template-columns: 2rem minmax(0, 1fr);
    width: 100%;
    gap: 0.35rem;
    text-align: start;
    overflow-wrap: anywhere;
    padding: 0.45rem 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.35rem;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &:hover,
    &[aria-current='true'] {
      @apply bg-primary;
    }
    &[aria-current='true'] {
      border-color: var(--color-select-bg);
    }
  }
}

.sentence-number,
.index-translation,
.empty-note {
  color: var(--color-font-2);
}
.sentence-number {
  font-variant-numeric: tabular-nums;
}
.index-translation {
  display: block;
  font-size: 0.8rem;
}
.empty-note {
  margin: 0;
}

@media (max-width: 640px) {
  .overview-header {
    padding: 0.7rem 0.8rem;
  }
  .overview-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 33%) minmax(0, 1fr);
  }
  .lesson-index {
    border-inline-end: 0;
    border-bottom: 1px solid var(--color-item-border);
  }
}
</style>
