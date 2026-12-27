<template>
  <!-- Remarcar: só o dia e a hora mudam -->
  <div
    ref="form"
    class="reschedule-form"
    role="group"
    aria-label="Remarcar"
    tabindex="-1"
    @keydown.esc="close"
  >
    <p>
      Horário atual: <strong>{{ formatMoment(booking.startsAt) }}</strong>
    </p>

    <p v-if="slotNotice" class="form-notice" role="alert">{{ slotNotice }}</p>

    <LoadingSpinner v-if="loading" message="Buscando os horários livres..." />

    <ErrorMessage v-else-if="error" :message="error.message" @retry="retry" />

    <template v-else>
      <p v-if="endsEarly" class="last-day">
        Último dia para remarcar: {{ formatDay(lastDay) }}. O agendamento é apagado 7 dias depois de
        criado.
      </p>
      <p v-if="!day">Este barbeiro não tem outro horário livre nos próximos dias.</p>
      <div v-else :inert="saving">
        <DayTimePicker
          :days="days"
          :day="day"
          :starts-at="startsAt"
          @select-day="chooseDay"
          @select-time="chooseTime"
        />
      </div>
    </template>

    <div ref="decision" class="decision">
      <p v-if="startsAt">
        Novo horário: <strong>{{ formatMoment(startsAt) }}</strong>
      </p>
      <p v-if="failure" class="form-notice" role="alert">{{ failure }}</p>
      <div class="action-buttons">
        <button
          v-if="startsAt"
          type="button"
          class="btn btn--primary"
          :aria-disabled="saving"
          @click="save"
        >
          {{ saving ? 'Remarcando...' : 'Confirmar novo horário' }}
        </button>
        <button type="button" class="btn btn--neutral" :aria-disabled="saving" @click="close">
          Manter horário
        </button>
      </div>
    </div>
    <p class="sr-only" role="status">{{ saving ? 'Remarcando seu horário' : '' }}</p>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import DayTimePicker from '@/components/DayTimePicker.vue'
import ErrorMessage from '@/components/ErrorMessage.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { getRescheduleSlots, rescheduleBooking } from '@/services/bookingApi'
import { useNotificationStore } from '@/stores/notification'
import { addDays, bookableDays, formatDay, formatMoment, groupByDay, localDay } from '@/utils/dates'

const props = defineProps({
  booking: { type: Object, required: true },
})
// close(unsure), saved(booking) e refused(error, unsure). `unsure`: uma gravação ficou
// sem resposta, e o horário da tela pode não ser mais o certo.
const emit = defineEmits(['close', 'saved', 'refused'])

const notificationStore = useNotificationStore()

const form = ref(null)
const decision = ref(null)

const days = shallowRef([])
const day = ref(null)
const startsAt = ref(null)
const loading = ref(true)
const error = shallowRef(null)
const saving = ref(false)
// Cada aviso aparece onde a pessoa resolve: nos horários ou junto do botão
const slotNotice = ref('')
const failure = ref('')
let unsure = false
let left = false

// Não há mais o que escolher: quem mostra o motivo é o cartão
const isRefusal = ({ code }) => ['TOO_LATE', 'NOT_FOUND', 'NO_SESSION'].includes(code)

// Mesma regra do banco, para os dias seguintes não aparecerem como "Sem vaga"
const lastDay = addDays(localDay(props.booking.createdAt), 6)
const endsEarly = lastDay < bookableDays().at(-1)

const scroll = (element, block) => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element.scrollIntoView({ block, behavior: reduceMotion ? 'auto' : 'smooth' })
}

const load = async () => {
  loading.value = true
  error.value = null
  startsAt.value = null
  try {
    const slots = await getRescheduleSlots(props.booking.id)
    const current = Date.parse(props.booking.startsAt)
    days.value = groupByDay(slots.filter((slot) => Date.parse(slot) !== current)).filter(
      ({ value }) => value <= lastDay,
    )
    const open = days.value.filter((option) => option.slots.length > 0).map(({ value }) => value)
    day.value =
      [day.value, localDay(props.booking.startsAt)].find((value) => open.includes(value)) ??
      open[0] ??
      null
  } catch (reason) {
    if (isRefusal(reason)) return emit('refused', reason, unsure)
    error.value = reason
  }
  loading.value = false
}

const retry = () => {
  // O botão tocado some, e o foco estava nele
  form.value.focus({ preventScroll: true })
  load()
}

const chooseDay = (value) => {
  if (value === day.value) return
  day.value = value
  startsAt.value = null
  failure.value = ''
}

// No celular, o botão de confirmar nasce fora da tela
const chooseTime = async (slot) => {
  startsAt.value = slot
  slotNotice.value = ''
  failure.value = ''
  await nextTick()
  scroll(decision.value, 'nearest')
}

const save = async () => {
  if (saving.value) return
  saving.value = true
  failure.value = ''
  try {
    const saved = await rescheduleBooking(props.booking.id, startsAt.value)
    notificationStore.showSuccess(`Horário remarcado: ${formatMoment(saved.startsAt)}.`)
    emit('saved', saved)
  } catch (reason) {
    fail(reason)
  }
  saving.value = false
}

const fail = async (reason) => {
  // Sem resposta, não dá para saber: o banco pode ter gravado
  const lost = reason.code === 'OFFLINE'
  unsure ||= lost
  const message = lost ? `Não deu para confirmar a mudança. ${reason.message}` : reason.message

  if (left) return notificationStore.showError(message, { duration: 8000 })
  if (isRefusal(reason)) return emit('refused', reason, unsure)
  if (reason.code === 'SLOT_TAKEN' || reason.code === 'INVALID_SLOT') {
    slotNotice.value = message
    // O botão de confirmar some com a escolha, e o foco estava nele
    form.value.focus({ preventScroll: true })
    scroll(form.value, 'start')
    return load()
  }
  failure.value = message
  await nextTick()
  scroll(decision.value, 'nearest')
}

const close = () => {
  if (!saving.value) emit('close', unsure)
}

onMounted(() => {
  form.value.focus({ preventScroll: true })
  scroll(form.value, 'start')
  load()
})

onBeforeUnmount(() => {
  left = true
})
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.reschedule-form {
  display: grid;
  gap: 1rem;
  // A rolagem até aqui não a deixa atrás do header fixo
  scroll-margin-top: calc(#{var.$header-height} + 1rem);

  @include mx.down(var.$bp-lg) {
    scroll-margin-top: calc(#{var.$header-height-mobile} + 1rem);
  }

  &:focus {
    outline: none;
  }
}

.form-notice {
  margin: 0;
}

// Já estão dentro de um cartão: sem a moldura própria, o texto não fica espremido
.reschedule-form > .loading-container,
.reschedule-form > .error-container {
  width: 100%;
  max-width: none;
  margin: 0;
  box-shadow: none;
}

.last-day {
  color: var.$text-muted;
  font-size: var.$font-size-sm;
}

.decision {
  display: grid;
  gap: 0.75rem;
  scroll-margin-bottom: 1rem;
}
</style>
