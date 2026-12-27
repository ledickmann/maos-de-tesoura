<template>
  <!-- Componente Footer, que exibirá o rodapé do site com informações de contato, links rápidos e inscrição na newsletter -->
  <footer class="footer">
    <div class="footer-main">
      <div class="container">
        <div class="footer-grid">
          <!-- Company Info -->
          <div class="footer-section">
            <div class="footer-logo">
              <h2>Mãos de Tesoura</h2>
              <p class="footer-tagline">A Barbearia dos Homens</p>
            </div>
            <p class="footer-description">
              Há mais de 16 anos oferecendo os melhores serviços de barbearia, combinando tradição,
              qualidade e um atendimento excepcional.
            </p>
            <div class="social-links">
              <a
                :href="GITHUB_URL"
                target="_blank"
                rel="noopener noreferrer"
                class="social-link github"
                aria-label="GitHub"
              >
                <i class="fab fa-github" aria-hidden="true"></i>
              </a>
              <a
                href="https://linkedin.com/in/lucasdickmann"
                target="_blank"
                rel="noopener noreferrer"
                class="social-link linkedin"
                aria-label="LinkedIn"
              >
                <i class="fab fa-linkedin-in" aria-hidden="true"></i>
              </a>
              <button
                type="button"
                class="social-link whatsapp"
                aria-label="WhatsApp"
                @click="showDemoNotice('o WhatsApp')"
              >
                <i class="fab fa-whatsapp" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          <!-- Quick Links -->
          <div class="footer-section">
            <h2>Links Rápidos</h2>
            <ul class="footer-links">
              <li><router-link to="/">Home</router-link></li>
              <li><router-link to="/servicos">Serviços</router-link></li>
              <li><router-link to="/about">Sobre Nós</router-link></li>
              <li><router-link to="/contato">Contato</router-link></li>
              <li><router-link to="/booking">Agendamento</router-link></li>
              <li><router-link to="/meus-horarios">Meus horários</router-link></li>
              <li><router-link to="/agenda">Lado do barbeiro (demonstração)</router-link></li>
            </ul>
          </div>

          <!-- Services -->
          <div class="footer-section">
            <h2>Nossos Serviços</h2>
            <ul class="footer-links">
              <li v-for="service in services" :key="service.id">
                <router-link :to="{ path: '/booking', query: { servico: service.id } }">
                  {{ service.name }}
                </router-link>
              </li>
            </ul>
          </div>

          <!-- Contact Info -->
          <div class="footer-section">
            <h2>Contato</h2>
            <div class="contact-info">
              <div class="contact-item">
                <i class="fas fa-map-marker-alt" aria-hidden="true"></i>
                <div>
                  <p>Rua da Barbearia, 123</p>
                  <p>Centro - Navegantes/SC</p>
                </div>
              </div>
              <div class="contact-item">
                <i class="fas fa-phone" aria-hidden="true"></i>
                <div>
                  <p>
                    <button
                      type="button"
                      class="contact-link"
                      @click="showDemoNotice('o telefone')"
                    >
                      (00) 00000-0000
                    </button>
                  </p>
                  <small>Seg-Sex: 9h às 19h<br />Sáb: 8h às 17h</small>
                </div>
              </div>
              <div class="contact-item">
                <i class="fas fa-clock" aria-hidden="true"></i>
                <div>
                  <p>Seg-Sex: 9h às 19h</p>
                  <p>Sáb: 8h às 17h</p>
                </div>
              </div>
              <div class="contact-item">
                <i class="fas fa-envelope" aria-hidden="true"></i>
                <div>
                  <p>
                    <button type="button" class="contact-link" @click="showDemoNotice('o e-mail')">
                      contato@exemplo.com
                    </button>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Newsletter Section -->
    <div class="newsletter-section">
      <div class="container">
        <div class="newsletter-content">
          <div class="newsletter-text">
            <h2>Fique por Dentro das Novidades</h2>
            <p>Receba ofertas especiais, dicas de cuidados e novidades da barbearia</p>
          </div>
          <form
            ref="newsletterForm"
            novalidate
            class="newsletter-form"
            @submit.prevent="subscribeNewsletter"
          >
            <div class="input-group">
              <label for="newsletter-email" class="sr-only">Seu e-mail</label>
              <input
                id="newsletter-email"
                ref="newsletterInput"
                type="email"
                v-model="emailNewsletter"
                placeholder="Seu melhor email"
                class="form-input form-input--dark newsletter-input"
                :class="{ error: newsletterError }"
                :aria-invalid="!!newsletterError"
                :aria-describedby="newsletterError ? 'newsletter-error' : undefined"
                @input="newsletterReply = ''"
              />
              <button type="submit" class="btn btn--primary newsletter-btn">
                <i class="fas fa-paper-plane" aria-hidden="true"></i>
                Inscrever
              </button>
            </div>
            <p v-if="newsletterError" id="newsletter-error" class="form-error" role="alert">
              {{ newsletterError }}
            </p>
            <!-- Sempre montado, para o leitor de tela anunciar a resposta quando ela aparece -->
            <p class="newsletter-reply" role="status">{{ newsletterReply }}</p>
          </form>
        </div>
      </div>
    </div>

    <!-- Footer Bottom -->
    <div class="footer-bottom">
      <div class="container">
        <div class="footer-bottom-content">
          <div class="copyright">
            <p>&copy; {{ currentYear }} Mãos de Tesoura. Todos os direitos reservados.</p>
          </div>
          <p class="footer-invite">
            Site de demonstração.
            <a
              :href="inviteLinks.main.url"
              target="_blank"
              rel="noopener noreferrer"
              class="footer-bottom-link"
              >Quer algo assim para o seu negócio?<span class="sr-only">
                (abre em outra aba)</span
              ></a
            >
          </p>
          <router-link to="/privacidade" class="footer-bottom-link">Privacidade</router-link>
        </div>
      </div>
    </div>
  </footer>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue'
