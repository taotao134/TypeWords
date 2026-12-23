<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import SpeakerIcon from '~icons/fluent/speaker-2-20-regular'
import type { Sentence, Word } from '@/core/types'
import { getDefaultWord, PracticeArticleWordType } from '@/core/types'
import { useSettingStore } from '@/core/stores/setting'
import { useLearningStore, type LearningSentence } from '@/core/stores/learning'
import SentenceLearningActions from '@/components/learning/SentenceLearningActions.vue'
import WordLearningActions from '@/components/learning/WordLearningActions.vue'
import { articleLessonNotes, lessonSentenceBody, loadLessonMeanings } from '@/core/utils/articleLessonNotes'
import {
  articleAnswerGroups,
  articlePartsOfSpeech,
  articleWordKey,
  articleWordMetadata,
  loadLocalArticleDictionary,
} from '@/core/utils/articleWordFeedback'

const props = defineProps<{
  sentence: Sentence
  number: number
  glossary: Word[]
  pronunciations?: Map<string, string>
  previous?: Sentence
  next?: Sentence
  canPractice: boolean
  learningSentence?: LearningSentence
}>()
const emit = defineEmits<{ play: []; playWord: [word: string]; practice: [] }>()
const settings = useSettingStore()
const learning = useLearningStore()
const skipped = computed(() => props.learningSentence && learning.sentenceRecord(props.learningSentence)?.skippedAt)
const tabs = [
  { id: 'vocabulary', key: 'article_lesson_vocabulary', title: 'Vocabulary' },
  { id: 'grammar', key: 'article_lesson_grammar', title: 'Grammar' },
  { id: 'context', key: 'article_lesson_context', title: 'Context' },
] as const
const tab = ref<(typeof tabs)[number]['id']>('vocabulary')
const dictionary = shallowRef<Map<string, Word>>()
const extraMeanings = shallowRef<Awaited<ReturnType<typeof loadLessonMeanings>>>()
const loading = ref(true)

onMounted(async () => {
  await Promise.all([
    loadLocalArticleDictionary().then(entries => {
      dictionary.value = entries
    }),
    loadLessonMeanings().then(entries => {
      extraMeanings.value = entries
    }),
  ])
  loading.value = false
})

const body = computed(() => lessonSentenceBody(props.sentence))
const parts = computed(() => articlePartsOfSpeech(body.value))
const notes = computed(() => articleLessonNotes(body.value.text))
const groups = computed(() => articleAnswerGroups(body.value, parts.value).filter(group => group.role))
const glossary = computed(() => new Map(props.glossary.map(word => [articleWordKey(word.word), word])))

const dictionaryPos = {
  noun: ['n.'],
  verb: ['v.', 'vt.', 'vi.'],
  adjective: ['a.', 'adj.'],
  adverb: ['ad.', 'adv.'],
  pronoun: ['pron.'],
  auxiliary: ['aux.', 'aux.v.'],
  determiner: ['art.', 'det.'],
  preposition: ['prep.'],
  conjunction: ['conj.'],
  interjection: ['int.', 'interj.'],
}

const vocabulary = computed(() => {
  const seen = new Set<string>()
  return body.value.words.flatMap((word, index) => {
    if (word.type !== PracticeArticleWordType.Word) return []
    const key = articleWordKey(word.word)
    if (seen.has(key)) return []
    seen.add(key)

    const entry = glossary.value.get(key) ?? dictionary.value?.get(key)
    const metadata = articleWordMetadata(word, entry, settings.soundType, props.pronunciations)
    const meanings = metadata.translations.length
      ? metadata.translations
      : (extraMeanings.value?.get(key)?.map(([pos, cn]) => ({ pos, cn })) ?? [])
    const part = parts.value[index]
    const matchingPos: string[] = dictionaryPos[part] ?? []
    const ranked = [...meanings].sort(
      (a, b) => Number(matchingPos.includes(b.pos)) - Number(matchingPos.includes(a.pos))
    )
    return [
      {
        key,
        text: word.word,
        entry: getDefaultWord({
          ...entry,
          word: word.word,
          trans: meanings,
          phonetic0: word.phonetic0 || entry?.phonetic0 || '',
          phonetic1: word.phonetic1 || entry?.phonetic1 || props.pronunciations?.get(key)?.split(',')[0]?.replace(/^\/|\/$/g, '') || '',
        }),
        part,
        phonetic: metadata.phonetic,
        accent: metadata.alternateAccent,
        meanings: ranked.slice(0, 4),
        phrases: (word.phrases?.length ? word.phrases : (entry?.phrases ?? [])).slice(0, 3),
        examples: (word.sentences?.length ? word.sentences : (entry?.sentences ?? [])).slice(0, 2),
        synonyms: [...new Set((word.synos?.length ? word.synos : (entry?.synos ?? [])).flatMap(item => item.ws))].slice(
          0,
          5
        ),
      },
    ]
  })
})

