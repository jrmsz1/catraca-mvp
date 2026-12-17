<script setup lang="ts">
import type { EventView } from '@catraca/contracts';
import { reactive, ref, watch } from 'vue';
import type { EventInput } from '../api.ts';
import { centsToInput, fromInputDateTime, parseReais, toInputDateTime } from '../format.ts';

/** Sem `event`, criação. Com ele, edição: só os campos alterados são enviados. */
const props = defineProps<{ event?: EventView; submitLabel: string; busy: boolean; error: string }>();
const emit = defineEmits<{ submit: [changes: Partial<EventInput>] }>();

const current = () => ({
  name: props.event?.name ?? '',
  venue: props.event?.venue ?? '',
  startsAt: props.event ? toInputDateTime(props.event.startsAt) : '',
  capacity: props.event ? String(props.event.capacity) : '',
  price: props.event ? centsToInput(props.event.priceCents) : '',
});
const saved = ref(current());
const form = reactive(current());
const problems = ref<string[]>([]);

// Recarregar o evento sem mudança nos dados não descarta o que está sendo digitado.
watch(() => JSON.stringify(current()), () => {
  saved.value = current();
  Object.assign(form, saved.value);
});

/** Só formato. Data no futuro e lotação acima das vendas são decididas pela API. */
function submit(): void {
  const startsAt = fromInputDateTime(form.startsAt);
  const capacity = /^\d+$/.test(form.capacity.trim()) ? Number(form.capacity) : 0;
  const priceCents = parseReais(form.price);
  problems.value = [
    form.name.trim() ? '' : 'Informe o nome.',
    startsAt ? '' : 'Informe a data e a hora de início.',
    form.venue.trim() ? '' : 'Informe o local.',
    capacity >= 1 ? '' : 'A lotação precisa ser um número inteiro a partir de 1.',
    priceCents ? '' : 'O preço precisa ser um valor em reais maior que zero, como 100,00.',
  ].filter(Boolean);
  if (problems.value.length > 0) return;

  const changed = (field: keyof typeof form): boolean => !props.event || form[field] !== saved.value[field];
  emit('submit', {
    ...(changed('name') && { name: form.name }),
    ...(changed('venue') && { venue: form.venue }),
    ...(changed('startsAt') && { startsAt: startsAt! }),
    ...(changed('capacity') && { capacity }),
    ...(changed('price') && { priceCents: priceCents! }),
  });
}
</script>

<template>
  <form novalidate @submit.prevent="submit">
    <label>Nome <input v-model="form.name" autocomplete="off" /></label>
    <label>Data e hora de início <input v-model="form.startsAt" type="datetime-local" /></label>
    <label>Local <input v-model="form.venue" autocomplete="off" /></label>
    <label>Lotação <input v-model="form.capacity" inputmode="numeric" autocomplete="off" /></label>
    <label>Preço (R$) <input v-model="form.price" inputmode="decimal" autocomplete="off" /></label>
    <button :disabled="busy">{{ submitLabel }}</button>
    <ul v-if="problems.length > 0" class="error" role="alert">
      <li v-for="problem in problems" :key="problem">{{ problem }}</li>
    </ul>
    <p v-else-if="error" class="error" role="alert">{{ error }}</p>
  </form>
</template>