import { useDemoNotice } from '@/composables/useDemoNotice'
import { getInviteLinks, GITHUB_URL } from '@/config/links'
import { services } from '@/data/catalog'
import { validateEmail } from '@/utils/validation'

const showDemoNotice = useDemoNotice()
const inviteLinks = getInviteLinks()

const emailNewsletter = ref('')
const newsletterForm = ref(null)
const newsletterInput = ref(null)
const newsletterError = ref('')
const newsletterReply = ref('')

const currentYear = computed(() => new Date().getFullYear())

const subscribeNewsletter = async () => {
  newsletterReply.value = ''
  newsletterError.value = validateEmail(emailNewsletter.value)

  if (newsletterError.value) {
    newsletterInput.value.focus()
  } else {
    emailNewsletter.value = ''
    newsletterReply.value =
      'Demonstração: seu e-mail não foi enviado nem guardado. Num site real, você receberia as novidades da barbearia.'
  }

  // O texto aparece embaixo do campo, que pode estar na borda da tela
  await nextTick()
  newsletterForm.value.scrollIntoView({ block: 'nearest' })
}
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.footer {
  @include mx.on-dark-surface;
  background: var.$primary;
  color: var.$accent-light;
  font-family: var.$font-family-tertiary;
}

.container {
  @include mx.container;
}

// Footer Main
.footer-main {
  padding: 3rem 0;
}

.footer-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 3rem;
  justify-content: space-between;

  @include mx.down(var.$bp-lg) {
    flex-direction: column;
    gap: 2rem;
    text-align: center;
  }
}

.footer-section {
  flex: 1;
  min-width: 220px;

  &:first-child {
    flex: 2;
    min-width: 300px;
  }

  @media (max-width: 968px) {
    min-width: auto;

    &:first-child {
      min-width: auto;
    }
  }

  h2 {
    color: var.$secondary;
    font-size: 1.2rem;
    font-weight: 600;
    margin-bottom: 1.5rem;
  }
}

// Company Info
.footer-logo {
  margin-bottom: 1.5rem;

  h2 {
    font-family: var.$font-family-primary;
    font-size: 1.5rem;
    color: var.$accent-light;
    margin-bottom: 0.5rem;
  }

  .footer-tagline {
    color: var.$secondary;
    font-weight: 500;
    margin: 0;
  }
}

.footer-description {
  color: var.$text-on-dark-muted;
  line-height: 1.6;
  margin-bottom: 2rem;
}

