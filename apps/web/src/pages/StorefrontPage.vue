<script setup lang="ts">
import { SOLD_OUT_MESSAGE, type EventView } from '@catraca/contracts';
import { ref } from 'vue';
import { useAction } from '../action.ts';
import { api } from '../api.ts';
import { formatCents, formatDateTime } from '../format.ts';
import { currentUser } from '../session.ts';

const events = ref<EventView[] | null>(null);
const { error, run } = useAction();
void run(async () => { events.value = await api.eventsOnSale(); });
</script>

<template>
  <h1>Eventos à venda</h1>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else-if="!events">Carregando…</p>
  <p v-else-if="events.length === 0">Nenhum evento à venda no momento.</p>
  <section v-for="event in events" :key="event.id" :data-event="event.id">
    <h2><RouterLink :to="`/eventos/${event.id}`">{{ event.name }}</RouterLink></h2>
    <p>{{ formatDateTime(event.startsAt) }} · {{ event.venue }}</p>
    <p>{{ formatCents(event.priceCents) }} · Vagas disponíveis: {{ event.availableSeats }}</p>
    <p v-if="event.availableSeats === 0"><strong>{{ SOLD_OUT_MESSAGE }}</strong></p>
    <p v-else-if="currentUser?.role !== 'organizer'">
      <RouterLink :to="`/eventos/${event.id}`">Comprar ingresso</RouterLink>
    </p>
  </section>
</template>
