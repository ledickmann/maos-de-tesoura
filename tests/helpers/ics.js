// Leitor de .ics só para os testes: junta as linhas dobradas e desfaz os escapes
export const readIcs = (file) =>
  Object.fromEntries(
    file
      .replaceAll('\r\n ', '')
      .split('\r\n')
      .filter((line) => line && !/^(BEGIN|END):/.test(line))
      .map((line) => {
        const colon = line.indexOf(':')
        const value = line
          .slice(colon + 1)
          .replace(/\\(.)/g, (_, char) => (char === 'n' ? '\n' : char))
        return [line.slice(0, colon), value]
      }),
  )
