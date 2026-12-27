import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { professionals } from '@/data/catalog'
import { book, BookingError, getFreeSlots } from '@/services/bookingApi'
import { bookableDays, localDay } from '@/utils/dates'

export const useBookingStore = defineStore('booking', () => {
  // Escolhas
  const service = ref(null)
  const professional = ref(null)
  const day = ref(null)
  const startsAt = ref(null)
  const name = ref('')

  // Horários livres do serviço e do barbeiro escolhidos
  const slots = shallowRef([])
  const loadingSlots = ref(false)
  const slotsError = shallowRef(null)
  let lastLoad = 0

  const confirming = ref(false)
  const confirmError = shallowRef(null)
  let bookingId = null

  const availableProfessionals = computed(() =>
    professionals.filter(({ serviceIds }) => serviceIds.includes(service.value?.id)),
  )

  const days = computed(() =>
    bookableDays().map((value) => ({
      value,
      slots: slots.value.filter((slot) => localDay(slot) === value),
    })),
  )

  const daySlots = computed(() => days.value.find(({ value }) => value === day.value)?.slots ?? [])

  // Pedido diferente, id diferente. Repetir o mesmo pedido mantém o id, e o banco não duplica.
  watch(
    [service, professional, startsAt, name],
    () => {
      bookingId = null
      confirmError.value = null
    },
    { flush: 'sync' },
  )

  const loadSlots = async () => {
    // A resposta de uma escolha antiga pode chegar depois da nova: só vale a última
    const load = ++lastLoad
    slotsError.value = null
    loadingSlots.value = Boolean(professional.value)
    if (!professional.value) return

    try {
      const freeSlots = await getFreeSlots(service.value.id, professional.value.id)
      if (load !== lastLoad) return
      slots.value = freeSlots
      if (daySlots.value.length === 0) {
        day.value = days.value.find((option) => option.slots.length > 0)?.value ?? null
      }
      if (!freeSlots.includes(startsAt.value)) startsAt.value = null
    } catch (error) {
      if (load !== lastLoad) return
      slotsError.value = error
    }
    loadingSlots.value = false
  }

  const selectService = (option) => {
    if (option.id === service.value?.id) return
    service.value = option
    if (!professional.value?.serviceIds.includes(option.id)) professional.value = null
    startsAt.value = null
    loadSlots()
  }

  const selectProfessional = (option) => {
    if (option.id === professional.value?.id) return
    professional.value = option
    startsAt.value = null
    loadSlots()
  }

  const selectDay = (value) => {
    if (value === day.value) return
    day.value = value
    startsAt.value = null
  }

  const reset = () => {
    service.value = null
    professional.value = null
    day.value = null
    startsAt.value = null
    name.value = ''
    loadSlots()
  }

  // As escolhas só são limpas depois que a confirmação abre: se ela não abrir,
  // dá para repetir o mesmo pedido.
  const confirm = async (openConfirmation) => {
    if (confirming.value) return
    confirming.value = true
    confirmError.value = null
    bookingId ??= crypto.randomUUID()
    const id = bookingId

    try {
      try {
        await book({
          id,
          serviceId: service.value.id,
          professionalId: professional.value.id,
          startsAt: startsAt.value,
          name: name.value,
        })
      } catch (error) {
        if (error.code !== 'ID_REUSED') throw error
      }
      await openConfirmation(id)
      reset()
    } catch (error) {
      const slotGone = error.code === 'SLOT_TAKEN' || error.code === 'INVALID_SLOT'
      if (slotGone) {
        startsAt.value = null
        loadSlots()
      }
      confirmError.value =
        error instanceof BookingError ? error : new BookingError('OFFLINE', error)
    } finally {
      confirming.value = false
    }
  }

  return {
    service,
    professional,
    day,
    startsAt,
    name,
    loadingSlots,
    slotsError,
    confirming,
    confirmError,
    availableProfessionals,
    days,
    daySlots,
    loadSlots,
    selectService,
    selectProfessional,
    selectDay,
    confirm,
  }
})
