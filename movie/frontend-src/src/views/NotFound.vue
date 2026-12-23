<template>
  <div class="page nf">
    <div class="code">404</div>
    <h1>这页跑丢了</h1>
    <p>可能链接输错了，或者这个番剧已经下架。</p>
    <router-link to="/" class="btn btn-primary">回首页</router-link>
  </div>
</template>

<style scoped>
.nf {
  padding: 80px 20px;
  text-align: center;
}
.code {
  font-size: 76px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 4px;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.nf h1 {
  margin: 14px 0 8px;
  font-size: 21px;
  font-weight: 900;
}
.nf p {
  margin: 0 0 22px;
  font-size: 13.5px;
  color: var(--ink-3);
}
</style>
