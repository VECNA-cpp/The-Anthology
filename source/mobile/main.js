import './style.css';
import { gsap } from 'gsap';
import { Voyage } from './voyage/Voyage.js';
import { DropStory } from './voyage/DropStory.js';
import { addVineHalo } from './vineGlow.js';
import { DewThread } from './DewThread.js';
import { Finger } from './finger.js';
import { Tilt } from './tilt.js';
import { fingers } from './shape.js';

// Wakes a biome or sends it to sleep. A sleeping biome also stops its CSS animations: the browser would
// otherwise keep working on them although nobody can see them.
function setBiomeAwake(iframe, awake) {
  const doc = iframe.contentDocument;
  if (doc && doc.head) {
    if (!doc.getElementById('biome-sleep-style')) {
      const style = doc.createElement('style');
      style.id = 'biome-sleep-style';
      style.textContent =
        '.biome-asleep *, .biome-asleep *::before, .biome-asleep *::after { animation-play-state: paused !important; }';
      doc.head.appendChild(style);
    }
    doc.documentElement.classList.toggle('biome-asleep', !awake);
  }
  iframe.contentWindow.postMessage(awake ? 'ACTIVATE' : 'DEACTIVATE', '*');
}

window.addEventListener('DOMContentLoaded', () => {
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
  window.scrollTo(0, 0);
  const loaderBar = document.getElementById('master-loader-bar');
  const loaderStatus = document.getElementById('master-loader-status');
  const enterBtn = document.getElementById('master-enter-btn');
  const preloader = document.getElementById('master-preloader');
  const biomeLoadStatus = {
    jungle: {
      loaded: false,
      progress: 0,
    },
    snow: {
      loaded: false,
      progress: 0,
    },
    water: {
      loaded: false,
      progress: 0,
    },
  };
  /** Resolves when ten pictures in a row came without a stumble, but not before `least` and not after `most` milliseconds. */
  function flowing(least, most) {
    return new Promise((done) => {
      const since = performance.now();
      let last = since;
      let smooth = 0;
      const look = () => {
        const now = performance.now();
        smooth = now - last < 80 ? smooth + 1 : 0;
        last = now;
        if (now - since > most || (now - since > least && smooth >= 10)) {
          done();
        } else {
          requestAnimationFrame(look);
        }
      };
      requestAnimationFrame(look);
    });
  }
  function updateMasterProgress() {
    const totalProgress =
      (biomeLoadStatus.jungle.progress + biomeLoadStatus.snow.progress + biomeLoadStatus.water.progress) / 3;
    if (loaderBar) {
      loaderBar.style.width = `${totalProgress}%`;
    }
    if (loaderStatus) {
      if (totalProgress < 30) {
        loaderStatus.innerText = '“Awakening the digital landscape...”';
      } else if (totalProgress < 70) {
        loaderStatus.innerText = '“Forging geometry from pure mathematics...”';
      } else if (totalProgress < 99) {
        loaderStatus.innerText = '“Breathing life into the ecosystem...”';
      } else {
        loaderStatus.innerText = '“Harnessing light and shadow...”';
      }
    }
    if (
      biomeLoadStatus.jungle.loaded &&
      biomeLoadStatus.snow.loaded &&
      biomeLoadStatus.water.loaded &&
      !biomeLoadStatus._warmupStarted
    ) {
      biomeLoadStatus._warmupStarted = true;
      if (loaderStatus) {
        loaderStatus.innerText = '“Harnessing light and shadow...”';
      }
      // The browser prepares every effect when it first has to show it, which takes a moment. So all three worlds, the ocean's
      // title and the journey's picture are really shown now, behind a loading screen that is not quite opaque (nobody can tell).
      const curtain = document.getElementById('master-preloader');
      const voyageCanvas = document.getElementById('voyage-canvas');
      const oceanTitle = () => {
        const sea = document.getElementById('iframe-water');
        return sea && sea.contentDocument && sea.contentDocument.getElementById('heroTitleContainer');
      };
      if (curtain) {
        curtain.style.transition = 'none';
        curtain.style.opacity = '0.996';
      }
      if (voyageCanvas) {
        voyageCanvas.style.visibility = 'visible';
      }
      if (oceanTitle()) {
        oceanTitle().classList.add('hero-animated');
      }
      const allIframes = document.querySelectorAll('.biome-iframe');
      allIframes.forEach((iframe) => {
        iframe.style.opacity = '0.99';
        iframe.style.visibility = 'visible';
        setBiomeAwake(iframe, true);
      });
      voyage.warm().catch((error) => console.error('[voyage]', error)).then(() => flowing(500, 3000)).then(() => {
        allIframes.forEach((iframe) => {
          setBiomeAwake(iframe, false);
          iframe.style.removeProperty('opacity');
          iframe.style.removeProperty('visibility');
        });
        if (curtain) {
          curtain.style.removeProperty('opacity');
          curtain.style.removeProperty('transition');
        }
        if (voyageCanvas) {
          voyageCanvas.style.visibility = 'hidden';
        }
        if (oceanTitle()) {
          oceanTitle().classList.remove('hero-animated');
        }
        if (loaderBar) {
          loaderBar.parentElement.style.opacity = '0';
        }
        if (loaderStatus) {
          loaderStatus.style.opacity = '0';
        }
        setTimeout(() => {
          if (loaderBar) {
            loaderBar.parentElement.style.display = 'none';
          }
          if (loaderStatus) {
            loaderStatus.style.display = 'none';
          }
          if (enterBtn) {
            enterBtn.classList.remove('hide');
          }
        }, 500);
      });
    }
  }
  let currentBiome = 0;
  let isTransitioning = false;
  // One gesture, one change of worlds: turns of the wheel that began before one arrived still belong to the journey.
  const gesture = { since: -1e9, last: -1e9, way: 0, arrived: -1e9, came: 0 };
  let meterProgress = 0;
  let storyProgress = 0; // how far the jungle's story has been told, as a part of the way through all three worlds
  const visitedBiomes = {
    0: true,
  };
  const enteredBiomes = {
    0: true,
  };
  const iframes = document.querySelectorAll('.biome-iframe');
  const stations = document.querySelectorAll('.meter-station');
  // Three drops of dew on a thread: see src/DewThread.js. While a skill is being read in Snow it stays away, and it makes
  // itself small under the jungle's big titles, and over an open shell of the reef on a phone held lying.
  const dew = new DewThread(
    document.getElementById('dew-thread'),
    () => currentBiome === 1 && !isTransitioning && iframes[1].contentWindow._activePillarIndex >= 0,
    () => (currentBiome === 2 && !isTransitioning && innerHeight <= 520 && !!iframes[2].contentWindow._reading) || currentBiome === 0 && !isTransitioning && (dew.isSlim || storyProgress > 0.01 || !!iframes[0].contentWindow.jungle?.words?.places.some((title) => title.grow > 0.02)),
  );
  window.dew = dew;
  let dewCloses = 0;
  function updateStations(activeIndex) {
    stations.forEach((station, index) => {
      station.classList.toggle('active', index === activeIndex);
      station.setAttribute('aria-current', index === activeIndex);
    });
  }
  function openDew() {
    clearTimeout(dewCloses);
    dew.travelling(true);
  }
  // Whoever has dived and wants to leave first comes up: the way to Snow begins at the surface.
  let risingTo = null;
  function surfaceFirst(targetIndex) {
    const sea = iframes[2].contentWindow;
    if (currentBiome !== 2 || isTransitioning || oneDrop.busy || !sea._atSurface || sea._atSurface()) {
      return false;
    }
    const already = risingTo !== null;
    risingTo = targetIndex; // one may think again on the way up
    if (!already) {
      openDew();
      sea._rise(() => {
        const to = risingTo;
        risingTo = null;
        if (to !== 2) {
          goToBiome(to);
          return;
        }
        sea._stay();
        clearTimeout(dewCloses);
        dewCloses = setTimeout(() => dew.travelling(false), 1200);
      });
    }
    return true;
  }
  function goToBiome(targetIndex) {
    if (targetIndex >= 0 && targetIndex <= 2 && surfaceFirst(targetIndex)) {
      return;
    }
    if (targetIndex < 0 || targetIndex > 2 || (targetIndex === currentBiome && !oneDrop.busy) || isTransitioning) {
      return;
    }
    if (oneDrop.busy || currentBiome + targetIndex > 1) { // between Snow and the ocean there is one way only: the drop
      if (targetIndex > 0 && currentBiome > 0) {
        oneDrop.travel(targetIndex);
        return;
      }
      if (targetIndex === 0) {
        oneDrop.travel(1, () => goToBiome(0)); // first back to Snow, then away
        return;
      }
      thenOn = targetIndex; // from the jungle first to Snow
      targetIndex = 1;
    }
    isTransitioning = true;
    openDew();
    socialsFor(-1);
    const snow = iframes[1].contentWindow;
    if (currentBiome === 1 && snow.closeSkillHud && snow._activePillarIndex !== -1) {
      snow.closeSkillHud(); // an open panel also keeps Snow in slow motion
    }
    voyage.go(currentBiome, targetIndex);
  }
  let thenOn = null;
  // The journey between the jungle and Snow: see src/voyage.
  const voyage = new Voyage(document.getElementById('voyage-canvas'), [...iframes], {
    wake: (index, awake) => setBiomeAwake(iframes[index], awake),
    show: (index) => iframes.forEach((iframe, i) => iframe.classList.toggle('active', i === index)),
    enter: (index) => {
      updateStations(index);
      if (index === 2 && iframes[2].contentWindow._greet) {
        iframes[2].contentWindow._greet(); // its title comes in anew every time
      }
      if (!enteredBiomes[index]) {
        enteredBiomes[index] = true;
        iframes[index].contentWindow.postMessage('ENTER_SCENE', '*');
      }
    },
    progress: (from, to, k) => {
      const place = (index) => (index === 0 ? storyProgress : index / 2);
      meterProgress = place(from) + (place(to) - place(from)) * k;
      dew.at(2 * meterProgress, from + (to - from) * k);
    },
    arrive: (index) => {
      oneDrop.rest(index);
      if (index === 2 && iframes[2].contentWindow._stay) {
        iframes[2].contentWindow._stay(); // who has turned round before the title was gone
      }
      if (thenOn !== null && index === 1) { // who has turned round on the way does not want to go on
        const next = thenOn;
        setTimeout(() => goToBiome(next), 900);
      }
      thenOn = null;
      currentBiome = index;
      isTransitioning = false;
      updateStations(index);
      socialsFor(index);
      gesture.arrived = performance.now();
      gesture.came = gesture.arrived - gesture.last < 700 ? gesture.way : 0;
      clearTimeout(dewCloses);
      dewCloses = setTimeout(() => dew.travelling(false), currentBiome === 0 ? 500 : 2600); // the jungle's title needs the room at once
    },
  });
  window.voyage = voyage;
  // The way between Snow and the ocean: One Drop.
  const oneDrop = new DropStory([...iframes], {
    dress: (on) => {
      if (on !== dropDressed) {
        dropDressed = on;
        voyage.dress(on);
        iframes[2].contentDocument.documentElement.classList.toggle('dropping', on); // the ocean's instruments wait too
      }
    },
    progress: (k) => {
      meterProgress = 0.5 + 0.5 * k;
      dew.at(1 + k, 1 + k);
    },
    start: () => {
      openDew();
      if (currentBiome === 2) {
        voyage.lighter();
      }
    },
    wake: voyage.on.wake,
    show: voyage.on.show,
    enter: voyage.on.enter,
    arrive: (index) => {
      voyage.moved(index);
      voyage.on.arrive(index);
    },
  });
  let dropDressed = false;
  window.oneDrop = oneDrop;
  function socialsFor(index) {
    if (index === 0) {
      showSocials();
    } else {
      hideSocials();
    }
  }
  function goToNextBiome() {
    if (currentBiome < 2) {
      goToBiome(currentBiome + 1);
    }
  }
  function goToPreviousBiome() {
    if (currentBiome > 0) {
      goToBiome(currentBiome - 1);
    }
  }
  // The jungle tells a story while it is scrolled. It says itself when it is over (NAVIGATE_BIOME).
  function tellJungle(message) {
    if (!isTransitioning && iframes[0] && iframes[0].contentWindow) {
      iframes[0].contentWindow.postMessage(message, '*');
    }
  }
  function leftover(way) {
    const late = performance.now() - gesture.arrived;
    return way === gesture.came && (late < 500 || (gesture.since < gesture.arrived && late < (way < 0 ? 3000 : 1500)));
  }
  // Sees every turn of the wheel first, in every world.
  function followWheel(event) {
    const now = performance.now();
    const way = Math.sign(event.deltaY);
    if (!way) {
      return;
    }
    if (now - gesture.last > 220 || way !== gesture.way) {
      gesture.since = now;
      dew.breeze(way);
    }
    gesture.last = now;
    gesture.way = way;
    if (currentBiome === 2 && !isTransitioning && !oneDrop.busy && leftover(way)) {
      const sea = iframes[2].contentWindow;
      sea._calmUntil = Math.max(sea._calmUntil || 0, sea.performance.now() + 60); // the ocean reads the wheel itself
    }
  }
  function brushDew(event) {
    dew.brush(event.clientX, event.clientY, event.movementX, event.movementY);
  }
  function handleWheel(event) {
    if (currentBiome === 2 && event.view === window && !isTransitioning && !oneDrop.busy) { // over one of the drops of dew: the ocean reads the wheel itself
      const sea = iframes[2].contentWindow;
      const turn = new sea.WheelEvent('wheel', { deltaY: event.deltaY, deltaMode: event.deltaMode, bubbles: true, cancelable: true });
      turn.far = event.far; // from a finger
      turn.rolling = event.rolling;
      sea.dispatchEvent(turn);
      return;
    }
    if (oneDrop.busy) {
      oneDrop.scroll(event.deltaY * (event.deltaMode === 1 ? 33 : 1));
      return;
    }
    if (isTransitioning) {
      voyage.push(event.deltaY * (event.deltaMode === 1 ? 33 : 1));
      return;
    }
    if (currentBiome === 0) {
      tellJungle({ type: 'STORY_SCROLL', deltaY: event.deltaY, deltaMode: event.deltaMode, rolling: event.rolling });
      return;
    }
    if (!leftover(Math.sign(event.deltaY))) {
      if (currentBiome === 1 && oneDrop.scroll(event.deltaY * (event.deltaMode === 1 ? 33 : 1))) {
        return;
      }
      if (currentBiome !== 2 && (event.far === undefined ? Math.abs(event.deltaY) > 18 : Math.abs(event.far) > 70)) { // a finger has to mean it
        if (event.deltaY > 0) {
          goToNextBiome();
        } else {
          goToPreviousBiome();
        }
      }
    }
  }
  function handleKeydown(event) {
    if (event.repeat && currentBiome === 1 && !oneDrop.busy) {
      return; // a key that is still held down from the journey
    }
    if (!isTransitioning) {
      const turn = { ArrowDown: 200, PageDown: 260, ' ': 260, ArrowUp: -200, PageUp: -260 }[event.key];
      if (turn && (oneDrop.busy || currentBiome === 1) && oneDrop.scroll(turn)) {
        event.preventDefault();
        return;
      }
      if (currentBiome === 0) {
        const way = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 }[event.key];
        if (way) {
          event.preventDefault();
          tellJungle({ type: 'STORY_STEP', way });
        }
      } else if (currentBiome !== 2) {
        if (event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
          event.preventDefault();
          goToNextBiome();
        } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
          event.preventDefault();
          goToPreviousBiome();
        }
      }
    }
  }
  window.addEventListener('wheel', followWheel, {
    capture: true,
    passive: true,
  });
  window.addEventListener('pointermove', brushDew, {
    passive: true,
  });
  window.addEventListener('wheel', handleWheel, {
    passive: true,
  });
  window.addEventListener('keydown', handleKeydown);
  // Fingers: see src/finger.js. Whatever page they touch, they turn the same wheel.
  const finger = new Finger({
    begin: () => {
      gesture.last = -1e9; // a new touch is a new gesture
    },
    turn: (deltaY, far, rolling) => {
      const snow = iframes[1].contentWindow;
      if (currentBiome === 1 && !isTransitioning && snow._activePillarIndex >= 0 && !oneDrop.busy) { // somebody is reading: pulling the page down closes it
        if (far < -90) {
          snow.closeSkillHud();
          finger.pace = 0;
          finger.id = null;
        }
        return;
      }
      const event = { deltaY, deltaMode: 0, view: window, far, rolling };
      followWheel(event);
      handleWheel(event);
    },
    side: (way) => {
      const snow = iframes[1].contentWindow;
      if (currentBiome === 1 && !isTransitioning && snow._activePillarIndex >= 0 && snow._nextSkill) {
        snow._nextSkill(way);
      }
    },
  });
  finger.hold(window);
  // Turning the phone in the hand is what moving the mouse is on a computer.
  if (fingers) {
    new Tilt((x, y) => {
      const world = iframes[currentBiome].contentWindow;
      if (hasEntered && world && world._lean) {
        world._lean(x, y);
      }
      if (isTransitioning || oneDrop.busy) {
        iframes.forEach((iframe) => iframe.contentWindow._lean && iframe.contentWindow._lean(x, y));
      }
    });
  }
  function blockEvent(event) {
    event.preventDefault();
    event.stopPropagation();
    return false;
  }
  function blockDevtoolsShortcuts(event) {
    const isCtrlOrCmd = event.ctrlKey || event.metaKey;
    const key = event.key ? event.key.toLowerCase() : '';
    const keyCode = event.keyCode || event.which;
    if (
      event.key === 'F12' ||
      keyCode === 123 ||
      (isCtrlOrCmd &&
        event.shiftKey &&
        (key === 'i' ||
          key === 'j' ||
          key === 'c' ||
          key === 'k' ||
          keyCode === 73 ||
          keyCode === 74 ||
          keyCode === 67 ||
          keyCode === 75)) ||
      (isCtrlOrCmd && (key === 'u' || key === 's' || keyCode === 85 || keyCode === 83))
    ) {
      event.preventDefault();
      event.stopPropagation();
      return false;
    }
  }
  window.addEventListener('contextmenu', blockEvent, {
    capture: true,
  });
  window.addEventListener('keydown', blockDevtoolsShortcuts, {
    capture: true,
  });
  window.addEventListener('dragstart', (event) => event.preventDefault(), {
    capture: true,
  });
  // Forest and sea read the wheel themselves; only during a journey it belongs to the flight.
  function pushVoyage(event) {
    if (isTransitioning || oneDrop.busy) {
      handleWheel(event);
    }
  }
  function steerDrop(event) {
    if (oneDrop.busy) {
      handleKeydown(event);
    }
  }
  function attachIframeListeners() {
    iframes.forEach((iframe, index) => {
      try {
        if (iframe.contentWindow) {
            finger.hold(iframe.contentWindow);
          iframe.contentWindow.addEventListener('contextmenu', blockEvent, {
            capture: true,
          });
          iframe.contentWindow.addEventListener('keydown', blockDevtoolsShortcuts, {
            capture: true,
          });
          iframe.contentWindow.addEventListener('dragstart', (event) => event.preventDefault(), {
            capture: true,
          });
          if (iframe.contentDocument) {
            iframe.contentDocument.addEventListener('contextmenu', blockEvent, {
              capture: true,
            });
            iframe.contentDocument.addEventListener('keydown', blockDevtoolsShortcuts, {
              capture: true,
            });
          }
          iframe.contentWindow.addEventListener('mousemove', handleUserActivity, {
            passive: true,
          });
          iframe.contentWindow.addEventListener('pointermove', handleUserActivity, {
            passive: true,
          });
          iframe.contentWindow.addEventListener('touchstart', handleUserActivity, {
            passive: true,
          });
          iframe.contentWindow.addEventListener('click', handleUserActivity, {
            passive: true,
          });
          iframe.contentWindow.addEventListener('pointermove', brushDew, {
            passive: true,
          });
          iframe.contentWindow.addEventListener('wheel', followWheel, {
            capture: true,
            passive: true,
          });
          if (index !== 1) {
            iframe.contentWindow.addEventListener('keydown', steerDrop);
            iframe.contentWindow.addEventListener('wheel', pushVoyage, {
              passive: true,
            });
          }
          if (index === 1) {
            iframe.contentWindow.addEventListener('wheel', handleWheel, {
              passive: true,
            });
            iframe.contentWindow.addEventListener('keydown', handleKeydown);
          }
        }
      } catch {}
    });
  }
  iframes.forEach((iframe) => {
    iframe.addEventListener('load', attachIframeListeners);
  });
  attachIframeListeners();
  stations.forEach((station) => {
    station.addEventListener('click', () => {
      station.blur(); // the keys go on belonging to the worlds
      if (isTransitioning) {
        return;
      }
      const targetIndex = parseInt(station.getAttribute('data-section'), 10);
      if (!isNaN(targetIndex)) {
        goToBiome(targetIndex);
      }
    });
  });
  window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'NAVIGATE_BIOME') {
      if (event.data.direction === 'up' && currentBiome === 2 && oneDrop.scroll(-120)) {
        return; // the wheel turns the story back
      }
      if (event.data.direction === 'up') {
        goToPreviousBiome();
      } else if (event.data.direction === 'down') {
        goToNextBiome();
      }
    }
    if (event.data && event.data.type === 'STORY_PROGRESS') {
      storyProgress = event.data.progress * 0.4;
      voyage.frost(event.data.frost || 0);
      if (currentBiome === 0 && !isTransitioning) {
        meterProgress = storyProgress;
        dew.at(2 * meterProgress, 0);
      }
    }
    if (event.data && event.data.type === 'BIOME_LOAD_PROGRESS') {
      const biome = event.data.biome;
      if (biomeLoadStatus[biome]) {
        biomeLoadStatus[biome].progress = event.data.progress;
        updateMasterProgress();
      }
    }
    if (event.data && event.data.type === 'BIOME_LOAD_COMPLETE') {
      const biome = event.data.biome;
      if (biomeLoadStatus[biome]) {
        biomeLoadStatus[biome].loaded = true;
        biomeLoadStatus[biome].progress = 100;
        updateMasterProgress();
      }
    }
  });
  const socialContainer = document.getElementById('social-handles-container');
  const socialAnchor = document.getElementById('social-wall-anchor');
  const githubVine = document.getElementById('vine-github');
  const linkedinVine = document.getElementById('vine-linkedin');
  const githubIcon = document.getElementById('social-icon-github');
  const linkedinIcon = document.getElementById('social-icon-linkedin');
  let socialTimeline = null;
  let socialIdleTimer = null;
  let hasEntered = false;
  function hideSocialsWhenIdle() {
    if (!(!socialTimeline || currentBiome !== 0 || !hasEntered || isTransitioning)) {
      if (socialIdleTimer) {
        socialIdleTimer.kill();
      }
      socialTimeline.timeScale(1.4).reverse();
    }
  }
  function restartSocialIdleTimer() {
    if (socialIdleTimer) {
      socialIdleTimer.kill();
    }
    if (currentBiome === 0 && hasEntered) {
      socialIdleTimer = gsap.delayedCall(3, fingers ? () => {} : hideSocialsWhenIdle);
    }
  }
  function handleUserActivity() {
    if (!(!socialTimeline || currentBiome !== 0 || !hasEntered || isTransitioning)) {
      if (socialIdleTimer) {
        socialIdleTimer.kill();
      }
      if (socialTimeline.reversed() || socialTimeline.progress() < 1) {
        socialContainer.classList.remove('hidden-biome');
        socialContainer.classList.add('in-jungle');
        socialTimeline.timeScale(1.2).play();
      } else {
        restartSocialIdleTimer();
      }
    }
  }
  function initSocialHandles() {
    if (!socialContainer || !githubVine || !linkedinVine) {
      return;
    }
    const githubLength = githubVine.getTotalLength ? githubVine.getTotalLength() : 380;
    const linkedinLength = linkedinVine.getTotalLength ? linkedinVine.getTotalLength() : 380;
    const githubStrokes = [githubVine, ...addVineHalo(githubVine, ['#ffffff', 0.85], ['#ffffff', 0.5])];
    const linkedinStrokes = [linkedinVine, ...addVineHalo(linkedinVine, ['#0a66c2', 0.9], ['#38bdf8', 0.7])];
    gsap.set(githubStrokes, {
      strokeDasharray: `${githubLength} ${githubLength + 60}`, // a gap longer than the vine: no stray dot at its tip
      strokeDashoffset: githubLength + 30,
    });
    gsap.set(linkedinStrokes, {
      strokeDasharray: `${linkedinLength} ${linkedinLength + 60}`, // a gap longer than the vine: no stray dot at its tip
      strokeDashoffset: linkedinLength + 30,
    });
    gsap.set([githubIcon, linkedinIcon], {
      opacity: 0,
      scale: 0.5,
      y: -6,
    });
    gsap.set(socialAnchor, {
      opacity: 0,
    });
    socialTimeline = gsap.timeline({
      paused: true,
      onUpdate: () => {
        const progress = socialTimeline.progress();
        socialContainer.classList.toggle('vines-moving', progress > 0 && progress < 1);
      },
      onComplete: () => {
        restartSocialIdleTimer();
      },
    });
    socialTimeline
      .to(
        socialAnchor,
        {
          opacity: 1,
          duration: 0.35,
          ease: 'power1.out',
        },
        0,
      )
      .to(
        [githubIcon, linkedinIcon],
        {
          opacity: 0.95,
          scale: 1,
          y: 0,
          duration: 0.6,
          stagger: 0.1,
          ease: 'power2.out',
        },
        0.1,
      )
      .to(
        githubStrokes,
        {
          strokeDashoffset: 0,
          duration: 1.8,
          ease: 'power2.inOut',
        },
        0.2,
      )
      .to(
        linkedinStrokes,
        {
          strokeDashoffset: 0,
          duration: 1.9,
          ease: 'power2.inOut',
        },
        0.3,
      )
      .to(
        [githubIcon, linkedinIcon],
        {
          scale: 1.15,
          opacity: 1,
          duration: 0.25,
          yoyo: true,
          repeat: 1,
          ease: 'power2.out',
        },
        2,
      );
    ['mousemove', 'pointermove', 'touchstart', 'keydown', 'wheel', 'click'].forEach((eventName) => {
      window.addEventListener(eventName, handleUserActivity, {
        passive: true,
      });
    });
    [githubIcon, linkedinIcon].forEach((icon) => {
      if (icon) {
        icon.addEventListener('mouseenter', () => {
          if (socialIdleTimer) {
            socialIdleTimer.kill();
          }
          if (socialTimeline && (socialTimeline.reversed() || socialTimeline.progress() < 1)) {
            socialTimeline.timeScale(1.2).play();
          }
        });
        icon.addEventListener('mouseleave', () => {
          restartSocialIdleTimer();
        });
      }
    });
  }
  function showSocials() {
    if (socialContainer) {
      socialContainer.classList.remove('hidden-biome');
      socialContainer.classList.add('in-jungle');
      if (socialTimeline && (socialTimeline.reversed() || socialTimeline.progress() === 0)) {
        socialTimeline.timeScale(1).play();
      }
    }
  }
  function hideSocials() {
    if (socialContainer) {
      socialContainer.classList.remove('in-jungle');
      socialContainer.classList.add('hidden-biome');
      if (socialIdleTimer) {
        socialIdleTimer.kill();
      }
      if (socialTimeline) {
        socialTimeline.timeScale(1.5).reverse();
      }
    }
  }
  initSocialHandles();
  if (enterBtn) {
    enterBtn.addEventListener('click', () => {
      preloader.classList.add('fade-out');
      voyage.sound.unlock();
      iframes.forEach((iframe) => {
        iframe.contentWindow.postMessage('INIT_AUDIO', '*');
      });
      iframes[0].classList.add('active');
      setBiomeAwake(iframes[0], true);
      iframes[0].contentWindow.postMessage('ENTER_SCENE', '*');
      for (let i = 1; i < iframes.length; i++) {
        iframes[i].classList.remove('active');
        setBiomeAwake(iframes[i], false);
      }
      setTimeout(() => {
        attachIframeListeners();
        updateStations(0);
      }, 50);
      setTimeout(() => {
        hasEntered = true;
        if (iframes[0] && iframes[0].contentWindow) {
          iframes[0].contentWindow.postMessage('ENTER_SCENE', '*');
        }
        showSocials();
      }, 800);
      setTimeout(() => {
        dew.show(true);
        if (!isTransitioning && currentBiome === 0) { // it introduces itself, until the first title needs the room
          openDew();
          dewCloses = setTimeout(() => dew.travelling(false), 3400);
        }
      }, 2200);
    });
  }
  // The tab icon plays edit.mp4 at 15 frames per second. Reading frames from a playing video stalls the
  // GPU for up to 70 ms each time, so the 32x32 frames are stored in one image and only flipped through here.
  function initVideoFavicon(framesSrc, frameCount) {
    const favicon = document.getElementById('app-favicon') || document.querySelector("link[rel*='icon']");
    if (!favicon) {
      return;
    }
    const sheet = new Image();
    sheet.onload = () => {
      const columns = sheet.width / 32;
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const context = canvas.getContext('2d', {
        willReadFrequently: true,
      });
      const frames = [];
      let index = 0;
      setInterval(() => {
        if (document.hidden || isTransitioning) {
          return;
        }
        if (!frames[index]) {
          context.drawImage(sheet, -(index % columns) * 32, -Math.floor(index / columns) * 32);
          frames[index] = canvas.toDataURL('image/png');
        }
        favicon.href = frames[index];
        index = (index + 1) % frameCount;
      }, 1000 / 15);
    };
    sheet.src = framesSrc;
  }
  initVideoFavicon('/favicon-frames.png', 185);
});