function groupText(start: number, end: number) {
  return body.value.words
    .slice(start, end)
    .map(word => word.word + (word.nextSpace ? ' ' : ''))
    .join('')
    .trim()
}
</script>

<template>
  <section class="lesson-detail">
    <header class="selected-sentence">
      <div>
        <h3>
          <span class="detail-number">{{ number }}</span> {{ sentence.text }}
        </h3>
        <p v-if="sentence.translate" class="translation">{{ sentence.translate }}</p>
      </div>
      <div class="sentence-actions">
        <button type="button" @click="emit('play')">{{ $t('play_sentence', 'Play sentence') }}</button>
        <button v-if="canPractice && !skipped" type="button" class="practice-button" @click="emit('practice')">
          {{ $t('article_lesson_practice_sentence', 'Practice this sentence') }}
        </button>
      </div>
    </header>
    <SentenceLearningActions v-if="learningSentence" :sentence="learningSentence" />

    <div class="detail-tabs" role="group" :aria-label="$t('article_lesson_explanation', 'Sentence explanation')">
      <button v-for="item in tabs" :key="item.id" type="button" :aria-pressed="tab === item.id" @click="tab = item.id">
        {{ $t(item.key, item.title) }}
      </button>
    </div>

    <div v-if="tab === 'vocabulary'" class="detail-content" :aria-busy="loading">
      <p v-if="!vocabulary.length" class="muted">
        {{ $t('article_lesson_no_vocabulary', 'No English words in this item.') }}
      </p>
      <article v-for="word in vocabulary" :key="word.key" class="word-entry">
        <div class="word-header">
          <h4>{{ word.text }}</h4>
          <button
            type="button"
            :aria-label="$t('article_lesson_play_word', { word: word.text }, 'Play {word}')"
            @click="emit('playWord', word.text)"
          >
            <SpeakerIcon aria-hidden="true" />
          </button>
          <span v-if="word.phonetic" class="muted"
            >{{ word.phonetic }} <small>{{ word.accent }}</small></span
          >
          <span v-if="word.part" class="part-label">{{ $t(`article_pos_${word.part}`, word.part) }}</span>
          <WordLearningActions :word="word.entry" :source="learningSentence" />
        </div>
        <ul v-if="word.meanings.length" class="word-meanings">
          <li v-for="(meaning, index) in word.meanings" :key="index">
            <small v-if="meaning.pos" class="muted">{{ meaning.pos }}</small> {{ meaning.cn }}
          </li>
        </ul>
        <p v-else-if="!loading" class="muted">
          {{ $t('article_lesson_no_definition', 'No local definition for this word.') }}
        </p>
        <dl v-if="word.synonyms.length || word.phrases.length || word.examples.length" class="word-extensions">
          <template v-if="word.synonyms.length">
            <dt>{{ $t('article_lesson_synonyms', 'Synonyms') }}</dt>
            <dd>{{ word.synonyms.join(' · ') }}</dd>
          </template>
          <template v-if="word.phrases.length">
            <dt>{{ $t('article_lesson_phrases', 'Phrases') }}</dt>
            <dd v-for="(item, index) in word.phrases" :key="`phrase-${index}`">
              {{ item.c }} <span class="muted">{{ item.cn }}</span>
            </dd>
          </template>
          <template v-if="word.examples.length">
            <dt>{{ $t('article_lesson_examples', 'Examples') }}</dt>
            <dd v-for="(item, index) in word.examples" :key="`example-${index}`">
              {{ item.c }} <span class="muted">{{ item.cn }}</span>
            </dd>
          </template>
        </dl>
      </article>
    </div>

    <div v-else-if="tab === 'grammar'" class="detail-content">
      <dl v-if="groups.length" class="structure-list">
        <div v-for="group in groups" :key="group.start">
          <dt>{{ $t(`article_role_${group.role}`, group.role) }}</dt>
          <dd>{{ groupText(group.start, group.end) }}</dd>
        </div>
      </dl>
      <article v-for="note in notes.grammar" :key="note.key" class="study-note">
        <h4>{{ $t(`article_lesson_${note.key}_title`, note.title) }}</h4>
        <p>{{ $t(`article_lesson_${note.key}_detail`, note.detail) }}</p>
      </article>
      <div v-if="!groups.length && !notes.grammar.length">
        <p class="muted">
          {{
            $t('article_lesson_no_structure', 'A complete structure is unavailable. The word classes are shown below.')
          }}
        </p>
        <ul class="word-classes">
          <li v-for="word in vocabulary.filter(item => item.part)" :key="word.key">
            {{ word.text }} <small>{{ $t(`article_pos_${word.part}`, word.part) }}</small>
          </li>
        </ul>
      </div>
    </div>

    <div v-else class="detail-content">
      <article v-for="note in notes.usage" :key="note.key" class="study-note">
        <h4>{{ $t(`article_lesson_${note.key}_title`, note.title) }}</h4>
        <p>{{ $t(`article_lesson_${note.key}_detail`, note.detail) }}</p>
        <blockquote>{{ note.example }}</blockquote>
      </article>
      <div v-if="previous || next" class="surrounding-sentences">
        <h4>{{ $t('article_lesson_surrounding', 'Surrounding sentences') }}</h4>
        <div v-if="previous">
          <small>{{ $t('article_previous_sentence', 'Previous sentence') }}</small>
          <p>{{ previous.text }}</p>
          <span v-if="previous.translate" class="muted">{{ previous.translate }}</span>
        </div>
        <div v-if="next">
          <small>{{ $t('article_next_sentence', 'Next sentence') }}</small>
          <p>{{ next.text }}</p>
          <span v-if="next.translate" class="muted">{{ next.translate }}</span>
        </div>
      </div>
      <p v-if="!notes.usage.length && !previous && !next" class="muted">
        {{ $t('article_lesson_no_context', 'No additional context for this sentence.') }}
      </p>
    </div>
  </section>
