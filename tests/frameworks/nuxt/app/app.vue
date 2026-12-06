<script setup>
const items = ref([3, 1, 2]);
const sort = () => (items.value = items.value.toSorted((a, b) => a - b));
</script>

<template>
  <button @click="sort">{{ items.join(',') }}</button>
</template>
