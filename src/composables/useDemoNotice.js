import { useNotificationStore } from '@/stores/notification'

/**
 * Aviso dos botões que, num site de verdade, sairiam daqui para outro aplicativo.
 * Uso: const showDemoNotice = useDemoNotice(); showDemoNotice('o WhatsApp')
 */
export const useDemoNotice = () => {
  const { showInfo } = useNotificationStore()
  return (whatWouldOpen) =>
    showInfo(`Demonstração: numa barbearia real, aqui abriria ${whatWouldOpen}.`)
}
