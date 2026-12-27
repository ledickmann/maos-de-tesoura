<template>
  <!-- Moldura das telas de agendamento: título, subtítulo e o conteúdo num cartão -->
  <div class="booking-page">
    <div class="booking-container">
      <h1>{{ title }}</h1>
      <p v-if="subtitle" class="subtitle">{{ subtitle }}</p>
      <slot />
    </div>
  </div>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
})
</script>

<style scoped lang="scss">
@use '@/assets/styles/scss/_variables.scss' as var;
@use '@/assets/styles/scss/_mixins.scss' as mx;

// O topo compensa exatamente a altura do header
.booking-page {
  padding: var.$header-height 2rem 2rem;
  background-color: var.$bg-light;
  min-height: 100vh;
  font-family: var.$font-family-tertiary;

  @include mx.down(var.$bp-lg) {
    padding-top: var.$header-height-mobile;
  }

  @include mx.down(var.$bp-md) {
    padding: var.$header-height-mobile 1rem 1rem;
  }
}

.booking-container {
  max-width: 900px;
  margin: 0 auto;
  background: var.$accent-light;
  padding: 2rem;
  border-radius: var.$radius-lg;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);

  @include mx.down(var.$bp-md) {
    padding: 1.5rem;
  }
}

h1 {
  text-align: center;
  font-family: var.$font-family-secondary;
  font-size: 2.5rem;
  color: var.$text-primary;
  margin-bottom: 0.5rem;

  @include mx.down(var.$bp-md) {
    font-size: 2rem;
  }
}

.subtitle {
  text-align: center;
  color: var.$text-gray;
  margin-bottom: 3rem;
  font-size: 1.1rem;

  @include mx.down(var.$bp-md) {
    margin-bottom: 2rem;
  }
}
</style>
