<template>
  <!-- Leva o horário para o calendário da pessoa, sem passar por servidor nenhum -->
  <div class="calendar-buttons" role="group" :aria-labelledby="labelId">
    <p :id="labelId">Salvar no calendário</p>
    <div class="options">
      <a
        :href="googleCalendarUrl(booking)"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`Google Agenda, ${moment} (abre em outra aba)`"
      >
        Google Agenda
      </a>
      <a
        :href="fileUrl"
        download="horario-maos-de-tesoura.ics"
        :aria-label="`iPhone e outros, ${moment} (baixa um arquivo)`"
      >
        iPhone e outros
      </a>
    </div>
  </div>
</template>

<script setup>
import { computed, useId } from 'vue'
import { googleCalendarUrl, icsFile } from '@/utils/calendar'
import { formatMoment } from '@/utils/dates'

const props = defineProps({
  booking: { type: Object, required: true },
})

const labelId = useId()
const moment = computed(() => formatMoment(props.booking.startsAt))

// O arquivo vai inteiro no endereço, e não num blob: o iPhone pergunta antes de baixar,
// e um blob pode já ter sido descartado quando a pessoa responde
const fileUrl = computed(
  () => `data:text/calendar;charset=utf-8,${encodeURIComponent(icsFile(props.booking))}`,
)
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.calendar-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 1rem;
  color: var.$text-muted;
  font-size: var.$font-size-sm;
}

.options {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  gap: 0.5rem;
}

// Mais leves que os .btn de propósito: ao lado deles há sempre algo mais importante
a {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.5rem;
  border: 1px solid var.$border-color;
  border-radius: var.$radius-md;
  color: var.$text-primary;
  text-decoration: none;

  @include mx.up(var.$bp-md) {
    flex: none;
    padding-inline: 1rem;
  }

  @media (hover: hover) {
    &:hover {
      border-color: var.$secondary;
      background: var.$secondary-tint;
    }
  }
}
</style>
