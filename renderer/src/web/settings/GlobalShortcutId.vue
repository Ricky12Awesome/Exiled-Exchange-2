<template>
  <button
    class="flex items-center gap-2 rounded bg-gray-900 px-2 text-left"
    :title="fullId"
    @click="copy"
  >
    <span class="flex-1 truncate">{{
      copied ? t("settings.shortcut_copied") : shortcutId
    }}</span>
    <i
      class="fas"
      :class="copied ? 'fa-check text-green-400' : 'fa-copy text-gray-500'"
    />
  </button>
</template>

<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { GLOBAL_SHORTCUTS_APP_ID } from "@ipc/GlobalShortcuts";

const props = defineProps<{ shortcutId: string }>();

const { t } = useI18n();
const fullId = computed(() => `${GLOBAL_SHORTCUTS_APP_ID}:${props.shortcutId}`);
const copied = shallowRef(false);

async function copy() {
  await navigator.clipboard.writeText(fullId.value);
  copied.value = true;
  setTimeout(() => {
    copied.value = false;
  }, 1500);
}
</script>
