import './style.css';
import { GroveWorld } from './grove/world.js';
import { END } from './grove/film.js';
import { JungleAudio } from './audio/JungleAudio.js';
import { initHero } from './ui/hero.js';

const tell = (message) => window.parent.postMessage({ biome: 'jungle', ...message }, '*');

const world = new GroveWorld(document.getElementById('webgl-canvas'));
const audio = new JungleAudio();
const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
const hero = initHero((index) => world.go(index));
world.onSound = (kind, power) => (kind === 'wood' ? audio.wood(hero.index, power) : audio[kind](power));
world.onTouch = () => world.story.stay();
world.onPlace = (index) => hero.place(index);
world.onRoots = (roots, all) => hero.showRoots(roots, all);
world.onRoot = (n, all) => hero.say(n < all ? `${WORDS[n]} ${n > 1 ? 'roots' : 'root'} awake, ${WORDS[all - n]} asleep` : 'the whole tree is awake');
const standalone = window.parent === window;
let active = standalone;
let drawnOnce = false;
let shared = 0;
const onwards = () => tell({ type: 'NAVIGATE_BIOME', direction: 'down' }); // the story is told: the water leads on into the snow
const step = (way) => { if (active && world.film.lift === 0 && !world.story.step(way)) onwards(); };
world.onSwipe = (direction) => step(direction === 'down' ? 1 : -1);

// ── The visitor turns the pages ─────────────────────────────────────────────
const wheel = ({ deltaY, deltaMode }) => { if (active && world.film.lift === 0 && !world.story.scroll(deltaY * (deltaMode === 1 ? 33 : deltaMode === 2 ? 700 : 1))) onwards(); };
window.addEventListener('wheel', wheel, { passive: true });
window.addEventListener('keydown', (e) => {
  const way = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (!way || (e.key === ' ' && e.target.closest && e.target.closest('button'))) return;
  e.preventDefault();
  step(way);
});

// ── Messages from the portfolio shell ───────────────────────────────────────
window.addEventListener('message', ({ data }) => {
  if (data && data.type === 'STORY_SCROLL') wheel(data); // scrolled over something that belongs to the portfolio
  if (data && data.type === 'STORY_STEP') step(data.way);
  if (data === 'INIT_AUDIO') audio.unlock();
  if (data === 'ACTIVATE') { active = true; audio.activate(); world.setActive(true); }
  if (data === 'DEACTIVATE') { active = false; audio.deactivate(); world.setActive(false); }
  if (data === 'ENTER_SCENE') { hero.show(); world.enter(); }
});

function loop(now) {
  requestAnimationFrame(loop);
  world.story.active = active && world.playing;
  if (!active && drawnOnce) return; // asleep behind another biome: zero GPU work
  if (!world.ready) return;
  drawnOnce = true;
  world.frame(now);
  if (Math.abs(world.film.at - shared) > 0.004) { shared = world.film.at; const cold = Math.max(0, (shared - END + 0.8) / 0.8); tell({ type: 'STORY_PROGRESS', progress: shared / END, frost: 0.33 * cold * cold * (3 - 2 * cold) }); } // the vein at the edge fills along, and at the end the lens freezes
  audio.hush(world.cold || 0);
  hero.whisper(world);
}
requestAnimationFrame(loop);

world
  .load((progress) => tell({ type: 'BIOME_LOAD_PROGRESS', progress: Math.min(progress, 99) }))
  .catch((error) => console.error('[jungle] could not start WebGL', error))
  .finally(() => {
    // Always report completion so a WebGL failure can never lock the whole portfolio.
    tell({ type: 'BIOME_LOAD_COMPLETE' });
    if (standalone) { hero.show(); world.enter(); }
  });

window.jungle = world;
