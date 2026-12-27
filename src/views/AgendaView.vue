<template>
  <div class="agenda-page">
    <div class="agenda-container">
      <div class="agenda-title">
        <h1>Agenda do dia</h1>
        <ExampleTag compact>Demonstração</ExampleTag>
      </div>
      <p class="agenda-notice">O que você mudar aqui aparece só para você.</p>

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
          <!-- Fica no lugar mesmo sem números, para a lista não subir e descer -->
          <div class="day-summary">
            <template v-if="!loading && rows.length > 0">
              <span
                ><strong>{{ summary.clients }}</strong>
                {{ plural(summary.clients, 'cliente') }}</span
              >
              <span
                ><strong>{{ summary.noShows }}</strong> {{ plural(summary.noShows, 'falta') }}</span
              >
              <span
                >Previsto <strong>{{ formatPrice(summary.expected) }}</strong></span
              >
            </template>
          </div>
        </div>

        <div class="day-content" :class="{ loading }" :aria-busy="loading">
          <div v-if="slow" class="day-loading">
            <LoadingSpinner message="Buscando a agenda..." />
          </div>
          <div v-else-if="error" ref="notice">
            <ErrorMessage :message="error.message" @retry="retry" />
          </div>
          <p v-else-if="closed" ref="notice" class="day-closed">Fechado</p>
          <template v-else-if="rows.length > 0">
            <p v-if="summary.reserved > 0" class="day-reserved">
              +{{ summary.reserved }} {{ plural(summary.reserved, 'reservado') }} por outros
              visitantes
            </p>
            <ol class="day-rows">
              <AgendaRow
                v-for="row in rows"
                :key="Date.parse(row.startsAt)"
                ref="rowItems"
                :row="row"
                @mark="(status) => mark(row, status)"
                @block="(blocked) => block(row, blocked)"
              />
            </ol>
          </template>
        </div>
      </section>

      <OwnerInvite v-if="showInvite" :has-booking="hasBooking" />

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
import OwnerInvite from '@/components/OwnerInvite.vue'
import { getProfessional, professionals } from '@/data/catalog'
import { getDayAgenda, getMyBookings, setBlock, setMark } from '@/services/bookingApi'
import { useNotificationStore } from '@/stores/notification'
import { bookableDays, currentWorkday, fillDay, formatDay, localTime } from '@/utils/dates'
import { summarizeDay } from '@/utils/daySummary'
import { formatPrice } from '@/utils/format'

// Um toque duplo não pode marcar e, no botão que entra no lugar, já desfazer
const DOUBLE_TAP_MS = 500

const route = useRoute()
const router = useRouter()
const notificationStore = useNotificationStore()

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
// Se há agendamento neste aparelho, em qualquer barbeiro ou dia. Null: ainda não se sabe.
const hasBooking = ref(null)
let lastLoad = 0
let slowTimer
let saves = 0
let saving = 0
let outdated = false
let errorNotice

const firstName = ({ name }) => name.split(' ')[0]
const plural = (count, word) => (count === 1 ? word : `${word}s`)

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

const choiceKey = computed(() => `${choice.value.professional.id} ${choice.value.day}`)

const summary = computed(() => summarizeDay(rows.value))

// Só depois de a agenda aparecer e com o título já certo, para ele não trocar na tela
const showInvite = computed(
  () => hasBooking.value !== null && (closed.value || rows.value.length > 0),
)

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

// Busca de novo o mesmo dia sem tirar a lista da tela
const refresh = async () => {
  if (loading.value) return load()
  const current = ++lastLoad
  const savesBefore = saves
  const { professional, day } = choice.value
  let agenda
  try {
    agenda = await getDayAgenda(professional.id, day)
  } catch (reason) {
    // A tela ficou aberta de um dia para o outro: este dia não está mais na agenda
    if (current === lastLoad && reason.code === 'INVALID_SLOT') {
      open(professional.id, currentWorkday())
    }
    return
  }
  if (current !== lastLoad) return
  // Uma mudança feita enquanto isso pode faltar nesta resposta
  if (saves !== savesBefore) {
    outdated = true
    return refreshIfOutdated()
  }
  const hadFocus = daySection.value.contains(document.activeElement)
  error.value = null
  rows.value = fillDay(agenda)
  await nextTick()
  // A linha que tinha o foco pode não existir mais
  if (hadFocus && !daySection.value?.contains(document.activeElement)) {
    daySection.value?.focus({ preventScroll: true })
  }
}

