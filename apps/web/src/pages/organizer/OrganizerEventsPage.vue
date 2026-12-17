<script setup lang="ts">
import type { EventView } from '@catraca/contracts';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAction } from '../../action.ts';
import { api, type EventInput } from '../../api.ts';
import EventForm from '../../components/EventForm.vue';
import { EVENT_STATUS_LABELS, formatCents, formatDateTime } from '../../format.ts';
import NotFoundPage from '../NotFoundPage.vue';

const router = useRouter();
const events = ref<EventView[] | null>(null);
const list = useAction();
const creation = useAction();
const notFound = computed(() => list.notFound.value || creation.notFound.value);

void list.run(async () => { events.value = await api.ownEvents(); });

const create = (input: Partial<EventInput>) => creation.run(async () => {
  const { id } = await api.createEvent(input as EventInput);
  await router.push(`/organizador/eventos/${id}`);
}, { invalid_request: 'Evento recusado: a data de início precisa estar no futuro, e os valores, dentro dos limites.' });
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <p v-else-if="list.error.value" class="error" role="alert">{{ list.error.value }}</p>
  <p v-else-if="!events">Carregando…</p>
  <template v-else>
    <h1>Meus eventos</h1>
    <p v-if="events.length === 0">Nenhum evento criado.</p>
    <div v-else class="table">
      <table>
        <thead>
          <tr><th>Evento</th><th>Data</th><th>Preço</th><th>Situação</th></tr>
        </thead>
        <tbody>
          <tr v-for="event in events" :key="event.id">
            <td><RouterLink :to="`/organizador/eventos/${event.id}`">{{ event.name }}</RouterLink></td>
            <td>{{ formatDateTime(event.startsAt) }}</td>
            <td>{{ formatCents(event.priceCents) }}</td>
            <td>{{ EVENT_STATUS_LABELS[event.status] }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <section aria-label="Criar evento">
      <h2>Criar evento</h2>
      <p>O evento nasce como rascunho e só aparece na vitrine depois de publicado.</p>
      <EventForm
        submit-label="Criar evento"
        :busy="creation.busy.value"
        :error="creation.error.value"
        @submit="create"
      />
    </section>
  </template>
</template>
