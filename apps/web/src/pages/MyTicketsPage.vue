<script setup lang="ts">
import { TICKET_STATUS_LABELS, type MyTicketView } from '@catraca/contracts';
import { ref } from 'vue';
import { useAction } from '../action.ts';
import { api } from '../api.ts';
import { formatCents, formatDateTime } from '../format.ts';
import NotFoundPage from './NotFoundPage.vue';

const tickets = ref<MyTicketView[] | null>(null);
const { busy, error, notFound, run } = useAction();
const load = () => run(async () => { tickets.value = await api.myTickets(); });
void load();
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <template v-else>
    <h1>Meus ingressos</h1>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="tickets?.length === 0">Você ainda não comprou ingressos.</p>
    <div v-else-if="tickets" class="table">
      <table>
        <thead>
          <tr><th>Evento</th><th>Data</th><th>Preço pago</th><th>Status</th><th>Código</th></tr>
        </thead>
        <tbody>
          <tr v-for="ticket in tickets" :key="ticket.ticketId">
            <td>{{ ticket.eventName }}</td>
            <td>{{ formatDateTime(ticket.startsAt) }}</td>
            <td>{{ formatCents(ticket.priceCents) }}</td>
            <td>{{ TICKET_STATUS_LABELS[ticket.status] }}</td>
            <td class="code">{{ ticket.code }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="tickets?.some((ticket) => ticket.status === 'pending')">
      O pagamento ainda está em andamento. Atualize para ver o resultado.
    </p>
    <p><button type="button" class="plain" :disabled="busy" @click="load">Atualizar</button></p>
  </template>
</template>