</template>

<style scoped lang="scss">
.lesson-detail {
  padding: clamp(0.7rem, 2.5vw, 1.5rem);
}

.selected-sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  justify-content: space-between;
  gap: 0.55rem 1rem;
  padding-bottom: 0.9rem;

  h3 {
    margin: 0;
    font-size: 1.22rem;
    font-weight: 650;
    overflow-wrap: anywhere;
  }
  .translation {
    margin: 0.25rem 0 0;
    color: var(--color-font-2);
  }
}

.detail-number {
  display: inline-block;
  margin-inline-end: 0.25rem;
  font:
    0.85rem/1.5 system-ui,
    sans-serif;
  font-variant-numeric: tabular-nums;
  color: var(--color-font-2);
}

.sentence-actions,
.detail-tabs,
.word-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

button {
  padding: 0.3rem 0.55rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.35rem;
  @apply bg-second;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.practice-button {
  color: white;
  background: var(--btn-primary, #4b5563);
}
.detail-tabs {
  padding-bottom: 0.65rem;
  border-bottom: 1px solid var(--color-item-border);
}
.detail-tabs button[aria-pressed='true'] {
  border-color: var(--color-select-bg);
}
.detail-content {
  padding-block: 0.65rem;
}
.muted {
  color: var(--color-font-2);
}
.word-entry + .word-entry {
  border-top: 1px solid var(--color-item-border);
  margin-top: 0.7rem;
  padding-top: 0.7rem;
}
.word-header h4 {
  margin: 0;
  font-size: 1.04rem;
  font-weight: 650;
}
.word-header button {
  display: grid;
  place-items: center;
  padding: 0.24rem;
  border-color: transparent;
}
.part-label {
  color: var(--color-font-2);
  font-size: 0.83rem;
}
.word-meanings,
.word-extensions {
  margin-block: 0.4rem;
}
.word-meanings {
  padding-inline-start: 1.2rem;
}
.word-extensions dt {
  color: var(--color-font-2);
  margin-top: 0.35rem;
}
.word-extensions dd {
  margin-inline-start: 0;
}
.structure-list {
  display: grid;
  gap: 0.4rem;
  margin: 0 0 0.8rem;
}
.structure-list div,
.surrounding-sentences div {
  border-inline-start: 2px solid var(--color-select-bg);
  padding-inline-start: 0.55rem;
}
.structure-list dt,
.surrounding-sentences small {
  color: var(--color-font-2);
}
.structure-list dd {
  margin: 0;
  font-weight: 600;
}
.word-classes {
  display: flex;
  gap: 0.4rem 0.8rem;
  flex-wrap: wrap;
  list-style: none;
  padding: 0;
}
.study-note h4,
.surrounding-sentences h4 {
  margin: 0 0 0.2rem;
  font-weight: 650;
}
.study-note p,
.study-note blockquote,
.surrounding-sentences p {
  margin: 0.2rem 0;
}
.study-note + .study-note,
.surrounding-sentences {
  margin-top: 0.85rem;
}
.study-note blockquote {
  font-style: italic;
}
.surrounding-sentences div {
  margin-top: 0.45rem;
}
</style>
