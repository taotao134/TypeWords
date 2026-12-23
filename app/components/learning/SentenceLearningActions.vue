<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Toast } from '@/base'
import { useLearningStore, type LearningSentence } from '@/core/stores/learning'

const props = defineProps<{ sentence: LearningSentence; noteOnly?: boolean }>()
const emit = defineEmits<{ skipped: []; resume: [] }>()
const learning = useLearningStore()
const { t } = useI18n()
const item = computed(() => learning.sentenceRecord(props.sentence))
const editing = ref(false)
const busy = ref(false)
const draft = ref('')
const textarea = ref<HTMLTextAreaElement>()

onMounted(() => {
  void learning.load().catch(showError)
})
watch(
  () => props.sentence.id,
  () => {
    editing.value = false
  }
)

function showError() {
  Toast.error(t('learning_storage_error', 'The learning library could not be saved or loaded.'))
}

async function run(action: () => Promise<void>, done?: () => void) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
    done?.()
  } catch {
    showError()
  } finally {
    busy.value = false
  }
}

async function edit() {
  draft.value = item.value?.note ?? ''
  editing.value = true
  await nextTick()
  textarea.value?.focus()
}

function closeEditor() {
  editing.value = false
  void nextTick(() => emit('resume'))
}

function saveReview() {
  void run(() => learning.saveForReview(props.sentence), () => emit('resume'))
}

function saveNote() {
  if (!draft.value.trim()) return
  const id = props.sentence.id
  void run(
    () => learning.saveNote(props.sentence, draft.value),
    () => {
      if (props.sentence.id === id) closeEditor()
    }
  )
}

function toggleSkip() {
  const skipped = !item.value?.skippedAt
  const id = props.sentence.id
  void run(
    () => learning.setSkipped(props.sentence, skipped),
    () => {
      if (skipped && props.sentence.id === id) emit('skipped')
    }
  )
}
defineExpose({ edit, toggleSkip })
</script>

<template>
  <div class="sentence-learning" data-native-keyboard @click.stop @keydown.stop @keyup.stop>
    <div class="sentence-learning-buttons">
      <button v-if="!noteOnly" type="button" :disabled="busy || Boolean(item?.savedAt)" @click="saveReview">
        {{
          item?.savedAt ? $t('learning_saved_review', 'Saved for review') : $t('learning_add_review', 'Add to review')
        }}
      </button>
      <button type="button" :aria-expanded="editing" @click="editing ? closeEditor() : edit()">
        {{ item?.note ? $t('learning_edit_note', 'Edit note') : $t('learning_write_note', 'Write note') }}
      </button>
      <button v-if="!noteOnly" type="button" :disabled="busy" @click="toggleSkip">
        {{
          item?.skippedAt
            ? $t('learning_resume_practice', 'Resume practice')
            : $t('learning_skip_sentence', 'Skip this sentence')
        }}
      </button>
    </div>
    <form v-if="editing" class="sentence-note-editor" @submit.prevent.stop="saveNote" @keydown.esc.stop.prevent="closeEditor" @keydown.ctrl.enter.stop.prevent="saveNote">
      <label>
        {{ $t('learning_sentence_note', 'Sentence note') }}
        <textarea ref="textarea" v-model="draft" rows="3" />
      </label>
      <div class="sentence-learning-buttons">
        <button type="submit" :disabled="busy || !draft.trim()">{{ $t('save', 'Save') }}</button>
        <button type="button" @click="closeEditor">{{ $t('cancel', 'Cancel') }}</button>
      </div>
    </form>
  </div>
</template>

<style scoped lang="scss">
.sentence-learning {
  margin-block: 0.45rem;
  font:
    0.86rem/1.5 system-ui,
    sans-serif;
}
.sentence-learning-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.sentence-note-editor {
  margin-top: 0.55rem;
  z-index: 3;
}
button,
textarea {
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.38rem;
  @apply bg-second;
  color: inherit;
  font: inherit;
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.68;
  cursor: default;
}
textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  margin: 0.25rem 0 0.45rem;
  resize: vertical;
}
</style>
