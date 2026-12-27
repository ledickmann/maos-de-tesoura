<template>
  <!-- Resumo de um agendamento, antes e depois de confirmar -->
  <dl class="confirmation-summary">
    <div v-for="item in items" :key="item.label" class="summary-item">
      <dt>{{ item.label }}</dt>
      <dd>{{ item.value }}</dd>
    </div>
    <div class="summary-item total">
      <dt>Total</dt>
      <dd>{{ formatPrice(service.price) }}</dd>
    </div>
  </dl>
</template>

<script setup>
import { computed } from 'vue'
import { formatDay, localDay, localTime } from '@/utils/dates'
import { formatPrice } from '@/utils/format'

const props = defineProps({
  service: { type: Object, required: true },
  professional: { type: Object, required: true },
  startsAt: { type: String, required: true },
  name: { type: String, default: '' },
})

const items = computed(() => [
  ...(props.name ? [{ label: 'Nome', value: props.name }] : []),
  { label: 'Serviço', value: props.service.name },
  { label: 'Barbeiro', value: props.professional.name },
  { label: 'Data', value: formatDay(localDay(props.startsAt)) },
  { label: 'Horário', value: localTime(props.startsAt) },
  { label: 'Duração', value: `${props.service.duration} minutos` },
])
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.confirmation-summary {
  display: grid;
  gap: 0.8rem;
  background: linear-gradient(135deg, var.$success-bg 0%, var.$success-bg-2 100%);
  border: 1px solid var.$success-border;
  border-radius: var.$radius-md;
  padding: 2rem;
  margin-bottom: 1.5rem;
  color: var.$text-primary;

  @include mx.down(var.$bp-md) {
    padding: 1rem;
    gap: 0.25rem;
  }
}

.summary-item {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 1rem;
  padding: 0.5rem 0;
  border-bottom: 1px solid var.$info-light;

  dt {
    font-weight: 600;
  }

  dd {
    text-align: right;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  &.total {
    border-bottom: none;
    border-top: 2px solid var.$success;
    padding-top: 1rem;
    margin-top: 0.5rem;
    font-size: 1.1rem;

    dd {
      color: var.$success-text;
      font-weight: bold;
      font-size: 1.2rem;
    }
  }
}
</style>
