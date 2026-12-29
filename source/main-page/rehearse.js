// The dress rehearsal. A browser builds a shader when it is first drawn with, and the page stands still until it is done.
// Here everything a world will ever draw is played through once without drawing. That way the browser hears of all shaders at
// once and builds them side by side in the background, while the page goes on loading. Afterwards nothing has to wait.
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Resolves when the graphics card has finished every shader it knows of. */
export async function built(renderer) {
  const { programs } = renderer.info;
  while (!programs.every((p) => p.isReady())) await pause(20);
}

/** `play` draws as usual with this renderer; nothing of it reaches the screen. */
export function rehearse(renderer, play) {
  const { render } = renderer;
  renderer.render = (scene, camera) => { renderer.compile(scene, camera); };
  try { play(); } finally { renderer.render = render; renderer.setRenderTarget(null); }
  return built(renderer);
}

/** Lets the page breathe: other worlds, the loading bar and the mouse get their turn. */
export const breathe = () => pause(0);
