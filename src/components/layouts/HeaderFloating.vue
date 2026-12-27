<template>
  <!-- Componente de Header Flutuante, que permanecerá fixo no topo da página com navegação responsiva -->
  <header :class="['header-floating', { scrolled }]" @click="onHeaderClick">
    <nav class="toolbar">
      <div class="logo">
        <router-link to="/" class="nav-link-logo" @click="closeMobileMenu">
          <span class="logo-line">Mãos de</span>
          <span class="logo-line highlight">Tesoura</span>
        </router-link>
      </div>
      <div class="menu">
        <router-link v-for="item in menuItems" :key="item.to" :to="item.to" class="nav-link">
          {{ item.label }}
        </router-link>
      </div>
      <div id="menu-mobile" class="mobile-menu" :class="{ active: mobileMenuOpen }">
        <router-link
          v-for="item in menuItems"
          :key="item.to"
          :to="item.to"
          class="mobile-nav-link"
          @click="closeMobileMenu"
        >
          {{ item.label }}
        </router-link>
        <router-link
          to="/booking"
          class="btn btn--primary mobile-btn-accent"
          @click="closeMobileMenu"
        >
          Agendar Horário
        </router-link>
      </div>
      <div class="action-button">
        <router-link to="/booking" class="btn btn--primary btn-accent">Agendar Horário</router-link>
      </div>
      <button
        ref="menuToggle"
        class="mobile-menu-toggle"
        :aria-label="mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'"
        :aria-expanded="mobileMenuOpen"
        aria-controls="menu-mobile"
        @click="toggleMobileMenu"
      >
        <span></span>
        <span></span>
        <span></span>
      </button>
    </nav>
  </header>
  <!-- Fora do header: o backdrop-filter prenderia o véu ao tamanho dele -->
  <div v-if="mobileMenuOpen" class="menu-veil" @click="closeMobileMenu"></div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()

const scrollY = ref(0)
const mobileMenuOpen = ref(false)
const menuToggle = ref(null)
const scrolled = computed(() => scrollY.value > 0)

const updateScroll = () => {
  scrollY.value = window.scrollY
}

const toggleMobileMenu = () => {
  mobileMenuOpen.value = !mobileMenuOpen.value
}

const closeMobileMenu = () => {
  mobileMenuOpen.value = false
}

// Esc fecha o menu e devolve o foco ao botão que o abriu
const onKeydown = (event) => {
  if (event.key === 'Escape' && mobileMenuOpen.value) {
    closeMobileMenu()
    menuToggle.value?.focus()
  }
}

// O cabeçalho fica por cima do véu: tocar no espaço vazio dele também é tocar fora
const onHeaderClick = (event) => {
  if (!event.target.closest('a, button, .mobile-menu')) closeMobileMenu()
}

// Fecha o menu quando a rota muda (inclusive pelo botão voltar)
watch(() => route.fullPath, closeMobileMenu)

onMounted(() => {
  window.addEventListener('scroll', updateScroll)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', updateScroll)
  document.removeEventListener('keydown', onKeydown)
})

const menuItems = [
  { label: 'Home', to: '/' },
  { label: 'Serviços', to: '/servicos' },
  { label: 'Sobre', to: '/about' },
  { label: 'Contato', to: '/contato' },
  { label: 'Meus horários', to: '/meus-horarios' },
]
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.header-floating {
  @include mx.on-dark-surface;
  position: fixed;
  width: 100%;
  top: 0;
  left: 0;
  min-height: var.$header-height;
  padding: 1rem 0;
  background: rgba(var.$primary, 0.85);
  backdrop-filter: blur(15px);
  z-index: var.$z-header;
  transition:
    background-color var.$duration-base ease-in-out,
    border-color var.$duration-base ease-in-out,
    box-shadow var.$duration-base ease-in-out;
  border-bottom: 1px solid rgba(var.$accent-light, 0.1);

  &.scrolled {
    background: var.$primary; // Fundo sólido ao rolar
    backdrop-filter: blur(25px);
    border-bottom: 1px solid rgba(var.$accent-light, 0.2);
    box-shadow: 0 4px 30px rgba(0, 0, 0, 0.4);
  }
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  @include mx.container;
}

