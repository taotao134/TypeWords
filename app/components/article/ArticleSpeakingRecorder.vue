<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

const emit = defineEmits<{ reference: []; stopReference: [] }>()
const source = ref('')
const phase = ref<'idle' | 'requesting' | 'recording' | 'finishing'>('idle')
const error = ref<'unsupported' | 'permission' | 'recording' | ''>('')
const playback = ref<HTMLAudioElement>()
let recorder: MediaRecorder | undefined
let stream: MediaStream | undefined
let request = 0

function releaseStream() {
  stream?.getTracks().forEach(track => track.stop())
  stream = undefined
}

function clearPlayback() {
  playback.value?.pause()
  if (source.value) URL.revokeObjectURL(source.value)
  source.value = ''
}

function finish() {
  if (recorder?.state !== 'recording') return
  phase.value = 'finishing'
  recorder.stop()
  releaseStream()
}

async function start() {
  if (phase.value !== 'idle') return
  error.value = ''
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    error.value = 'unsupported'
    return
  }

  const id = ++request
  phase.value = 'requesting'
  playback.value?.pause()
  emit('stopReference')
  try {
    const microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (id !== request) {
      microphone.getTracks().forEach(track => track.stop())
      return
    }

    stream = microphone
    const recording = new MediaRecorder(microphone)
    const chunks: Blob[] = []
    recording.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data)
    }
    recording.onstop = () => {
      if (id !== request) return
      releaseStream()
      recorder = undefined
      phase.value = 'idle'
      if (!chunks.length) {
        error.value = 'recording'
        return
      }
      clearPlayback()
      source.value = URL.createObjectURL(new Blob(chunks, { type: recording.mimeType }))
    }
    recording.onerror = () => {
      if (id !== request) return
      request++
      releaseStream()
      recorder = undefined
      error.value = 'recording'
      phase.value = 'idle'
    }
    recording.start()
    recorder = recording
    phase.value = 'recording'
  } catch (cause) {
    if (id !== request) return
    releaseStream()
    error.value = cause instanceof DOMException && cause.name === 'NotAllowedError' ? 'permission' : 'recording'
    phase.value = 'idle'
  }
}

function reference() {
  if (phase.value !== 'idle') return
  playback.value?.pause()
  emit('reference')
}

function pauseForOverview() {
  playback.value?.pause()
  if (phase.value === 'requesting') {
    request++
    phase.value = 'idle'
  } else {
    finish()
  }
}

defineExpose({ playReference: reference, pauseForOverview })

onBeforeUnmount(() => {
  request++
  finish()
  releaseStream()
  clearPlayback()
})
</script>

<template>
  <div class="speaking-recorder" @keydown.enter.stop @keydown.space.stop>
    <div class="controls">
      <button type="button" :disabled="phase !== 'idle'" @click="reference">
        {{ $t('article_play_reference', 'Play reference') }}
      </button>
      <button v-if="phase === 'recording'" type="button" class="recording" @click="finish">
        {{ $t('article_stop_recording', 'Stop recording') }}
      </button>
      <button v-else type="button" :disabled="phase !== 'idle'" @click="start">
        {{ source ? $t('article_record_again', 'Record again') : $t('article_start_recording', 'Record sentence') }}
      </button>
    </div>
    <p v-if="phase === 'requesting'" role="status">
      {{ $t('article_microphone_requesting', 'Waiting for microphone access…') }}
    </p>
    <p v-if="phase === 'recording'" role="status">{{ $t('article_recording', 'Recording…') }}</p>
    <p v-if="error" role="alert">
      {{
        error === 'permission'
          ? $t('article_microphone_denied', 'Allow microphone access to record this sentence.')
          : error === 'unsupported'
            ? $t('article_microphone_unsupported', 'Recording needs a supported browser on HTTPS or localhost.')
            : $t('article_recording_failed', 'Could not record audio. Check your microphone and try again.')
      }}
    </p>
    <audio
      v-if="source && phase === 'idle'"
      ref="playback"
      :src="source"
      :aria-label="$t('article_your_recording', 'Your recording')"
      controls
      @play="emit('stopReference')"
    />
  </div>
</template>

<style scoped lang="scss">
.speaking-recorder {
  display: grid;
  gap: 0.65rem;
  justify-items: center;
  font:
    0.9rem/1.45 system-ui,
    sans-serif;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}

button {
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--color-item-border);
  border-radius: 0.35rem;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.recording,
p[role='alert'] {
  color: var(--color-error, #b91c1c);
}

audio {
  width: min(100%, 22rem);
}
</style>
