<template>
  <BookingLayout
    title="Agende seu Horário"
    subtitle="Siga os passos abaixo para garantir o seu horário conosco."
  >
    <!-- Etapa 1: serviço -->
    <section class="step" :inert="store.confirming">
      <h2 id="etapa-servico">1. Escolha o Serviço</h2>
      <div class="service-selection" role="group" aria-labelledby="etapa-servico">
        <button
          v-for="service in services"
          :key="service.id"
          type="button"
          class="service-card"
          :class="{ selected: store.service?.id === service.id }"
          :aria-pressed="store.service?.id === service.id"
          @click="chooseService(service)"
        >
          <span>
            <span class="card-name">{{ service.name }}</span>
            <span class="card-detail">{{ service.duration }} min</span>
          </span>
          <span class="service-price">{{ formatPrice(service.price) }}</span>
        </button>
      </div>
    </section>

    <!-- Etapa 2: barbeiro -->
    <section v-if="store.service" ref="professionalStep" class="step" :inert="store.confirming">
      <h2 id="etapa-barbeiro">2. Escolha o Barbeiro</h2>
      <div class="professional-selection" role="group" aria-labelledby="etapa-barbeiro">
        <button
          v-for="professional in store.availableProfessionals"
          :key="professional.id"
          type="button"
          class="professional-card"
          :class="{ selected: store.professional?.id === professional.id }"
          :aria-pressed="store.professional?.id === professional.id"
          @click="chooseProfessional(professional)"
        >
          <span class="card-name">{{ professional.name }}</span>
          <span class="card-detail">{{ professional.role }}</span>
        </button>
      </div>
    </section>

    <!-- Etapa 3: dia e hora -->
    <section
      v-if="store.professional"
      ref="timeStep"
      class="step"
      :inert="store.confirming"
      aria-labelledby="etapa-hora"
      tabindex="-1"
    >
      <h2 id="etapa-hora">3. Escolha o Dia e a Hora</h2>

      <p v-if="slotNotice" class="step-notice" role="alert">{{ slotNotice }}</p>

      <LoadingSpinner v-if="store.loadingSlots" message="Buscando os horários livres..." />

      <ErrorMessage
        v-else-if="store.slotsError"
        :message="store.slotsError.message"
        @retry="store.loadSlots"
      />

      <p v-else-if="!store.day" class="no-times">
        Todos os horários deste barbeiro estão ocupados. Escolha outro ou volte amanhã.
      </p>

      <template v-else>
        <h3 id="escolha-dia" class="form-label">Dia</h3>
        <div class="day-selection" role="group" aria-labelledby="escolha-dia">
          <button
            v-for="{ value, slots } in store.days"
            :key="value"
            type="button"
            class="time-slot"
            :class="{ selected: store.day === value }"
            :aria-pressed="store.day === value"
            :disabled="slots.length === 0"
            @click="store.selectDay(value)"
          >
            {{ formatDayShort(value) }}
            <span v-if="slots.length === 0" class="day-status">
              {{ weekday(value) === 0 ? 'Fechado' : 'Sem vaga' }}
            </span>
          </button>
        </div>

        <h3 id="escolha-hora" class="form-label">Horários livres: {{ formatDay(store.day) }}</h3>
        <div class="time-selection" role="group" aria-labelledby="escolha-hora">
          <button
            v-for="slot in store.daySlots"
            :key="slot"
            type="button"
            class="time-slot"
            :class="{ selected: store.startsAt === slot }"
            :aria-pressed="store.startsAt === slot"
            @click="chooseTime(slot)"
          >
            {{ localTime(slot) }}
          </button>
        </div>
      </template>
    </section>

    <!-- Etapa 4: nome e confirmação -->
    <section v-if="store.startsAt" ref="nameStep" class="step">
      <h2>4. Confirme com seu Nome</h2>
      <BookingSummary
        :service="store.service"
        :professional="store.professional"
        :starts-at="store.startsAt"
      />

      <form novalidate @submit.prevent="submit">
        <label for="customer-name" class="form-label">Seu nome</label>
        <input
          id="customer-name"
          ref="nameInput"
          v-model="store.name"
          type="text"
          class="form-input"
          :class="{ error: nameError }"
          autocomplete="given-name"
          :readonly="store.confirming"
          :aria-invalid="Boolean(nameError)"
          :aria-describedby="nameError ? 'nome-erro aviso-demonstracao' : 'aviso-demonstracao'"
          @input="invalidName = ''"
        />
        <p v-if="nameError" id="nome-erro" class="form-error">{{ nameError }}</p>

        <p id="aviso-demonstracao" class="demo-notice">
          Isto é uma demonstração. Pode usar um nome inventado. O nome e o horário são apagados em 7
          dias. <router-link to="/privacidade">Como cuidamos dos seus dados</router-link>
        </p>

        <ErrorMessage
          v-if="failure && failure.code !== 'LIMIT_REACHED'"
          :message="failure.message"
          @retry="submit"
        />
        <template v-else>
          <p v-if="failure" class="step-notice" role="alert">{{ failure.message }}</p>
          <button
            type="submit"
            class="btn btn--primary btn--lg confirm-button"
            :aria-disabled="store.confirming"
          >
            <i class="fas fa-check" aria-hidden="true"></i>
            {{ store.confirming ? 'Confirmando...' : 'Confirmar agendamento' }}
          </button>
        </template>
        <p class="sr-only" role="status">{{ store.confirming ? 'Confirmando seu horário' : '' }}</p>
      </form>
    </section>
  </BookingLayout>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BookingLayout from '@/components/BookingLayout.vue'
