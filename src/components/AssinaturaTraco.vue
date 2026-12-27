<!--
  Assinatura de autoria · estilo Traço: a logo DLK se revela num único gesto, no ângulo da diagonal do D.
  Uso: <AssinaturaTraco tom="escuro" /> logo depois do rodapé, fora de contêineres com largura máxima.
  Vue 3 (ou 2.7). Sem dependências; o movimento é só CSS.
  A logo, o texto e as cores vêm do pacote "Logo & Assinaturas DLK": não edite aqui sem mudar lá.
-->
<script setup>
defineProps({
  /** 'claro' sob rodapé claro; 'escuro' sob rodapé escuro ou colorido. */
  tom: {
    type: String,
    default: 'claro',
    validator: (valor) => valor === 'claro' || valor === 'escuro',
  },
})
</script>

<template>
  <div class="ldk-traco" :data-tom="tom">
    <a
      class="ldk-traco__l"
      href="https://github.com/ledickmann"
      target="_blank"
      rel="noopener nofollow"
    >
      <span class="ldk-traco__q" aria-hidden="true">
        <svg class="ldk-traco__m" viewBox="589 659 850 755" focusable="false">
          <path
            fill="#bcef40"
            d="M1000.04 1412.94 L999.68 1243.79 L1030.58 1208.99 L1069.26 1170.36 L1069.31 1340.96 L1164.47 1341.22 L1100.96 1412.87 Z M1199.95 1308.83 L1090.00 1191.91 L1068.11 1169.81 L1119.74 1117.71 L1250.32 1257.62 Z"
          />
          <path
            fill="#fbfbfb"
            d="M589.60 1413.19 L589.48 659.89 L716.83 660.05 L945.25 917.51 L945.58 1034.31 L688.12 743.42 L666.85 721.94 L666.32 1339.92 L763.90 1340.10 L950.95 1122.17 L1053.32 1122.54 L803.44 1413.28 Z"
          />
          <path
            fill="#fbfbfb"
            d="M1058.03 1111.59 L999.92 1049.99 L999.88 659.74 L1074.89 660.05 L1074.69 1093.49 Z M1437.98 1413.36 L1290.55 1413.34 L1198.08 1308.11 L1249.31 1256.01 L1326.73 1339.86 L1363.43 1340.04 L1363.00 1217.41 L1125.23 953.99 L1125.12 854.58 L1303.69 659.90 L1409.69 659.88 L1183.56 905.06 L1438.07 1191.31 Z"
          />
        </svg>
      </span>
      <span
        ><span lang="en">Developer</span> <span aria-hidden="true">|</span> Lucas Elias
        Dickmann</span
      ><span class="ldk-traco__sr"> (abre em nova aba)</span>
    </a>
  </div>
</template>

<!-- Global de propósito (sem scoped): as classes ldk-* já são exclusivas da assinatura. -->
<style>
.ldk-traco,
.ldk-traco * {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
}
.ldk-traco {
  --ldk-traco-bg: #f2f4f7;
  --ldk-traco-fg: #23262b;
  --ldk-traco-ln: #b6b8bc;
  --ldk-traco-t: 0.65s;
  display: flex;
  justify-content: center;
  width: 100%;
  height: 40px;
  background: var(--ldk-traco-bg);
  color: var(--ldk-traco-fg);
  font:
    500 12.5px/1 system-ui,
    -apple-system,
    'Segoe UI',
    Roboto,
    Ubuntu,
    sans-serif;
  letter-spacing: 0.02em;
}
.ldk-traco[data-tom='escuro'] {
  --ldk-traco-bg: #1b1d21;
  --ldk-traco-fg: #f3f4f6;
  --ldk-traco-ln: #45474a;
}
.ldk-traco__l {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 9px;
  height: 40px;
  padding: 0 12px;
  color: inherit;
  text-decoration: none;
  white-space: nowrap;
  outline: 0;
  border-radius: 3px;
  -webkit-tap-highlight-color: transparent;
}
.ldk-traco__l:focus-visible {
  outline: 2px solid var(--ldk-traco-fg);
  outline-offset: -5px;
}
.ldk-traco__l:active {
  --ldk-traco-t: 0.28s;
}
/* Quadrado da logo. A margem põe a sombra dentro da caixa e deixa tudo em pixel inteiro. */
.ldk-traco__q {
  display: block;
  flex: none;
  width: 29px;
  height: 29px;
  margin: 1px 2px 2px 0;
  padding: 3px;
  background: #1b1d21;
  border: 1px solid var(--ldk-traco-ln);
  border-radius: 2px;
  box-shadow: 2px 2px 0 var(--ldk-traco-ln);
}
.ldk-traco__m {
  display: block;
  width: 21px;
  height: 21px;
}
.ldk-traco__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
@media (hover: hover) {
  .ldk-traco__l:hover .ldk-traco__m {
    animation: ldk-traco-revela var(--ldk-traco-t) linear;
  }
}
.ldk-traco__l:is(:focus-visible, :active) .ldk-traco__m {
  animation: ldk-traco-revela var(--ldk-traco-t) linear;
}
/* Uma borda inclinada cruza o quadrado da esquerda para a direita. */
@keyframes ldk-traco-revela {
  from {
    clip-path: polygon(-100% 0, -100% 0, 0 100%, -100% 100%);
  }
  to {
    clip-path: polygon(-100% 0, 100% 0, 200% 100%, -100% 100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ldk-traco * {
    animation: none !important;
    transition: none !important;
  }
}
</style>
