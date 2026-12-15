<script setup lang="ts">
import { onMounted, ref } from 'vue';

const api = ref('verificando');
onMounted(async () => {
  const response = await fetch('/api/health').catch(() => null);
  api.value = response?.ok ? 'disponível' : 'indisponível';
});
</script>

<template>
  <main>
    <h1>Catraca</h1>
    <p>Fundação do projeto. As telas do produto chegam com a feature F08.</p>
    <p>API: {{ api }}</p>
  </main>
</template>
