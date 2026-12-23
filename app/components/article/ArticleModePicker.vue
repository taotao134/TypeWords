<script setup lang="ts">
import { ref, watch } from 'vue'
import { articlePracticeModes } from '@/core/config/articlePractice'
import type { ArticlePracticeMode } from '@/core/types'

const open = defineModel<boolean>({ default: false })
const props = defineProps<{ mode: ArticlePracticeMode }>()
const emit = defineEmits<{ select: [mode: ArticlePracticeMode] }>()
const dialog = ref<HTMLDialogElement>()
const selected = ref<ArticlePracticeMode>(props.mode)

watch(open, value => {
  if (value) {
    selected.value = props.mode
    dialog.value?.showModal()
  } else {
    dialog.value?.close()
  }
})

function start() {
  open.value = false
  emit('select', selected.value)
}
</script>

<template>
  <dialog
    ref="dialog"
    class="mode-picker"
    data-native-keyboard
    aria-labelledby="article-mode-title"
    @cancel.prevent="open = false"
    @close="open = false"
    @keydown.esc.prevent="open = false"
    @click.stop
    @keydown.stop
    @keyup.stop
  >
    <form @submit.prevent="start">
      <header>
        <h2 id="article-mode-title">{{ $t('article_practice_mode', 'Practice mode') }}</h2>
        <button type="button" :aria-label="$t('close', 'Close')" @click="open = false">×</button>
      </header>
      <div class="mode-grid">
        <label v-for="(mode, id) in articlePracticeModes" :key="id" :class="{ selected: selected === id }">
          <input v-model="selected" type="radio" name="article-mode" :value="id" />
          <span>
            <strong>{{ $t(mode.title, mode.label) }}</strong>
            <small>{{ $t(`article_mode_description_${id}`, mode.description) }}</small>
          </span>
        </label>
      </div>
      <footer>
        <button type="button" @click="open = false">{{ $t('cancel', 'Cancel') }}</button>
        <button type="submit" class="start">{{ $t('article_mode_start', 'Start') }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped lang="scss">
.mode-picker {
  box-sizing: border-box;
  width: min(41rem, calc(100% - 1.5rem));
  max-height: calc(100dvh - 2rem);
  form {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 4.6rem);
  }
  .mode-grid { overflow-y: auto; overscroll-behavior: contain; }
  margin: auto;
  padding: 1.2rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.9rem;
  color: var(--color-article);
  background: var(--color-reverse-white);
  box-shadow: 0 20px 70px #0c102126;
  font:
    1rem/1.45 system-ui,
    sans-serif;

  &::backdrop {
    background: #11182745;
    backdrop-filter: blur(4px);
  }
}

header,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

h2 {
  font-size: 1.2rem;
  font-weight: 650;
  margin: 0;
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
  margin-block: 1rem;

  label {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 0.85rem;
    border: 1px solid var(--color-item-border);
    border-radius: 0.45rem;
    cursor: pointer;
  }

  input {
    margin-top: 0.23rem;
    accent-color: #7949d5;
  }

  .selected, label:hover {
    background: #9955ff0d;
    border-color: #9566e2;
  }

  small {
    display: block;
    margin-top: 0.15rem;
    color: var(--color-font-3);
  }
}

footer {
  justify-content: flex-end;
}

button {
  padding: 0.35rem 0.75rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.35rem;
  color: inherit;
  background: transparent;
  font: inherit;
  cursor: pointer;
}

.start {
  color: white;
  background: #7141c9;
  padding-inline: 1.35rem;
}

@media (max-height: 555px) {
  .mode-picker { padding-block: 0.8rem; }
  .mode-grid { margin-block: 0.6rem; gap: 0.4rem; }
  .mode-grid label { padding: 0.45rem 0.65rem; }
}

@media (max-width: 560px) {
  .mode-grid {
    grid-template-columns: 1fr;
  }
}
</style>
