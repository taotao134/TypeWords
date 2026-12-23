<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import type { Sentence, Word } from '@/core/types'
import { PracticeArticleWordType } from '@/core/types'
import { useSettingStore } from '@/core/stores/setting'
import {
  articleAnswerGroups,
  articlePartsOfSpeech,
  articleWordKey,
  articleWordMetadata,
  loadLocalArticleDictionary,
} from '@/core/utils/articleWordFeedback'

const props = defineProps<{
  sentence: Sentence
  glossary: Word[]
  pronunciations?: Map<string, string>
}>()
const emit = defineEmits<{ lookup: [event: MouseEvent, word: string] }>()
const settings = useSettingStore()
const dictionary = shallowRef<Map<string, Word>>()

onMounted(async () => {
  dictionary.value = await loadLocalArticleDictionary()
})

const parts = computed(() => articlePartsOfSpeech(props.sentence))
const groups = computed(() => articleAnswerGroups(props.sentence, parts.value))
const glossary = computed(() => new Map(props.glossary.map(word => [articleWordKey(word.word), word])))
const words = computed(() =>
  props.sentence.words.map((word, index) => {
    const key = articleWordKey(word.word)
    const entry = glossary.value.get(key) ?? dictionary.value?.get(key)
    const info = articleWordMetadata(word, entry, settings.soundType, props.pronunciations)
    return {
      text: word.word,
      isWord: word.type === PracticeArticleWordType.Word,
      part: parts.value[index] || info.translations[0]?.pos,
      inferredPart: parts.value[index],
      meaning: info.translations[0]?.cn?.split(/[；;]/)[0],
      ...info,
    }
  })
)
</script>

<template>
  <aside class="sentence-answer" :aria-label="$t('article_answer_analysis', 'Answer breakdown')">
    <div class="answer-groups">
      <div v-for="group in groups" :key="group.start" class="answer-group" :class="group.role && 'labeled'">
        <small v-if="group.role" class="group-label">{{ $t(`article_role_${group.role}`, group.role) }}</small>
        <div class="answer-words">
          <template v-for="(word, index) in words.slice(group.start, group.end)" :key="index">
            <button v-if="word.isWord" type="button" class="answer-word" @click="emit('lookup', $event, word.text)">
              <span v-if="word.phonetic" class="phonetic">{{ word.phonetic }} {{ word.alternateAccent }}</span>
              <strong>{{ word.text }}</strong>
              <span v-if="word.meaning" class="word-meaning">{{ word.meaning }}</span>
              <small v-if="word.inferredPart">{{ $t(`article_pos_${word.inferredPart}`, word.inferredPart) }}</small>
              <small v-else-if="word.part">{{ word.part }}</small>
            </button>
            <span v-else class="answer-symbol">{{ word.text }}</span>
          </template>
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.sentence-answer {
  padding: 0.65rem;
  margin-top: 0.8rem;
  color: var(--color-article);
  border: 1px solid var(--color-item-border);
  border-radius: 0.55rem;
  @apply bg-second;
  font:
    0.85rem/1.45 system-ui,
    sans-serif;
}

.answer-groups,
.answer-words {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 0.35rem;
}

.answer-group {
  min-width: 0;
  max-width: 100%;
  padding: 0.25rem;
}

.answer-group.labeled {
  border-inline-start: 2px solid var(--color-select-bg);
  padding-inline: 0.4rem;
}

.group-label {
  display: block;
  font-weight: 700;
  color: var(--color-font-2);
  margin-bottom: 0.25rem;
}

.answer-word {
  display: grid;
  align-content: start;
  grid-template-rows: minmax(1.2rem, auto) auto auto auto;
  gap: 0.1rem;
  min-width: 2.2rem;
  max-width: 14rem;
  padding: 0.25rem 0.4rem;
  border: 0;
  border-radius: 0.25rem;
  color: inherit;
  text-align: start;
  font: inherit;
  background: transparent;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    @apply bg-primary;
  }

  strong {
    grid-row: 2;
    font-size: 1rem;
  }

  small,
  .phonetic {
    color: var(--color-font-2);
  }
}

.answer-symbol {
  align-self: center;
}
.word-meaning {
  overflow-wrap: anywhere;
}
</style>
