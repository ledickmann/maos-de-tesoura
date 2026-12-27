import { describe, expect, it } from 'vitest'
import { getInviteLinks, SYNAPSE_LIVE } from '@/config/links'

const PROJECT = 'https://github.com/ledickmann/maos-de-tesoura'

describe('links do convite', () => {
  it('sem o Synapse no ar, só o projeto no GitHub', () => {
    expect(getInviteLinks(false)).toEqual({
      main: { label: 'Ver o projeto no GitHub', url: PROJECT },
      secondary: null,
    })
  })

  it('com o Synapse no ar, ele é o principal e o GitHub vem depois', () => {
    expect(getInviteLinks(true)).toEqual({
      main: { label: 'Quero algo assim', url: 'https://dlk-systems.pages.dev/' },
      secondary: { label: 'Ver no GitHub', url: PROJECT },
    })
  })

  it('sem argumento, vale o interruptor', () => {
    expect(getInviteLinks()).toEqual(getInviteLinks(SYNAPSE_LIVE))
  })
})
