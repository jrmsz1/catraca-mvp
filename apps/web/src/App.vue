<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useAction } from './action.ts';
import { api } from './api.ts';
import NotFoundPage from './pages/NotFoundPage.vue';
import { currentUser, setUser } from './session.ts';

const router = useRouter();
const { busy, error, run } = useAction();
const logout = () => run(async () => {
  await api.logout();
  setUser(null);
  await router.push('/');
});
</script>

<template>
  <header>
    <nav>
      <RouterLink to="/">Catraca</RouterLink>
      <template v-if="currentUser">
        <RouterLink v-if="currentUser.role === 'participant'" to="/meus-ingressos">Meus ingressos</RouterLink>
        <RouterLink v-else to="/organizador">Área de organizador</RouterLink>
        <span class="user">{{ currentUser.name }}</span>
        <button type="button" :disabled="busy" @click="logout">Sair</button>
      </template>
      <template v-else>
        <RouterLink class="user" to="/entrar">Entrar</RouterLink>
        <RouterLink to="/cadastro">Criar conta</RouterLink>
      </template>
    </nav>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </header>
  <main>
    <RouterView v-slot="{ Component, route }">
      <!-- A página de um perfil só existe enquanto a sessão for desse perfil. -->
      <template v-if="route.meta.role && route.meta.role !== currentUser?.role">
        <NotFoundPage v-if="currentUser" />
      </template>
      <!-- A chave descarta a página anterior por inteiro: nada de um evento sobra ao abrir outro. -->
      <component :is="Component" v-else :key="route.path" />
    </RouterView>
  </main>
</template>
