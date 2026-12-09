/* Arcade helpers shared by the games and the arcade page:
   - leaderboard: shared top 5 per game, kept by a small Cloudflare Worker.
     Games call Arcade.offer(game, score, level) when a game ends; the arcade page calls Arcade.all().
   - language: Arcade.lang is 'en' (default) or 'zh'; set with Arcade.setLang() on the arcade page. */
window.Arcade = (function () {
  // on localhost you can point at `wrangler dev` with localStorage.setItem('arcade-api', 'http://localhost:8787')
  let api = 'https://arcade-scores.arcade-scores.workers.dev';
  try { if (location.hostname === 'localhost' && localStorage.getItem('arcade-api')) api = localStorage.getItem('arcade-api'); } catch (e) {}
  const KEEP = 5;
  let lang = 'en';
  try { if (localStorage.getItem('arcade-lang') === 'zh') lang = 'zh'; } catch (e) {}
  const T = (en, zh) => lang === 'zh' ? zh : en;
  function setLang(l) { lang = l === 'zh' ? 'zh' : 'en'; try { localStorage.setItem('arcade-lang', lang); } catch (e) {} }

  async function get(path) {
    const r = await fetch(api + path, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  const all = () => get('/scores');
  const top = game => get('/scores/' + game);
  async function submit(game, name, score, level) {
    const r = await fetch(api + '/scores/' + game, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, score, level }),
    });
    if (!r.ok) throw new Error(r.status === 429 ? T('Too fast. Try again in a minute.', '太快了，过一分钟再试') : T('Could not save. Try again later.', '没存上，稍后再试'));
    return r.json();
  }

  /* ---------- the "make the board?" card ---------- */
  const css = `
  .lb-wrap { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(8,40,80,.35); }
  .lb-card { width: min(320px, 88vw); padding: 22px 24px; border-radius: 24px; text-align: center; color: #0b5486;
    font-family: Audiowide, 'WDXL Lubrifont SC', sans-serif; display: flex; flex-direction: column; gap: 10px;
    background: radial-gradient(ellipse 75% 70% at 50% 55%, #fff 0%, #fff 50%, #e3f4ff 75%, #b9e2fb 100%);
    box-shadow: inset 0 0 0 2px rgba(255,255,255,.95), inset 0 0 16px #a6d8f7, 0 6px 16px rgba(20,70,120,.4); }
  .lb-card h2 { margin: 0; font-size: 1.5rem; color: #ff5e00; }
  .lb-card p { margin: 0; color: #2d6690; font-size: .9rem; line-height: 1.5; }
  .lb-card input { font: inherit; font-size: 1.1rem; text-align: center; padding: 8px 10px; border-radius: 12px; border: 2px solid #5aa9d2; color: #0b5486; outline: none; }
  .lb-card input:focus { border-color: #ff5e00; }
  .lb-card button { font: inherit; font-size: 1rem; padding: 8px 14px; border-radius: 999px; border: 0; cursor: pointer; color: #fff;
    background: linear-gradient(180deg, #8fe2ff 0%, #2aa6e6 48%, #0f78b8 52%, #1e95d6 100%); box-shadow: 0 3px 0 #0b5486; }
  .lb-card button.yes { color: #3a2a00; background: linear-gradient(180deg, #fff6a8 0%, #ffd52e 48%, #f5b400 52%, #ffcf1f 100%); }
  .lb-card button:disabled { opacity: .6; }
  .lb-row { display: flex; gap: 10px; } .lb-row button { flex: 1; }
  .lb-card ol { margin: 0; padding: 0; list-style: none; text-align: left; }
  .lb-card li { display: flex; gap: 8px; padding: 4px 6px; border-radius: 8px; }
  .lb-card li.me { background: #ffe9a8; }
  .lb-card li b { width: 1.4em; color: #ff5e00; } .lb-card li span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lb-err { color: #d23b3b !important; min-height: 1.2em; }`;
  function card(html) {
    if (!document.getElementById('lb-css')) { const s = document.createElement('style'); s.id = 'lb-css'; s.textContent = css; document.head.appendChild(s); }
    const w = document.createElement('div'); w.className = 'lb-wrap';
    w.innerHTML = `<div class="lb-card">${html}</div>`;
    document.body.appendChild(w);
    return w;
  }
  function listHTML(list, mine) {
    return '<ol>' + list.map((e, i) => `<li class="${mine && e.at === mine.at && e.name === mine.name ? 'me' : ''}"><b>${i + 1}</b><span></span><em>${e.score}</em></li>`).join('') + '</ol>';
  }
  function fillNames(w, list) { w.querySelectorAll('li span').forEach((s, i) => { s.textContent = list[i].name; }); }

  /* call when a game ends; resolves once the card is closed (or straight away if the score does not make the top 5) */
  async function offer(game, score, level = 1) {
    score = Math.round(score);
    if (!(score > 0)) return;
    let list;
    try { list = await top(game); } catch (e) { return; }      // offline: just skip
    if (list.length >= KEEP && score <= list[list.length - 1].score) return;
    const place = list.filter(e => e.score >= score).length + 1;
    let saved = ''; try { saved = localStorage.getItem('arcade-name') || ''; } catch (e) {}
    return new Promise(done => {
      const w = card(`<h2>${T('NEW HIGH SCORE!', '上榜了！')}</h2><p>${T(`${score} points puts you at #${place}.<br>Put your name on the leaderboard?`, `${score} 分，可以排第 ${place} 名。<br>要把名字留在排行榜上吗？`)}</p>
        <input maxlength="12" placeholder="${T('Your name', '你的名字')}" autocomplete="nickname">
        <p class="lb-err"></p>
        <div class="lb-row"><button class="no" type="button">${T('NO THANKS', '不了')}</button><button class="yes" type="button">${T('SUBMIT', '上榜')}</button></div>`);
      const inp = w.querySelector('input'), err = w.querySelector('.lb-err'), yes = w.querySelector('.yes');
      inp.value = saved; setTimeout(() => inp.focus(), 50);
      const close = () => { w.remove(); done(); };
      w.querySelector('.no').onclick = close;
      const send = async () => {
        const name = inp.value.trim();
        if (!name) { err.textContent = T('Type a name first.', '写个名字吧'); return; }
        yes.disabled = true; err.textContent = '';
        try {
          const now = await submit(game, name, score, level);
          try { localStorage.setItem('arcade-name', name); } catch (e) {}
          const mine = now.filter(e => e.name === name.slice(0, 12) && e.score === score).sort((a, b) => b.at - a.at)[0];
          w.querySelector('.lb-card').innerHTML = `<h2>${T('LEADERBOARD', '排行榜')}</h2>${listHTML(now, mine)}<button class="yes" type="button">OK</button>`;
          fillNames(w, now);
          w.querySelector('.yes').onclick = close;
        } catch (e) { err.textContent = e.message; yes.disabled = false; }
      };
      yes.onclick = send;
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') send(); e.stopPropagation(); });
    });
  }

  return { all, top, submit, offer, T, setLang, get lang() { return lang; } };
})();
