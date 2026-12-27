<template>
  <!-- Dias e horários livres, no agendamento e ao remarcar -->
  <h3 :id="`${id}-dia`" class="form-label">Dia</h3>
  <div class="day-selection" role="group" :aria-labelledby="`${id}-dia`">
    <button
      v-for="{ value, slots } in days"
      :key="value"
      type="button"
      class="time-slot"
      :class="{ selected: day === value }"
      :aria-pressed="day === value"
      :disabled="slots.length === 0"
      @click="$emit('select-day', value)"
    >
      {{ formatDayShort(value) }}
      <span v-if="slots.length === 0" class="day-status">
        {{ weekday(value) === 0 ? 'Fechado' : 'Sem vaga' }}
      </span>
    </button>
  </div>

  <h3 :id="`${id}-hora`" class="form-label">Horários livres: {{ formatDay(day) }}</h3>
  <div class="time-selection" role="group" :aria-labelledby="`${id}-hora`">
    <button
      v-for="slot in daySlots"
      :key="slot"
      type="button"
      class="time-slot"
      :class="{ selected: startsAt === slot }"
      :aria-pressed="startsAt === slot"
      @click="$emit('select-time', slot)"
    >
      {{ localTime(slot) }}
    </button>
  </div>
</template>

<script setup>
import { computed, useId } from 'vue'
import { formatDay, formatDayShort, localTime, weekday } from '@/utils/dates'

const props = defineProps({
  // Como em groupByDay: [{ value, slots }]
  days: { type: Array, required: true },
  day: { type: String, required: true },
  startsAt: { type: String, default: null },
})
defineEmits(['select-day', 'select-time'])

const id = useId()
const daySlots = computed(() => props.days.find(({ value }) => value === props.day)?.slots ?? [])
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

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

  // Só com mouse: no celular, o botão que nasce sob o dedo pareceria escolhido
  @media (hover: hover) {
    &:hover:not(:disabled) {
      border-color: var.$secondary;
      background: var.$secondary-tint;
    }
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
</style>
