<script setup lang="ts">
import { SOLD_OUT_MESSAGE, type EventView } from '@catraca/contracts';
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAction } from '../action.ts';
import { api, ApiError } from '../api.ts';
import { formatCents, formatDateTime } from '../format.ts';
import { loginAt } from '../navigation.ts';
import { currentUser } from '../session.ts';
import NotFoundPage from './NotFoundPage.vue';

const props = defineProps<{ id: string }>();
const router = useRouter();
const event = ref<EventView | null>(null);
const cardNumber = ref('');
/** Recusa da última tentativa: a página podia estar mostrando vaga que já não existia. */
const soldOut = ref(false);
const { busy, error, notFound, run } = useAction();

const load = async () => { event.value = await api.eventOnSale(props.id); };
void run(load);

const buy = () => run(async () => {
  soldOut.value = false;
  if (!/^\d{16}$/.test(cardNumber.value)) {
    error.value = 'O número do cartão precisa ter 16 dígitos.';
    return;
  }
  try {
    await api.purchase(props.id, cardNumber.value);
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.code !== 'sold_out') throw failure;
    soldOut.value = true;
    await load();
    return;
  } finally {
    cardNumber.value = '';
  }
  await router.push('/meus-ingressos');
}, { event_not_available: 'Este evento não está mais à venda.' });
</script>

<template>
  <NotFoundPage v-if="notFound" />
  <template v-else-if="event">
    <h1>{{ event.name }}</h1>
    <p>{{ formatDateTime(event.startsAt) }} · {{ event.venue }}</p>
    <p>{{ formatCents(event.priceCents) }} · Vagas disponíveis: {{ event.availableSeats }}</p>
    <section>
      <h2>Comprar ingresso</h2>
      <p v-if="soldOut || event.availableSeats === 0" class="result" role="status">{{ SOLD_OUT_MESSAGE }}</p>
      <template v-if="event.availableSeats > 0">
        <p v-if="!currentUser">
          Para comprar, <RouterLink :to="loginAt(`/eventos/${event.id}`)">entre na sua conta</RouterLink>
          ou <RouterLink :to="{ path: '/cadastro', query: { voltar: `/eventos/${event.id}` } }">crie uma</RouterLink>.
        </p>
        <p v-else-if="currentUser.role === 'organizer'">A compra é feita com uma conta de participante.</p>
        <form v-else novalidate @submit.prevent="buy">
          <label>Número do cartão <input v-model="cardNumber" inputmode="numeric" autocomplete="off" /></label>
          <button :disabled="busy">Comprar</button>
        </form>
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </section>
  </template>
  <p v-else-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else>Carregando…</p>
</template>
