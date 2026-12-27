<template>
  <div class="agenda-page">
    <div class="agenda-container">
      <div class="agenda-title">
        <h1>Agenda do dia</h1>
        <ExampleTag compact>Demonstração</ExampleTag>
      </div>

      <div class="professional-selection" role="group" aria-label="Barbeiro">
        <button
          v-for="option in professionals"
          :key="option.id"
          type="button"
          class="professional-button"
          :class="{ selected: option.id === choice.professional.id }"
          :aria-pressed="option.id === choice.professional.id"
          @click="open(option.id, choice.day)"
        >
          {{ firstName(option) }}
        </button>
      </div>

      <section ref="daySection" class="day" aria-labelledby="dia-da-agenda" tabindex="-1">
        <div ref="dayBar" class="day-bar">
          <button
            type="button"
            class="day-arrow"
            aria-label="Dia anterior"
            :aria-disabled="!choice.previousDay"
            @click="openDay(choice.previousDay)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <h2 id="dia-da-agenda">{{ formatDay(choice.day) }}</h2>
          <button
            type="button"
            class="day-arrow"
            aria-label="Próximo dia"
            :aria-disabled="!choice.nextDay"
            @click="openDay(choice.nextDay)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>

        <div class="day-content" :class="{ loading }" :aria-busy="loading">
          <div v-if="slow" class="day-loading">
            <LoadingSpinner message="Buscando a agenda..." />
          </div>
          <div v-else-if="error" ref="notice">
            <ErrorMessage :message="error.message" @retry="retry" />
          </div>
          <p v-else-if="closed" ref="notice" class="day-closed">Fechado</p>
          <ol v-else-if="rows.length > 0" class="day-rows">
            <AgendaRow v-for="row in rows" :key="row.startsAt" ref="rowItems" :row="row" />
          </ol>
        </div>
      </section>

      <p class="sr-only" role="status">{{ announcement }}</p>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AgendaRow from '@/components/AgendaRow.vue'
import ErrorMessage from '@/components/ErrorMessage.vue'
import ExampleTag from '@/components/ExampleTag.vue'
import LoadingSpinner from '@/components/LoadingSpinner.vue'
import { getProfessional, professionals } from '@/data/catalog'
import { getDayAgenda } from '@/services/bookingApi'
import { bookableDays, currentWorkday, fillDay, formatDay } from '@/utils/dates'

const route = useRoute()
const router = useRouter()

const daySection = ref(null)
const dayBar = ref(null)
const notice = ref(null)
const rowItems = ref([])

const rows = shallowRef([])
const closed = ref(false)
const error = shallowRef(null)
const loading = ref(true)
const slow = ref(false)
const announcement = ref('')
let lastLoad = 0
let slowTimer

const firstName = ({ name }) => name.split(' ')[0]

// O endereço é a única fonte da escolha. O que não vale nele cai no padrão.
const choice = computed(() => {
  const { barbeiro, dia } = route.query
  const days = bookableDays()
  const day = days.includes(dia) ? dia : currentWorkday()
  const index = days.indexOf(day)
  return {
    professional: getProfessional(barbeiro) ?? professionals[0],
    day,
    previousDay: days[index - 1],
    nextDay: days[index + 1],
  }
})

// Sem entrada nova no histórico: voltar leva à página anterior, e não a cada dia visto
const open = (professionalId, day) =>
  router.replace({ name: 'agenda', query: { barbeiro: professionalId, dia: day } })

// Na ponta da janela, a seta continua com o foco, mas não leva a lugar nenhum
const openDay = (day) => {
  if (day) open(choice.value.professional.id, day)
}

// Leva a tela ao próprio horário ou ao aviso, mas só se ele não estiver à vista.
// Com dois no mesmo dia, vale o que veio da confirmação (?horario=).
const reveal = async () => {
  await nextTick()
  const ownRows = rowItems.value?.filter(({ $props }) => $props.row.kind === 'own') ?? []
  const own = ownRows.find(({ $props }) => $props.row.id === route.query.horario) ?? ownRows[0]
  const target = own?.$el ?? notice.value
  if (!target) return

  const { top, bottom } = target.getBoundingClientRect()
  if (top >= dayBar.value.getBoundingClientRect().bottom && bottom <= window.innerHeight) return
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' })
}

const finish = () => {
  clearTimeout(slowTimer)
  slow.value = false
  loading.value = false
  reveal()
}