// Com uma gravação em andamento, espera por ela
const refreshIfOutdated = () => {
  if (!outdated || saving > 0) return
  outdated = false
  refresh()
}

// Falso se a linha não está mais na tela: outro dia, ou a lista já veio de novo
const replaceRow = (row, next) => {
  if (!rows.value.includes(row)) return false
  rows.value = rows.value.map((item) => (item === row ? next : item))
  return true
}

// A linha muda na hora e, se o banco recusar, volta ao que era
const save = async (row, change, send, spoken) => {
  if (loading.value || row.saving) return
  const key = choiceKey.value
  const changed = { ...row, ...change }
  const pending = { ...changed, saving: true }
  if (!replaceRow(row, pending)) return // segundo toque antes de a tela mudar
  announcement.value = spoken
  saves += 1
  saving += 1

  let onScreen
  let stale = false
  try {
    const doubleTap = new Promise((resolve) => setTimeout(resolve, DOUBLE_TAP_MS))
    const [isNewVisitor] = await Promise.all([send(), doubleTap])
    stale = isNewVisitor
    onScreen = replaceRow(pending, changed)
  } catch (reason) {
    onScreen = replaceRow(pending, row)
    announcement.value = ''
    notificationStore.removeNotification(errorNotice)
    // Sem resposta, não dá para saber: o banco pode ter gravado
    const what =
      reason.code === 'OFFLINE'
        ? `Não deu para confirmar a mudança das ${localTime(row.startsAt)}.`
        : `A mudança das ${localTime(row.startsAt)} não foi salva.`
    errorNotice = notificationStore.showError(`${what} ${reason.message}`, { duration: 8000 })
    stale = true
  }
  saving -= 1

  // Depois de uma falha, vale o que está no banco. Quem saiu e voltou pode ter
  // recebido a lista de antes da gravação.
  const sameDay = route.name === 'agenda' && choiceKey.value === key
  if (sameDay && (stale || !onScreen)) outdated = true
  refreshIfOutdated()
}

const mark = (row, status) => {
  const what = { attended: 'foi atendido', no_show: 'faltou' }[status] ?? 'sem marca'
  save(row, { mark: status }, () => setMark(row.id, status), `${row.name} ${what}`)
}

const block = (row, blocked) =>
  save(
    row,
    { kind: blocked ? 'blocked' : 'free' },
    () => setBlock(choice.value.professional.id, row.startsAt, blocked),
    `${localTime(row.startsAt)} ${blocked ? 'bloqueado' : 'livre'}`,
  )

// Vai junto com a agenda, sem atrasar nada. Se falhar, vale o convite de quem não marcou.
const findBooking = async () => {
  const bookings = await getMyBookings().catch(() => [])
  hasBooking.value ||= bookings.length > 0
}

// O horário da pessoa na lista já responde, mesmo que a consulta demore ou falhe
watch(rows, (list) => {
  if (list.some(({ kind }) => kind === 'own')) hasBooking.value = true
})

const retry = () => {
  error.value = null
  // O botão tocado some, e o foco estava nele
  daySection.value.focus({ preventScroll: true })
  load()
}

watch(
  choiceKey,
  () => {
    // Saindo desta tela, a rota muda antes de ela sumir
    if (route.name === 'agenda') load()
  },
  { immediate: true },
)
findBooking()

onBeforeUnmount(() => {
  lastLoad += 1
  outdated = false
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
}

.agenda-notice {
  margin: 0.375rem 0 1rem;
  color: var.$text-muted;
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
  // Pelo teclado, de volta do fim da lista, o botão não para atrás do header
  scroll-margin-top: calc(#{var.$header-height} + 1rem);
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
  flex-wrap: wrap;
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
  flex: 1;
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

.day-summary {
  display: flex;
  flex-basis: 100%;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 0.75rem;
  min-height: 1.5rem;
  font-size: var.$font-size-sm;
  line-height: 1.5rem;

  strong {
    font-size: var.$font-size-md;
    font-variant-numeric: tabular-nums;
  }
}

.day-reserved {
  margin-bottom: 0.5rem;
  color: var.$text-muted;
  font-size: var.$font-size-sm;
}

// As margens dos avisos ficam dentro, e a barra do dia não sai do lugar
.day-content {
  display: flow-root;
}

// Altura de um dia cheio, para o rodapé não subir e descer enquanto a agenda não vem
.day-content.loading {
  min-height: 62rem;

  @include mx.down(var.$bp-md) {
    min-height: 74rem;
  }
}

.day-loading {
  position: sticky;
  top: calc(#{var.$header-height} + 92px);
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
