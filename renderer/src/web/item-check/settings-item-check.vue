<template>
  <div class="flex max-w-md flex-col gap-4 p-2">
    <div class="flex">
      <span class="flex-1">{{ t("item.open_on_wiki") }}</span>
      <GlobalShortcutId shortcut-id="open-wiki" class="w-48" />
    </div>
    <div class="flex">
      <span class="flex-1">{{ t("item.open_on_poedb") }}</span>
      <GlobalShortcutId shortcut-id="open-poedb" class="w-48" />
    </div>
    <div v-if="isEnglish" class="flex">
      <span class="flex-1">Open base item on Craft of Exile</span>
      <GlobalShortcutId shortcut-id="open-craft-of-exile" class="w-48" />
    </div>
    <div v-if="isEnglish">
      <div class="flex">
        <span class="flex-1">Open item in FilterBlade.xyz</span>
        <GlobalShortcutId shortcut-id="open-filterblade" class="w-48" />
      </div>
      <div>Note: will open your selected startup filter in FilterBlade</div>
    </div>
    <div class="flex">
      <label class="flex-1">{{ t("item.find_same_price") }}</label>
      <select v-model="samePricedType" class="w-32 rounded bg-gray-700 p-1">
        <option value="price">{{ t("item.price") }}</option>
        <option value="both">{{ t("item.price_and_item") }}</option>
      </select>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "item.info",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { configProp, configModelValue, findWidget } from "../settings/utils.js";
import type { ItemCheckWidget } from "./widget.js";
import GlobalShortcutId from "../settings/GlobalShortcutId.vue";

const props = defineProps(configProp());

const isEnglish = computed(() => props.config.language === "en");
const samePricedType = configModelValue(
  () => findWidget<ItemCheckWidget>("item-check", props.config)!,
  "samePricedType",
);

const { t } = useI18n();
</script>
