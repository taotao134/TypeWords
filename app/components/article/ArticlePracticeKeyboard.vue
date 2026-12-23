<script setup lang="ts">
import { computed, ref } from 'vue'

defineProps<{
  draft?: boolean
  ready: boolean
  last: boolean
  wordStepLabel?: string
}>()

const emit = defineEmits<{
  type: [key: string]
  delete: []
  move: [direction: number]
  submit: []
  close: []
}>()

const symbols = ref(false)
const shift = ref(false)
const letters = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const numbersAndSymbols = ['1234567890', '.,?!:;@&-', '"()[]/$%+', '={}<>#*\\_|', '`~^€£¥']
const rows = computed(() => (symbols.value ? numbersAndSymbols : letters).map(row => Array.from(row)))

function typeKey(key: string) {
  emit('type', shift.value && !symbols.value ? key.toUpperCase() : key)
  shift.value = false
}

function toggleSymbols() {
  symbols.value = !symbols.value
  shift.value = false
}
</script>

<template>
  <section
    class="article-practice-keyboard"
    :aria-label="$t('article_keyboard', 'Practice keyboard')"
    @pointerdown.prevent
    @keydown.enter.stop
    @keydown.space.stop
  >
    <div class="keyboard-header">
      <span>{{ $t('article_keyboard', 'Practice keyboard') }}</span>
      <button type="button" :aria-label="$t('article_hide_keyboard', 'Hide keyboard')" @click="emit('close')">×</button>
    </div>
    <div class="keyboard-row" v-for="(row, index) in rows" :key="index">
      <button v-for="key in row" :key="key" type="button" @click="typeKey(key)">
        {{ shift && !symbols ? key.toUpperCase() : key }}
      </button>
    </div>
    <div class="keyboard-actions">
      <button type="button" :aria-pressed="symbols" @click="toggleSymbols">{{ symbols ? 'ABC' : '123' }}</button>
      <button
        type="button"
        :aria-label="$t('article_shift', 'Shift')"
        :aria-pressed="shift"
        :disabled="symbols"
        @click="shift = !shift"
      >⇧</button>
      <button type="button" @click="typeKey(&quot;'&quot;)">'</button>
      <button type="button" :disabled="ready && !draft" @click="typeKey(' ')">{{ $t('article_space', 'Space') }}</button>
      <button type="button" :aria-label="$t('article_backspace', 'Backspace')" @click="emit('delete')">⌫</button>
      <button v-if="draft && !ready" type="button" @click="emit('move', -1)">←</button>
      <button v-if="draft && !ready" type="button" @click="emit('move', 1)">→</button>
      <button type="button" class="submit" :disabled="!ready && !draft" @click="emit('submit')">
        {{ wordStepLabel || (draft && ready && !last ? $t('article_next_sentence') : last && (!draft || ready) ? $t('article_finish_practice', 'Finish practice') : $t('article_submit_sentence', 'Submit sentence')) }}
      </button>
    </div>
  </section>
</template>

<style scoped lang="scss">
.article-practice-keyboard {
  display: grid;
  gap: 0.3rem;
  padding: 0.45rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.65rem;
  @apply bg-second;
  font: 0.85rem/1.2 system-ui, sans-serif;
}

.keyboard-header,
.keyboard-row,
.keyboard-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.27rem;
}

.keyboard-header {
  justify-content: space-between;
  padding-left: 0.3rem;
  color: var(--color-font-2);

  button {
    min-height: 1.6rem;
    border-color: transparent;
    background: transparent;
    font-size: 1.15rem;
  }
}

button {
  min-width: 0;
  min-height: 2rem;
  padding: 0.2rem 0.4rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.34rem;
  @apply bg-primary;
  color: inherit;
  font: inherit;
  cursor: pointer;

  &[aria-pressed='true'],
  &.submit {
    background: var(--btn-primary, #4b5563);
    color: white;
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &:active:not(:disabled) {
    transform: translateY(1px);
  }
}

.keyboard-row button {
  flex: 0 1 3.2rem;
  padding-inline: 0;
  font-family: var(--en-article-family);
  font-size: 1rem;
}

.keyboard-actions button:nth-child(4) {
  flex: 1 1 8rem;
  max-width: 16rem;
}

@media (max-width: 480px) {
  .article-practice-keyboard {
    padding: 0.32rem;
  }

  .keyboard-row,
  .keyboard-actions {
    gap: 0.15rem;
  }

  .keyboard-actions button {
    padding-inline: 0.3rem;
  }
}
</style>
