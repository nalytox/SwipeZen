<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{ busy?: boolean }>()
const emit = defineEmits<{ pick: [file: File] }>()

function onChange(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return
  const file = event.target.files?.[0]
  // Otherwise choosing the same file again after an error would not fire a change.
  event.target.value = ''
  if (file && !props.busy) emit('pick', file)
}

// Not `disabled`, which would send the keyboard focus back to the start of the page.
function blockWhileBusy(event: MouseEvent) {
  if (props.busy) event.preventDefault()
}
</script>

<template>
  <label
    class="link tabular-nums has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink has-aria-disabled:pointer-events-none"
  >
    <slot />
    <input
      v-bind="$attrs"
      type="file"
      accept="image/png,image/jpeg,image/webp"
      class="sr-only"
      :aria-disabled="busy"
      @click="blockWhileBusy"
      @change="onChange"
    />
  </label>
</template>
