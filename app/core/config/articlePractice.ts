import type { ArticlePracticeMode } from '../types/types'

export const articlePracticeModes = {
  translation: {
    title: 'article_mode_translation',
    label: 'Chinese to English',
    description: 'Type the English sentence using its translation.',
  },
  listening: {
    title: 'article_mode_dictation',
    label: 'Dictation',
    description: 'Listen and type the English sentence.',
  },
  'listening-review': {
    title: 'article_mode_listening',
    label: 'Focused listening',
    description: 'Listen first, slow it down, then compare with the text.',
  },
  speaking: {
    title: 'article_mode_speaking',
    label: 'Speaking practice',
    description: 'Listen to the sentence, record yourself, and compare.',
  },
  reading: {
    title: 'article_mode_reading',
    label: 'Reading',
    description: 'Read the lesson or focus on one sentence. Click a word to look it up.',
  },
  progressive: {
    title: 'article_progressive_typing',
    label: 'Words to sentence',
    description: 'Type each word, then type the full sentence.',
  },
  follow: {
    title: 'article_follow_typing',
    label: 'Copy text',
    description: 'Type the English text as shown.',
  },
} satisfies Record<ArticlePracticeMode, { title: string; label: string; description: string }>
