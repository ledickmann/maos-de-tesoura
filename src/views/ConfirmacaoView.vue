<template>
  <BookingLayout :title="title" :subtitle="subtitle">
    <LoadingSpinner v-if="loading" message="Buscando seu horário..." />

    <ErrorMessage v-else-if="error" :message="error.message" @retry="load" />

    <template v-else-if="booking">
      <BookingSummary
        :service="getService(booking.serviceId)"
        :professional="getProfessional(booking.professionalId)"
        :starts-at="booking.startsAt"
        :name="booking.name"
      />
      <div class="next-steps">
        <router-link v-if="agendaLink" :to="agendaLink" class="btn btn--primary btn--lg">
          Ver como o barbeiro recebe
        </router-link>
        <router-link to="/meus-horarios" class="btn btn--neutral">Meus horários</router-link>
      </div>
      <div v-if="isUpcoming" class="reminders">
        <CalendarButtons :booking="booking" />
        <ReminderExample :booking="booking" />
      </div>
    </template>

    <div v-else class="not-found">
      <p>Ele pode ter sido cancelado, apagado depois de 7 dias ou marcado em outro aparelho.</p>
      <router-link to="/booking" class="btn btn--primary btn--lg">Agendar de novo</router-link>
    </div>
  </BookingLayout>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import BookingLayout from '@/components/BookingLayout.vue'
import BookingSummary from '@/components/BookingSummary.vue'
import CalendarButtons from '@/components/CalendarButtons.vue'
import ErrorMessage from '@/components/ErrorMessage.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import ReminderExample from '@/components/ReminderExample.vue'
import { useNow } from '@/composables/useNow'
import { getProfessional, getService } from '@/data/catalog'
import { getBooking } from '@/services/bookingApi'
import { bookableDays, localDay } from '@/utils/dates'

const route = useRoute()
const now = useNow()

const booking = shallowRef(null)
const error = shallowRef(null)
const loading = ref(true)

const title = computed(() => {
  if (booking.value) return 'Horário marcado'
  return loading.value || error.value ? 'Seu horário' : 'Horário não encontrado'
})

const subtitle = computed(() =>
  booking.value ? 'Demonstração: não há atendimento de verdade' : '',
)

const isUpcoming = computed(() => Date.parse(booking.value.startsAt) > now.value)

// A agenda vai de hoje em diante: um horário que já passou não está mais nela
const agendaLink = computed(() => {
  const { id, professionalId, startsAt } = booking.value
  const day = localDay(startsAt)
  if (!bookableDays().includes(day)) return null
  return { name: 'agenda', query: { barbeiro: professionalId, dia: day, horario: id } }
})

const load = async () => {
  const { id } = route.params
  // Saindo desta tela, a rota muda antes de ela sumir
  if (!id) return

  booking.value = null
  error.value = null
  loading.value = true

  let found = null
  let failure = null
  try {
    found = await getBooking(id)
  } catch (reason) {
    failure = reason
  }

  // A tela pode ter passado para outro agendamento enquanto a resposta não vinha
  if (id !== route.params.id) return
  booking.value = found
  error.value = failure
  loading.value = false
}

watch(() => route.params.id, load, { immediate: true })
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;

.next-steps {
  display: grid;
  gap: 0.75rem;

  .btn {
    padding-inline: 1rem;
    text-align: center;
  }
}

.reminders {
  display: grid;
  gap: 1rem;
  margin-top: 1rem;
}

.not-found {
  text-align: center;

  p {
    max-width: 480px;
    margin: 1rem auto 2rem;
    color: var.$text-muted;
    line-height: 1.6;
  }
}
</style>
