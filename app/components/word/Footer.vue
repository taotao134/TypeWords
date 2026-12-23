<script setup lang="ts">
import { usePracticeStore } from '@/core/stores/practice.ts'
import { useSettingStore } from '@/core/stores/setting.ts'
import type { PracticeData } from '@/core/composables/practice-words/practice-word-session.ts'
import { ShortcutKey } from '@/core/types/enum.ts'
import type { PracticeFlowConfig, PracticeFlowCursor } from '@/core/composables/practice-words/practice-flow-types.ts'
import { BaseIcon, Tooltip } from '@/base'
import SettingDialog from '@/components/setting/SettingDialog.vue'
import VolumeSettingMiniDialog from '@/components/word/VolumeSettingMiniDialog.vue'
import StageProgress from '@/components/StageProgress.vue'
import { useI18n } from 'vue-i18n'
import {
  useInjectedDisplayActions,
  useInjectedDisplayPolicy,
} from '@/core/composables/practice-words/usePracticeDisplayPolicy.ts'
import { computed, type Ref } from 'vue'
import { getPracticeFlowDisplayState } from '@/core/composables/practice-words/practice-flow-display.ts'

const statStore = usePracticeStore()
const settingStore = useSettingStore()
const { t: $t } = useI18n()
const displayActions = useInjectedDisplayActions()
const effective = useInjectedDisplayPolicy()

const emit = defineEmits<{
  skipStep: []
}>()

let practiceData = inject<PracticeData>('practiceData')
const activeCursor = inject<Ref<PracticeFlowCursor>>('practiceFlowCursor')!
const activeFlowConfig = inject<Ref<PracticeFlowConfig>>('practiceFlowConfig')!
const bumpPracticeTimerActivity = inject<(() => void) | undefined>('bumpPracticeTimerActivity', undefined)

function onTimerRowClick() {
  if (statStore.timerPaused) {
    statStore.resumeTimer()
    bumpPracticeTimerActivity?.()
  } else {
    statStore.pauseTimer('manual')
  }
}

function format(val: number, suffix: string = '', check: number = -1) {
  return val === check ? '-' : val + suffix
}

const flowDisplay = computed(() =>
  getPracticeFlowDisplayState({
    config: activeFlowConfig.value,
    cursor: activeCursor.value,
    wordIndex: practiceData.index,
    wordCount: practiceData.words.length,
    translate: $t,
  })
)
const status = computed(() => flowDisplay.value.status)
const stages = computed(() => flowDisplay.value.stages)
const showSkipStep = computed(() => flowDisplay.value.showSkipStep)
</script>

<template>
  <div class="footer" :class="{ hide: !settingStore.showToolbar }">
    <Tooltip
      :title="`${settingStore.showToolbar ? $t('collapse') : $t('expand')}(${settingStore.shortcutKeyMap[ShortcutKey.ToggleToolbar]})`"
    >
      <IconFluentChevronLeft20Filled
        @click="settingStore.showToolbar = !settingStore.showToolbar"
        class="arrow"
        :class="!settingStore.showToolbar && 'down'"
        color="#999"
      />
    </Tooltip>

    <div class="bottom">
      <StageProgress :stages="stages" />

      <div class="footer-main flex flex-wrap justify-between items-center gap-x-3 gap-y-1.5">
        <div class="stat">
          <div class="row">
            <Tooltip title="进度 / 错误数 / 单词数">
              <div class="shrink-0">
                <span> {{ practiceData.index + 1 }}</span> /
                <span class="color-red"> {{ format(practiceData.wrongWords.length, '', 0) }}</span> /
                <span>{{ practiceData.words.length }}</span>
              </div>
            </Tooltip>
            <div class="line"></div>
            <div class="name">{{ status }}</div>
          </div>
          <div class="row">
            <Tooltip title="点击可暂停或恢复学习计时">
              <div class="num cursor-pointer" @click="onTimerRowClick">
                <template v-if="statStore.timerPaused">
                  <IconFluentPause20Regular width="18" height="18" class="inline-block align-middle" />
                </template>
                <template v-else> {{ Math.floor(statStore.spend / 1000 / 60) }}{{ $t('minutes') }} </template>
              </div>
            </Tooltip>
            <div class="line"></div>
            <div class="name">{{ $t('time') }}</div>
          </div>
          <div class="row">
            <Tooltip title="总错词数 | 总词数">
              <div class="num">{{ format(practiceData.allWrongWords.length, '', 0) }} | {{ statStore.total }}</div>
            </Tooltip>
            <div class="line"></div>
            <div class="name">{{ $t('total_words') }}</div>
          </div>
        </div>
        <div class="flex gap-2 justify-center items-center shrink-0" id="toolbar-icons">
          <SettingDialog type="word" />

          <VolumeSettingMiniDialog />

          <BaseIcon
            v-if="showSkipStep"
            @click="emit('skipStep')"
            :title="`${$t('skip_to_next_stage')}(${settingStore.shortcutKeyMap[ShortcutKey.NextStep]})`"
          >
            <IconFluentArrowRight16Regular />
          </BaseIcon>

          <BaseIcon
            @click="displayActions.toggleDictation()"
            :title="`${$t('toggle_dictation_mode')}(${settingStore.shortcutKeyMap[ShortcutKey.ToggleDictation]})`"
          >
            <IconFluentEyeOff16Regular v-if="effective.isWordMasked" />
            <IconFluentEye16Regular v-else />
          </BaseIcon>

          <BaseIcon
            :title="`${$t('toggle_translation')}(${settingStore.shortcutKeyMap[ShortcutKey.ToggleShowTranslate]})`"
            @click="displayActions.toggleTranslate()"
          >
            <IconPhTranslate v-if="effective.isShowTranslate" />
            <IconFluentTranslateOff16Regular v-else />
          </BaseIcon>

          <BaseIcon
            @click="settingStore.showPanel = !settingStore.showPanel"
            :title="`${$t('word_list')}(${settingStore.shortcutKeyMap[ShortcutKey.TogglePanel]})`"
          >
            <IconFluentTextListAbcUppercaseLtr20Regular />
          </BaseIcon>
        </div>
      </div>
    </div>
    <div class="progress-wrap flex gap-3 items-center color-gray">
      <span class="shrink-0">{{ status }}</span>
      <StageProgress :stages="stages" />
      <Tooltip title="进度 / 错误数 / 单词数">
        <div class="shrink-0">
          <span> {{ practiceData.index + 1 }}</span> /
          <span class="color-red"> {{ format(practiceData.wrongWords.length, '', 0) }}</span> /
          <span>{{ practiceData.words.length }}</span>
        </div>
      </Tooltip>
    </div>
  </div>
