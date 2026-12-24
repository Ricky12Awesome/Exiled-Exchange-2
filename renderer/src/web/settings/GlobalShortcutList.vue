<template>
  <div class="max-w-xl p-2">
    <div class="mb-4 flex flex-col gap-2 rounded bg-gray-700 p-2">
      <div>
        <i class="fas fa-info-circle"></i> {{ t("settings.shortcuts_help") }}
      </div>
      <ul class="flex list-disc flex-col gap-1 pl-5">
        <li>{{ t("settings.shortcuts_kde") }}</li>
        <li>{{ t("settings.shortcuts_gnome") }}</li>
        <li>
          {{ t("settings.shortcuts_hyprland") }}
          <pre
            class="mt-1 select-text overflow-x-auto rounded bg-gray-900 p-1 text-sm"
            >{{ hyprlandExample }}</pre>
        </li>
      </ul>
    </div>
    <div class="flex flex-col gap-2">
      <div v-for="{ id, name } of shortcuts" :key="id" class="flex gap-2">
        <span class="flex-1">{{ name }}</span>
        <GlobalShortcutId :shortcut-id="id" class="w-64" />
      </div>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "settings.hotkeys",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { GLOBAL_SHORTCUTS_APP_ID } from "@ipc/GlobalShortcuts";
import type { Config } from "@/web/Config";
import { globalShortcuts } from "./global-shortcuts";
import GlobalShortcutId from "./GlobalShortcutId.vue";

const props = defineProps<{ config: Config }>();

const { t } = useI18n();
const shortcuts = computed(() => globalShortcuts(props.config));
const exampleId = `${GLOBAL_SHORTCUTS_APP_ID}:toggle-overlay`;
const hyprlandExample = `# hyprland.conf
bind = SHIFT, SPACE, global, ${exampleId}

-- hyprland.lua
hl.bind("SHIFT + SPACE", hl.dsp.global("${exampleId}"))`;
</script>
