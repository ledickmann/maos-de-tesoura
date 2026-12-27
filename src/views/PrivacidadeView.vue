<template>
  <div class="privacy-page">
    <section class="page-header">
      <h1>Privacidade</h1>
      <p>
        Este é um site de demonstração: a barbearia não existe e nenhum horário marcado aqui é de
        verdade.
      </p>
    </section>

    <div class="privacy-content">
      <section>
        <h2>O que fica guardado</h2>
        <ul>
          <li><strong>O nome que você digita</strong> ao agendar. Pode ser inventado.</li>
          <li><strong>O horário escolhido</strong>, com o serviço e o barbeiro.</li>
          <li>
            <strong>O que você muda na agenda do barbeiro</strong>: quem você marcou como "atendido"
            ou "faltou" e os horários que bloqueou.
          </li>
          <li>
            <strong>Uma sessão anônima no seu aparelho</strong>, sem e-mail nem senha. É ela que
            mostra ao site quais horários são seus.
          </li>
          <li>
            <strong>Dados técnicos do acesso</strong>, como o endereço IP, registrados pelo
            Supabase, o serviço que guarda a agenda.
          </li>
        </ul>
      </section>

      <section>
        <h2>Por quanto tempo</h2>
        <p>
          O nome, o horário, as marcas de "atendido" e "faltou" e os bloqueios são apagados sozinhos
          7 dias depois de criados. Os dados técnicos seguem o prazo do próprio Supabase.
        </p>
      </section>

      <section>
        <h2>Quem vê</h2>
        <p>
          Só você e o responsável pelo projeto. Os outros visitantes percebem apenas que aquele
          horário não está livre. As marcas e os bloqueios eles não veem: para eles, um horário que
          você bloqueou continua livre.
        </p>
        <p>
          Se você salvar o horário no seu calendário, ele fica lá até você apagar, mesmo depois de
          cancelar aqui. No Google Agenda, o serviço, o barbeiro e a hora vão para o Google. O nome
          não vai.
        </p>
      </section>

      <section>
        <h2>Como apagar antes</h2>
        <p>
          Cancele em <router-link to="/meus-horarios">Meus horários</router-link>, no mesmo aparelho
          em que marcou: o nome e o horário são apagados na hora. Só não dá quando faltam menos de 2
          horas.
        </p>
        <p>
          Se não der para cancelar, abra um pedido na página do projeto no GitHub (é preciso ter uma
          conta lá). O pedido é público: informe só o dia, a hora e o barbeiro,
          <strong>sem o nome</strong>.
        </p>
        <a
          :href="`${GITHUB_URL}/maos-de-tesoura/issues`"
          target="_blank"
          rel="noopener noreferrer"
          class="btn btn--primary"
        >
          <i class="fab fa-github" aria-hidden="true"></i>
          Pedir pelo GitHub
        </a>
      </section>
    </div>
  </div>
</template>

<script setup>
import { GITHUB_URL } from '@/config/links'
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.privacy-page {
  padding-top: var.$header-height;
  background: var.$accent-light;
  font-family: var.$font-family-tertiary;

  @include mx.down(var.$bp-lg) {
    padding-top: var.$header-height-mobile;
  }
}

.page-header {
  padding: 4rem var.$container-pad;
  background: linear-gradient(135deg, var.$bg-light 0%, var.$bg-light-2 100%);
  text-align: center;

  @include mx.down(var.$bp-md) {
    padding: 3rem var.$container-pad-mobile;
  }

  h1 {
    margin-bottom: 1rem;
    color: var.$primary;
    font-family: var.$font-family-primary;
    font-size: var.$font-size-4xl;

    @include mx.down(var.$bp-md) {
      font-size: var.$font-size-3xl;
    }

    // Cabe em uma linha nas telas de 320px
    @include mx.down(var.$bp-sm) {
      font-size: var.$font-size-2xl;
    }
  }

  p {
    max-width: 600px;
    margin: 0 auto;
    color: var.$text-muted;
    font-size: var.$font-size-lg;
    line-height: 1.6;
  }
}

.privacy-content {
  display: grid;
  gap: 2.5rem;
  max-width: 720px;
  margin: 0 auto;
  padding: 4rem var.$container-pad;
  color: var.$text-body;
  line-height: 1.7;

  @include mx.down(var.$bp-md) {
    padding: 3rem var.$container-pad-mobile;
  }

  h2 {
    margin-bottom: 0.75rem;
    color: var.$primary;
    font-family: var.$font-family-primary;
    font-size: var.$font-size-xl;
    line-height: 1.3;
  }

  ul {
    display: grid;
    gap: 0.75rem;
    padding-left: 1.25rem;
  }

  li::marker {
    color: var.$secondary;
  }

  strong,
  p a {
    color: var.$primary;
  }

  p + p {
    margin-top: 1rem;
  }

  .btn {
    margin-top: 1.5rem;
  }
}
</style>
