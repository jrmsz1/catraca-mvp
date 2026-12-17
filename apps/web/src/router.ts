import type { UserRole } from '@catraca/contracts';
import { createRouter, createWebHistory } from 'vue-router';
import { afterLogin, loginAt } from './navigation.ts';
import EventPage from './pages/EventPage.vue';
import LoginPage from './pages/LoginPage.vue';
import MyTicketsPage from './pages/MyTicketsPage.vue';
import NotFoundPage from './pages/NotFoundPage.vue';
import OrganizerEventPage from './pages/organizer/OrganizerEventPage.vue';
import OrganizerEventsPage from './pages/organizer/OrganizerEventsPage.vue';
import SignupPage from './pages/SignupPage.vue';
import StorefrontPage from './pages/StorefrontPage.vue';
import { refreshUser } from './session.ts';

declare module 'vue-router' {
  interface RouteMeta {
    /** Perfil exigido pela página; com outro perfil, App.vue mostra "Página não encontrada". */
    role?: UserRole;
    /** Páginas de entrada e cadastro: só fazem sentido sem sessão. */
    visitorOnly?: boolean;
  }
}

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: StorefrontPage },
    { path: '/eventos/:id', component: EventPage, props: true },
    { path: '/cadastro', component: SignupPage, meta: { visitorOnly: true } },
    { path: '/entrar', component: LoginPage, meta: { visitorOnly: true } },
    { path: '/meus-ingressos', component: MyTicketsPage, meta: { role: 'participant' } },
    { path: '/organizador', component: OrganizerEventsPage, meta: { role: 'organizer' } },
    { path: '/organizador/eventos/:id', component: OrganizerEventPage, props: true, meta: { role: 'organizer' } },
    { path: '/:path(.*)*', component: NotFoundPage },
  ],
});

// Evita telas inúteis. A autorização é da API, e nenhuma página mostra dado antes da resposta dela.
router.beforeEach(async (to) => {
  const user = await refreshUser();
  if (to.meta.visitorOnly && user) return afterLogin(user, to.query.voltar);
  if (to.meta.role && !user) return loginAt(to.fullPath);
  return true;
});
