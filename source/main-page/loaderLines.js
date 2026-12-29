// What the loading screen says while the three worlds are on their way. The lines know nothing of the loading: they come in
// any order, and each one stands until it has been read.
const LINES = [
  'Almost 50 MB of jungle, snow and ocean. Give it some time.',
  'Beautiful things take time to form. So does this bar.',
  'Do you hate this bar below me? Me too.',
  'The bar is not stuck. It is thinking.',
  'You can stare at the bar. It will not go any faster.',
  'I could have made a normal website. But no.',
  'Still faster than growing a real jungle.',
  'Teaching the fish how to swim. One of them is struggling.',
  'Freezing some water. Turns out that takes time too.',
  'Go get a coffee. Bring me one too.',
  'Almost there. I know, every loading bar says that.',
];
const LEAVE = 400; // milliseconds in which a line fades away
const COME = 500; // and the next one appears
const STAND = 5000; // so long it stands there, fully visible
const LAST_STAND = 3000; // and so long at least when the worlds are ready and only STEP IN is missing
const BRIGHT = 0.8;
const LOOK = 250;

/** Lets `text` talk; its first line is already written in the page. `stay()`: no new line from now on. `read()`: resolves once the present one has been read. */
export function loaderLines(text) {
  if (!text) return { stay() {}, read: () => Promise.resolve() };
  let line = text.firstElementChild;
  let left = [];
  let shown = 0; // how long the present line has been on its way or standing
  let last = performance.now();
  let staying = false;
  let whenRead = null;
  const next = () => {
    if (!left.length) left = [...LINES];
    const old = line;
    line = document.createElement('span');
    line.textContent = `“${left.splice(Math.floor(Math.random() * left.length), 1)[0]}”`;
    // Both fades are handed over at once, so the text cannot be missing or flicker while the page is busy.
    old.animate({ opacity: [BRIGHT, 0] }, { duration: LEAVE, fill: 'forwards' }).finished.then(() => old.remove());
    line.animate({ opacity: [0, BRIGHT] }, { duration: COME, delay: LEAVE, fill: 'both' });
    text.append(line);
    shown = 0;
  };
  // Four looks at the clock a second. Asking the browser for every picture would redraw the page all the time, and the worlds need that power.
  const look = () => {
    const now = performance.now();
    shown += Math.min(now - last, 2 * LOOK); // a standstill of the page counts for little: a line may stand longer, never shorter
    last = now;
    if (whenRead && shown >= LEAVE + COME + LAST_STAND) {
      clearInterval(clock);
      whenRead();
    } else if (!staying && shown >= LEAVE + COME + STAND) {
      next();
    }
  };
  const clock = setInterval(look, LOOK);
  return { stay() { staying = true; }, read: () => new Promise((done) => { whenRead = done; }) };
}
