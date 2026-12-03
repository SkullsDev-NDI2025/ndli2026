// Contenu statique adapté de Landing page-html.zip. Aucun script de l’archive n’est exécuté.
export const landingCss = `
:root{
--color-paper:oklch(98.2% 0.006 95);--color-paper-2:oklch(96.4% 0.006 95);--color-paper-3:oklch(93.6% 0.008 95);
--color-ink:oklch(23% 0.035 245);--color-ink-2:oklch(36% 0.035 245);--color-muted:oklch(50% 0.025 240);
--color-rule:oklch(89.5% 0.008 230);
--color-accent:oklch(50% 0.12 234);--color-accent-hi:oklch(44% 0.12 236);--color-accent-ink:oklch(99% 0.003 95);--color-accent-soft:oklch(94% 0.025 220);--color-focus:oklch(56% 0.14 234);
--color-shade:oklch(86% 0.05 212);--color-shade-2:oklch(74% 0.07 220);--color-light:oklch(99.7% 0.004 95);
--color-warm:oklch(72% 0.14 35);--color-warm-soft:oklch(94.5% 0.03 45);--color-warm-ink:oklch(42% 0.12 35);--color-scrim:oklch(23% 0.035 245 / 0.42);
--shadow-card:18px 28px 48px -26px oklch(52% 0.09 220 / 0.38),2px 3px 6px -2px oklch(40% 0.05 230 / 0.12);
--edge-light:inset 0 1px 0 oklch(100% 0 0 / 0.9),inset 0 0 0 1px oklch(100% 0 0 / 0.55);
--font-display:"Funnel Display",ui-sans-serif,system-ui,sans-serif;--font-body:"Funnel Sans",ui-sans-serif,system-ui,sans-serif;
--radius-card:22px;--radius-inner:12px;--radius-pill:999px;
}
html,body{overflow-x:clip}
body{margin:0;background:var(--color-paper);color:var(--color-ink);font-family:var(--font-body);-webkit-font-smoothing:antialiased}
h1,h2,h3,p{margin:0}
h1,h2,h3{font-family:var(--font-display);font-weight:400;letter-spacing:-0.032em;line-height:1.05}
button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}
a{color:var(--color-accent);text-decoration:none}a:hover{color:var(--color-accent-hi)}
button:focus-visible,a:focus-visible{outline:2px solid var(--color-focus);outline-offset:2px}
.lit{background-color:var(--color-shade);background-image:url(/landing/assets/ac7dacd1346fe4a8f3b7349a84cd93c3.svg);background-size:480px 480px}
.aerial{background-color:var(--color-shade);background-size:cover;background-position:center top}
.sky-soleil{background-image:url(/landing/assets/eb813dd14bbc7b97a54fd79f1f655689.svg)}
.sky-nuageux{background-image:url(/landing/assets/95181e51a554571431c73420d55d60da.svg)}
.sky-gros-temps{background-image:url(/landing/assets/982adcbbf49f20c80dc49612cffbdeeb.svg)}
.clear{background:color-mix(in oklab,var(--color-light) 84%,transparent);box-shadow:var(--edge-light),var(--shadow-card)}
.num{font-variant-numeric:tabular-nums}
.tap{transition:transform 120ms ease-out}.tap:active{transform:scale(0.97)}
.wrap{max-width:1200px;margin-inline:auto;padding-inline:clamp(20px,5vw,48px);box-sizing:border-box}
.btn{display:inline-flex;align-items:center;justify-content:center;border-radius:var(--radius-pill);font-family:var(--font-body);font-weight:600;text-decoration:none;transition:background-color 150ms ease-out,transform 150ms ease-out}
.btn-primary{background:var(--color-accent);color:var(--color-accent-ink);box-shadow:inset 0 1px 0 oklch(100% 0 0 / 0.25),var(--shadow-card)}
.btn-primary:hover{background:var(--color-accent-hi);color:var(--color-accent-ink)}
.btn-clear{background:color-mix(in oklab,var(--color-light) 84%,transparent);color:var(--color-ink);box-shadow:var(--edge-light),var(--shadow-card)}
.btn-clear:hover{color:var(--color-ink);transform:translateY(-1px)}
.btn:active{transform:translateY(1px)}
.phone{width:300px;height:620px;border-radius:44px;background:var(--color-paper);overflow:hidden;box-shadow:0 0 0 9px var(--color-ink),28px 40px 70px -30px oklch(60% 0.11 212 / 0.45);box-sizing:border-box}
@media (prefers-reduced-motion:reduce){.btn{transition:none}}
.scroll{scrollbar-width:none}.scroll::-webkit-scrollbar{display:none}
@media (prefers-reduced-motion:reduce){.tap{transition:none}}
`;

