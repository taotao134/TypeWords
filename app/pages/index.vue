<script setup lang="ts">
// 桌面版默认入口直接跳转至单词学习主页，不再展示开源宣传落地页
definePageMeta({ layout: 'empty' })

if (import.meta.client) {
  void navigateTo('/words', { replace: true })
}
</script>

<template>
  <div />
</template>
