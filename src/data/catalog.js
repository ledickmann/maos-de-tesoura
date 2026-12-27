/**
 * Fonte única de serviços, equipe e números de exemplo.
 * O banco guarda só o mínimo para validar (id, nome, duração, preço e quem faz
 * o quê), e um teste compara os dois: mudou aqui, mude também lá.
 */

import cardImage from '@/assets/images/image-1-card.jpg'

export const services = [
  {
    id: 1,
    name: 'Corte Masculino',
    shortName: 'Corte',
    duration: 30,
    price: 25.0,
    icon: 'fas fa-cut',
    description:
      'Corte tradicional masculino com tesoura ou máquina, lavagem e finalização profissional.',
    includes: [
      'Consultoria personalizada',
      'Lavagem com produtos premium',
      'Corte com tesoura ou máquina',
      'Finalização com pomada ou cera',
      'Orientações de cuidado',
    ],
    benefits:
      'Nossos mestres barbeiros criam o corte perfeito que combina com seu estilo e formato de rosto, garantindo um resultado profissional que dura mais tempo.',
  },
  {
    id: 2,
    name: 'Barba',
    shortName: 'Barba',
    duration: 20,
    price: 15.0,
    icon: 'fas fa-user-tie',
    description:
      'Aparar e modelar barba com precisão, usando técnicas profissionais e produtos especializados.',
    includes: [
      'Análise do formato do rosto',
      'Alinhamento e modelagem',
      'Uso de navalha profissional',
      'Hidratação com óleos especiais',
      'Finalização com balm aromático',
    ],
    benefits:
      'Deixe sua barba com aspecto profissional, macia e saudável. Nossos produtos especiais garantem hidratação e um aroma incrível.',
  },
  {
    id: 3,
    name: 'Corte + Barba',
    shortName: 'Corte + Barba',
    duration: 45,
    price: 35.0,
    icon: 'fas fa-star',
    description: 'Combo completo com corte de cabelo e design de barba para um visual harmonioso.',
    includes: [
      'Corte de cabelo completo',
      'Design de barba personalizado',
      'Lavagem e tratamento',
      'Produtos premium',
      'Orientação de manutenção',
      'Desconto especial no combo',
    ],
    benefits:
      'A combinação perfeita para um visual impecável. Economize tempo e dinheiro com nosso pacote mais popular.',
  },
  {
    id: 4,
    name: 'Sobrancelha',
    shortName: 'Sobrancelha',
    duration: 15,
    price: 10.0,
    icon: 'fas fa-eye',
    description: 'Design de sobrancelha masculina com técnicas precisas para realçar o olhar.',
    includes: [
      'Análise do formato ideal',
      'Remoção de pelos excessivos',
      'Alinhamento profissional',
      'Finalização com gel fixador',
      'Dicas de manutenção',
    ],
    benefits:
      'Sobrancelhas bem feitas fazem toda a diferença no visual masculino, proporcionando um olhar mais marcante e expressivo.',
  },
]

// `serviceIds`: serviços que cada um faz, como em professional_services no banco
export const professionals = [
  {
    id: 1,
    name: 'João Silva',
    role: 'Barbeiro Master',
    photo: cardImage,
    description:
      'Fundador da Mãos de Tesoura, com mais de 15 anos de experiência. Especialista em cortes clássicos e modernos.',
    specialties: ['Cortes Clássicos', 'Barbas Tradicionais', 'Consultoria de Estilo'],
    serviceIds: [1, 2, 3, 4],
  },
  {
    id: 2,
    name: 'Pedro Santos',
    role: 'Barbeiro Sênior',
    photo: cardImage,
    description:
      'Formado pela escola de barbearia tradicional, Pedro é conhecido por sua precisão e atenção aos detalhes.',
    specialties: ['Cortes Modernos', 'Design de Barba', 'Tratamentos Capilares'],
    serviceIds: [1, 3],
  },
  {
    id: 3,
    name: 'Carlos Oliveira',
    role: 'Barbeiro Especialista',
    photo: cardImage,
    description:
      'Jovem talento com grande paixão pela arte da barbearia. Sempre atualizado com as últimas tendências.',
    specialties: ['Cortes Jovens', 'Estilos Contemporâneos', 'Sobrancelha Masculina'],
    serviceIds: [1, 2, 3, 4],
  },
]

// Números de exemplo, os mesmos na Home e na Sobre
export const stats = {
  years: '16+',
  clients: '3000+',
  satisfaction: '96%',
  professionals: String(professionals.length),
}

export const getService = (id) => services.find((service) => service.id === Number(id)) ?? null

export const getProfessional = (id) =>
  professionals.find((professional) => professional.id === Number(id)) ?? null
