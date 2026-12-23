<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useSettingStore } from '@/core/stores/setting'

const settingStore = useSettingStore()
defineProps<{
  panelLeft: string
}>()

let narrowQuery: MediaQueryList | null = null

// 窗口进入窄屏弹窗模式时自动收起侧栏面板，避免遮罩挡住练习区
function handleNarrowChange(e: MediaQueryList | MediaQueryListEvent) {
  if (e.matches && settingStore.showPanel) {
    settingStore.showPanel = false
  }
}

onMounted(() => {
  narrowQuery = window.matchMedia('(max-width: 1439px)')
  handleNarrowChange(narrowQuery)
  narrowQuery.addEventListener('change', handleNarrowChange)
})

onUnmounted(() => {
  narrowQuery?.removeEventListener('change', handleNarrowChange)
})
</script>

<template>
  <div class="flex justify-center relative w-full min-w-0" :class="!settingStore.showToolbar && 'footer-hide'">
    <div class="wrap" id="PracticeArea">
      <slot name="practice"></slot>
    </div>
    <div
      class="panel-wrap"
      :style="{ left: panelLeft }"
      :class="{ 'has-panel': settingStore.showPanel }"
      @click.self="settingStore.showPanel = false"
    >
      <slot name="panel"></slot>
    </div>
    <div class="footer-wrap">
      <slot name="footer"></slot>
    </div>
  </div>
</template>

<style scoped lang="scss">
.wrap {
  width: 100%;
  min-width: 0;
  display: flex;
  justify-content: center;
  box-sizing: border-box;
  transition: all var(--anim-time);
}

.footer-hide {
  .footer-wrap {
    bottom: -6rem;
    background: transparent;
  }
}

.footer-wrap {
  position: fixed;
  left: var(--aside-width);
  right: 0;
  bottom: calc(env(safe-area-inset-bottom, 0px));
  display: flex;
  justify-content: center;
  padding: 0.75rem clamp(0.5rem, 2vw, 1rem) 0;
  box-sizing: border-box;
  pointer-events: none;
  background: linear-gradient(to top, var(--color-primary) 55%, transparent);
  transition: all var(--anim-time);
  z-index: 999;

  > * {
    pointer-events: auto;
  }
}

.panel-wrap {
  position: fixed;
  top: 0.8rem;
  right: 0.75rem;
  z-index: 1;
  height: calc(100vh - 1.8rem);
  pointer-events: none;

  > * {
    pointer-events: auto;
  }
}

@media (max-width: 1439px) {
  .panel-wrap {
    position: fixed;
    top: 0;
    left: 0 !important;
    right: 0 !important;
    bottom: 0;
    height: 100vh;
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    box-sizing: border-box;

    // 当面板未显示时，禁用指针事件
    pointer-events: none;

    // 只有当面板显示时才添加背景蒙版并启用指针事件
    &.has-panel {
      background: rgba(0, 0, 0, 0.5);
      pointer-events: auto;
    }
  }
}


@media (max-width: 768px) {
  .wrap {
    width: 100%;
    height: auto;
    padding: 0;
    box-sizing: border-box;
  }

  .footer-hide {
    .footer-wrap {
      bottom: calc(-8rem + env(safe-area-inset-bottom, 0px));
    }
  }

  .footer-wrap {
    bottom: calc(0.35rem + env(safe-area-inset-bottom, 0px));
    left: 0;
    right: 0;
    padding-inline: 0.5rem;
  }
}

// 超小屏幕适配
@media (max-width: 480px) {
  .wrap {
    padding: 0;
  }

  .footer-hide {
    .footer-wrap {
      bottom: calc(-7rem + env(safe-area-inset-bottom, 0px));
    }
  }

  .footer-wrap {
    bottom: calc(0.25rem + env(safe-area-inset-bottom, 0px));
    left: 0;
    right: 0;
    padding-inline: 0.3rem;
  }

  .panel-wrap {
    padding: 0.5rem;
    left: 0 !important;
    right: 0 !important;
  }
}

#PracticeArea:has(.compact-practice) {
  width: 100%;
  height: auto !important;
  padding: 0;
  transition: none;
  & ~ .panel-wrap, & ~ .footer-wrap { display: none; }
}

</style>
