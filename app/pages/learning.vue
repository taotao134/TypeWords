<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import saveAs from 'file-saver'
import dayjs from 'dayjs'
import { Toast } from '@/base'
import LearningProgress from '@/components/learning/LearningProgress.vue'
import LearningReview from '@/components/learning/LearningReview.vue'
import { useDataSyncPersistence } from '@/core/composables/useDataSyncPersistence'
import SentenceLearningActions from '@/components/learning/SentenceLearningActions.vue'
import { useWordOptions } from '@/core/hooks/dict'
import { useBaseStore } from '@/core/stores/base'
import { learningWordKey, useLearningStore, type LearningSource, type SentenceRecord } from '@/core/stores/learning'
import type { Word } from '@/core/types'

const route = useRoute()
const { t } = useI18n()
const base = useBaseStore()
const library = useLearningStore()
const { saveDictState } = useDataSyncPersistence()
const { isWordCollect, toggleWordCollect, delSimpleWord } = useWordOptions()
const tabs = [
  { id: 'review', key: 'learning_review', label: 'Review' },
  { id: 'vocabulary', key: 'learning_vocabulary', label: 'Vocabulary' },
  { id: 'known', key: 'learning_known', label: 'Familiar words' },
  { id: 'notes', key: 'learning_notes', label: 'Notes' },
  { id: 'skip', key: 'learning_skipped', label: 'Skipped items' },
  { id: 'progress', key: 'learning_growth', label: 'Progress' },
] as const

interface LibraryItem {
  id: string
  text: string
  description?: string
  source?: LearningSource
  record?: SentenceRecord
  word?: Word
  noteKey?: string
  note?: string
  due?: number
  reviewedAt?: number
}

type ReviewQuestions = InstanceType<typeof LearningReview>['$props']['questions']
const tab = computed(() => tabs.find(item => item.id === route.query.tab)?.id ?? 'review')
const search = ref('')
const course = ref('')
const selecting = ref(false)
const selected = ref(new Set<string>())
const session = ref<ReviewQuestions>()
const editingWordNote = ref<string>()
const noteDraft = ref('')
const savingWord = ref(false)
const now = ref(Date.now())
const loadError = ref(false)
let clock: ReturnType<typeof setInterval> | undefined

async function loadLibrary() {
  loadError.value = false
  try {
    await library.load()
  } catch {
    loadError.value = true
  }
}

onMounted(() => {
  void loadLibrary()
  clock = setInterval(() => {
    now.value = Date.now()
  }, 30000)
})
onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
})

const familiar = computed(() => new Set(base.known.words.map(word => learningWordKey(word.word))))

function dateNumber(date?: Date | string | number) {
  if (date == null) return undefined
  const time = new Date(date).getTime()
  return Number.isFinite(time) ? time : undefined
}

function wordItem(word: Word): LibraryItem {
  const normalized = learningWordKey(word.word)
  const card = base.fsrsData[word.word] ?? base.fsrsData[normalized]
  const ipa = word.phonetic1 || word.phonetic0
  return {
    id: `word:${normalized}`,
    text: word.word,
    description: [
      ipa && (ipa.startsWith('/') ? ipa : `/${ipa}/`),
      word.trans
        ?.map(item => item.cn)
        .filter(Boolean)
        .slice(0, 3)
        .join('；'),
    ]
      .filter(Boolean)
      .join('  '),
    word,
    source: library.wordSource(word.word),
    due: dateNumber(card?.due),
    reviewedAt: dateNumber(card?.last_review),
  }
}

function sentenceItem(record: SentenceRecord): LibraryItem {
  return {
    id: record.sentence.id,
    text: record.sentence.text,
    description: record.sentence.translation,
    source: record.sentence,
    note: record.note,
    record,
    due: dateNumber(record.card?.due),
    reviewedAt: record.reviewedAt,
  }
}

