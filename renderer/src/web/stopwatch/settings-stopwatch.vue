<template>
  <div class="flex max-w-md flex-col gap-4 p-2">
    <div class="flex">
      <span class="flex-1">{{ t("stopwatch.toggle_key") }}</span>
      <GlobalShortcutId
        :shortcut-id="`stopwatch-start-stop-${configWidget.wmId}`"
        class="w-64"
      />
    </div>
    <div class="flex">
      <span class="flex-1">{{ t("stopwatch.reset_key") }}</span>
      <GlobalShortcutId
        :shortcut-id="`stopwatch-reset-${configWidget.wmId}`"
        class="w-64"
      />
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "stopwatch.name",
};
</script>

<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { configProp } from "../settings/utils.js";
import type { StopwatchWidget } from "@/web/overlay/interfaces";
import GlobalShortcutId from "../settings/GlobalShortcutId.vue";

defineProps(configProp<StopwatchWidget>());

const { t } = useI18n();
</script>
