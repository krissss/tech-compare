<script setup lang="ts">
import { withBase } from 'vitepress'
import { sets } from '../sets'
</script>

<template>
  <div class="gallery">
    <header class="gallery-hero">
      <p class="kicker">COMPARE INDEX <span>/</span> 001</p>
      <h1>把同一件事<br />放在一起看。</h1>
      <p class="hero-note">
        每个集合固定一组参与方。逐篇并排对照，差异一眼可见。
      </p>
      <div class="hero-rule" aria-hidden="true">
        <span class="rule-segment"></span>
        <span class="rule-segment"></span>
        <span class="rule-segment"></span>
      </div>
    </header>

    <section class="gallery-list" aria-label="对照集合">
      <div class="list-head">
        <span>对照集合</span>
        <span class="list-count">{{ String(sets.length).padStart(2, '0') }} 组</span>
      </div>

      <a
        v-for="(set, index) in sets"
        :key="set.name"
        class="set-card"
        :href="withBase(`/${set.name}/`)"
      >
        <span class="card-index">{{ String(index + 1).padStart(2, '0') }}</span>

        <span class="card-main">
          <span class="card-title">{{ set.text }}</span>
          <span class="card-summary">{{ set.summary }}</span>
          <span class="chain">
            <template v-for="(part, i) in set.participants" :key="part">
              <span v-if="i > 0" class="chain-link" aria-hidden="true"></span>
              <span class="chain-node">{{ part }}</span>
            </template>
          </span>
        </span>

        <span class="card-enter" aria-hidden="true">→</span>
      </a>
    </section>

    <footer class="gallery-foot">
      <span>TECH COMPARE</span>
      <span>逐篇 · 并排 · 对照</span>
    </footer>
  </div>
</template>

<style scoped>
.gallery {
  max-width: 880px;
  margin: 0 auto;
  padding: 8px 0 56px;
}

.gallery-hero {
  padding: 24px 0 40px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.kicker {
  margin: 0 0 20px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.18em;
  color: var(--vp-c-brand-1);
}

.kicker span {
  margin: 0 6px;
  color: var(--vp-c-text-3);
}

.gallery-hero h1 {
  margin: 0;
  font-size: clamp(36px, 6vw, 68px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.04em;
  color: var(--vp-c-text-1);
}

.hero-note {
  max-width: 520px;
  margin: 20px 0 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--vp-c-text-2);
}

.hero-rule {
  display: flex;
  gap: 6px;
  margin-top: 28px;
}

.rule-segment {
  width: 28px;
  height: 3px;
  background: var(--vp-c-brand-1);
}

.rule-segment:nth-child(2) {
  width: 12px;
  background: var(--vp-c-text-3);
}

.rule-segment:nth-child(3) {
  width: 4px;
  background: var(--vp-c-text-3);
}

.gallery-list {
  margin-top: 40px;
}

.list-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 14px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.12em;
  color: var(--vp-c-text-3);
}

.list-count {
  color: var(--vp-c-brand-1);
}

.set-card {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) 28px;
  align-items: center;
  gap: 20px;
  padding: 24px 22px;
  border: 1px solid var(--vp-c-divider);
  border-left: 2px solid var(--vp-c-divider);
  border-radius: 0 10px 10px 0;
  background: var(--vp-c-bg-alt);
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition: border-color 0.2s ease, background 0.2s ease, transform 0.2s ease;
}

.set-card:hover {
  border-color: var(--vp-c-brand-1);
  border-left-color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
  transform: translateX(4px);
}

.card-index {
  font-family: var(--vp-font-family-mono);
  font-size: 30px;
  font-weight: 600;
  line-height: 1;
  color: var(--vp-c-text-3);
  transition: color 0.2s ease;
}

.set-card:hover .card-index {
  color: var(--vp-c-brand-1);
}

.card-main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.card-title {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.card-summary {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.chain {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.chain-node {
  padding: 3px 9px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
}

.chain-link {
  width: 16px;
  height: 1px;
  background: var(--vp-c-text-3);
}

.card-enter {
  font-size: 20px;
  color: var(--vp-c-text-3);
  transition: transform 0.2s ease, color 0.2s ease;
}

.set-card:hover .card-enter {
  color: var(--vp-c-brand-1);
  transform: translateX(4px);
}

.gallery-foot {
  display: flex;
  justify-content: space-between;
  margin-top: 36px;
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--vp-c-text-3);
}

@media (max-width: 640px) {
  .set-card {
    grid-template-columns: 40px minmax(0, 1fr) 20px;
    gap: 12px;
    padding: 20px 16px;
  }

  .card-index {
    font-size: 22px;
  }
}
</style>
