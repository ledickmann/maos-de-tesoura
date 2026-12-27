import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL), // Usa a base URL do Vite
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/HomeView.vue'),
    },
    {
      path: '/servicos',
      name: 'servicos',
      meta: { title: 'Serviços' },
      component: () => import('../views/ServicosView.vue'),
    },
    {
      path: '/booking',
      name: 'booking',
      meta: { title: 'Agendamento' },
      component: () => import('../views/BookingView.vue'),
    },
    {
      path: '/booking/confirmacao/:id',
      name: 'confirmacao',
      meta: { title: 'Seu horário' },
      component: () => import('../views/ConfirmacaoView.vue'),
    },
    {
      path: '/meus-horarios',
      name: 'meus-horarios',
      meta: { title: 'Meus horários' },
      component: () => import('../views/MeusHorariosView.vue'),
    },
    {
      path: '/agenda',
      name: 'agenda',
      meta: { title: 'Agenda do dia' },
      component: () => import('../views/AgendaView.vue'),
    },
    {
      path: '/contato',
      name: 'contato',
      meta: { title: 'Contato' },
      component: () => import('../views/ContatoView.vue'),
    },
    {
      path: '/about',
      name: 'about',
      meta: { title: 'Sobre' },
      component: () => import('../views/AboutView.vue'),
    },
    {
      path: '/privacidade',
      name: 'privacidade',
      meta: { title: 'Privacidade' },
      component: () => import('../views/PrivacidadeView.vue'),
    },
    {
      path: '/:catchAll(.*)*',
      name: 'NotFound',
      meta: { title: 'Página não encontrada' },
      component: () => import('../views/NotFoundView.vue'),
    },
  ],
  // Tocar no link da página atual (Home, logo) também passa por aqui
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    // Na agenda, trocar de barbeiro ou de dia não tira a pessoa do lugar
    if (to.name === 'agenda' && from.name === 'agenda' && to.query.dia) return false

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // A agenda rola sozinha até o horário da pessoa: uma animação no meio atrapalharia a conta
    const smooth = to.path === from.path && to.name !== 'agenda' && !reduceMotion
    const behavior = smooth ? 'smooth' : 'auto'
    // 100px: o destino não fica escondido atrás do header fixo
    if (to.hash) return { el: to.hash, top: 100, behavior }
    return { top: 0, behavior }
  },
})

// Título da aba por rota (WCAG 2.4.2)
router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} | Mãos de Tesoura` : 'Mãos de Tesoura'
})

export default router
