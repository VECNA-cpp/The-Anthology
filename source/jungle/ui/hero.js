const PLACES = ['The Source', 'Software Engineer', 'Web Developer', 'Desktop Engineer', 'Applied Machine Learning', 'Agentic AI Architect', 'Follow the water'];

/** What little is left on the glass: seven marks along the way, and the whisper of the light. The words themselves grow in the forest (grove/words.js). */
export function initHero(go) {
  const hero = { index: 0 };

  // The light whispers: how to go on, what it is for, and how much of the tree is awake.
  const whisper = document.createElement('div'), at = { x: 0, y: 0 };
  whisper.className = 'jungle-whisper';
  document.body.append(whisper);
  let until = 0, on = false;
  hero.say = (text, seconds = 3.6) => { whisper.textContent = text; until = performance.now() + seconds * 1000; };
  hero.whisper = (world) => {
    if (world.told !== 2 && world.dawn >= 1 && world.film.still) {
      if (!world.story.led && world.told === undefined) { world.told = 0; hero.say('scroll, and I will lead you', 1e6); }
      else if (world.story.led && world.film.index === 1 && !world.touched) { world.told = 2; hero.say('touch the roots, touch the leaves', 7); }
    }
    if (world.told === 0 && world.story.led) { world.told = 1; until = 0; }
    const now = performance.now() < until && world.film.still && world.spark.power > 0.9;
    if (now !== on) whisper.classList.toggle('is-on', (on = now));
    if (!on) return;
    world.whereIsLight(at);
    whisper.style.transform = `translate3d(${Math.min(at.x, innerWidth - 300).toFixed(1)}px, ${Math.min(at.y, innerHeight - 60).toFixed(1)}px, 0)`;
  };

  // One mark for every place. Gold means: this root is awake.
  const marks = document.createElement('nav');
  marks.className = 'jungle-marks';
  marks.setAttribute('aria-label', 'Places in the forest');
  const buttons = PLACES.map((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => go(i));
    marks.append(button);
    return button;
  });
  document.body.append(marks);
  hero.place = (index) => { hero.index = index; buttons.forEach((b, i) => b.setAttribute('aria-current', i === index ? 'true' : 'false')); };
  hero.showRoots = (roots, all) => buttons.forEach((b, i) => b.classList.toggle('is-awake', all || roots.has(i)));
  hero.show = () => marks.classList.add('is-on');
  hero.place(0);
  return hero;
}