const vocabulary = computed(() =>
  [...new Map(base.collectWord.words.map(word => [learningWordKey(word.word), word])).values()].map(wordItem)
)
const knownWords = computed(() =>
  [...new Map(base.known.words.map(word => [learningWordKey(word.word), word])).values()].map(wordItem)
)
const reviewedWords = computed(() =>
  vocabulary.value.filter(item => item.word && !familiar.value.has(learningWordKey(item.word.word)))
)

const items = computed<LibraryItem[]>(() => {
  switch (tab.value) {
    case 'review':
      return [
        ...library.records.filter(item => item.savedAt && !item.skippedAt).map(sentenceItem),
        ...reviewedWords.value,
      ].sort((a, b) => (a.due ?? 0) - (b.due ?? 0))
    case 'vocabulary':
      return vocabulary.value
    case 'known':
      return knownWords.value
    case 'skip':
      return [...library.records.filter(item => item.skippedAt).map(sentenceItem), ...knownWords.value]
    case 'notes':
      return [
        ...library.records
          .filter(item => item.note)
          .sort((a, b) => (b.noteUpdatedAt ?? 0) - (a.noteUpdatedAt ?? 0))
          .map(sentenceItem),
        ...Object.entries(base.noteData)
          .filter(([, note]) => note?.trim())
          .map(([noteKey, note]) => ({
            id: `note:${noteKey}`,
            text: noteKey,
            note,
            noteKey,
            source: library.wordSource(noteKey),
          })),
      ]
    default:
      return []
  }
})

const courses = computed(() => [
  ...new Map(items.value.flatMap(item => (item.source ? [[item.source.bookId, item.source.bookTitle] as const] : []))),
])
const visible = computed(() => {
  const query = search.value.trim().toLowerCase()
  return items.value.filter(
    item =>
      (!course.value || item.source?.bookId === course.value) &&
      (!query ||
        [item.text, item.description, item.note, item.source?.lessonTitle, item.source?.bookTitle].some(text =>
          text?.toLowerCase().includes(query)
        ))
  )
})
const ready = computed(() => visible.value.filter(item => !item.due || item.due <= now.value))
const reviewedToday = computed(
  () => visible.value.filter(item => item.reviewedAt && dayjs(item.reviewedAt).isSame(now.value, 'day')).length
)
const chosen = computed(() => visible.value.filter(item => selected.value.has(item.id)))
const allSelected = computed(() => visible.value.length > 0 && chosen.value.length === visible.value.length)
const reviewable = (item: LibraryItem) =>
  Boolean(
    (item.record && !item.record.skippedAt) || (item.word && !familiar.value.has(learningWordKey(item.word.word)))
  )
const queued = computed(() =>
  (selecting.value ? chosen.value : tab.value === 'review' ? ready.value : visible.value).filter(reviewable)
)
const canReview = computed(() => tab.value === 'review' || tab.value === 'vocabulary')

watch(tab, () => {
  search.value = course.value = ''
  session.value = undefined
  selecting.value = false
  editingWordNote.value = undefined
})
watch([search, course, selecting], () => {
  selected.value = new Set()
})

function choose(id: string, checked: boolean) {
  const next = new Set(selected.value)
  if (checked) next.add(id)
  else next.delete(id)
  selected.value = next
}

function startReview(rows: LibraryItem[]) {
  const questions: ReviewQuestions = []
  for (const row of rows.filter(reviewable)) {
    if (row.record) questions.push({ type: 'sentence', sentence: row.record.sentence })
    else if (row.word) questions.push({ type: 'word', word: row.word })
  }
  if (questions.length) session.value = questions
}

async function resumeWord(word: Word) {
  if (savingWord.value) return
  savingWord.value = true
  try {
    if (!isWordCollect(word)) toggleWordCollect(word)
    delSimpleWord(word)
    await saveDictState()
  } catch {
    Toast.error(t('learning_storage_error', 'The learning library could not be saved or loaded.'))
  } finally {
    savingWord.value = false
  }
}

