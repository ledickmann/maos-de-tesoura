import { getService } from '@/data/catalog'

// O dia em números, das linhas da agenda. `reserved`, de outros visitantes, fica
// fora da soma: deles só se sabe a hora.
export const summarizeDay = (rows) => {
  const clients = rows.filter(({ kind }) => kind === 'own' || kind === 'example')
  const present = clients.filter(({ mark }) => mark !== 'no_show')
  return {
    clients: clients.length,
    noShows: clients.length - present.length,
    expected: present.reduce((total, { serviceId }) => total + getService(serviceId).price, 0),
    reserved: rows.filter(({ kind }) => kind === 'reserved').length,
  }
}
