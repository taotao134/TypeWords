import nlp from 'compromise/three'
import { PracticeArticleWordType } from '../types/enum'
import type { ArticleWord, Sentence, Word } from '../types/types'
import { resourceWrap } from './index'

const partOfSpeechTags = {
  Pronoun: 'pronoun',
  Auxiliary: 'auxiliary',
  Modal: 'auxiliary',
  Determiner: 'determiner',
  Conjunction: 'conjunction',
  Preposition: 'preposition',
  Interjection: 'interjection',
  Adjective: 'adjective',
  Adverb: 'adverb',
  Verb: 'verb',
  Noun: 'noun',
} as const

export function articlePartsOfSpeech(sentence: Sentence) {
  const text = sentence.words.map(word => word.word + (word.nextSpace ? ' ' : '')).join('')
  const tagged = nlp(text).json({ offset: true }) as {
    terms: { text: string; tags: string[]; offset: { start: number } }[]
  }[]
  const tagsByOffset = new Map<number, string[]>()
  for (const { terms } of tagged) {
    for (const term of terms) {
      if (term.text) tagsByOffset.set(term.offset.start, term.tags)
    }
  }

  let offset = 0
  return sentence.words.map((word, index) => {
    let tags = tagsByOffset.get(offset)
    offset += word.word.length + (word.nextSpace ? 1 : 0)
    if (word.type !== PracticeArticleWordType.Word) return
    const key = articleWordKey(word.word)
    const next = sentence.words[index + 1]
    if (key === 'to' && next?.type === PracticeArticleWordType.Word) {
      return tagsByOffset.get(offset)?.includes('Verb') ? 'infinitive_marker' : 'preposition'
    }
    if (key === 'now' && next?.word.toLowerCase() !== 'that') return 'adverb' as const
    if (tags?.includes('Expression')) tags = nlp(word.word).json()[0]?.terms[0]?.tags
    const match = Object.keys(partOfSpeechTags).find(tag => tags?.includes(tag))
    if (match) return partOfSpeechTags[match as keyof typeof partOfSpeechTags]
    if (tags?.includes('Expression')) return 'interjection' as const
  })
}

export function articleAnswerGroups(sentence: Sentence, parts: ReturnType<typeof articlePartsOfSpeech>) {
  const words = sentence.words
  const plain = [{ role: '', start: 0, end: words.length }]
  const subject = parts.findIndex(part => part === 'noun' || part === 'pronoun')
  const firstVerb = parts.findIndex(part => part === 'verb' || part === 'auxiliary')
  if (
    subject < 0 ||
    firstVerb <= subject ||
    words.some((word, index) => /[?,;:]/.test(word.word) || parts[index] === 'conjunction')
  )
    return plain

  let verbEnd = firstVerb + 1
  if (parts[firstVerb] === 'auxiliary') {
    while (parts[verbEnd] === 'adverb' || parts[verbEnd] === 'auxiliary') verbEnd++
    if (parts[verbEnd] === 'verb') verbEnd++
  }

  let tail = words.length
  while (tail > verbEnd && words[tail - 1].type === PracticeArticleWordType.Symbol) tail--
  let adverbStart = tail
  while (adverbStart > verbEnd && parts[adverbStart - 1] === 'adverb') adverbStart--
  if (parts[adverbStart - 1] === 'preposition') adverbStart = tail

  const groups = [
    { role: 'subject', start: 0, end: firstVerb },
    { role: 'verb', start: firstVerb, end: tail === verbEnd ? words.length : verbEnd },
  ]
  if (verbEnd < adverbStart) {
    const role = parts[verbEnd] === 'infinitive_marker' ? 'infinitive' : 'complement'
    groups.push({ role, start: verbEnd, end: adverbStart === tail ? words.length : adverbStart })
  }
  if (adverbStart < tail) groups.push({ role: 'adverbial', start: adverbStart, end: words.length })
  return groups
}

export function articleWordMetadata(
  word: ArticleWord,
  entry: Word | undefined,
  dialect: string,
  pronunciations?: Map<string, string>
) {
  const uk = word.phonetic0 || entry?.phonetic0
  const us = word.phonetic1 || entry?.phonetic1 || pronunciations?.get(articleWordKey(word.word))
  const requested = dialect === 'uk' ? uk : us
  const phonetic = requested || us || uk
  const translations = word.trans?.length ? word.trans : (entry?.trans ?? [])
  return {
    phonetic: phonetic && (phonetic.startsWith('/') ? phonetic : `/${phonetic}/`),
    alternateAccent: !requested && phonetic ? (us ? 'US' : 'UK') : '',
    translations,
  }
}

export function articleWordKey(word: string) {
  return word.toLowerCase().replace(/[’‘]/g, "'")
}

let localDictionary: Promise<Map<string, Word>> | undefined

export function loadLocalArticleDictionary() {
  localDictionary ??= fetch(resourceWrap('/dicts/en/word/CET4_T.json'))
    .then(async response => {
      if (!response.ok) throw new Error(`Local dictionary: ${response.status}`)
      const words: Word[] = await response.json()
      return new Map(words.map(word => [articleWordKey(word.word), word]))
    })
    .catch(() => {
      localDictionary = undefined
      return new Map<string, Word>()
    })
  return localDictionary
}

let pronunciationDictionary: Promise<Map<string, string>> | undefined

export function loadArticlePronunciations() {
  pronunciationDictionary ??= fetch(resourceWrap('/dicts/en/word/ipa-en-us.txt'))
    .then(async response => {
      if (!response.ok) throw new Error(`Pronunciation dictionary: ${response.status}`)
      const entries = new Map<string, string>()
      for (const line of (await response.text()).split(/\r?\n/)) {
        const tab = line.indexOf('\t')
        if (tab < 0) continue
        entries.set(line.slice(0, tab).toLowerCase(), line.slice(tab + 1))
      }
      return entries
    })
    .catch(() => {
      pronunciationDictionary = undefined
      return new Map<string, string>()
    })
  return pronunciationDictionary
}
