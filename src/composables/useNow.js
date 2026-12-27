import { onBeforeUnmount, onMounted, ref } from 'vue'

// A hora de agora, em milissegundos, para textos que mudam com a tela aberta. O navegador
// segura o relógio de uma aba escondida: ao voltar a ela, a hora é lida de novo.
export const useNow = () => {
  const now = ref(Date.now())
  const update = () => (now.value = Date.now())
  let timer

  onMounted(() => {
    timer = setInterval(update, 30_000)
    document.addEventListener('visibilitychange', update)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', update)
  })
  return now
}
