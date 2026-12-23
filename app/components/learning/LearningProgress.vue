<script setup lang="ts">
import { computed, ref } from 'vue'
import dayjs from 'dayjs'
import { useBaseStore } from '@/core/stores/base'
import { useLearningStore } from '@/core/stores/learning'

const base = useBaseStore()
const learning = useLearningStore()
const end = ref(dayjs().format('YYYY-MM-DD'))
const start = ref(dayjs().subtract(6, 'day').format('YYYY-MM-DD'))
const rangeValid = computed(() => Boolean(start.value && end.value && start.value <= end.value))
const inRange = (date: string) => rangeValid.value && date >= start.value && date <= end.value
const dayKey = (timestamp: number) => dayjs(timestamp).format('YYYY-MM-DD')

const summary = computed(() => {
  const days = new Map<string, number>()
  const lessons = new Set<string>()
  let reviews = 0
  let sentences = 0
  let bestAccuracy: number | undefined

  function add(date: string, ms: number) {
    if (!inRange(date) || !Number.isFinite(ms) || ms < 0) return
    days.set(date, (days.get(date) ?? 0) + ms)
  }

  const books = [
    ...base.word.bookList.map(book => ({ book, article: false })),
    ...base.article.bookList.map(book => ({ book, article: true })),
  ]
  for (const { book, article } of books) {
    for (const stat of book.statistics ?? []) {
      const date = dayKey(stat.startDate)
      if (inRange(date)) {
        const articleId = 'articleId' in stat ? stat.articleId : undefined
        if (article && (articleId || stat.title)) lessons.add(`${book.id}:${articleId || stat.title}`)
        if (stat.total > 0 && Number.isFinite(stat.wrong)) {
          const accuracy = Math.round(100 * Math.max(0, 1 - Math.max(0, stat.wrong) / stat.total))
          bestAccuracy = Math.max(bestAccuracy ?? 0, accuracy)
        }
      }
      if (stat.segments?.length) {
        for (const [opened, closed] of stat.segments) {
          if (!Number.isFinite(opened) || !Number.isFinite(closed) || closed <= opened) continue
          const first = Math.max(opened, dayjs(start.value).startOf('day').valueOf())
          const last = Math.min(closed, dayjs(end.value).endOf('day').valueOf() + 1)
          for (let cursor = first; cursor < last;) {
            const boundary = Math.min(last, dayjs(cursor).startOf('day').add(1, 'day').valueOf())
            if (boundary <= cursor) break
            add(dayKey(cursor), boundary - cursor)
            cursor = boundary
          }
        }
      } else if (stat.spend > 0) {
        add(date, stat.spend)
      }
    }
  }

  for (const [date, activity] of Object.entries(learning.days)) {
    if (!inRange(date)) continue
    reviews += activity.reviews
    sentences += activity.sentences
    add(date, activity.reviewMs)
  }

  let streak = 0
  let date = dayjs(end.value)
  if (date.isSame(dayjs(), 'day') && !days.has(date.format('YYYY-MM-DD'))) date = date.subtract(1, 'day')
  while (days.has(date.format('YYYY-MM-DD'))) {
    streak++
    date = date.subtract(1, 'day')
  }

  return {
    days: days.size,
    minutes: Math.round([...days.values()].reduce((sum, ms) => sum + ms, 0) / 60000),
    streak,
    reviews,
    sentences,
    lessons: lessons.size,
    bestAccuracy,
    recent: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-14),
  }
})

const mostTime = computed(() => Math.max(1, ...summary.value.recent.map(([, ms]) => ms)))
</script>

<template>
  <section class="learning-progress">
    <div class="progress-dates">
      <label>{{ $t('learning_start_date', 'Start date') }} <input v-model="start" type="date" :max="end" /></label>
      <label>{{ $t('learning_end_date', 'End date') }} <input v-model="end" type="date" :min="start" /></label>
    </div>
    <p v-if="!rangeValid" role="alert">{{ $t('learning_date_range_invalid', 'Select a valid date range.') }}</p>
    <template v-else>
      <dl class="progress-metrics">
        <div>
          <dt>{{ $t('learning_study_days', 'Study days') }}</dt>
          <dd>{{ summary.days }}</dd>
        </div>
        <div>
          <dt>{{ $t('learning_study_minutes', 'Study minutes') }}</dt>
          <dd>{{ summary.minutes }}</dd>
        </div>
        <div>
          <dt>{{ $t('learning_study_streak', 'Consecutive days') }}</dt>
          <dd>{{ summary.streak }}</dd>
        </div>
        <div>
          <dt>{{ $t('learning_studied_lessons', 'Lessons practiced') }}</dt>
          <dd>{{ summary.lessons }}</dd>
        </div>
        <div>
          <dt>{{ $t('learning_sentence_total', 'Sentences practiced') }}</dt>
          <dd>{{ summary.sentences }}</dd>
        </div>
        <div>
          <dt>{{ $t('learning_review_total', 'Review attempts') }}</dt>
          <dd>{{ summary.reviews }}</dd>
        </div>
        <div v-if="summary.bestAccuracy !== undefined">
          <dt>{{ $t('learning_best_accuracy', 'Best session accuracy') }}</dt>
          <dd>{{ summary.bestAccuracy }}%</dd>
        </div>
      </dl>
      <h2>{{ $t('learning_daily_minutes', 'Recent study minutes') }}</h2>
      <ol v-if="summary.recent.length" class="progress-series">
        <li v-for="[date, ms] in summary.recent" :key="date">
          <time :datetime="date">{{ date }}</time>
          <span class="progress-bar" aria-hidden="true"><span :style="{ width: `${(100 * ms) / mostTime}%` }" /></span>
          <span>{{ Math.round(ms / 6000) / 10 }}</span>
        </li>
      </ol>
      <p v-else>{{ $t('learning_no_activity', 'No study records in this date range.') }}</p>
    </template>
  </section>
</template>

<style scoped lang="scss">
.learning-progress {
  display: grid;
  gap: 1rem;
}
.progress-dates {
  display: flex;
  gap: 0.65rem;
  flex-wrap: wrap;
}
input {
  padding: 0.35rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.35rem;
  @apply bg-second;
  color: inherit;
  font: inherit;
}
.progress-metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
  gap: 0.6rem;
  margin: 0;
}
.progress-metrics div {
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.55rem;
  @apply bg-primary;
}
dt,
time {
  color: var(--color-font-2);
}
dd {
  margin: 0.2rem 0 0;
  font-size: 1.45rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
h2,
p {
  margin: 0;
}
h2 {
  font-size: 1.05rem;
  font-weight: 650;
}
.progress-series {
  margin: 0;
  padding: 0;
  list-style: none;
}
.progress-series li {
  display: grid;
  grid-template-columns: 6.25rem minmax(0, 1fr) 3rem;
  gap: 0.55rem;
  align-items: center;
  padding-block: 0.35rem;
  font-variant-numeric: tabular-nums;
}
.progress-bar {
  height: 0.55rem;
  border-radius: 1rem;
  @apply bg-second;
}
.progress-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-select-bg);
}
</style>
