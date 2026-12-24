<template>
  <div class="layout-column">
    <pre class="flex-1 overflow-y-scroll p-2">{{ logs }}</pre>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { configProp } from "./utils";
import { Host } from "@/web/background/IPC";

export default defineComponent({
  name: "settings.debug",
  props: configProp(),
  setup() {
    return {
      logs: Host.logs,
    };
  },
});
</script>