</template>

<style scoped lang="scss">
.footer {
  flex-shrink: 0;
  width: min(var(--toolbar-width), 100%);
  max-width: 100%;
  container-type: inline-size;
  position: relative;
  z-index: 20; // 提高z-index确保在最上方

  &.hide {
    margin-bottom: -6rem;
    margin-top: 3rem;

    .progress-wrap {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      bottom: 0.85rem;
    }
  }

  .bottom {
    @apply relative w-full box-border rounded-xl bg-second shadow-lg z-10 mb-3;
    padding: 0.25rem max(var(--space), 0.75rem) calc(0.45rem + env(safe-area-inset-bottom, 0px));

    .stat {
      @apply flex justify-around gap-[var(--stat-gap)] mt-1;
      min-width: 0;
      flex-shrink: 1;

      .row {
        @apply flex flex-col items-center gap-1 text-gray;
        min-width: 0;

        .line {
          height: 1px;
          width: 100%;
          background: var(--color-sub-gray);
        }

        .name {
          white-space: nowrap;
        }
      }
    }
  }

  .progress-wrap {
    position: fixed;
    left: calc(var(--aside-width) + clamp(0.5rem, 2vw, 1rem));
    right: clamp(0.5rem, 2vw, 1rem);
    width: auto;
    max-width: var(--toolbar-width);
    margin-inline: auto;
    bottom: 0.85rem;
    padding: 0 0.6rem;
    box-sizing: border-box;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transition:
      opacity 0.25s ease,
      bottom 0.3s ease;
    z-index: 1;
  }

  .arrow {
    position: absolute;
    top: -1.95rem;
    left: 50%;
    transform: translateX(-50%) rotate(-90deg);
    z-index: 25;
    cursor: pointer;
    transition:
      top 0.5s ease,
      transform 0.5s ease;
    padding: 0.35rem;
    font-size: 1.2rem;

    &.down {
      top: -3.2rem;
      transform: translateX(-50%) rotate(90deg);
    }
  }
}

// 依据底部工具栏自身宽度自适应排版，兼容宽屏展开侧边栏与窄屏窗口
@container (max-width: 600px) {
  .footer {
    .bottom {
      padding: 0.25rem 0.6rem calc(0.45rem + env(safe-area-inset-bottom, 0px));
      border-radius: 0.65rem;

      .stat {
        gap: 0.55rem;

        .row {
          gap: 0.15rem;
          font-size: 0.85rem;

          .num {
            font-size: 0.85rem;
          }

          .name {
            font-size: 0.72rem;
          }
        }
      }

      #toolbar-icons {
        gap: 0.2rem;
      }
    }
  }
}

@container (max-width: 470px) {
  .footer {
    .bottom {
      .footer-main {
        justify-content: center;
      }

      .stat {
        width: 100%;
        justify-content: space-around;
      }

      #toolbar-icons {
        width: 100%;
        justify-content: space-evenly;
      }
    }
  }
}

@container (max-width: 360px) {
  .footer {
    .bottom {
      .stat .row:nth-child(n + 3) {
        display: none;
      }
    }
  }
}

@media (max-width: 768px) {
  .footer {
    width: 100%;

    .progress-wrap {
      padding: 0 0.5rem;
      bottom: 0.5rem;
    }

    .arrow {
      font-size: 1rem;
      padding: 0.3rem;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .footer .progress-wrap,
  .footer .arrow {
    transition-duration: 0.01ms;
  }
}
</style>
