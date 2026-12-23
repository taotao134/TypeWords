<script setup lang="ts">
import { computed, ref } from 'vue'
import { Toast } from '@/base'
import { useDataSyncPersistence } from '@/core/composables/useDataSyncPersistence'
import { useWordOptions } from '@/core/hooks/dict'
import { useLearningStore, type LearningSource } from '@/core/stores/learning'
import type { Word } from '@/core/types'

const props = defineProps<{ word: Word; source?: LearningSource }>()
const { isWordCollect, toggleWordCollect, isWordSimple, toggleWordSimple } = useWordOptions()
const learning = useLearningStore()
const { saveDictState } = useDataSyncPersistence()
const { t } = useI18n()
const saved = computed(() => isWordCollect(props.word))
const familiar = computed(() => isWordSimple(props.word))
const pending = ref<'collect' | 'familiar' | null>(null)

async function save(action: 'collect' | 'familiar') {
  if (pending.value) return
  const { word, source } = props
  pending.value = action
  try {
    if (action === 'collect' && !isWordCollect(word)) toggleWordCollect(word)
    if (action === 'familiar' && !isWordSimple(word)) toggleWordSimple(word)
    await Promise.all([saveDictState(), source && learning.rememberWordSource(word.word, source)])
  } catch {
    Toast.error(t('learning_storage_error', 'The learning library could not be saved or loaded.'))
  } finally {
    pending.value = null
  }
}
</script>

<template>
  <div class="word-learning-actions" @click.stop @keydown.enter.stop @keydown.space.stop>
    <button type="button" :disabled="Boolean(pending) || saved" @click="save('collect')">
      {{
        pending === 'collect'
          ? $t('learning_saving', 'Saving…')
          : saved
            ? $t('learning_saved_vocabulary', 'Saved to vocabulary')
            : $t('learning_add_vocabulary', 'Save word')
      }}
    </button>
    <button type="button" :disabled="Boolean(pending) || familiar" @click="save('familiar')">
      {{
        pending === 'familiar'
          ? $t('learning_saving', 'Saving…')
          : familiar
            ? $t('learning_marked_known', 'Familiar word')
            : $t('learning_mark_known', 'Mark familiar')
      }}
    </button>
  </div>
</template>

<style scoped lang="scss">
.word-learning-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-block: 0.2rem;
}
button {
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.35rem;
  background: transparent;
  color: inherit;
  font:
    0.8rem/1.4 system-ui,
    sans-serif;
  cursor: pointer;
}
button:disabled {
  opacity: 0.65;
  cursor: default;
}
</style>
