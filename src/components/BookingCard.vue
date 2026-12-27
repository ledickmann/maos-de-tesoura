<template>
  <!-- Um horário de quem visita, em Meus horários, com remarcar e cancelar -->
  <li class="booking-card" :class="{ 'booking-card--past': timing === 'past' }">
    <h2 ref="title" tabindex="-1">{{ moment }}</h2>
    <p class="card-service">{{ service.name }} com {{ professional.name }}</p>
    <p class="card-details">{{ booking.name }} · {{ formatPrice(service.price) }}</p>

    <p v-if="timing === 'past'" class="card-timing">Este horário já passou</p>

    <p v-else-if="timing === 'late'" ref="lateNotice" class="card-timing" tabindex="-1">
      {{ TOO_LATE_MESSAGE }}
    </p>

    <div v-else class="card-actions">
      <RescheduleForm
        v-if="panel === 'reschedule'"
        :booking="booking"
        @close="close"
        @saved="onRescheduled"
        @refused="onRefused"
      />

      <div
        v-else-if="panel === 'cancel'"
        ref="question"
        class="question"
        role="group"
        :aria-labelledby="questionId"
        tabindex="-1"
        @keydown.esc="keep"
      >
        <p :id="questionId">
          <strong>Cancelar este horário?</strong><br />
          {{ moment }}, com {{ professional.name }}. O nome e o horário são apagados na hora.
        </p>
        <p v-if="notice" class="form-notice" role="alert">{{ notice }}</p>
        <div class="action-buttons">
          <button
            type="button"
            class="btn btn--on-accent"
            :aria-disabled="canceling"
            @click="cancel"
          >
            {{ canceling ? 'Cancelando...' : 'Cancelar horário' }}
          </button>
          <button type="button" class="btn btn--neutral" :aria-disabled="canceling" @click="keep">
            Manter horário
          </button>
        </div>
        <p class="sr-only" role="status">{{ canceling ? 'Cancelando seu horário' : '' }}</p>
      </div>

      <div v-else class="action-buttons">
        <button
          ref="rescheduleButton"
          type="button"
          class="btn btn--neutral"
          :aria-label="`Remarcar ${service.name}, ${moment}`"
          @click="panel = 'reschedule'"
        >
          Remarcar
        </button>
        <button
          ref="cancelButton"
          type="button"
          class="btn btn--neutral"
          :aria-label="`Cancelar ${service.name}, ${moment}`"
          @click="askToCancel"
        >
          Cancelar
        </button>
      </div>
    </div>

    <!-- Com um painel aberto, só a decisão dele fica na tela -->
    <CalendarButtons v-if="timing !== 'past' && !panel" class="card-calendar" :booking="booking" />
  </li>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import CalendarButtons from '@/components/CalendarButtons.vue'
import RescheduleForm from '@/components/RescheduleForm.vue'
import { getProfessional, getService } from '@/data/catalog'
import { cancelBooking, TOO_LATE_MESSAGE } from '@/services/bookingApi'
import { useNotificationStore } from '@/stores/notification'
import { formatMoment } from '@/utils/dates'
import { formatPrice } from '@/utils/format'

const TWO_HOURS_MS = 2 * 60 * 60 * 1000

const props = defineProps({
  booking: { type: Object, required: true },
})
// canceled(), rescheduled(booking), gone(message) e outdated(): a lista precisa vir de novo
const emit = defineEmits(['canceled', 'rescheduled', 'gone', 'outdated'])

const notificationStore = useNotificationStore()
const questionId = useId()

const title = ref(null)
const lateNotice = ref(null)
const question = ref(null)
const rescheduleButton = ref(null)
const cancelButton = ref(null)

const panel = ref(null)
const canceling = ref(false)
const notice = ref('')
const refusedAsLate = ref(false)
// Um cancelamento ficou sem resposta: o banco pode ter apagado
let unsure = false
let left = false

const service = computed(() => getService(props.booking.serviceId))
const professional = computed(() => getProfessional(props.booking.professionalId))
const moment = computed(() => formatMoment(props.booking.startsAt))

// O prazo pode vencer com a tela aberta: aí quem avisa é a recusa do banco
const timing = computed(() => {
  const refused = refusedAsLate.value
  const remaining = Date.parse(props.booking.startsAt) - Date.now()
  if (remaining <= 0) return 'past'
  return refused || remaining < TWO_HOURS_MS ? 'late' : 'open'
})

const askToCancel = async () => {
  notice.value = ''
  unsure = false
  panel.value = 'cancel'
  await nextTick()
  question.value.focus({ preventScroll: true })
  question.value.scrollIntoView({ block: 'nearest' })
}

// Volta aos dois botões, com o foco no que abriu
const close = async (isUnsure) => {
  if (isUnsure) return emit('outdated')
  const button = panel.value === 'cancel' ? cancelButton : rescheduleButton
  panel.value = null
  await nextTick()
  button.value.focus()
}

const keep = () => {
  if (!canceling.value) close(unsure)
}

const onRefused = async (error, isUnsure) => {
  if (error.code !== 'TOO_LATE') return emit('gone', error.message)
  if (isUnsure) return emit('outdated')
  refusedAsLate.value = true
  panel.value = null
  await nextTick()
  ;(lateNotice.value ?? title.value).focus()
}

const onRescheduled = async (booking) => {
  panel.value = null
  emit('rescheduled', booking)
  await nextTick()
  title.value.focus()
}

const cancel = async () => {
  if (canceling.value) return
  canceling.value = true
  notice.value = ''
  try {
    await cancelBooking(props.booking.id)
    notificationStore.showSuccess(`Horário cancelado: ${moment.value}.`)
    emit('canceled')
  } catch (error) {
    fail(error)
  }
  canceling.value = false
}

const fail = (error) => {
  const lost = error.code === 'OFFLINE'
  unsure ||= lost
  const message = lost ? `Não deu para confirmar o cancelamento. ${error.message}` : error.message

  if (left) return notificationStore.showError(message, { duration: 8000 })
  if (['TOO_LATE', 'NOT_FOUND', 'NO_SESSION'].includes(error.code)) return onRefused(error, unsure)
  notice.value = message
}

onBeforeUnmount(() => {
  left = true
})
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.booking-card {
  padding: 1.5rem;
  border-left: 4px solid var.$secondary;
  border-radius: var.$radius-md;
  background: var.$bg-subtle;
  color: var.$text-primary;
  line-height: 1.5;

  @include mx.down(var.$bp-md) {
    padding: 1rem;
  }
}

// Só recebem foco pelo código, para a leitura seguir dali
h2,
.card-timing,
.question {
  scroll-margin-top: calc(#{var.$header-height} + 1.5rem);
  scroll-margin-bottom: 1.5rem;

  @include mx.down(var.$bp-lg) {
    scroll-margin-top: calc(#{var.$header-height-mobile} + 1.5rem);
  }

  &:focus {
    outline: none;
  }
}

h2 {
  margin-bottom: 0.25rem;
  font-size: var.$font-size-lg;
  font-weight: 700;
  line-height: 1.3;
}

.card-details {
  color: var.$text-muted;
  overflow-wrap: anywhere;
}

.card-timing {
  margin-top: 0.75rem;
  font-weight: 600;
}

.card-actions {
  margin-top: 1rem;
}

.card-calendar {
  margin-top: 0.75rem;
}

.question {
  display: grid;
  gap: 1rem;
}

.form-notice {
  margin: 0;
}

.booking-card--past {
  border-left-color: var.$border-input;
  color: var.$text-muted;

  h2 {
    font-size: var.$font-size-md;
  }
}
</style>
