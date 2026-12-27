<template>
  <!-- Uma linha da agenda do dia: horário livre, bloqueado, reservado ou com cliente -->
  <li
    ref="item"
    class="agenda-row"
    :class="`agenda-row--${row.kind}`"
    :aria-busy="Boolean(row.saving)"
    tabindex="-1"
  >
    <span class="row-time">{{ time }}</span>

    <div v-if="service" class="row-content">
      <p v-if="row.kind === 'own'" class="own-label">Você marcou este</p>
      <p class="row-client">
        <strong>{{ row.name }}</strong> · {{ service.shortName }}
      </p>
      <p v-if="row.phone" class="row-phone">{{ row.phone }}</p>
    </div>
    <p v-else class="row-content">{{ emptyLabels[row.kind] }}</p>

    <ExampleTag v-if="row.kind === 'example'" compact class="row-tag" />

    <div v-if="service" class="row-actions">
      <template v-if="row.mark">
        <span class="row-mark" :class="`row-mark--${row.mark}`">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="marks[row.mark].icon" /></svg>
          {{ marks[row.mark].label }}
        </span>
        <button
          type="button"
          class="row-link"
          :aria-label="`Desfazer: ${row.name} ${marks[row.mark].spoken}, ${time}`"
          :aria-disabled="row.saving"
          @click="press($event, 'mark', null)"
        >
          Desfazer
        </button>
      </template>
      <template v-else>
        <button
          v-for="(mark, status) in marks"
          :key="status"
          type="button"
          class="row-button"
          :data-status="status"
          :aria-label="`Marcar que ${row.name} ${mark.spoken}, ${time}`"
          :aria-disabled="row.saving"
          @click="press($event, 'mark', status)"
        >
          {{ mark.label }}
        </button>
      </template>
    </div>
    <button
      v-else-if="canBlock || row.kind === 'blocked'"
      type="button"
      class="row-link"
      :aria-label="`${canBlock ? 'Bloquear' : 'Liberar'} o horário das ${time}`"
      :aria-disabled="row.saving"
      @click="press($event, 'block', canBlock)"
    >
      {{ canBlock ? 'Bloquear' : 'Liberar' }}
    </button>
  </li>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import ExampleTag from '@/components/ExampleTag.vue'
import { getService } from '@/data/catalog'
import { localTime } from '@/utils/dates'

const props = defineProps({
  row: { type: Object, required: true },
})
const emit = defineEmits(['mark', 'block'])

const emptyLabels = { free: 'Livre', blocked: 'Bloqueado', reserved: 'Reservado' }
const marks = {
  attended: { label: 'Atendido', spoken: 'foi atendido', icon: 'M5 12.5l4.5 4.5L19 7.5' },
  no_show: { label: 'Faltou', spoken: 'faltou', icon: 'M6.5 6.5l11 11M17.5 6.5l-11 11' },
}

const item = ref(null)
const service = computed(() => getService(props.row.serviceId))
const time = computed(() => localTime(props.row.startsAt))
const canBlock = computed(
  () => props.row.kind === 'free' && Date.parse(props.row.startsAt) > Date.now(),
)

const press = ({ currentTarget }, action, value) => {
  currentTarget.focus({ preventScroll: true }) // o Safari não dá foco ao botão tocado
  emit(action, value)
}

// O botão tocado some quando a linha muda: o foco passa ao que entrou no lugar dele
watch(
  () => props.row,
  async (row, before) => {
    if (!item.value.contains(document.activeElement)) return
    await nextTick()
    if (item.value.contains(document.activeElement)) return
    const target =
      item.value.querySelector(`[data-status="${before.mark}"]`) ??
      item.value.querySelector('button') ??
      item.value
    target.focus({ preventScroll: true })
  },
)
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

.agenda-row {
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 0.75rem;
  min-height: 45px;
  padding: 0.5rem 0.5rem 0.5rem 1rem;
  color: var.$text-primary;
  line-height: 1.35;

  @include mx.up(var.$bp-md) {
    grid-template-columns: 2.75rem minmax(0, 1fr) auto 12rem;
  }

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

// No celular, embaixo do cliente; na tela larga, na mesma linha
.row-actions {
  display: flex;
  grid-column: 2 / -1;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.375rem;

  @include mx.up(var.$bp-md) {
    grid-column: 4;
    margin: 0;
  }
}

.row-button,
.row-link {
  min-height: 44px;
  border-radius: var.$radius-md;
  font-size: var.$font-size-sm;
  font-weight: 600;
  cursor: pointer;
  // Pelo teclado, o botão não para atrás do que fica preso no topo
  scroll-margin: calc(#{var.$header-height} + 7rem) 0 1rem;
  transition:
    border-color var.$duration-fast var.$ease,
    background-color var.$duration-fast var.$ease;

  &[aria-disabled='true'] {
    opacity: 0.6;
    cursor: progress;
  }
}

.row-button {
  flex: 1;
  border: 1px solid var.$border-input;
  background: var.$accent-light;
  color: var.$text-primary;

  // Só com mouse: no celular, o hover ficaria preso no botão depois do toque
  @media (hover: hover) {
    &:hover {
      border-color: var.$secondary;
      background: var.$secondary-tint;
    }
  }
}

// Sem borda: aparece em toda linha livre, e não pode disputar com os clientes
.row-link {
  min-width: 5.25rem;
  padding: 0 0.5rem;
  border: 0;
  background: transparent;
  color: var.$text-muted;
  text-align: right;

  @media (hover: hover) {
    &:hover {
      color: var.$text-primary;
      text-decoration: underline;
    }
  }
}

.row-mark {
  display: inline-flex;
  flex: 1;
  align-items: center;
  gap: 0.25rem;
  font-weight: 700;

  svg {
    width: 20px;
    margin-left: -3px; // o desenho começa alinhado ao nome
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

.row-mark--attended {
  color: var.$success-text;
}

.row-mark--no_show svg {
  color: var.$danger;
}

.agenda-row--free,
.agenda-row--blocked {
  padding-block: 0;

  .row-link {
    grid-column: 3 / -1;
    justify-self: end;
  }
}

// Livre recua, para quem tem cliente saltar aos olhos
.agenda-row--free {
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

.agenda-row--blocked {
  background: var.$bg-light-2;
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