const load = async () => {
  // A resposta de um barbeiro ou dia antigo pode chegar depois da nova: só vale a última
  const current = ++lastLoad
  const { professional, day } = choice.value
  clearTimeout(slowTimer)
  // Com a rede boa, a lista troca direto, sem piscar
  slowTimer = setTimeout(() => (slow.value = true), 300)
  loading.value = true

  try {
    const agenda = await getDayAgenda(professional.id, day)
    if (current !== lastLoad) return
    closed.value = !agenda.opensAt
    rows.value = closed.value ? [] : fillDay(agenda)
    error.value = null
    announcement.value = `Agenda de ${firstName(professional)}: ${formatDay(day)}${closed.value ? ', fechado' : ''}`
  } catch (reason) {
    if (current !== lastLoad) return
    rows.value = []
    closed.value = false
    error.value = reason
    announcement.value = ''
  }
  finish()
}

const retry = () => {
  error.value = null
  // O botão tocado some, e o foco estava nele
  daySection.value.focus({ preventScroll: true })
  load()
}

watch(
  () => `${choice.value.professional.id} ${choice.value.day}`,
  () => {
    // Saindo desta tela, a rota muda antes de ela sumir
    if (route.name === 'agenda') load()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  lastLoad += 1
  clearTimeout(slowTimer)
})
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

// O topo compensa exatamente a altura do header
.agenda-page {
  padding: calc(#{var.$header-height} + 2rem) var.$container-pad 3rem;
  background: var.$bg-light;
  color: var.$text-primary;
  font-family: var.$font-family-tertiary;

  @include mx.down(var.$bp-lg) {
    padding-top: calc(#{var.$header-height-mobile} + 1.25rem);
  }

  @include mx.down(var.$bp-md) {
    padding-inline: var.$container-pad-mobile;
  }
}

.agenda-container {
  max-width: 720px;
  margin: 0 auto;
}

.agenda-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin-bottom: 1rem;
}

h1 {
  font-family: var.$font-family-primary;
  font-size: var.$font-size-2xl;
  line-height: 1.2;

  @include mx.down(var.$bp-md) {
    font-size: var.$font-size-xl;
  }
}

.professional-selection {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}

.professional-button {
  min-height: 44px;
  padding: 0.25rem;
  border: 2px solid var.$border-input;
  border-radius: var.$radius-md;
  background: var.$accent-light;
  color: var.$text-primary;
  font-weight: 600;
  cursor: pointer;
  transition:
    border-color var.$duration-fast var.$ease,
    background-color var.$duration-fast var.$ease;

  &:hover {
    border-color: var.$secondary;
    background: var.$secondary-tint;
  }

  // Texto escuro sobre o laranja: 6,26:1
  &.selected {
    border-color: var.$secondary;
    background: var.$secondary;
  }
}

// O foco chega aqui só depois de "Tentar de novo"
.day:focus {
  outline: none;
}

// Preso embaixo do header: no meio da lista, continua à vista de que dia ela é
.day-bar {
  position: sticky;
  top: var.$header-height;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0;
  background: var.$bg-light;

  @include mx.down(var.$bp-lg) {
    top: var.$header-height-mobile;
  }
}

h2 {
  font-size: var.$font-size-lg;
  font-weight: 700;
  line-height: 1.25;
  text-align: center;

  // Cabe em uma linha a 360px; em duas, a barra continua com a mesma altura
  @include mx.down(var.$bp-md) {
    font-size: var.$font-size-md;
  }
}

.day-arrow {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 2px solid var.$border-input;
  border-radius: var.$radius-md;
  background: var.$accent-light;
  color: var.$text-primary;
  cursor: pointer;
  transition:
    border-color var.$duration-fast var.$ease,
    background-color var.$duration-fast var.$ease;

  svg {
    width: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &:hover:not([aria-disabled='true']) {
    border-color: var.$secondary;
    background: var.$secondary-tint;
  }

  &[aria-disabled='true'] {
    border: 2px dashed var.$border-color;
    background: transparent;
    color: var.$text-muted;
    cursor: not-allowed;
  }
}

// As margens dos avisos ficam dentro, e a barra do dia não sai do lugar
.day-content {
  display: flow-root;
}

// Altura de um dia cheio, para o rodapé não subir e descer enquanto a agenda não vem
.day-content.loading {
  min-height: 55rem;
}

.day-loading {
  position: sticky;
  top: calc(#{var.$header-height} + 60px);
}

.day-rows {
  overflow: hidden;
  border: 1px solid var.$border-color;
  border-radius: var.$radius-md;
  background: var.$accent-light;
  list-style: none;
}

.day-closed {
  padding: 3rem 1rem;
  border: 1px solid var.$border-color;
  border-radius: var.$radius-md;
  background: var.$accent-light;
  font-size: var.$font-size-lg;
  font-weight: 600;
  text-align: center;
}
</style>
