<template>
  <!-- Etiqueta para o que é só demonstração. `compact` cabe em legendas e linhas de lista -->
  <span class="example-tag" :class="{ 'example-tag--compact': compact }">
    <slot>Exemplo</slot>
  </span>
</template>

<script setup>
defineProps({
  compact: Boolean,
})
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;

// Texto escuro sobre o laranja: 6,26:1
.example-tag {
  display: inline-block;
  background: var.$secondary;
  color: var.$primary;
  padding: 0.5rem 1rem;
  border-radius: var.$radius-pill;
  font-size: var.$font-size-sm;
  font-weight: 600;
}

.example-tag--compact {
  padding: 0.25rem 0.75rem;
  font-size: var.$font-size-xs;
}
</style>
