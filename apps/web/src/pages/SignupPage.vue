<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAction } from '../action.ts';
import { api } from '../api.ts';
import { afterLogin } from '../navigation.ts';
import { setUser } from '../session.ts';

const route = useRoute();
const router = useRouter();
const name = ref('');
const email = ref('');
const password = ref('');
const { busy, error, run } = useAction();

const submit = () => run(async () => {
  const user = await api.signup({ name: name.value, email: email.value, password: password.value });
  setUser(user);
  await router.push(afterLogin(user, route.query.voltar));
}, {
  email_taken: 'Já existe uma conta com este e-mail.',
  invalid_request: 'Informe nome, um e-mail válido e uma senha de pelo menos 8 caracteres.',
});
</script>

<template>
  <h1>Criar conta de participante</h1>
  <form novalidate @submit.prevent="submit">
    <label>Nome <input v-model="name" autocomplete="name" /></label>
    <label>E-mail <input v-model="email" type="email" autocomplete="username" /></label>
    <label>Senha <input v-model="password" type="password" autocomplete="new-password" /></label>
    <p>A senha precisa ter pelo menos 8 caracteres.</p>
    <button :disabled="busy">Criar conta</button>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </form>
  <p>Já tem conta? <RouterLink :to="{ path: '/entrar', query: route.query }">Entre</RouterLink>.</p>
</template>
