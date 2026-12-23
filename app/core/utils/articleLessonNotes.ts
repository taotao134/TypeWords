import type { Sentence } from '../types/types'
import { resourceWrap } from './index'

type LessonMeaning = [pos: string, meaning: string]
let lessonDictionary: Promise<Map<string, LessonMeaning[]>> | undefined

export function loadLessonMeanings() {
  lessonDictionary ??= fetch(resourceWrap('/dicts/en/word/lesson-en-zh.json'))
    .then(async response => {
      if (!response.ok) throw new Error(`Lesson dictionary: ${response.status}`)
      const entries: Record<string, LessonMeaning[]> = await response.json()
      return new Map(Object.entries(entries))
    })
    .catch(() => {
      lessonDictionary = undefined
      return new Map<string, LessonMeaning[]>()
    })
  return lessonDictionary
}

export function lessonSentenceBody(sentence: Sentence): Sentence {
  const speaker = sentence.text.match(/^\s*[A-Z][A-Z .'’-]*:\s*/)
  if (!speaker) return sentence
  const colon = sentence.words.findIndex(word => word.word === ':')
  return { ...sentence, text: sentence.text.slice(speaker[0].length), words: sentence.words.slice(colon + 1) }
}

const grammarPatterns = [
  {
    key: 'be_question',
    match: /^(?:am|is|are|was|were)\b[^?]*\?/i,
    title: 'Yes/no question with be',
    detail: 'The form of be comes before the subject. The answer can begin with Yes or No.',
  },
  {
    key: 'wh_question',
    match: /^(?:who|whom|whose|what|which|when|where|why|how)\b[^?]*\?/i,
    title: 'Question word',
    detail: 'The question word signals what information the speaker is asking for.',
  },
  {
    key: 'short_answer',
    match: /^(?:yes|no),\s+(?:i|you|he|she|it|we|they)\b/i,
    title: 'Short answer',
    detail: 'Yes or No gives the answer. The pronoun and verb refer back to the previous question.',
  },
  {
    key: 'be_statement',
    match: /^(?:i|you|he|she|it|we|they|this|that)\s+(?:am|is|are|was|were)\b[^?]*[.!]?$/i,
    title: 'Subject followed by be',
    detail: 'The subject names who or what the sentence is about. The form of be agrees with the subject.',
  },
  {
    key: 'contraction',
    match: /\b(?:(?:i|you|he|she|it|we|they|that|what|who|how|here|there)'(?:m|re|s|ve|d|ll)|\w+n't)\b/i,
    title: 'Contraction',
    detail: 'The apostrophe marks omitted letters. Contractions are common in speech and informal writing.',
  },
  {
    key: 'possessive',
    match: /\b(?:my|your|its|our|their)\s+[a-z]/i,
    title: 'Possessive determiner',
    detail: 'A word such as my or your comes before a noun phrase and indicates who it is associated with.',
  },
  {
    key: 'want_to',
    match: /\bwant(?:s|ed)?\s+to\s+[a-z]/i,
    title: 'want + to + verb',
    detail: 'The infinitive phrase after want specifies the action the subject wants to do.',
  },
]

const usagePatterns = [
  {
    key: 'excuse',
    match: /\bexcuse me\b/i,
    title: 'Getting someone’s attention',
    detail: 'Excuse me is a polite way to get someone’s attention or begin a request.',
    example: 'Excuse me, is this seat taken?',
  },
  {
    key: 'pardon',
    match: /^(?:i beg your )?pardon\s*\?/i,
    title: 'Asking someone to repeat',
    detail: 'Pardon? is a short, polite request to hear what was said again.',
    example: 'Pardon? Could you say that again?',
  },
  {
    key: 'thanks',
    match: /\bthank you\b|\bthanks\b/i,
    title: 'Expressing thanks',
    detail: 'Thank you acknowledges a favor or kindness. Very much makes the thanks stronger.',
    example: 'Thank you for your help.',
  },
  {
    key: 'introductions',
    match: /\bnice to (?:meet|see) you\b/i,
    title: 'Meeting and greeting',
    detail: 'Nice to meet you suits a first introduction. Nice to see you can greet someone you already know.',
    example: 'Hi, I’m Alex. Nice to meet you.',
  },
  {
    key: 'wellbeing',
    match: /\bhow (?:are you|is\b)|\bhow's\b/i,
    title: 'Asking how someone is',
    detail: 'This greeting invites a short answer about how someone is doing.',
    example: 'How are you? I’m well, thanks.',
  },
  {
    key: 'apology',
    match: /\bsorry\b/i,
    title: 'Apologizing',
    detail: 'Sorry can acknowledge a mistake or inconvenience. You can name the reason after sorry for.',
    example: 'Sorry for the mix-up.',
  },
]

export function articleLessonNotes(text: string) {
  const body = text.trim().replace(/[’‘]/g, "'")
  return {
    grammar: grammarPatterns.filter(pattern => pattern.match.test(body)),
    usage: usagePatterns.filter(pattern => pattern.match.test(body)),
  }
}