.logo {
  display: flex;
  flex-direction: column;
  font-weight: bold;
  font-family: var.$font-family-secondary;
  line-height: 1;

  .nav-link-logo {
    display: flex;
    flex-direction: column;
    text-decoration: none;
    text-transform: uppercase;
    color: var.$text-secondary;
    font-size: 1.5rem;
    transition:
      color var.$duration-base var.$ease,
      transform var.$duration-base var.$ease;
    text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);

    &:hover {
      color: var.$text-accent;
      transform: translateY(-2px);
    }
  }

  .highlight {
    font-size: 2rem;
    color: var.$text-accent;
  }
}

.menu {
  flex: 1;
  display: flex;
  justify-content: center;
  gap: 1rem;
  font-family: var.$font-family-secondary;
  font-weight: bold;

  // Os cinco itens cabem em uma linha desde 969px
  @include mx.down(var.$bp-xl) {
    gap: 0.5rem;
  }

  .nav-link {
    text-decoration: none;
    white-space: nowrap;
    color: var.$text-secondary;
    font-size: 1.1rem;
    padding: 0.5rem 1rem;
    border-radius: var.$radius-md;
    transition:
      color var.$duration-base var.$ease,
      background-color var.$duration-base var.$ease,
      transform var.$duration-base var.$ease;
    text-shadow: 1px 1px 3px rgba(0, 0, 0, 0.5);
    position: relative;

    @include mx.down(var.$bp-xl) {
      padding-inline: 0.5rem;
      font-size: 1rem;
    }

    &:hover {
      color: var.$text-accent;
      background: rgba(var.$secondary, 0.1);
      transform: translateY(-2px);
    }

    &.router-link-active {
      color: var.$text-accent;
      background: rgba(var.$secondary, 0.2);
    }
  }
}

.action-button {
  display: flex;

  .btn-accent {
    padding: 0.75rem 1.5rem;
    white-space: nowrap;
    box-shadow: var.$shadow-accent;

    &:hover {
      box-shadow: 0 6px 20px rgba(var.$secondary, 0.4);
    }
  }
}

// Mobile Menu
// Alvo de 44×44; o desenho continua com 25px e a margem negativa o mantém no mesmo lugar
.mobile-menu-toggle {
  display: none;
  flex-direction: column;
  justify-content: space-around;
  width: 44px;
  height: 44px;
  padding: 9.5px;
  margin: -9.5px;
  background: transparent;
  border: none;
  border-radius: var.$radius-md;
  cursor: pointer;

  span {
    width: 100%;
    height: 3px;
    background: var.$accent-light;
    border-radius: 2px;
  }

  @include mx.down(var.$bp-lg) {
    display: flex;
  }
}

.mobile-menu {
  display: none;
  position: fixed;
  top: var.$header-height-mobile;
  left: 0;
  right: 0;
  // Com o celular deitado, o menu é mais alto que a tela
  max-height: calc(100vh - #{var.$header-height-mobile});
  max-height: calc(100dvh - #{var.$header-height-mobile});
  overflow-y: auto;
  background: var.$primary;
  backdrop-filter: blur(20px);
  flex-direction: column;
  padding: 2rem;
  z-index: var.$z-menu;
  font-family: var.$font-family-secondary;

  // Só existe abaixo de 968px: alargar a janela com o menu aberto o esconde
  &.active {
    @include mx.down(var.$bp-lg) {
      display: flex;
    }
  }

  .mobile-nav-link {
    font-weight: bold; // como o menu do desktop
    color: var.$accent-light;
    text-decoration: none;
    padding: 1rem 0;
    font-size: 1.2rem;
    border-bottom: 1px solid rgba(var.$accent-light, 0.1);
    text-align: center;
    transition: color 0.3s ease;

    &:hover {
      color: var.$secondary;
    }

    &.router-link-active {
      color: var.$secondary;
    }
  }

  .mobile-btn-accent {
    padding: 1rem 2rem;
    margin-top: 1rem;
  }
}

// Recebe o toque fora do menu, que assim só fecha e não aciona o que está embaixo.
// Some junto com o menu quando a janela alarga.
.menu-veil {
  display: none;
  position: fixed;
  inset: 0;
  z-index: var.$z-menu;
  background: rgba(var.$primary, 0.5);

  @include mx.down(var.$bp-lg) {
    display: block;
  }
}

// Responsividade
@include mx.down(var.$bp-lg) {
  .header-floating {
    min-height: var.$header-height-mobile;
  }

  .menu,
  .action-button {
    display: none;
  }

  .logo .nav-link-logo {
    font-size: 1.2rem;
  }

  .logo .highlight {
    font-size: 1.5rem;
  }
}
</style>
