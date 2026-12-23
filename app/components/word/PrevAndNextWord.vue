<script setup lang="ts">
import type { Word } from '@/core/types/types.ts'
import type { PracticeData } from '@/core/composables/practice-words/practice-word-session.ts'
import { ShortcutKey } from '@/core'
import { Tooltip } from '@/base'
import { useSettingStore } from '@/core/stores/setting.ts'

const props = defineProps<{
  data: PracticeData
  isWordMasked: boolean
}>()

const emit = defineEmits<{
  prev: []
  next: [val: boolean]
  openNotice: []
}>()

const prevWord: Word | null = $computed(() => {
  return props.data.words?.[props.data.index - 1] ?? null
})
const nextWord: Word | null = $computed(() => {
  return props.data.words?.[props.data.index + 1] ?? null
})

const settingStore = useSettingStore()
</script>

<template>
  <!-- 独立吸顶前后单词导航栏，使用实色背景遮挡滚入顶部的正文内容 -->
  <div v-if="settingStore.showNearWord" class="prev-next-bar">
    <div class="prev-next-inner">
      <div class="nav-slot nav-left">
        <Tooltip v-if="prevWord" :title="`上一个(${settingStore.shortcutKeyMap[ShortcutKey.Previous]})`">
          <button type="button" class="nav-btn" @click="emit('prev')">
            <IconFluentArrowLeft16Regular class="arrow" width="20" />
            <span class="word">{{ prevWord.word }}</span>
          </button>
        </Tooltip>
      </div>

      <div class="nav-slot nav-center">
        <button
          v-if="settingStore.showConflictNotice2"
          type="button"
          class="notice-btn"
          @click="emit('openNotice')"
        >
          <IconFluentQuestionCircle20Regular />
          <span>无法输入？</span>
        </button>
      </div>

      <div class="nav-slot nav-right">
        <Tooltip v-if="nextWord" :title="`下一个(${settingStore.shortcutKeyMap[ShortcutKey.Next]})`">
          <button type="button" class="nav-btn" @click="emit('next', false)">
            <span class="word" :class="isWordMasked && 'word-shadow'">{{ nextWord.word }}</span>
            <IconFluentArrowRight16Regular class="arrow" width="20" />
          </button>
        </Tooltip>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.prev-next-bar {
  position: sticky;
  top: var(--mobile-top-nav-offset, 0px);
  z-index: 30;
  width: 100%;
  box-sizing: border-box;
  background: var(--color-primary);
  border-bottom: 1px solid color-mix(in srgb, var(--color-line) 75%, transparent);
}

.prev-next-inner {
  width: min(var(--toolbar-width), 100%);
  max-width: 100%;
  margin: 0 auto;
  min-height: 3.1rem;
  padding: 0.45rem clamp(0.75rem, 2.5vw, 1.5rem);
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 0.5rem;
}

.nav-slot {
  min-width: 0;
  max-width: 100%;
}

.nav-left {
  justify-self: start;
}

.nav-center {
  justify-self: center;
}

.nav-right {
  justify-self: end;
}

.nav-btn,
.notice-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  max-width: 100%;
  min-width: 0;
  padding: 0.25rem 0.45rem;
  border: 0;
  border-radius: 0.45rem;
  background: transparent;
  color: var(--color-main-text);
  font-family: inherit;
  font-size: clamp(0.9rem, 1.5vw, 1.05rem);
  line-height: 1.3;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--color-fourth) 65%, transparent);
  }
}

.arrow {
  flex-shrink: 0;
}

.word {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
</style>
