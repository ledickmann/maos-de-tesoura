<template>
  <!-- Uma linha da agenda do dia: horário livre, reservado ou com cliente -->
  <li class="agenda-row" :class="`agenda-row--${row.kind}`">
    <span class="row-time">{{ localTime(row.startsAt) }}</span>

    <div v-if="service" class="row-content">
      <p v-if="row.kind === 'own'" class="own-label">Você marcou este</p>
      <p class="row-client">
        <strong>{{ row.name }}</strong> · {{ service.shortName }}
      </p>
      <p v-if="row.phone" class="row-phone">{{ row.phone }}</p>
    </div>
    <p v-else class="row-content">{{ row.kind === 'reserved' ? 'Reservado' : 'Livre' }}</p>

    <ExampleTag v-if="row.kind === 'example'" compact class="row-tag" />
  </li>
</template>

<script setup>
import { computed } from 'vue'
import ExampleTag from '@/components/ExampleTag.vue'
import { getService } from '@/data/catalog'
import { localTime } from '@/utils/dates'

const props = defineProps({
  row: { type: Object, required: true },
})

const service = computed(() => getService(props.row.serviceId))
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;

.agenda-row {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 0.75rem;
  min-height: 40px;
  padding: 0.5rem 0.5rem 0.5rem 1rem;
  color: var.$text-primary;
  line-height: 1.35;

  & + & {
    border-top: 1px solid var.$border-color;
  }
}

// Algarismos de mesma largura: as horas formam uma coluna reta
.row-time {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.row-client {
  overflow-wrap: anywhere;
}

.row-phone {
  color: var.$text-muted;
  font-size: var.$font-size-sm;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

// Neutra: no meio da lista, o laranja é só de quem marcou
.row-tag {
  padding-inline: 0.5rem;
  background: var.$bg-light-2;
}

// Livre recua, para quem tem cliente saltar aos olhos
.agenda-row--free {
  padding-block: 0.25rem;
  color: var.$text-muted;

  .row-time {
    font-weight: 400;
  }
}

.agenda-row--example,
.agenda-row--reserved {
  background: var.$bg-light;
  box-shadow: inset 4px 0 var.$primary;
}

.agenda-row--reserved {
  box-shadow: inset 4px 0 var.$border-input;
}

.agenda-row.agenda-row--own {
  padding: 0.75rem 0.375rem 0.75rem 0.875rem;
  border: 2px solid var.$secondary;
  background: var.$secondary-tint;
  box-shadow: inset 6px 0 var.$secondary;
}

.own-label {
  font-size: var.$font-size-xs;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
</style>
