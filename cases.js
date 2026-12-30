/**
 * Case-study interactive controls:
 *  - Kashmir 2025 animated timeline with Play/Pause, Replay, Next, and direct click
 *  - IndiGo Dec 2025 distance-slab explorer
 */
(function () {
  'use strict';

  // ---- Timeline Replay (kashmir.html & indigo.html) ----
  const timeline = document.querySelector('[data-timeline]');
  if (timeline) {
    const items = Array.from(timeline.querySelectorAll('.tl-item'));
    const btnPlay = document.getElementById('tl-play');
    const btnReplay = document.getElementById('tl-replay');
    const btnStep = document.getElementById('tl-step');
    const btnShowAll = document.getElementById('tl-all');
    const progressEl = document.getElementById('tl-progress');
    const liveEl = document.getElementById('tl-live');

    let currentIdx = items.length - 1;
    let timer = null;

    function updateView(idx, announce) {
      currentIdx = Math.max(0, Math.min(items.length - 1, idx));
      items.forEach((item, i) => {
        item.classList.toggle('is-reached', i <= currentIdx);
        item.classList.toggle('is-current', i === currentIdx);
      });
      if (progressEl) {
        progressEl.textContent = `Step ${currentIdx + 1} of ${items.length}`;
      }
      if (announce && liveEl) {
        const title = items[currentIdx].querySelector('.tl-title');
        const date = items[currentIdx].querySelector('.tl-date');
        liveEl.textContent = `${date ? date.textContent + ': ' : ''}${title ? title.textContent : ''}`;
      }
    }

    function stopTimer() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (btnPlay) btnPlay.textContent = 'Play';
    }

    function startPlayback(fromStart) {
      stopTimer();
      if (fromStart || currentIdx >= items.length - 1) {
        updateView(0, true);
      }
      if (btnPlay) btnPlay.textContent = 'Pause';
      timer = setInterval(() => {
        if (currentIdx < items.length - 1) {
          updateView(currentIdx + 1, true);
        } else {
          stopTimer();
        }
      }, 2200);
    }

    if (btnPlay) {
      btnPlay.addEventListener('click', () => {
        if (timer) stopTimer();
        else startPlayback(false);
      });
    }
    if (btnReplay) {
      btnReplay.addEventListener('click', () => startPlayback(true));
    }
    if (btnStep) {
      btnStep.addEventListener('click', () => {
        stopTimer();
        updateView(currentIdx < items.length - 1 ? currentIdx + 1 : 0, true);
      });
    }
    if (btnShowAll) {
      btnShowAll.addEventListener('click', () => {
        stopTimer();
        updateView(items.length - 1, true);
      });
    }

    items.forEach((item, i) => {
      const box = item.querySelector('.tl-box');
      if (box) {
        box.setAttribute('tabindex', '0');
        box.setAttribute('role', 'button');
        box.addEventListener('click', () => {
          stopTimer();
          updateView(i, true);
        });
        box.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            stopTimer();
            updateView(i, true);
          }
        });
      }
    });

    // Show full timeline by default so nothing is hidden without clicking,
    // while "Replay timeline" resets to Step 1 and animates step by step.
    updateView(items.length - 1, false);
  }

  // ---- IndiGo distance-slab explorer ----
  const slabCards = Array.from(document.querySelectorAll('.slab-card'));
  const slabDetail = document.getElementById('slab-detail');
  if (slabCards.length && slabDetail) {
    slabCards.forEach((card) => {
      card.addEventListener('click', () => {
        slabCards.forEach((c) => c.setAttribute('aria-pressed', 'false'));
        card.setAttribute('aria-pressed', 'true');
        slabDetail.innerHTML = card.dataset.detail || '';
      });
    });
  }
})();
