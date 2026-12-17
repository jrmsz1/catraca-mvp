<script setup lang="ts">
import type { DashboardView, EventView } from '@catraca/contracts';
import { computed, ref } from 'vue';
import { useAction } from '../../action.ts';
import { api, type EventInput } from '../../api.ts';
import EventForm from '../../components/EventForm.vue';
import { EVENT_STATUS_LABELS, formatCents, formatDateTime } from '../../format.ts';
import NotFoundPage from '../NotFoundPage.vue';

const props = defineProps<{ id: string }>();
/** Evento e painel chegam juntos: antes das duas respostas autorizadas, a página não mostra nada. */
const loaded = ref<{ event: EventView; dashboard: DashboardView } | null>(null);
const code = ref('');
const checkinMessage = ref('');
const confirmingCancel = ref(false);
const saved = ref(false);

const page = useAction();
const edit = useAction();
const checkin = useAction();
const notFound = computed(() => page.notFound.value || edit.notFound.value || checkin.notFound.value);

let lastLoad = 0;
async function load(): Promise<void> {
  const turn = ++lastLoad;
  const [event, dashboard] = await Promise.all([api.ownEvent(props.id), api.dashboard(props.id)]);
  // Leitura antiga que chegue depois de uma nova não volta a tela no tempo.
  if (turn === lastLoad) loaded.value = { event, dashboard };
}

/**
 * Toda ação, aceita ou recusada, termina recarregando evento e painel: a página pode ter sido aberta
 * antes de vendas, de uma edição ou de um cancelamento feitos em outro lugar.
 */
const act = (section: typeof page, work: () => Promise<void>, messages?: Record<string, string>) =>
  section.run(async () => {
    try {
      await work();
    } finally {
      await load();
    }
  }, messages);

const reload = () => page.run(load);
void reload();

const CANCELLED = 'O evento foi cancelado e não pode mais ser alterado.';

const publish = () => act(page, async () => { await api.publishEvent(props.id); }, { event_cancelled: CANCELLED });

const cancel = () => act(page, async () => {
  confirmingCancel.value = false;
  await api.cancelEvent(props.id);
});

const update = (changes: Partial<EventInput>) => {
  saved.value = false;
  return act(edit, async () => {
    await api.updateEvent(props.id, changes);
    saved.value = true;
  }, {
    capacity_below_occupied: 'A lotação não pode ficar menor que as vagas ocupadas.',
    event_cancelled: CANCELLED,
    invalid_request: 'Alteração recusada: a data de início precisa estar no futuro, e os valores, dentro dos limites.',
  });
};

const admit = () => {
  checkinMessage.value = '';
  return act(checkin, async () => {
    checkinMessage.value = (await api.checkIn(props.id, code.value)).message;
  }, { invalid_request: 'Informe o código do ingresso.' });
};
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <template v-else-if="loaded">
    <h1>{{ loaded.event.name }}</h1>
    <p>
      {{ formatDateTime(loaded.event.startsAt) }} · {{ loaded.event.venue }} ·
      {{ formatCents(loaded.event.priceCents) }} · Lotação: {{ loaded.event.capacity }}
    </p>
    <p>Situação: <strong data-testid="event-status">{{ EVENT_STATUS_LABELS[loaded.event.status] }}</strong></p>

    <div v-if="loaded.event.status === 'draft'" class="actions">
      <button type="button" :disabled="page.busy.value" @click="publish">Publicar</button>
    </div>
    <div v-else-if="loaded.event.status === 'published'" class="actions">
      <button v-if="!confirmingCancel" type="button" class="danger" @click="confirmingCancel = true">Cancelar evento</button>
      <template v-else>
        <p>O cancelamento é irreversível: o evento sai de venda, e os ingressos são estornados ou cancelados.</p>
        <button type="button" class="danger" :disabled="page.busy.value" @click="cancel">Confirmar cancelamento</button>
        <button type="button" class="plain" @click="confirmingCancel = false">Voltar</button>
      </template>
    </div>
    <p v-else>{{ CANCELLED }}</p>
    <p v-if="page.error.value" class="error" role="alert">{{ page.error.value }}</p>

    <section aria-label="Painel">
      <h2>Painel</h2>
      <dl>
        <div><dt>Confirmados</dt><dd>{{ loaded.dashboard.confirmed }}</dd></div>
        <div><dt>Pendentes</dt><dd>{{ loaded.dashboard.pending }}</dd></div>
        <div><dt>Check-ins</dt><dd>{{ loaded.dashboard.checkedIn }}</dd></div>
        <div><dt>Vagas disponíveis</dt><dd>{{ loaded.dashboard.availableSeats }}</dd></div>
        <div><dt>Receita</dt><dd>{{ formatCents(loaded.dashboard.revenueCents) }}</dd></div>
        <div><dt>Estornados</dt><dd>{{ loaded.dashboard.refunded }}</dd></div>
      </dl>
      <p><button type="button" class="plain" :disabled="page.busy.value" @click="reload">Atualizar</button></p>
    </section>

    <section aria-label="Check-in">
      <h2>Check-in</h2>
      <form novalidate @submit.prevent="admit">
        <label>Código do ingresso <input v-model="code" autocomplete="off" autocapitalize="characters" /></label>
        <button :disabled="checkin.busy.value">Registrar entrada</button>
        <p v-if="checkinMessage" class="result" role="status">{{ checkinMessage }}</p>
        <p v-if="checkin.error.value" class="error" role="alert">{{ checkin.error.value }}</p>
      </form>
    </section>

    <section v-if="loaded.event.status !== 'cancelled'" aria-label="Editar evento">
      <h2>Editar evento</h2>
      <EventForm
        submit-label="Salvar alterações"
        :event="loaded.event"
        :busy="edit.busy.value"
        :error="edit.error.value"
        @submit="update"
      />
      <p v-if="saved" role="status">Alterações salvas.</p>
    </section>
  </template>
  <p v-else-if="page.error.value" class="error" role="alert">{{ page.error.value }}</p>
  <p v-else>Carregando…</p>
</template>