async function resumeSentence(record: SentenceRecord) {
  try {
    await library.setSkipped(record.sentence, false)
  } catch {
    Toast.error(t('learning_storage_error', 'The learning library could not be saved or loaded.'))
  }
}

function editWordNote(item: LibraryItem) {
  editingWordNote.value = item.noteKey
  noteDraft.value = item.note ?? ''
}

async function saveWordNote() {
  if (savingWord.value || !editingWordNote.value || !noteDraft.value.trim()) return
  const key = editingWordNote.value
  savingWord.value = true
  try {
    base.noteData[key] = noteDraft.value.trim()
    await saveDictState()
    if (editingWordNote.value === key) editingWordNote.value = undefined
  } catch {
    Toast.error(t('learning_storage_error', 'The learning library could not be saved or loaded.'))
  } finally {
    savingWord.value = false
  }
}

function exportVisible() {
  const rows = selecting.value ? chosen.value : visible.value
  if (!rows.length) return
  const payload = { version: 1, collection: tab.value, items: rows }
  saveAs(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `typewords-${tab.value}.json`)
}

function closeReview() {
  session.value = undefined
  selecting.value = false
  now.value = Date.now()
}
</script>

<template>
  <main class="learning-library">
    <header class="library-heading">
      <h1>{{ $t('learning_library', 'Learning library') }}</h1>
      <nav :aria-label="$t('learning_library', 'Learning library')" class="library-tabs">
        <NuxtLink
          v-for="item in tabs"
          :key="item.id"
          :to="{ path: '/learning', query: item.id === 'review' ? {} : { tab: item.id } }"
          :aria-current="tab === item.id ? 'page' : undefined"
        >
          {{ $t(item.key, item.label) }}
        </NuxtLink>
      </nav>
    </header>

    <p v-if="loadError" role="alert" class="library-empty">
      {{ $t('learning_storage_error', 'The learning library could not be saved or loaded.') }}
      <button type="button" @click="loadLibrary">{{ $t('learning_retry', 'Try again') }}</button>
    </p>
    <p v-else-if="!library.loaded || !base.load" class="library-empty" role="status">
      {{ $t('learning_loading', 'Loading…') }}
    </p>
    <LearningProgress v-else-if="tab === 'progress'" />
    <LearningReview v-else-if="session" :questions="session" @close="closeReview" />
    <template v-else>
      <div v-if="items.length || search || course" class="library-toolbar">
        <div class="toolbar-group">
          <input
            v-model="search"
            type="search"
            :aria-label="$t('learning_search', 'Search words, sentences or notes')"
            :placeholder="$t('learning_search', 'Search words, sentences or notes')"
          />
          <select v-if="courses.length" v-model="course" :aria-label="$t('learning_course_filter', 'Course filter')">
            <option value="">{{ $t('learning_all_courses', 'All courses') }}</option>
            <option v-for="[id, name] in courses" :key="id" :value="id">{{ name }}</option>
          </select>
        </div>
        <div class="toolbar-group">
          <button v-if="visible.length" type="button" :aria-pressed="selecting" @click="selecting = !selecting">
            {{ $t('learning_select_items', 'Select items') }}
          </button>
          <button v-if="visible.length" type="button" :disabled="selecting && !chosen.length" @click="exportVisible">
            {{ $t('export', 'Export') }}
          </button>
          <button
            v-if="canReview && visible.length"
            type="button"
            class="primary"
            :disabled="!queued.length"
            @click="startReview(queued)"
          >
            {{ $t('learning_start_review', { count: queued.length }, 'Start review ({count})') }}
          </button>
        </div>
      </div>
      <div v-if="items.length" class="library-summary">
        <span v-if="tab === 'review'">{{
          $t(
            'learning_today_review',
            { count: reviewedToday, due: ready.length },
            'Reviewed today: {count} · Due: {due}'
          )
        }}</span>
        <span v-else>{{ $t('learning_item_count', { count: visible.length }, '{count} items') }}</span>
        <label v-if="selecting && visible.length"
          ><input
            type="checkbox"
            :checked="allSelected"
            @change="selected = allSelected ? new Set() : new Set(visible.map(item => item.id))"
          />
          {{ $t('learning_select_visible', 'Select visible items') }}</label
        >
      </div>
      <div v-if="!visible.length" class="library-empty">
        <IconFluentBookOpen20Regular aria-hidden="true" />
        <p v-if="search || course">{{ $t('learning_no_matches', 'No matching items.') }}</p>
        <p v-else>{{ $t(`learning_empty_${tab}`, 'This collection is empty. Save something while practicing.') }}</p>
        <button v-if="search || course" type="button" @click="search = ''; course = ''">{{ $t('learning_clear_filters') }}</button>
        <NuxtLink v-else to="/articles">{{ $t('learning_open_lessons', 'Open lessons') }}</NuxtLink>
      </div>

      <ul v-else class="library-list">
        <li v-for="item in visible" :key="item.id" class="library-item">
          <input
            v-if="selecting"
            type="checkbox"
            :aria-label="$t('learning_select_item', { item: item.text }, 'Select {item}')"
            :checked="selected.has(item.id)"
            @change="choose(item.id, ($event.target as HTMLInputElement).checked)"
          />
          <div class="item-text">
            <h2>{{ item.text }}</h2>
            <p v-if="item.description && !item.noteKey" class="item-secondary">{{ item.description }}</p>
            <p v-if="item.source" class="item-secondary">
              {{ item.source.bookTitle }} <span aria-hidden="true">/</span> {{ item.source.lessonTitle }}
            </p>
            <p v-if="tab === 'review'" class="item-secondary">
              {{
                !item.due || item.due <= now
                  ? $t('learning_due', 'Due')
                  : $t('learning_due_on', { date: dayjs(item.due).format('YYYY-MM-DD HH:mm') }, 'Due {date}')
              }}
              <span v-if="item.record?.practiceCount || item.record?.card?.reps">
                ·
                {{
                  $t(
                    'learning_times_practiced',
                    { count: (item.record.practiceCount ?? 0) + (item.record.card?.reps ?? 0) },
                    '{count} attempts'
                  )
                }}</span
              >
              <span v-if="item.reviewedAt">
                ·
                {{
                  $t(
                    'learning_last_review',
                    { date: dayjs(item.reviewedAt).format('YYYY-MM-DD') },
                    'Last reviewed {date}'
                  )
                }}</span
              >
            </p>
            <template v-if="tab === 'notes'">
              <p class="item-note">{{ item.note }}</p>
              <SentenceLearningActions v-if="item.record" :sentence="item.record.sentence" note-only />
              <form v-else-if="item.noteKey && editingWordNote === item.noteKey" @submit.prevent="saveWordNote">
                <textarea v-model="noteDraft" rows="3" :aria-label="$t('learning_edit_note', 'Edit note')" />
                <button type="submit" :disabled="savingWord || !noteDraft.trim()">{{ $t('save', 'Save') }}</button>
                <button type="button" @click="editingWordNote = undefined">{{ $t('cancel', 'Cancel') }}</button>
              </form>
              <button v-else-if="item.noteKey" type="button" @click="editWordNote(item)">
                {{ $t('learning_edit_note', 'Edit note') }}
              </button>
            </template>
          </div>
          <div v-if="tab !== 'notes'" class="item-actions">
            <button v-if="canReview && reviewable(item)" type="button" @click="startReview([item])">
              {{ $t('learning_review_item', 'Review item') }}
            </button>
            <span
              v-if="tab === 'vocabulary' && item.word && familiar.has(learningWordKey(item.word.word))"
              class="item-secondary"
              >{{ $t('learning_marked_known', 'Familiar word') }}</span
            >
            <button
              v-if="(tab === 'known' || tab === 'skip') && item.word"
              type="button"
              @click="resumeWord(item.word)"
            >
              {{ $t('learning_resume_practice', 'Resume practice') }}
            </button>
            <button v-if="tab === 'skip' && item.record" type="button" @click="resumeSentence(item.record)">
              {{ $t('learning_resume_practice', 'Resume practice') }}
            </button>
          </div>
        </li>
      </ul>
    </template>
  </main>