.social-links {
  display: flex;
  gap: 1rem;

  .social-link {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      transform var.$duration-base var.$ease,
      box-shadow var.$duration-base var.$ease;
    border: none;
    text-decoration: none;
    cursor: pointer;

    &.github {
      background: #333;
    }

    &.linkedin {
      background: #0077b5;
    }

    &.whatsapp {
      background: #25d366;
    }

    &:hover {
      transform: translateY(-3px);
      box-shadow: 0 4px 15px rgba(var.$secondary, 0.3);
    }

    i {
      color: var.$accent-light;
      font-size: 1.1rem;
    }
  }

  @include mx.down(var.$bp-lg) {
    align-items: center;
    justify-content: center;
  }
}

// Footer Links
.footer-links {
  list-style: none;
  padding: 0;
  margin: 0;

  li {
    margin-bottom: 0.75rem;

    a {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      color: var.$text-on-dark-muted;
      text-decoration: none;
      transition: color var.$duration-base var.$ease;
      cursor: pointer;

      &:hover {
        color: var.$secondary;
      }
    }
  }
}

// Contact Info
.contact-info {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;

  @include mx.down(var.$bp-lg) {
    align-items: center;
  }
}

.contact-item {
  display: flex;
  align-items: flex-start;
  gap: 1rem;

  i {
    color: var.$secondary;
    font-size: 1.1rem;
    margin-top: 0.25rem;
    flex-shrink: 0;
  }

  div {
    p {
      color: var.$text-on-dark-muted;
      margin: 0 0 0.25rem 0;
      line-height: 1.4;
    }

    // Telefone e e-mail: mesmo estilo dos links do rodapé. A área de toque tem 44px,
    // e as margens negativas mantêm o espaço de 24px na página.
    .contact-link {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      margin: -10px 0;
      border: none;
      background: none;
      color: inherit;
      cursor: pointer;
      text-decoration: none;
      transition: color var.$duration-base var.$ease;

      &:hover {
        color: var.$secondary;
      }
    }

    small {
      color: var.$text-on-dark-subtle;
      font-size: 0.85rem;
    }
  }
}

// Newsletter Section
.newsletter-section {
  background: var.$surface-dark-2;
  padding: 2.5rem 0;
}

.newsletter-content {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2rem;
  align-items: center;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    text-align: center;
    gap: 1.5rem;
  }
}

.newsletter-text {
  h2 {
    font-size: 1.5rem;
    color: var.$accent-light;
    margin-bottom: 0.5rem;
    font-weight: 600;
  }

  p {
    color: var.$text-on-dark-muted;
    margin: 0;
    line-height: 1.5;
  }
}

.newsletter-form {
  .input-group {
    display: flex;
    gap: 0.5rem;

    @media (max-width: 480px) {
      flex-direction: column;
    }
  }

  .newsletter-input {
    flex: 1;
  }

  .newsletter-btn {
    white-space: nowrap;
  }

  // O vermelho de .form-error dá só 3,08:1 sobre esta faixa
  .form-error {
    color: var.$secondary;
  }

  .newsletter-reply {
    color: var.$accent-light;
    line-height: 1.5;

    &:not(:empty) {
      margin-top: 0.75rem;
    }
  }
}

// Footer Bottom
.footer-bottom {
  background: var.$bg-footer;
  padding: 1.5rem 0;
  border-top: 1px solid var.$surface-dark-3;
}

.footer-bottom-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem 1.5rem;

  // Os três só cabem em uma linha na tela larga
  @include mx.down(var.$bp-lg) {
    flex-direction: column;
    text-align: center;
  }

  .footer-invite {
    color: var.$text-on-dark-subtle;
    font-size: 0.9rem;

    // Um embaixo do outro, o alvo alto do link já separa a frase de Privacidade
    @include mx.down(var.$bp-lg) {
      margin: 0.5rem 0 -0.5rem;
    }

    // Discreto, mas com cara de link no meio da frase
    .footer-bottom-link {
      color: var.$text-on-dark-muted;
      text-decoration: underline;
      text-underline-offset: 0.25em;

      &:hover {
        color: var.$secondary;
      }
    }
  }

  .copyright {
    p {
      color: var.$text-on-dark-subtle;
      margin: 0;
      font-size: 0.9rem;
    }
  }

  .footer-bottom-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 0.5rem;
    margin: 0 -0.5rem; // o alvo cresce sem sair do alinhamento
    color: var.$text-on-dark-subtle;
    text-decoration: none;
    font-size: 0.9rem;
    transition: color var.$duration-base var.$ease;

    &:hover {
      color: var.$secondary;
    }
  }
}
</style>
