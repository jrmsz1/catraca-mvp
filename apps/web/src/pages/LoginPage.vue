<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAction } from '../action.ts';
import { api } from '../api.ts';
import { afterLogin } from '../navigation.ts';
import { setUser } from '../session.ts';

const route = useRoute();
const router = useRouter();
const email = ref('');
const password = ref('');
const { busy, error, run } = useAction();

const submit = () => run(async () => {
  const user = await api.login({ email: email.value, password: password.value });
  setUser(user);
  await router.push(afterLogin(user, route.query.voltar));
}, { invalid_credentials: 'E-mail ou senha incorretos.', invalid_request: 'Informe e-mail e senha.' });
</script>

<template>
  <h1>Entrar</h1>
  <form novalidate @submit.prevent="submit">
    <label>E-mail <input v-model="email" type="email" autocomplete="username" /></label>
    <label>Senha <input v-model="password" type="password" autocomplete="current-password" /></label>
    <button :disabled="busy">Entrar</button>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </form>
  <p>Ainda não tem conta? <RouterLink :to="{ path: '/cadastro', query: route.query }">Crie uma</RouterLink>.</p>
</template>
