<template>
  <!-- O fecho da agenda: fala com o dono da barbearia que acabou de ver os dois lados -->
  <section class="owner-invite" aria-labelledby="convite">
    <h2 id="convite">
      {{ hasBooking ? 'Você acabou de usar os dois lados' : 'Este é o lado de quem atende' }}
    </h2>
    <ul>
      <li>O cliente marca sozinho pelo celular.</li>
      <li>Dois clientes nunca pegam o mesmo horário.</li>
      <li>O dia inteiro cabe em uma tela.</li>
    </ul>
    <div class="action-buttons">
      <!-- Quem ainda não marcou precisa primeiro viver o lado do cliente: um botão laranja só -->
      <router-link v-if="!hasBooking" to="/booking" class="btn btn--primary">
        Agendar como cliente
      </router-link>
      <a
        :href="main.url"
        target="_blank"
        rel="noopener noreferrer"
        class="btn"
        :class="hasBooking ? 'btn--primary' : 'btn--neutral'"
      >
        {{ main.label }}<span class="sr-only"> (abre em outra aba)</span>
      </a>
      <a
        v-if="secondary"
        :href="secondary.url"
        target="_blank"
        rel="noopener noreferrer"
        class="secondary-link"
      >
        {{ secondary.label }}<span class="sr-only"> (abre em outra aba)</span>
      </a>
    </div>
  </section>
</template>

<script setup>
import { getInviteLinks } from '@/config/links'

defineProps({
  hasBooking: { type: Boolean, required: true },
})

const { main, secondary } = getInviteLinks()
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

// O poste de barbearia, com as duas cores da borda das linhas da agenda: a dos clientes e
// a de quem marcou
.owner-invite {
  position: relative;
  margin-top: 3rem;
  padding-left: 2.25rem;

  &::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: 14px;
    border: 2px solid var.$primary;
    border-radius: var.$radius-pill;
    background: repeating-linear-gradient(
      -35deg,
      var.$secondary 0 9px,
      var.$accent-light 9.5px 16px,
      var.$primary 16.5px 25px,
      var.$accent-light 25.5px 32px
    );
  }

  @include mx.down(var.$bp-md) {
    padding-left: 1.75rem;
  }
}

// Pelo teclado, de volta do rodapé, o link com foco não para atrás do header
a {
  scroll-margin-top: calc(#{var.$header-height} + 1rem);
}

h2 {
  font-family: var.$font-family-primary;
  font-size: var.$font-size-2xl;
  font-weight: 400;
  line-height: 1.15;
  text-wrap: balance;

  @include mx.down(var.$bp-md) {
    font-size: 1.75rem;
  }
}

ul {
  display: grid;
  gap: 0.5rem;
  margin: 1.25rem 0 1.5rem;
  font-size: var.$font-size-md;
  line-height: 1.4;
  text-wrap: balance;
  list-style: none;

  // Cada frase em uma linha a 390px
  @include mx.down(var.$bp-md) {
    font-size: var.$font-size-base;
  }
}

.secondary-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 0.5rem;
  color: var.$text-primary;
  font-weight: 600;
  text-underline-offset: 0.25em;

  @include mx.down(var.$bp-md) {
    flex: 1 1 100%;
  }

  @media (hover: hover) {
    &:hover {
      text-decoration-thickness: 2px;
    }
  }
}
</style>
