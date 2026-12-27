<template>
  <BookingLayout title="Meus horários" :subtitle="subtitle">
    <section ref="content" class="content" aria-label="Horários deste aparelho" tabindex="-1">
      <LoadingSpinner v-if="loading" message="Buscando seus horários..." />

      <ErrorMessage v-else-if="error" :message="error.message" @retry="reload" />

      <div v-else-if="bookings.length === 0" class="empty">
        <h2>Nenhum horário marcado neste aparelho</h2>
        <p>Quando você marcar um, dá para remarcar ou cancelar por aqui.</p>
        <router-link to="/booking" class="btn btn--primary btn--lg">Agendar horário</router-link>
      </div>

      <template v-else>
        <ul class="booking-list">
          <BookingCard
            v-for="booking in [...upcoming, ...past]"
            :key="booking.id"
            :booking="booking"
            @canceled="remove(booking)"
            @rescheduled="replace"
            @gone="onGone"
            @outdated="reload"
          />
        </ul>
        <router-link v-if="upcoming.length < MAX_UPCOMING" to="/booking" class="btn btn--primary">
          Agendar outro horário
        </router-link>
      </template>
    </section>
  </BookingLayout>
</template>

<script setup>
import { computed, nextTick, ref, shallowRef } from 'vue'
import BookingCard from '@/components/BookingCard.vue'
import BookingLayout from '@/components/BookingLayout.vue'
import ErrorMessage from '@/components/ErrorMessage.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { getMyBookings } from '@/services/bookingApi'
import { useNotificationStore } from '@/stores/notification'

// O limite do banco: com dois futuros, não dá para marcar outro
const MAX_UPCOMING = 2

const notificationStore = useNotificationStore()

const content = ref(null)
const bookings = shallowRef([])
const loading = ref(true)
const error = shallowRef(null)

const isUpcoming = ({ startsAt }) => Date.parse(startsAt) > Date.now()
const upcoming = computed(() => bookings.value.filter(isUpcoming))
const past = computed(() => bookings.value.filter((booking) => !isUpcoming(booking)))

const subtitle = computed(() =>
  bookings.value.length > 0 ? 'Demonstração: não há atendimento de verdade' : '',
)

const load = async () => {
  loading.value = true
  error.value = null
  try {
    bookings.value = await getMyBookings()
  } catch (reason) {
    error.value = reason
  }
  loading.value = false
}

// O que tinha o foco sumiu da tela: ele passa ao começo da lista
const focusContent = async () => {
  await nextTick()
  content.value?.focus()
}

const reload = () => {
  load()
  focusContent()
}

const remove = ({ id }) => {
  bookings.value = bookings.value.filter((booking) => booking.id !== id)
  focusContent()
}

const replace = (changed) => {
  bookings.value = bookings.value
    .map((booking) => (booking.id === changed.id ? changed : booking))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
}

const onGone = (message) => {
  notificationStore.showWarning(message)
  reload()
}

load()
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.content {
  scroll-margin-top: calc(#{var.$header-height} + 1rem);

  @include mx.down(var.$bp-lg) {
    scroll-margin-top: calc(#{var.$header-height-mobile} + 1rem);
  }

  &:focus {
    outline: none;
  }

  > .btn {
    width: 100%;
    margin-top: 1.5rem;
  }
}

.booking-list {
  display: grid;
  gap: 1rem;
  list-style: none;
}

.empty {
  text-align: center;

  h2 {
    margin-top: 1.5rem;
    color: var.$text-primary;
    font-size: var.$font-size-lg;
  }

  p {
    margin: 0.5rem 0 2rem;
    color: var.$text-muted;
    line-height: 1.6;
  }
}
</style>
