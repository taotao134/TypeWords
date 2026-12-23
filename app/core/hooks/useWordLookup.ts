import { reactive } from 'vue'
import type { Word } from '../types'
import type { LearningSource } from '../stores/learning'
import { resolveWordLookup, stripWordPunctuation } from '../utils/wordLookup.ts'

export const wordLookupState = reactive({
  visible: false,
  loading: false,
  notFound: false,
  queryWord: '',
  data: null as Word | null,
  source: undefined as LearningSource | undefined,
  x: 0,
  y: 0,
})

function updatePosition(target: HTMLElement) {
  const rect = target.getBoundingClientRect()
  wordLookupState.x = rect.left + rect.width / 2
  wordLookupState.y = rect.bottom + 8
}

let lookupRequest = 0

export function closeWordLookup() {
  lookupRequest++
  wordLookupState.visible = false
}

export async function lookupWord(
  e: MouseEvent,
  rawWord: string,
  playAudio?: (word: string) => void,
  localEntry?: Word | Promise<Word | undefined>,
  source?: LearningSource
) {
  e.stopPropagation()
  const target = e.currentTarget as HTMLElement | null
  if (!target) return
  const request = ++lookupRequest
  const query = rawWord.trim()

  updatePosition(target)
  wordLookupState.visible = true
  wordLookupState.loading = true
  wordLookupState.notFound = false
  wordLookupState.data = null
  wordLookupState.queryWord = query
  wordLookupState.source = source

  const stripped = stripWordPunctuation(rawWord)
  if (stripped) {
    playAudio?.(stripped)
  }

  let data: Word | null = null
  try {
    data = (await localEntry) ?? (await resolveWordLookup(query)).data
  } catch {}
  if (request !== lookupRequest) return
  wordLookupState.data = data
  wordLookupState.notFound = !data
  wordLookupState.loading = false
  if (wordLookupState.visible && target.isConnected) {
    updatePosition(target)
  }
}

export function useWordLookup() {
  return {
    state: wordLookupState,
    lookupWord,
    close: closeWordLookup,
  }
}