</template>

<style scoped lang="scss">
.learning-library {
  box-sizing: border-box;
  max-width: 80rem;
  min-height: 100%;
  margin: 0 auto;
  padding: clamp(0.85rem, 3vw, 2.1rem);
  color: var(--color-main-text);
  font:
    0.92rem/1.5 system-ui,
    sans-serif;
}
.library-heading {
  margin-bottom: 1rem;
}
h1 {
  margin: 0 0 0.75rem;
  font-size: clamp(1.35rem, 2.4vw, 1.7rem);
  line-height: 1.25;
  font-weight: 680;
}
.library-tabs,
.library-toolbar,
.toolbar-group,
.library-summary,
.item-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.library-tabs {
  border-bottom: 1px solid var(--color-item-border);
  gap: 0.3rem 1.2rem;
}
.library-tabs a {
  padding: 0.65rem 0.15rem;
  border-bottom: 2px solid transparent;
  text-decoration: none;
  color: var(--color-font-3);
}
.library-tabs a:hover, .library-tabs a[aria-current='page'] {
  color: var(--color-article);
  border-color: #8759de;
}
.library-tabs a[aria-current='page'] { font-weight: 600; }
.library-toolbar,
.library-summary {
  justify-content: space-between;
  margin-bottom: 0.7rem;
}
.library-summary {
  color: var(--color-font-2);
}
.toolbar-group {
  max-width: 100%;
}
button,
select,
input[type='search'],
textarea {
  box-sizing: border-box;
  max-width: 100%;
  padding: 0.42rem 0.65rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.4rem;
  background: var(--bg-history);
  color: inherit;
  font: inherit;
}
button,
select {
  cursor: pointer;
}
button:disabled {
  cursor: default;
  opacity: 0.57;
}
.primary {
  background: #7041c8;
  color: #fff;
}
.library-empty {
  padding: clamp(1.4rem, 6vw, 3.2rem) 0.75rem;
  text-align: center;
  background: var(--bg-history);
  border: 1px solid var(--color-item-border);
  svg { display: block; margin: 0 auto 0.75rem; font-size: 2.25rem; color: #8967ca; }
  p { margin: 0 auto 1.2rem; max-width: 34rem; line-height: 1.8; }
  border-radius: 0.7rem;
  color: var(--color-font-2);
}
.library-empty a, .library-empty button {
  display: inline-flex;
  padding: 0.55rem 1.15rem;
  background: #7041c8;
  text-decoration: none;
  border-radius: 0.55rem;
  color: white;
  &:hover { background: #6032b3; }
}
.library-list {
  padding: 0;
  margin: 0;
  list-style: none;
  border: 1px solid var(--color-item-border);
  border-radius: 0.65rem;
  background: var(--bg-history);
}
.library-item {
  display: flex;
  align-items: start;
  gap: 0.65rem;
  padding: 1rem 1.15rem;
}
.library-item + .library-item {
  border-top: 1px solid var(--color-item-border);
}
.item-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.item-text h2 {
  margin: 0;
  font-size: 1.03rem;
  font-weight: 650;
}
.item-secondary {
  margin: 0.12rem 0 0;
  color: var(--color-font-2);
  font-size: 0.84rem;
}
.item-note {
  margin: 0.4rem 0;
  white-space: pre-wrap;
}
textarea {
  display: block;
  width: 100%;
  resize: vertical;
  margin: 0.3rem 0;
}
form button + button {
  margin-inline-start: 0.35rem;
}
@media (max-width: 580px) {
  .library-item {
    flex-wrap: wrap;
  }
  .item-actions {
    flex-basis: 100%;
  }
  .toolbar-group {
    width: 100%;
  }
  input[type='search'] {
    flex: 1;
    min-width: 0;
  }
}
</style>
