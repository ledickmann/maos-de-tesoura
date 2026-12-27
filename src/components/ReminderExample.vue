<template>
  <!-- A mensagem que chegaria na véspera. É só um exemplo: nada é enviado -->
  <figure class="reminder-example">
    <figcaption>
      <ExampleTag compact>Exemplo do lembrete. Nada foi enviado.</ExampleTag>
    </figcaption>
    <p class="bubble">
      Oi, {{ booking.name }}! Seu horário é {{ when }}, {{ weekdayName(day) }}, às&nbsp;{{
        localTime(booking.startsAt)
      }}, com {{ barber }}. Responda 1 para confirmar ou 2 para remarcar.
    </p>
  </figure>
</template>

<script setup>
import { computed } from 'vue'
import ExampleTag from '@/components/ExampleTag.vue'
import { useNow } from '@/composables/useNow'
import { getProfessional } from '@/data/catalog'
import { localDay, localTime, weekdayName } from '@/utils/dates'

const props = defineProps({
  booking: { type: Object, required: true },
})

const now = useNow()
const day = computed(() => localDay(props.booking.startsAt))
const when = computed(() => (day.value === localDay(now.value) ? 'hoje' : 'amanhã'))
const barber = computed(() => getProfessional(props.booking.professionalId).name.split(' ')[0])
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;

.reminder-example {
  display: grid;
  gap: 0.75rem;
  padding: 1rem;
  border: 1px dashed var.$border-input;
  border-radius: var.$radius-lg;
  background: var.$bg-muted;
}

// O canto reto embaixo faz o papel da ponta do balão
.bubble {
  justify-self: start;
  max-width: 26rem;
  padding: 0.75rem 1rem;
  border-radius: var.$radius-xl var.$radius-xl var.$radius-xl var.$radius-sm;
  background: var.$accent-light;
  box-shadow: var.$shadow-sm;
  color: var.$text-primary;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
</style>