import BookingSummary from '@/components/BookingSummary.vue'
import ErrorMessage from '@/components/ErrorMessage.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { getService, services } from '@/data/catalog'
import { useBookingStore } from '@/stores/booking'
import { useNotificationStore } from '@/stores/notification'
import { formatDay, formatDayShort, localTime, weekday } from '@/utils/dates'
import { formatPrice } from '@/utils/format'
import { validateBooking } from '@/utils/validation'

const store = useBookingStore()
const notificationStore = useNotificationStore()
const route = useRoute()
const router = useRouter()

const professionalStep = ref(null)
const timeStep = ref(null)
const nameStep = ref(null)
const nameInput = ref(null)
const invalidName = ref('')

// Cada erro da confirmação aparece onde a pessoa resolve: horário, nome ou botão
const confirmErrorFor = (...codes) =>
  codes.includes(store.confirmError?.code) ? store.confirmError.message : ''

const slotNotice = computed(() => confirmErrorFor('SLOT_TAKEN', 'INVALID_SLOT'))
const nameError = computed(() => invalidName.value || confirmErrorFor('INVALID_NAME'))
const failure = computed(() => (slotNotice.value || nameError.value ? null : store.confirmError))

const matches = (query) => window.matchMedia(query).matches

// Só rola: o foco continua onde a pessoa está
const scrollToStep = async (step) => {
  await nextTick()
  step.value?.scrollIntoView({
    behavior: matches('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth',
  })
}

// No celular, a próxima etapa nasce fora da tela
const showNextStep = (step) => {
  if (matches('(max-width: 768px)')) scrollToStep(step)
}

const chooseService = (service) => {
  store.selectService(service)
  showNextStep(professionalStep)
}

const chooseProfessional = (professional) => {
  store.selectProfessional(professional)
  showNextStep(timeStep)
}

const chooseTime = (slot) => {
  store.startsAt = slot
  showNextStep(nameStep)
}

const focusName = async () => {
  await nextTick()
  nameInput.value?.focus()
}

const submit = async () => {
  if (store.confirming) return

  const { errors } = validateBooking({ name: store.name })
  invalidName.value = errors.name ?? ''
  if (invalidName.value) return focusName()

  await store.confirm((id) => {
    // Com a rede lenta, a pessoa pode ter ido a outra página: não a tira de lá
    if (router.currentRoute.value.name !== 'booking') {
      notificationStore.showSuccess('Horário marcado.')
      return
    }
    return router.push({ name: 'confirmacao', params: { id } })
  })

  if (nameError.value) return focusName()
  if (slotNotice.value) {
    // A etapa 4 sumiu, e o foco estava nela
    await nextTick()
    timeStep.value?.focus({ preventScroll: true })
    scrollToStep(timeStep)
  }
}

const applyServiceFromLink = ({ query }) => {
  const service = getService(query.servico)
  if (service) store.selectService(service)
}

// Voltando a esta tela pelo navegador, vale o que a pessoa já tinha escolhido, e não o link
const cameBack = Boolean(window.history.state?.forward)
if (!cameBack || !store.service) applyServiceFromLink(route)

// Com a tela aberta, os links do rodapé só trocam a query. O afterEach também
// avisa quando ela não muda, e um watch não avisaria.
const stopFollowingLinks = router.afterEach((to) => {
  if (to.name === 'booking') applyServiceFromLink(to)
})
onBeforeUnmount(stopFollowingLinks)

// Os horários guardados podem ter mudado desde a última visita
if (store.professional && !store.loadingSlots) store.loadSlots()
</script>

<style scoped lang="scss">
@use 'sass:color';
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.step {
  margin-bottom: 2.5rem;
  padding: 1.5rem;
  background: var.$bg-subtle;
  border-radius: var.$radius-md;
  border-left: 4px solid var.$secondary;
  // A rolagem para a etapa não a deixa atrás do header fixo
  scroll-margin-top: calc(#{var.$header-height} + 1rem);

  @include mx.down(var.$bp-lg) {
    scroll-margin-top: calc(#{var.$header-height-mobile} + 1rem);
  }

  @include mx.down(var.$bp-md) {
    padding: 1rem;
    margin-bottom: 2rem;
  }

  &:last-child {
    margin-bottom: 0;
  }
}

.step h2 {
  font-family: var.$font-family-primary;
  font-size: 1.4rem;
  color: var.$text-primary;
  margin-bottom: 1rem;
}

.service-selection,
.professional-selection {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 1rem;

  @include mx.down(var.$bp-md) {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }
}

.service-selection {
  @include mx.up(var.$bp-md) {
    grid-template-columns: 1fr 1fr;
  }
}

.service-card,
.professional-card {
  width: 100%;
  padding: 1.5rem;
  border: 2px solid var.$border-input;
  border-radius: var.$radius-md;
  text-align: center;
  cursor: pointer;
  transition:
    box-shadow var.$duration-base var.$ease,
    border-color var.$duration-base var.$ease,
    background-color var.$duration-base var.$ease;
  background: var.$accent-light;
  color: var.$text-primary;

  &:hover {
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.1);
    border-color: var.$secondary;
  }

  // Texto escuro sobre o laranja: 6,26:1
  &.selected {
    border-color: var.$secondary;
    background-color: var.$secondary;
    box-shadow: 0 6px 20px rgba(var.$secondary, 0.3);
  }

  @include mx.down(var.$bp-md) {
    padding: 1rem;
  }
}

.service-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  text-align: left;
}

.card-name {
  display: block;
  font-size: 1.1rem;
  font-weight: 600;
}

.card-detail {
  display: block;
  margin-top: 0.25rem;
  font-size: 0.9rem;
}

.service-price {
  font-size: 1.2rem;
  font-weight: bold;
  white-space: nowrap;
}

.day-selection,
.time-selection {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 0.8rem;

  @include mx.down(var.$bp-md) {
    grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
  }
}

.day-selection {
  margin-bottom: 1.5rem;
}

.time-slot {
  min-height: 48px;
  padding: 0.5rem;
  border: 2px solid var.$border-input;
  border-radius: 6px;
  background: transparent;
  color: var.$text-primary;
  text-align: center;
  cursor: pointer;
  transition:
    border-color var.$duration-fast var.$ease,
    background-color var.$duration-fast var.$ease;
  font-weight: 500;

  &:hover:not(:disabled) {
    border-color: var.$secondary;
    background: var.$secondary-tint;
  }

  // Texto escuro sobre o laranja: 6,26:1
  &.selected,
  &.selected:hover:not(:disabled) {
    background-color: var.$secondary;
    border-color: var.$secondary;
  }

  // Sem opacidade, para o texto continuar legível (5,46:1)
  &:disabled {
    border: 2px dashed var.$border-color;
    background: var.$bg-muted;
    color: var.$text-muted;
    cursor: not-allowed;
  }
}

// 'Qua 30/12' cabe em uma linha nas três colunas do celular
.day-selection .time-slot {
  @include mx.down(var.$bp-md) {
    padding-inline: 0.2rem;
    font-size: 0.9rem;
  }
}

.day-status {
  display: block;
  font-size: 0.8rem;
}

.step-notice,
.no-times {
  padding: 1rem;
  border-radius: 6px;
  color: var.$text-strong;
  line-height: 1.5;
}

.step-notice {
  margin-bottom: 1rem;
  border-left: 4px solid var.$danger;
  background: var.$secondary-tint-2;
  font-weight: 600;
}

.no-times {
  background: var.$bg-light;
}

// Mais escuro que $danger, que dá só 4,34:1 sobre o fundo da etapa
.form-error {
  color: color.adjust(var.$danger, $lightness: -10%);
}

.demo-notice {
  margin: 1rem 0 1.5rem;
  color: var.$text-muted;
  font-size: 0.95rem;
  line-height: 1.5;

  a {
    color: var.$text-primary;
    font-weight: 600;
  }
}

.confirm-button {
  width: 100%;
  padding-inline: 1rem;
}
</style>
