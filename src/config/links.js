/** Endereços do autor e do projeto. */

export const GITHUB_URL = 'https://github.com/ledickmann'
export const PROJECT_URL = `${GITHUB_URL}/maos-de-tesoura`

// Site profissional. Enquanto não estiver no ar, nenhum link para ele aparece:
// quando `https://dlk-systems.pages.dev/` responder, troque para true.
export const SYNAPSE_URL = 'https://dlk-systems.pages.dev/'
export const SYNAPSE_LIVE = false

// Aonde levam o convite no fim da agenda e a linha do rodapé
export const getInviteLinks = (synapseLive = SYNAPSE_LIVE) =>
  synapseLive
    ? {
        main: { label: 'Quero algo assim', url: SYNAPSE_URL },
        secondary: { label: 'Ver no GitHub', url: PROJECT_URL },
      }
    : { main: { label: 'Ver o projeto no GitHub', url: PROJECT_URL }, secondary: null }
