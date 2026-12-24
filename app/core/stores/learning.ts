import { get, update } from 'idb-keyval'
import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { createEmptyCard, Rating, type Card } from 'ts-fsrs'
import dayjs from 'dayjs'
import { useNextCard } from '../hooks/fsrs'
import type { Article, Dict, Sentence } from '../types/types'

const storageKey = 'typewords-learning-library-v1'

export interface LearningSource {
  bookId: string
  bookTitle: string
  lessonTitle: string
}

export interface LearningSentence extends LearningSource {
  id: string
  text: string
  translation: string
  audioSrc: string
  audioFileId: string
  audioPosition: number[]
}

export interface SentenceRecord {
  sentence: LearningSentence
  savedAt?: number
  skippedAt?: number
  note?: string
  noteUpdatedAt?: number
  practiceCount?: number
  reviewedAt?: number
  card?: Card
}

interface LearningDay {
  sentences: number
  reviews: number
  reviewMs: number
}

interface LearningData {
  sentences: Record<string, SentenceRecord>
  wordSources: Record<string, LearningSource>
  days: Record<string, LearningDay>
}

function emptyData(): LearningData {
  return { sentences: {}, wordSources: {}, days: {} }
}

export function toLearningSentence(
  book: Pick<Dict, 'id' | 'name'>,
  article: Article,
  sectionIndex: number,
  sentenceIndex: number
): LearningSentence | undefined {
  const sentence: Sentence | undefined = article.sections[sectionIndex]?.[sentenceIndex]
  if (!sentence || !book.id || article.id == null) return
  const text = sentence.text.trim()
  if (!text) return
  return {
    id: JSON.stringify([String(book.id), String(article.id), sectionIndex, sentenceIndex, text]),
    bookId: String(book.id),
    bookTitle: book.name,
    lessonTitle: article.title,
    text,
    translation: sentence.translate?.trim() ?? '',
    audioSrc: article.ukAudio?.lrcPosition.some(position => position === sentence.audioPosition)
      ? article.ukAudio.audioSrc : article.audioSrc || '',
    audioFileId: article.audioFileId || '',
    audioPosition: [...(sentence.audioPosition ?? [])],
  }
}

export function learningWordKey(word: string) {
  return word.trim().toLowerCase().replace(/’/g, "'")
}

function dayEntry(data: LearningData, timestamp: number) {
  return (data.days[dayjs(timestamp).format('YYYY-MM-DD')] ??= { sentences: 0, reviews: 0, reviewMs: 0 })
}

export const useLearningStore = defineStore('learningLibrary', () => {
  const data = shallowRef<LearningData>(emptyData())
  const loaded = shallowRef(false)
  const { nextCard } = useNextCard()
  let initialLoad: Promise<void> | undefined
  let revision = 0
  let appliedRevision = 0

  async function load() {
    if (loaded.value) return
    initialLoad ??= get<LearningData>(storageKey)
      .then(value => {
        if (value) data.value = value
        loaded.value = true
      })
      .finally(() => {
        initialLoad = undefined
      })
    return initialLoad
  }

  async function change(apply: (draft: LearningData) => void) {
    await load()
    const currentRevision = ++revision
    let saved: LearningData
    await update<LearningData>(storageKey, value => {
      saved = value ?? emptyData()
      apply(saved)
      return saved
    })
    if (currentRevision > appliedRevision) {
      appliedRevision = currentRevision
      data.value = saved!
    }
  }

  function changeSentence(sentence: LearningSentence, apply: (item: SentenceRecord, draft: LearningData) => void) {
    return change(draft => {
      const item = (draft.sentences[sentence.id] ??= { sentence })
      item.sentence = { ...sentence, audioPosition: [...sentence.audioPosition] }
      apply(item, draft)
    })
  }

  function saveForReview(sentence: LearningSentence) {
    return changeSentence(sentence, item => {
      item.savedAt ??= Date.now()
    })
  }

  function saveNote(sentence: LearningSentence, note: string) {
    const trimmed = note.trim()
    if (!trimmed) return Promise.resolve()
    return changeSentence(sentence, item => {
      item.note = trimmed
      item.noteUpdatedAt = Date.now()
    })
  }

  function setSkipped(sentence: LearningSentence, skipped: boolean) {
    return changeSentence(sentence, item => {
      item.skippedAt = skipped ? (item.skippedAt ?? Date.now()) : undefined
    })
  }

  function recordPractice(sentence: LearningSentence, madeMistake: boolean) {
    return changeSentence(sentence, (item, draft) => {
      const now = Date.now()
      item.practiceCount = (item.practiceCount ?? 0) + 1
      dayEntry(draft, now).sentences++
      if (madeMistake) item.savedAt ??= now
    })
  }

  function reviewSentence(sentence: LearningSentence, correct: boolean, duration: number) {
    return changeSentence(sentence, (item, draft) => {
      const now = Date.now()
      item.savedAt ??= now
      item.reviewedAt = now
      item.card = nextCard(item.card ?? createEmptyCard(), correct ? Rating.Good : Rating.Again)
      const today = dayEntry(draft, now)
      today.reviews++
      today.reviewMs += Math.max(0, duration)
    })
  }

  function recordWordReview(duration: number) {
    return change(draft => {
      const today = dayEntry(draft, Date.now())
      today.reviews++
      today.reviewMs += Math.max(0, duration)
    })
  }

  function rememberWordSource(word: string, source: LearningSource) {
    const { bookId, bookTitle, lessonTitle } = source
    return change(draft => {
      draft.wordSources[JSON.stringify(learningWordKey(word))] ??= { bookId, bookTitle, lessonTitle }
    })
  }

  function wordSource(word: string) {
    return data.value.wordSources[JSON.stringify(learningWordKey(word))]
  }

  const records = computed(() => Object.values(data.value.sentences))
  const days = computed(() => data.value.days)
  function sentenceRecord(sentence: LearningSentence) {
    return data.value.sentences[sentence.id]
  }

  return {
    loaded,
    records,
    days,
    load,
    sentenceRecord,
    saveForReview,
    saveNote,
    setSkipped,
    recordPractice,
    reviewSentence,
    recordWordReview,
    rememberWordSource,
    wordSource,
  }
})