export const landingHtml = `
<div style="width: 100%; min-height: 100vh; background: var(--color-paper); color: var(--color-ink); font-family: var(--font-body)">

<header class="wrap" style="display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-top: 20px; padding-bottom: 20px">
<a href="#" aria-label="Laut, accueil" style="display: flex; align-items: center; gap: 10px; color: var(--color-ink)">
<span class="lit" style="width: 36px; height: 36px; border-radius: 12px; box-shadow: var(--shadow-card)"></span>
<span style="font-family: var(--font-display); font-size: 22px; letter-spacing: -0.03em">Laut</span>
</a>
<a href="/app" class="btn btn-clear" style="min-height: 44px; padding: 0 18px; font-size: 15px">Version web</a>
</header>

<section aria-label="Présentation" class="wrap" style="display: flex; flex-wrap: wrap; align-items: center; gap: 48px; padding-top: 32px; padding-bottom: 72px">
<div style="flex: 1 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 22px">
<h1 style="font-size: clamp(44px, 6vw, 76px); line-height: 1.02; overflow-wrap: break-word">Logge tes sessions, protège ton spot.</h1>
<p style="font-size: 20px; line-height: 1.5; color: var(--color-ink-2); max-width: 30ch">Le carnet de surf qui aide à surveiller la qualité de l'eau.</p>
<div style="display: flex; flex-wrap: wrap; gap: 12px; padding-top: 6px">
<span class="btn btn-clear" style="min-height: 56px; padding: 0 24px; gap: 10px; font-size: 16px">
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"></path><path d="M7 10.5l5 5 5-5"></path><path d="M5 20h14"></path></svg>
App Store — bientôt
</span>
<span class="btn btn-clear" style="min-height: 56px; padding: 0 24px; gap: 10px; font-size: 16px">
<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"></path><path d="M7 10.5l5 5 5-5"></path><path d="M5 20h14"></path></svg>
Google Play — bientôt
</span>
</div>
<a href="/app" style="font-size: 15px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; align-self: flex-start">Ou utiliser la version web</a>
</div>

<div style="flex: 1 1 380px; min-width: 0; position: relative; display: flex; justify-content: center; padding: 40px 0">
<div class="aerial sky-soleil" aria-hidden="true" style="position: absolute; inset: 0; border-radius: 36px"></div>
<div class="phone" role="img" aria-label="Écran d'accueil de l'app : météo du spot favori" style="position: relative">
<div style="padding: 28px 16px 0; display: flex; flex-direction: column; gap: 2px">
<span style="font-size: 12px; color: var(--color-muted)">Jeudi 3 décembre</span>
<span style="font-family: var(--font-display); font-size: 28px; letter-spacing: -0.03em">La Nord</span>
<span style="font-size: 12px; color: var(--color-muted)">Hossegor, ton spot favori</span>
</div>
<div class="aerial sky-soleil" style="margin: 14px 10px 0; border-radius: 22px; padding: 10px; padding-top: 44px">
<div class="clear" style="border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 12px">
<div style="display: flex; align-items: flex-end; justify-content: space-between">
<div style="display: flex; flex-direction: column"><span style="font-size: 11px; font-weight: 500; color: var(--color-muted)">Houle</span><span class="num" style="font-family: var(--font-display); font-weight: 300; font-size: 50px; letter-spacing: -0.04em; line-height: 0.95">1,4<span style="font-size: 20px; margin-left: 3px">m</span></span></div>
<span class="num" style="font-size: 13px; font-weight: 500; padding-bottom: 4px">11 s</span>
</div>
<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; border-top: 1px solid var(--color-rule); padding-top: 10px">
<div style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 10px; color: var(--color-muted)">Vent</span><span class="num" style="font-size: 13px; font-weight: 500">12 km/h</span></div>
<div style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 10px; color: var(--color-muted)">Eau</span><span class="num" style="font-size: 13px; font-weight: 500">13 °C</span></div>
<div style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 10px; color: var(--color-muted)">Air</span><span class="num" style="font-size: 13px; font-weight: 500">11 °C</span></div>
</div>
</div>
</div>
<div style="padding: 16px 12px 0; display: flex; flex-direction: column; gap: 10px">
<span style="font-family: var(--font-display); font-size: 16px; letter-spacing: -0.02em">Tes potes à l'eau</span>
<div class="clear" style="border-radius: 16px; padding: 12px; display: flex; align-items: center; gap: 10px">
<span style="width: 32px; height: 32px; flex: none; border-radius: 999px; background: var(--color-warm-soft); color: var(--color-warm-ink); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600">TM</span>
<span style="flex: 1; display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 600">Tom Marchand</span><span style="font-size: 11px; color: var(--color-muted)">La Gravière, ce matin</span></span>
<span class="num" style="font-family: var(--font-display); font-size: 16px">1 h 45</span>
</div>
</div>
</div>
</div>
</section>



<section aria-labelledby="pourquoi" class="wrap" style="padding-top: 96px; padding-bottom: 96px; display: flex; flex-wrap: wrap; gap: 48px">
<div style="flex: 1 1 360px; min-width: 0; display: flex; flex-direction: column; gap: 18px">
<h2 id="pourquoi" style="font-size: clamp(32px, 4vw, 48px)">Chaque session compte.</h2>
<p style="font-size: 18px; line-height: 1.6; color: var(--color-ink-2); max-width: 42ch">Tes sessions et tes signalements aident l’association partenaire à repérer où et quand l'eau rend les surfeurs malades.</p>
</div>
<ol style="flex: 1 1 420px; min-width: 0; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column">
<li style="display: flex; gap: 18px; padding: 22px 0; border-top: 1px solid var(--color-rule)">
<span style="width: 44px; height: 44px; flex: none; border-radius: 999px; background: var(--color-accent-soft); color: var(--color-accent); display: flex; align-items: center; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9M3 15c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2"></path></svg></span>
<div style="display: flex; flex-direction: column; gap: 4px"><h3 style="font-size: 22px">Ton spot, avant d'y aller</h3><p style="font-size: 16px; line-height: 1.55; color: var(--color-ink-2)">Houle, vent et marée sur ton spot favori.</p></div>
</li>
<li style="display: flex; gap: 18px; padding: 22px 0; border-top: 1px solid var(--color-rule)">
<span style="width: 44px; height: 44px; flex: none; border-radius: 999px; background: var(--color-warm-soft); color: var(--color-warm-ink); display: flex; align-items: center; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"></circle><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"></path><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.8 5"></path></svg></span>
<div style="display: flex; flex-direction: column; gap: 4px"><h3 style="font-size: 22px">Tes sessions, avec tes potes</h3><p style="font-size: 16px; line-height: 1.55; color: var(--color-ink-2)">Un carnet simple et des shakas. Pas de classement.</p></div>
</li>
<li style="display: flex; gap: 18px; padding: 22px 0; border-top: 1px solid var(--color-rule); border-bottom: 1px solid var(--color-rule)">
<span style="width: 44px; height: 44px; flex: none; border-radius: 999px; background: var(--color-accent-soft); color: var(--color-accent); display: flex; align-items: center; justify-content: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"></path></svg></span>
<div style="display: flex; flex-direction: column; gap: 4px"><h3 style="font-size: 22px">Une eau mieux surveillée</h3><p style="font-size: 16px; line-height: 1.55; color: var(--color-ink-2)">Tes signalements rejoignent les données de l'asso, sans afficher ta santé à personne.</p></div>
</li>
</ol>
</section>

<section id="web" aria-labelledby="web-titre" class="wrap" style="padding-bottom: 96px">
<div class="aerial sky-soleil" style="border-radius: 36px; padding: clamp(20px, 4vw, 48px); display: flex">
<div class="clear" style="border-radius: 28px; padding: clamp(24px, 4vw, 48px); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 24px; width: 100%; box-sizing: border-box">
<div style="flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
<h2 id="web-titre" style="font-size: clamp(28px, 3.4vw, 42px)">Pas envie d'installer ?</h2>
<p style="font-size: 18px; color: var(--color-ink-2)">Même compte, mêmes sessions, dans ton navigateur.</p>
</div>
<a href="/app" class="btn btn-primary" style="min-height: 56px; padding: 0 28px; font-size: 17px">Ouvrir la version web</a>
</div>
</div>
</section>

<footer class="wrap" style="border-top: 1px solid var(--color-rule); padding-top: 32px; padding-bottom: 40px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 20px; align-items: center">
<span style="font-family: var(--font-display); font-size: 18px; letter-spacing: -0.02em">Laut</span>
<nav aria-label="Liens légaux" style="display: flex; flex-wrap: wrap; gap: 20px; font-size: 14px">
<a href="https://open-meteo.com/">Météo par Open-Meteo</a>
</nav>
</footer>
</div>
`;
