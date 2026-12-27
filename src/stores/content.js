import { ref } from 'vue'
import { defineStore } from 'pinia'
import cardImage from '@/assets/images/image-1-card.jpg'

const testimonialsData = [
  {
    id: 1,
    name: 'Ricardo Santos',
    service: 'Corte + Barba',
    avatar: cardImage,
    text: 'Excelente atendimento! O João entende exatamente o que eu quero. Sempre saio satisfeito.',
  },
  {
    id: 2,
    name: 'Marcos Silva',
    service: 'Corte Moderno',
    avatar: cardImage,
    text: 'Ambiente top e profissionais qualificados. Recomendo para todos os amigos!',
  },
  {
    id: 3,
    name: 'André Costa',
    service: 'Barba Tradicional',
    avatar: cardImage,
    text: 'A melhor barbearia da região. Atendimento personalizado e resultado impecável.',
  },
]

export const useContentStore = defineStore('content', () => {
  const testimonials = ref(testimonialsData)

  return { testimonials }
})
