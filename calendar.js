(() => {
  const $ = (id) => document.getElementById(id);
  $("recipient").textContent = CALENDAR_CONFIG.recipient;
  $("sender").textContent = CALENDAR_CONFIG.sender;
  $("who").options[0].textContent = CALENDAR_CONFIG.recipient;
  if (!window.supabase) {
    $("login-error").textContent =
      "Could not load the calendar connection. Check your internet connection and reload.";
    return;
  }
  const client = window.supabase.createClient(
    CALENDAR_CONFIG.url,
    CALENDAR_CONFIG.key,
  );
  const dialog = $("surprise"),
    content = $("dialog-content");
  let user = null,
    role = null,
    days = [],
    opens = [];
  let previewDate = "";
  const previewedDays = new Set();
  const previewPhotos = [];
  const spotifyPreviews = new Map();
  const wordSearchFound = { organiser: new Map(), partner: new Map() };
  const dayFiveSolved = { organiser: false, partner: false };
  const dayElevenGuesses = { organiser: [], partner: [] };
  const dayTwelveProgress = {
    organiser: { choices: [null, null], complete: false },
    partner: { choices: [null, null], complete: false },
  };
  const birthdayProgress = { organiser: {}, partner: {} };
  let dayThirteenKeyStatus = null;
  let dayThirteenKeyTimer = null;
  let changingDayThirteenKey = false;
  let dayThirteenKeyRevision = 0;
  const adventRatingSeen = new Set();
  const daySevenSolved = { organiser: false, partner: false };
  const dayTenScratched = { organiser: new Set(), partner: new Set() };
  const daySeventeenScratched = { organiser: new Set(), partner: new Set() };
  let scratchPageScroll = null;
  const wordSearchRows = ["UYUOYYUSCMR", "HLORZAKDMPI", "NLZHSHARODH", "IOOOETMHARE", "ZHYZCLDIULL", "HEPLMYSHALO", "TEIVVYRINLC", "RTIILUTNIYV", "DAHCHLHMSPN", "UKIHDHEHZDT", "PSIZADCINIS"];
  const wordSearchWords = ["RUHRUH", "DAISY", "HOLLY", "IVY", "SKATE", "MILO"];
  let spotifyApiPromise = null;
  const spotifyControllers = new Map();
  const spotifyPlaying = new Set();
  const spotifyRequests = new WeakMap();

  function loadSpotifyApi() {
    if (!spotifyApiPromise) {
      spotifyApiPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const timeout = setTimeout(() => reject(new Error("Spotify API timed out")), 8000);
        window.onSpotifyIframeApiReady = (api) => {
          clearTimeout(timeout);
          resolve(api);
        };
        script.onerror = () => {
          clearTimeout(timeout);
          reject(new Error("Spotify API unavailable"));
        };
        script.src = "https://open.spotify.com/embed/iframe-api/v1";
        document.head.append(script);
      }).catch((error) => {
        spotifyApiPromise = null;
        throw error;
      });
    }
    return spotifyApiPromise;
  }

  function makeMusicAnimation() {
    return $("music-notes");
  }

  function makeVoiceTape(audio) {
    const tape = node("div", "voice-tape");
    tape.setAttribute("aria-hidden", "true");
    const label = node("div", "voice-tape-label", "a little note for you");
    const tapeWindow = node("div", "voice-tape-window");
    const left = node("span", "voice-tape-reel");
    const right = node("span", "voice-tape-reel");
    tapeWindow.append(left, node("span", "voice-tape-band"), right);
    tape.append(label, tapeWindow, node("div", "voice-tape-base"));
    const setPlaying = (playing) => {
      tape.classList.toggle("is-playing", playing);
      $("voice-waves").classList.toggle("is-playing", playing);
    };
    audio.addEventListener("playing", () => setPlaying(true));
    for (const event of ["pause", "ended", "error"]) {
      audio.addEventListener(event, () => setPlaying(false));
    }
    return tape;
  }

  function disposeSpotifyPlayers(container = null) {
    for (const [slot, controller] of spotifyControllers) {
      if (container && !container.contains(slot)) continue;
      spotifyRequests.delete(slot);
      spotifyPlaying.delete(controller);
      spotifyControllers.delete(slot);
      controller.destroy();
    }
    $("music-notes").classList.toggle("is-playing", spotifyPlaying.size > 0);
  }

  function showSpotifyPlayer(slot, url, title, visual) {
    const previous = spotifyControllers.get(slot);
    if (previous) {
      spotifyPlaying.delete(previous);
      spotifyControllers.delete(slot);
      previous.destroy();
      visual.classList.toggle("is-playing", spotifyPlaying.size > 0);
    }
    const request = {};
    spotifyRequests.set(slot, request);
    const isCurrent = () => spotifyRequests.get(slot) === request && slot.isConnected && dialog.open;
    const fallback = () => {
      if (!isCurrent()) return;
      const player = node("iframe", "spotify-embed");
      player.src = url.replace("open.spotify.com/", "open.spotify.com/embed/");
      player.title = `Spotify player: ${title}`;
      player.loading = "lazy";
      player.setAttribute("allow", "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture");
      player.setAttribute("allowfullscreen", "");
      slot.replaceChildren(player);
    };
    loadSpotifyApi().then((api) => {
      if (!isCurrent()) return;
      const target = node("div");
      slot.replaceChildren(target);
      api.createController(target, { url, width: "100%", height: 152 }, (controller) => {
        if (!isCurrent()) {
          controller.destroy();
          return;
        }
        spotifyControllers.set(slot, controller);
        controller.addListener("playback_started", () => {
          if (!isCurrent()) return;
          spotifyPlaying.add(controller);
          visual.classList.add("is-playing");
        });
        controller.addListener("playback_update", (event) => {
          if (!event.data || typeof event.data.isPaused !== "boolean") return;
          if (!isCurrent()) return;
          // Buffering can briefly change at startup without the user pausing.
          if (event.data.isBuffering) return;
          if (event.data.isPaused) spotifyPlaying.delete(controller);
          else spotifyPlaying.add(controller);
          visual.classList.toggle("is-playing", spotifyPlaying.size > 0);
        });
      });
    }).catch(fallback);
  }
  function spotifyItemUrl(link) {
    try {
      if (typeof link !== "string") return null;
      const uri = link.trim().match(/^spotify:(track|album|playlist|episode|show|artist):([a-zA-Z0-9]{22})$/i);
      if (uri) return `https://open.spotify.com/${uri[1].toLowerCase()}/${uri[2]}`;
      const url = new URL(link.trim());
      if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return null;
      const match = url.pathname.match(
        /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([a-zA-Z0-9]{22})\/?$/i,
      );
      return match ? `https://open.spotify.com/${match[1].toLowerCase()}/${match[2]}` : null;
    } catch {
      return null;
    }
  }
  function getSpotifyPreview(link) {
    let itemUrl = spotifyItemUrl(link);
    if (!itemUrl) {
      try {
        const shortLink = new URL(link.trim());
        if (shortLink.protocol === "https:" && shortLink.hostname === "spotify.link") {
          itemUrl = shortLink.href;
        }
      } catch {
        return Promise.resolve(null);
      }
    }
    if (!itemUrl) return Promise.resolve(null);
    if (!spotifyPreviews.has(itemUrl)) {
      const endpoint = `https://open.spotify.com/oembed?url=${encodeURIComponent(itemUrl)}`;
      const request = fetch(endpoint)
        .then((response) => {
          if (!response.ok) throw new Error("Spotify preview unavailable");
          return response.json();
        })
        .catch(() => {
          spotifyPreviews.delete(itemUrl);
          return null;
        });
      spotifyPreviews.set(itemUrl, request);
    }
    return spotifyPreviews.get(itemUrl);
  }
  function clearPreviewPhotos() {
    for (const url of previewPhotos) URL.revokeObjectURL(url);
    previewPhotos.length = 0;
  }
  const londonDate = (date) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(date);
    const get = (type) => parts.find((part) => part.type === type).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  };
  const icons = {
    image: "♡",
    video: "▶",
    song: "♫",
    gift: "🎁",
    voucher: "☕",
    poem: "✎",
    message: "✉",
  };
  const wrappingStyles = ["gift-green", "gift-stripe", "gift-navy", "gift-blue", "gift-red"];
  const wrappingOverrides = {
    7: "gift-red", 9: "gift-green", 10: "gift-blue",
    11: "gift-stripe", 12: "gift-green",
  };
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  let doorOpening = false;
  function sparkleDoor(door) {
    const rect = door.getBoundingClientRect();
    const burst = node("span", "door-sparkle-burst");
    burst.setAttribute("aria-hidden", "true");
    burst.style.left = `${rect.left + rect.width / 2}px`;
    burst.style.top = `${rect.top + rect.height / 2}px`;
    for (let i = 0; i < 10; i++) {
      const sparkle = node("span", "door-sparkle", i % 3 === 0 ? "✦" : "✧");
      const angle = (Math.PI * 2 * i) / 10;
      const distance = i % 2 === 0 ? 70 : 48;
      sparkle.style.setProperty("--sparkle-x", `${Math.cos(angle) * distance}px`);
      sparkle.style.setProperty("--sparkle-y", `${Math.sin(angle) * distance}px`);
      burst.append(sparkle);
    }
    document.body.append(burst);
    setTimeout(() => burst.remove(), 600);
  }
  function showError(e) {
    $("app-notice").textContent =
      e?.message || "Something went wrong. Please try again.";
  }
  async function init(session) {
    $("login-error").textContent = "";
    clearTimeout(dayThirteenKeyTimer);
    dayThirteenKeyStatus = null;
    changingDayThirteenKey = false;
    dayThirteenKeyRevision++;
    if (!session) {
      user = null;
      role = null;
      previewDate = "";
      previewedDays.clear();
      clearPreviewPhotos();
      $("calendar").replaceChildren();
      $("day-13-drag-key")?.remove();
      $("preview-date").value = "";
      $("login").hidden = false;
      $("app").hidden = true;
      return;
    }
    user = session.user;
    const result = await client.rpc("my_calendar_role");
    if (result.error || !result.data) {
      await client.auth.signOut();
      $("login-error").textContent =
        "This account is not yet authorised for the calendar. Check the setup instructions.";
      return;
    }
    role = result.data;
    $("login").hidden = true;
    $("app").hidden = false;
    $("preview-controls").hidden = role !== "organiser";
    $("view-label").textContent =
      role === "organiser" ? "ORGANISER VIEW" : "A LITTLE SOMETHING FOR YOU";
    await refresh();
    pollDayThirteenKey(user);
  }
  async function refresh() {
    const [d, o] = await Promise.all([
      client.from("calendar_days").select("*").order("day"),
      client.from("calendar_opens").select("*"),
    ]);
    const err = d.error || o.error;
    if (err) {
      showError(err);
      return;
    }
    days = d.data;
    opens = o.data;
    render();
    if (role === "organiser") showPartnerRating();
  }

  async function pollDayThirteenKey(account) {
    if (!account || user !== account) return;
    const revision = dayThirteenKeyRevision;
    const isCurrent = () => user === account && revision === dayThirteenKeyRevision && !changingDayThirteenKey;
    try {
      if (document.hidden || changingDayThirteenKey) return;
      const result = await client.rpc("day_thirteen_key_status");
      if (!isCurrent() || (result.error && dayThirteenKeyStatus !== null)) return;
      const status = result.error ? "unavailable" : result.data;
      if (role === "partner" && status === "key" && !days.some((day) => day.day === 13)) {
        const entry = await client.from("calendar_days").select("*").eq("day", 13).maybeSingle();
        if (!isCurrent() || entry.error || !entry.data) return;
        days = [...days.filter((day) => day.day !== 13), entry.data];
      }
      if (dayThirteenKeyStatus !== status) {
        dayThirteenKeyStatus = status;
        if (role === "partner" && status !== "key") {
          days = days.filter((day) => day.day !== 13);
          if (dialog.open && content.dataset.requiresDayThirteenKey === "true") dialog.close();
        }
        render();
      }
    } catch {
      // Retry on the next poll if the connection drops.
    } finally {
      if (user === account) {
        dayThirteenKeyTimer = setTimeout(() => pollDayThirteenKey(account), 4000);
      }
    }
  }

  function renderOrganiserKeyControl() {
    const button = $("toggle-day-13-key");
    const keyOn = dayThirteenKeyStatus === "key";
    button.disabled = changingDayThirteenKey || (!keyOn && dayThirteenKeyStatus !== "locked");
    button.setAttribute("aria-checked", String(keyOn));
    button.querySelector("span").textContent = keyOn ? "On" : "Off";
    const messages = {
      before_date: "The switch is available on 13 December.",
      locked: "Day 13 is locked.",
      key: "Christopher can open day 13 while the key is on.",
      unavailable: "The key controls are unavailable. Check the day 13 setup.",
    };
    $("day-13-key-status").textContent = changingDayThirteenKey
      ? "Updating the key…"
      : messages[dayThirteenKeyStatus] || "Checking the lock…";
  }

  function makeDraggableDayThirteenKey(lock, onUnlock) {
    const key = node("button", "door day-13-key-pickup");
    key.id = "day-13-key";
    key.type = "button";
    key.setAttribute("aria-label", "Your day 13 key. Drag to door 13, or tap to pick it up.");
    key.setAttribute("aria-pressed", "false");
    const icon = node("span", "day-13-lock-icon", "🗝️");
    icon.setAttribute("aria-hidden", "true");
    const label = node("span", "day-13-pickup-caption", "Drag or tap");
    const caption = lock.querySelector(".day-13-lock-caption");
    const lockLabel = lock.getAttribute("aria-label") || "Day 13, drop your key here";
    key.append(icon, label);

    let pickedUp = false;
    let pointer = null;
    let ghost = null;
    let moved = false;

    function pickUp() {
      pickedUp = true;
      key.setAttribute("aria-pressed", "true");
      label.textContent = "Key selected";
      caption.textContent = "Tap lock";
      lock.classList.add("day-13-key-target");
      lock.setAttribute("aria-label", "Use your key to open day 13");
      lock.focus({ preventScroll: true });
    }
    function overLock(event) {
      const rect = lock.getBoundingClientRect();
      return event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
    }
    function finishDrag() {
      ghost?.remove();
      ghost = null;
      pointer = null;
      lock.classList.toggle("day-13-key-target", pickedUp);
    }
    async function unlock() {
      if (key.disabled || !key.isConnected) return;
      key.disabled = true;
      pickedUp = false;
      key.setAttribute("aria-pressed", "false");
      label.textContent = "Drag or tap";
      lock.classList.remove("day-13-key-target");
      lock.setAttribute("aria-label", lockLabel);
      caption.textContent = "Unlocked!";
      try {
        await onUnlock();
      } catch (error) {
        showError(error);
      } finally {
        if (key.isConnected) {
          key.disabled = false;
          caption.textContent = "Drop key";
        }
      }
    }
    lock.addEventListener("click", () => {
      if (!key.isConnected) return;
      if (pickedUp) unlock();
      else {
        key.focus({ preventScroll: true });
      }
    });
    key.addEventListener("click", (event) => {
      if (!moved || event.detail === 0) pickUp();
    });
    key.addEventListener("pointerdown", (event) => {
      if (pointer || event.button !== 0) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      moved = false;
      key.setPointerCapture(event.pointerId);
    });
    key.addEventListener("pointermove", (event) => {
      if (pointer?.id !== event.pointerId) return;
      if (!ghost) {
        if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8) return;
        moved = true;
        ghost = node("span", "day-13-drag-key", "🗝️");
        ghost.id = "day-13-drag-key";
        ghost.setAttribute("aria-hidden", "true");
        document.body.append(ghost);
      }
      ghost.style.left = `${event.clientX}px`;
      ghost.style.top = `${event.clientY}px`;
      lock.classList.toggle("day-13-key-target", overLock(event));
    });
    key.addEventListener("pointerup", (event) => {
      if (pointer?.id !== event.pointerId) return;
      const dropped = moved && overLock(event);
      finishDrag();
      if (dropped) unlock();
    });
    for (const event of ["pointercancel", "lostpointercapture"]) {
      key.addEventListener(event, (event) => {
        if (pointer?.id === event.pointerId) finishDrag();
      });
    }
    return key;
  }

  function render() {
    $("app-notice").textContent = "";
    const waiting = role === "organiser" ? days.filter((entry) => {
      const available = previewDate
        ? londonDate(new Date(entry.unlock_at)) <= previewDate
        : new Date(entry.unlock_at) <= new Date();
      return available && !previewedDays.has(entry.day);
    }).length : 0;
    $("progress").textContent = role === "organiser"
      ? `${previewedDays.size} doors previewed · ${waiting} ready in preview`
      : `${opens.length} of 25 little surprises opened`;
    if (role === "organiser") {
      renderOrganiserKeyControl();
      $("real-progress").textContent = `${CALENDAR_CONFIG.recipient} has opened ${opens.length} of 25 doors.`;
      $("preview-status").textContent = previewDate
        ? `Previewing ${new Date(`${previewDate}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "long", year: "numeric" })}. Future doors are locked in this preview.`
        : "Using the real date. You can still preview any door; choose a pretend date to test locked doors.";
    }
    const calendar = $("calendar");
    const keyWaiting = dialog.open && content.querySelector(".day-13-waiting");
    if (keyWaiting) {
      const keyOn = dayThirteenKeyStatus === "key";
      keyWaiting.querySelector("h2").textContent = keyOn ? "Your Day 13 key is here! 🗝️" : "Day 13 is locked 🔒";
      keyWaiting.querySelector("p").textContent = keyOn
        ? "Drag your key onto door 13. You can also tap the key, then the lock."
        : "I’ll send you the key when we’re on a call so we can open it together ♡";
      keyWaiting.querySelector("button").hidden = !keyOn;
    }
    let birthdayUnlocked = false;
    for (let day = 1; day <= 25; day++) {
      const needsKey = day === 13 && role === "partner" && dayThirteenKeyStatus !== "key";
      const entry = days.find((x) => x.day === day),
        available =
          !!entry && !needsKey &&
          (role === "partner" || (previewDate
            ? londonDate(new Date(entry.unlock_at)) <= previewDate
            : new Date(entry.unlock_at) <= new Date())),
        opened = !!entry && !needsKey && (role === "organiser"
          ? previewedDays.has(day) && (!previewDate || available)
          : opens.some((x) => x.day === day));
      const hasKey = day === 13 && role === "partner" && available;
      const signature = JSON.stringify([role, available, opened, entry, needsKey]);
      if (day === 13) birthdayUnlocked = opened;
      const existing = calendar.querySelector(`[data-day="${day}"]`);
      if (existing?.dataset.signature === signature) continue;
      const b = node("button", "door");
      b.dataset.day = day;
      b.dataset.signature = signature;
      b.type = "button";
      b.classList.add(wrappingOverrides[day] || wrappingStyles[(day - 1) % wrappingStyles.length]);
      if ([2, 10, 13, 15, 22].includes(day)) b.classList.add("wide");
      if ([4, 11, 18].includes(day)) b.classList.add("tall");
      if ([7, 14, 16, 25].includes(day)) b.classList.add("large");
      if (available && !opened) b.classList.add("available");
      if (opened) b.classList.add("opened");
      b.setAttribute(
        "aria-label",
        `December ${day}: ${needsKey ? "locked, waiting for your key" : hasKey ? "use your key" : opened ? "opened" : available ? "ready to open" : "not yet available"}`,
      );
      b.append(node("span", "number", String(day)));
      if ((needsKey || hasKey) && !opened) {
        b.classList.add("day-13-key-tile");
        const label = node("span", "day-13-lock-label");
        const icon = node("span", "day-13-lock-icon", "🔒");
        icon.setAttribute("aria-hidden", "true");
        label.append(icon, node("span", "day-13-lock-caption", needsKey ? "Locked" : "Drop key"));
        b.append(label);
        if (hasKey) b.classList.add("day-13-key-ready");
      } else if (!opened) {
        b.append(node("span", "knob"));
        if (b.classList.contains("gift-green")) {
          const bow = node("span", "gift-bow");
          bow.setAttribute("aria-hidden", "true");
          bow.style.animationDelay = `${-((day * 1.3) % 7)}s`;
          bow.append(node("span", "gift-bow-knot"));
          b.append(bow);
        }
      } else {
        if (day === 20) {
          const label = node("span", "door-label baking-tile-label");
          const scene = node("span", "baking-tile-scene");
          scene.setAttribute("aria-hidden", "true");
          const scale = node("span", "baking-tile-scale");
          scale.append(node("span", "baking-tile-display", "0 g"));
          scene.append(node("span", "baking-tile-apple", "🍎"), node("span", "baking-tile-bowl"), scale);
          label.append(scene, node("span", "", entry?.title || "A little baking challenge"));
          b.append(label);
        } else if (day === 8) {
          const label = node("span", "door-label voice-tile-label");
          const tape = node("span", "voice-tile-tape");
          tape.setAttribute("aria-hidden", "true");
          const window = node("span", "voice-tile-window");
          window.append(node("span", "voice-tile-reel"), node("span", "voice-tile-reel"));
          tape.append(node("span", "voice-tile-strip"), window);
          label.append(tape, node("span", "", entry?.title || "A voice note"));
          b.append(label);
        } else if (day === 24) {
          b.classList.add("village-tile");
          const scene = node("span", "village-tile-scene");
          scene.setAttribute("aria-hidden", "true");
          scene.append(node("span", "village-tile-moon"));
          const houses = node("span", "village-tile-houses");
          for (let i = 0; i < 5; i++) {
            const house = node("span", "village-tile-house");
            house.append(node("span", "village-tile-door", "✧"));
            houses.append(house);
          }
          scene.append(houses);
          b.append(scene);
        } else if (day === 3 || day === 16) {
          const label = node("span", "door-label");
          label.append(
            node("span", "icon", day === 3 ? "✦" : "🚚"),
            node("span", "", day === 3 ? "A little word search" : "Special delivery"),
          );
          b.append(label);
          const image = new Image();
          image.onload = () => {
            if (!b.isConnected) return;
            b.style.backgroundImage = `url(${JSON.stringify(image.src)})`;
            b.classList.add("has-image");
            if (day === 16) {
              const title = node("span", "day-16-image-title", entry.title?.trim() || "Special delivery");
              Object.assign(title.style, {
                position: "absolute",
                display: "block",
                zIndex: "3",
                top: "67%",
                left: "10%",
                right: "10%",
                color: "#fff8e8",
                font: "700 .9rem/1.15 Georgia, serif",
                textAlign: "center",
                textShadow: "0 1px 4px #1e1115, 0 1px 2px #1e1115",
              });
              b.append(title);
            }
          };
          signed(`surprises/${day}/thumbnail.png`)
            .then((url) => { image.src = url; })
            .catch(() => {});
        } else if (day === 12) {
          const label = node("span", "door-label");
          label.append(node("span", "icon", "✧"), node("span", "", "Spot the original"));
          b.append(label);
        } else if (day === 5) {
          const label = node("span", "door-label");
          label.append(node("span", "icon", "✧"), node("span", "", "Crack the code"));
          b.append(label);
        } else if (entry?.type === "song") {
          b.classList.add("song-tile");
          const card = node("span", "song-card");
          const cover = node("span", "song-cover", "♫");
          const details = node("span", "song-details");
          const title = node("span", "song-title", entry.title || "A song for you");
          details.append(node("span", "song-kicker", "A LITTLE LISTEN"), title,
            node("span", "song-source", entry.spotify_url ? "SPOTIFY · TAP TO PLAY" : "TAP TO LISTEN"));
          card.append(cover, details);
          b.append(card);
          if (entry.spotify_url) {
            getSpotifyPreview(entry.spotify_url).then((preview) => {
              if (!preview) return;
              if (preview.title) {
                title.textContent = preview.title;
                b.setAttribute("aria-label", `December ${day}: opened, ${preview.title}`);
              }
              try {
                const art = new URL(preview.thumbnail_url);
                const isSpotifyArtwork = art.hostname === "i.scdn.co"
                  || art.hostname === "mosaic.scdn.co"
                  || art.hostname.endsWith(".spotifycdn.com");
                if (art.protocol !== "https:" || !isSpotifyArtwork) return;
                const image = node("img", "song-artwork");
                image.alt = "";
                image.loading = "lazy";
                image.addEventListener("load", () => {
                  b.style.backgroundImage = `url(${JSON.stringify(art.href)})`;
                  b.classList.add("has-song-art");
                });
                image.addEventListener("error", () => image.remove());
                image.src = art.href;
                cover.append(image);
              } catch {
                // Keep the illustrated music note if Spotify has no artwork.
              }
            });
          }
        } else if (entry?.type === "video") {
          b.classList.add("video-tile");
          b.setAttribute("aria-label", `December ${day}: opened, ${entry.title || "video"}`);
          if (day === 2 || entry.media_path) {
            const thumbnail = node("video", "video-thumbnail");
            const poster = node("img", "video-thumbnail video-poster");
            poster.alt = "";
            poster.setAttribute("aria-hidden", "true");
            thumbnail.muted = true;
            thumbnail.playsInline = true;
            thumbnail.preload = "metadata";
            thumbnail.tabIndex = -1;
            thumbnail.setAttribute("aria-hidden", "true");
            thumbnail.addEventListener("loadedmetadata", () => {
              if (Number.isFinite(thumbnail.duration) && thumbnail.duration > 0) {
                try { thumbnail.currentTime = Math.min(1, thumbnail.duration / 2); } catch {}
              }
            });
            for (const event of ["loadeddata", "seeked"]) {
              thumbnail.addEventListener(event, () => b.classList.add("has-video-frame"));
            }
            thumbnail.addEventListener("error", () => b.classList.remove("has-video-frame"));
            const loadVideoFrame = async () => {
              let path = entry.media_path;
              if (day === 2) {
                try {
                  const result = await client.from("calendar_media")
                    .select("path").eq("day", day).eq("kind", "video").order("position").limit(1);
                  if (!result.error && result.data?.length) path = result.data[0].path;
                } catch { /* Fall back to the day’s original media path. */ }
              }
              if (!path) return;
              try {
                const url = await signed(path);
                if (b.isConnected) thumbnail.src = `${url}#t=0.1`;
              } catch {}
            };
            b.append(thumbnail);
            if (day === 2) {
              loadVideoFrame();
            } else {
              poster.addEventListener("load", () => b.classList.add("has-video-poster"));
              poster.addEventListener("error", loadVideoFrame, { once: true });
              b.append(poster);
              signed(`surprises/${day}/thumbnail.jpg`)
                .then((url) => { if (b.isConnected) poster.src = url; })
                .catch(loadVideoFrame);
            }
          }
          const caption = node("span", "video-caption");
          caption.append(node("span", "video-play-icon", "▶"), node("span", "video-title", entry.title || "A little video"));
          b.append(caption);
        } else {
          const label = node("span", "door-label");
          label.append(
            node("span", "icon", icons[entry?.type] || "♡"),
            node("span", "", entry?.title || "A little surprise"),
          );
          b.append(label);
        }
        if (day === 14 && entry?.type === "image") {
          const title = entry.title || "A little surprise";
          b.append(node("span", "day-14-image-title", title));
          b.setAttribute("aria-label", `December 14: opened, ${title}`);
        }
        if (day !== 3 && day !== 12 && day !== 16 && day !== 20 && day !== 24 && entry?.type === "image" && entry.media_path) {
          signed(entry.media_path)
            .then((url) => {
              b.style.backgroundImage = `url(${JSON.stringify(url)})`;
              b.classList.add("has-image");
            })
            .catch(() => {});
        }
      }
      if (opened && hasKey) {
        b.classList.add("day-13-key-tile", "day-13-key-ready", "day-13-key-thumbnail");
        const label = node("span", "day-13-lock-label");
        const icon = node("span", "day-13-lock-icon", "🔒");
        icon.setAttribute("aria-hidden", "true");
        label.append(icon, node("span", "day-13-lock-caption", "Drop key"));
        b.append(label);
      }
      async function reveal() {
        if (doorOpening) return;
        doorOpening = true;
        sparkleDoor(b);
        try {
          await new Promise((resolve) => setTimeout(resolve, 280));
          await openDay(day, entry, available);
        } finally {
          doorOpening = false;
        }
      }
      if (existing) existing.replaceWith(b);
      else calendar.append(b);
      if (day === 13) {
        $("day-13-key")?.remove();
        $("day-13-drag-key")?.remove();
      }
      if (hasKey) b.after(makeDraggableDayThirteenKey(b, reveal));
      else b.addEventListener("click", reveal);
    }
    const birthdayDoor = $("birthday-door");
    if (birthdayUnlocked && !birthdayDoor) {
      const door = birthdayCrossword.makeDoor(node, openBirthdayCrossword);
      const beforeBirthday = $("day-13-key") || calendar.querySelector('[data-day="13"]');
      beforeBirthday.after(door);
    } else if (!birthdayUnlocked && birthdayDoor) {
      birthdayDoor.remove();
    }
    const daySixteen = calendar.querySelector('[data-day="16"]');
    const dayEighteen = calendar.querySelector('[data-day="18"]');
    if (daySixteen && dayEighteen && dayEighteen.nextElementSibling !== daySixteen) {
      dayEighteen.after(daySixteen);
    }
  }
  async function signed(path) {
    const r = await client.storage
      .from("calendar-media")
      .createSignedUrl(path, 600);
    if (r.error) throw r.error;
    return r.data.signedUrl;
  }
  async function loadPhoto(path) {
    const url = await signed(path);
    const photo = new Image();
    await new Promise((resolve, reject) => {
      photo.onload = resolve;
      photo.onerror = reject;
      photo.src = url;
    });
    return photo;
  }
  async function photoCarousel(entry, slides) {
    const carousel = node("section", "memory-carousel");
    if (entry.day === 18) carousel.classList.add("day-18-photos");
    carousel.setAttribute("aria-label", `Day ${entry.day} photos`);
    const track = node("div", "memory-carousel-track");
    track.tabIndex = 0;
    track.setAttribute("aria-label", "Photo carousel. Swipe or use the arrow keys to view photos.");
    const caption = node("p", "modal-message memory-carousel-message");
    const status = node("p", "memory-carousel-status");
    status.setAttribute("aria-live", "polite");
    const dots = node("div", "memory-carousel-dots");
    dots.setAttribute("aria-label", "Choose a photo");
    const images = [];
    const indicators = [];
    const loads = new Map();
    let index = 0;
    function loadSlide(i) {
      if (i < 0 || i >= slides.length || loads.has(i)) return;
      const load = signed(slides[i].path).then((url) => { images[i].src = url; })
        .catch(() => { if (index === i) status.textContent = "Could not load this photo."; loads.delete(i); });
      loads.set(i, load);
    }
    function selectSlide(i) {
      index = Math.max(0, Math.min(slides.length - 1, i));
      caption.textContent = slides[index].message || "";
      status.textContent = `Photo ${index + 1} of ${slides.length}`;
      indicators.forEach((dot, n) => {
        dot.classList.toggle("active", n === index);
        if (n === index) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      loadSlide(index);
    }
    function goTo(i) {
      const target = Math.max(0, Math.min(slides.length - 1, i));
      loadSlide(target);
      track.scrollTo({ left: track.children[target].offsetLeft - track.children[0].offsetLeft, behavior: "smooth" });
      selectSlide(target);
    }
    slides.forEach((slide, i) => {
      const frame = node("div", "memory-carousel-frame");
      const photo = node("img", "memory-carousel-image");
      photo.alt = `${entry.title}: photo ${i + 1} of ${slides.length}`;
      photo.draggable = false;
      photo.addEventListener("error", () => { if (index === i) status.textContent = "Could not load this photo."; });
      frame.append(photo);
      track.append(frame);
      images.push(photo);
      const dot = node("button", "memory-carousel-dot");
      dot.type = "button";
      dot.setAttribute("aria-label", `Show photo ${i + 1}`);
      dot.addEventListener("click", () => goTo(i));
      dots.append(dot);
      indicators.push(dot);
    });
    track.addEventListener("scroll", () => {
      if (!track.clientWidth) return;
      const progress = track.scrollLeft / track.clientWidth;
      // Fetch an adjacent photo only when the user starts moving toward it.
      if (Math.abs(progress - Math.round(progress)) > .04) {
        loadSlide(Math.floor(progress));
        loadSlide(Math.ceil(progress));
      }
      const nearest = Math.max(0, Math.min(slides.length - 1, Math.round(progress)));
      if (nearest !== index) selectSlide(nearest);
    }, { passive: true });
    track.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        goTo(index + (event.key === "ArrowRight" ? 1 : -1));
      }
    });
    if (slides.length === 1) dots.hidden = true;
    carousel.append(track, dots, status, caption);
    selectSlide(0);
    return carousel;
  }
  async function getPhotoSlides(entry) {
    const result = await client.from("calendar_media")
      .select("path,message,position").eq("day", entry.day).eq("kind", "image").order("position");
    if (!result.error && result.data.length) return result.data;

    // Preserve existing calendars until the new table has been set up.
    const fallback = [
      { path: entry.media_path, message: entry.message },
      { path: entry.media_path_2, message: entry.message_2 },
      { path: entry.media_path_3, message: entry.message_3 },
    ].filter((item) => item.path);
    if (entry.day === 1 && fallback.length === 1) {
      const files = await client.storage.from("calendar-media").list("surprises/1", {
        limit: 100, sortBy: { column: "name", order: "asc" },
      });
      if (!files.error) {
        const additional = files.data
          .filter((file) => /\.(jpe?g|png|webp|gif)$/i.test(file.name))
          .map((file) => `surprises/1/${file.name}`)
          .filter((path) => path !== entry.media_path)
          .slice(0, 2);
        fallback.push(...additional.map((path) => ({ path, message: "" })));
      }
    }
    return fallback;
  }
  async function videoCarousel(entry, slides) {
    const carousel = node("section", "memory-carousel video-carousel");
    carousel.setAttribute("aria-label", `Day ${entry.day} videos`);
    const track = node("div", "memory-carousel-track");
    track.tabIndex = 0;
    track.setAttribute("aria-label", "Video carousel. Swipe or use the arrow keys to choose a video.");
    const caption = node("p", "modal-message memory-carousel-message");
    const status = node("p", "memory-carousel-status");
    status.setAttribute("aria-live", "polite");
    const dots = node("div", "memory-carousel-dots");
    dots.setAttribute("aria-label", "Choose a video");
    const videos = [], indicators = [], loads = new Map();
    let index = 0;
    async function playCurrent(i) {
      const video = videos[i];
      if (!dialog.open || index !== i || !video.isConnected || !video.src) return;
      try { await video.play(); }
      catch (error) {
        if (error.name !== "NotAllowedError" || !dialog.open || index !== i) return;
        video.muted = true;
        try { await video.play(); } catch { /* The visible controls remain available. */ }
      }
      if (!dialog.open || index !== i) video.pause();
    }
    function loadSlide(i) {
      if (!loads.has(i)) {
        const load = signed(slides[i].path).then((url) => {
          videos[i].src = url;
          return url;
        }).catch(() => {
          if (index === i) status.textContent = "Could not load this video.";
          loads.delete(i);
          return null;
        });
        loads.set(i, load);
      }
      return loads.get(i);
    }
    function selectSlide(i) {
      index = Math.max(0, Math.min(slides.length - 1, i));
      videos.forEach((video, n) => { if (n !== index) video.pause(); });
      caption.textContent = slides[index].message || "";
      status.textContent = `Video ${index + 1} of ${slides.length}`;
      indicators.forEach((dot, n) => {
        dot.classList.toggle("active", n === index);
        if (n === index) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      const selected = index;
      loadSlide(selected).then((url) => { if (url) playCurrent(selected); });
    }
    function goTo(i) {
      const target = Math.max(0, Math.min(slides.length - 1, i));
      track.scrollTo({ left: track.children[target].offsetLeft - track.children[0].offsetLeft, behavior: "smooth" });
      selectSlide(target);
    }
    slides.forEach((slide, i) => {
      const frame = node("div", "memory-carousel-frame");
      const video = node("video", "memory-carousel-image memory-carousel-video");
      video.controls = true; video.loop = true; video.playsInline = true; video.preload = "none";
      video.setAttribute("aria-label", `${entry.title}: video ${i + 1} of ${slides.length}`);
      video.addEventListener("playing", () => $("water-ripples").classList.add("is-playing"));
      for (const event of ["pause", "ended"]) video.addEventListener(event, () => $("water-ripples").classList.remove("is-playing"));
      frame.append(video); track.append(frame); videos.push(video);
      const dot = node("button", "memory-carousel-dot");
      dot.type = "button"; dot.setAttribute("aria-label", `Show video ${i + 1}`);
      dot.addEventListener("click", () => goTo(i)); dots.append(dot); indicators.push(dot);
    });
    track.addEventListener("scroll", () => {
      if (!track.clientWidth) return;
      const nearest = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
      if (nearest !== index) selectSlide(nearest);
    }, { passive: true });
    track.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault(); goTo(index + (event.key === "ArrowRight" ? 1 : -1));
      }
    });
    if (slides.length === 1) dots.hidden = true;
    carousel.append(track, dots, status, caption);
    selectSlide(0);
    return { element: carousel, start: () => loadSlide(index).then((url) => { if (url) playCurrent(index); }) };
  }
  function mixedCarousel(entry, slides) {
    const carousel = node("section", "memory-carousel");
    const track = node("div", "memory-carousel-track");
    track.tabIndex = 0;
    track.setAttribute("aria-label", "Memories. Swipe or use the arrow keys to move between them.");
    const caption = node("p", "modal-message memory-carousel-message");
    const status = node("p", "memory-carousel-status");
    status.setAttribute("aria-live", "polite");
    const dots = node("div", "memory-carousel-dots");
    const media = [], indicators = [], loads = new Map();
    let index = 0;
    function load(i) {
      if (!loads.has(i)) {
        const request = signed(slides[i].path).then((url) => {
          media[i].src = url;
          return url;
        }).catch(() => {
          loads.delete(i);
          if (index === i) status.textContent = "Could not load this memory.";
          return null;
        });
        loads.set(i, request);
      }
      return loads.get(i);
    }
    async function select(i) {
      index = Math.max(0, Math.min(slides.length - 1, i));
      const selected = index;
      media.forEach((item, n) => { if (n !== index && item.tagName === "VIDEO") item.pause(); });
      caption.textContent = slides[index].message || "";
      status.textContent = `Memory ${index + 1} of ${slides.length}`;
      indicators.forEach((dot, n) => {
        dot.classList.toggle("active", n === index);
        if (n === index) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      const url = await load(selected);
      const item = media[selected];
      if (!url || !dialog.open || !item.isConnected || index !== selected || item.tagName !== "VIDEO") return;
      try { await item.play(); }
      catch (error) {
        if (error.name !== "NotAllowedError" || !dialog.open || index !== selected) return;
        item.muted = true;
        try { await item.play(); } catch { /* The controls remain available. */ }
      }
      if (!dialog.open || index !== selected) item.pause();
    }
    function goTo(i) {
      const target = Math.max(0, Math.min(slides.length - 1, i));
      track.scrollTo({ left: track.children[target].offsetLeft - track.children[0].offsetLeft, behavior: "smooth" });
      select(target);
    }
    slides.forEach((slide, i) => {
      const frame = node("div", "memory-carousel-frame");
      const item = node(slide.kind === "video" ? "video" : "img", "memory-carousel-image");
      if (slide.kind === "video") {
        item.classList.add("memory-carousel-video");
        item.controls = true; item.loop = true; item.playsInline = true; item.preload = "none";
        item.setAttribute("aria-label", `Memory ${i + 1}: video`);
      } else {
        item.alt = `Memory ${i + 1}`;
        item.draggable = false;
      }
      item.addEventListener("error", () => { if (index === i) status.textContent = "Could not load this memory."; });
      frame.append(item); track.append(frame); media.push(item);
      const dot = node("button", "memory-carousel-dot");
      dot.type = "button"; dot.setAttribute("aria-label", `Show memory ${i + 1}`);
      dot.addEventListener("click", () => goTo(i)); dots.append(dot); indicators.push(dot);
    });
    track.addEventListener("scroll", () => {
      if (!track.clientWidth) return;
      const nearest = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
      if (nearest !== index) select(nearest);
    }, { passive: true });
    track.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault(); goTo(index + (event.key === "ArrowRight" ? 1 : -1));
      }
    });
    if (slides.length === 1) dots.hidden = true;
    carousel.append(track, dots, status, caption);
    return { element: carousel, start: () => select(0) };
  }

  function makeWordSearch() {
    const game = node("section", "word-search");
    const instructions = node("p", "word-search-instructions", "Find the festive words. Drag across the letters, or tap the first and last letter.");
    const grid = node("div", "word-search-grid");
    const gridSize = wordSearchRows[0].length;
    grid.style.setProperty("--word-search-size", gridSize);
    grid.setAttribute("aria-label", "Word search grid");
    const list = node("div", "word-search-words");
    const status = node("p", "word-search-status");
    status.setAttribute("role", "status");
    const found = wordSearchFound[role];
    const cells = [];
    const wordLabels = new Map();
    let start = null;
    let pointerStart = null;
    let moved = false;
    const key = (r, c) => `${r},${c}`;
    function pathBetween(a, b) {
      const dr = b.r - a.r, dc = b.c - a.c;
      if (dr && dc && Math.abs(dr) !== Math.abs(dc)) return [];
      const length = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
      return Array.from({ length }, (_, i) => ({ r: a.r + Math.sign(dr) * i, c: a.c + Math.sign(dc) * i }));
    }
    function paint(path = []) {
      const selected = new Set(path.map((p) => key(p.r, p.c)));
      cells.forEach((cell, i) => {
        cell.classList.toggle("selected", selected.has(key(Math.floor(i / gridSize), i % gridSize)));
        cell.classList.toggle("found", [...found.values()].some((word) => word.cells.includes(i)));
      });
      wordLabels.forEach((label, word) => label.classList.toggle("found", found.has(word)));
      status.textContent = found.size === wordSearchWords.length
        ? "You found them all! A little festive magic for you ♡"
        : `${found.size} of ${wordSearchWords.length} words found`;
    }
    function finish(a, b) {
      const path = pathBetween(a, b);
      const letters = path.map((p) => wordSearchRows[p.r][p.c]).join("");
      const word = wordSearchWords.find((w) => w === letters || w === [...letters].reverse().join(""));
      if (word && !found.has(word)) found.set(word, { cells: path.map((p) => p.r * gridSize + p.c) });
      start = null;
      paint();
      if (!word) status.textContent = "Not quite—try another word.";
    }
    function location(target) {
      const cell = target?.closest?.(".word-search-cell");
      return cell && grid.contains(cell) ? { r: Number(cell.dataset.row), c: Number(cell.dataset.col) } : null;
    }
    function tap(point) {
      if (start) finish(start, point);
      else { start = point; paint([point]); status.textContent = "Now choose the last letter."; }
    }
    wordSearchRows.forEach((row, r) => [...row].forEach((letter, c) => {
      const cell = node("button", "word-search-cell", letter);
      cell.type = "button";
      cell.dataset.row = r; cell.dataset.col = c;
      cell.setAttribute("aria-label", `${letter}, row ${r + 1}, column ${c + 1}`);
      cell.addEventListener("click", (event) => { if (event.detail === 0) tap({ r, c }); });
      cells.push(cell); grid.append(cell);
    }));
    wordSearchWords.forEach((word) => {
      const label = node("span", "word-search-word", word);
      wordLabels.set(word, label); list.append(label);
    });
    grid.addEventListener("pointerdown", (event) => {
      const point = location(event.target);
      if (!point) return;
      pointerStart = point; moved = false;
      grid.setPointerCapture(event.pointerId);
    });
    grid.addEventListener("pointermove", (event) => {
      if (!pointerStart) return;
      const point = location(document.elementFromPoint(event.clientX, event.clientY));
      if (!point) return;
      if (point.r !== pointerStart.r || point.c !== pointerStart.c) moved = true;
      if (moved) paint(pathBetween(pointerStart, point));
    });
    grid.addEventListener("pointerup", (event) => {
      if (!pointerStart) return;
      const point = location(document.elementFromPoint(event.clientX, event.clientY));
      if (point) { if (moved) finish(pointerStart, point); else tap(point); }
      else { start = null; paint(); }
      pointerStart = null;
    });
    grid.addEventListener("pointercancel", () => { pointerStart = null; start = null; paint(); });
    game.append(instructions, grid, list, status);
    paint();
    return game;
  }
  function makeCodeGame(entry) {
    const game = node("section", "code-puzzle");
    const puzzle = node("div", "code-puzzle-prompt");
    const encoded = node("p", "code-puzzle-code", "JUT UIF TNBMM UIJOHT");
    const instructions = node("p", "code-puzzle-instructions", "Each letter has been moved one step forward in the alphabet. Move it back to reveal the message.");
    const form = node("form", "code-puzzle-form");
    const label = node("label", "", "Your answer");
    label.htmlFor = "code-puzzle-answer";
    const input = node("input", "code-puzzle-input");
    input.id = "code-puzzle-answer";
    input.type = "text";
    input.autocomplete = "off";
    input.placeholder = "Type the secret message";
    const submit = node("button", "action", "Unlock");
    submit.type = "submit";
    const hint = node("button", "code-puzzle-hint", "Need another hint?");
    hint.type = "button";
    const status = node("p", "code-puzzle-status");
    status.setAttribute("role", "status");
    const reveal = node("div", "code-puzzle-reveal");
    form.append(label, input, submit);
    puzzle.append(encoded, instructions, form, hint, status);
    game.append(puzzle, reveal);
    hint.addEventListener("click", () => { status.textContent = "The first word is ‘it’s’."; });

    async function showSurprise() {
      puzzle.hidden = true;
      reveal.replaceChildren(node("p", "code-puzzle-success", "You cracked it! ♡"));
      const loading = node("p", "code-puzzle-status", "Loading your surprise…");
      reveal.append(loading);
      try {
        const result = await client.from("calendar_media")
          .select("path,message,position").eq("day", 5).eq("kind", "image").order("position");
        if (result.error) throw result.error;
        if (!game.isConnected || !dialog.open) return;
        loading.remove();
        if (!result.data.length) {
          reveal.append(node("p", "notice", "Your photos are not quite ready yet. Please try again later."));
          return;
        }
        reveal.append(await photoCarousel(entry, result.data));
      } catch {
        if (game.isConnected && dialog.open) loading.textContent = "The photos couldn’t be loaded. Please close and try again.";
      }
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const answer = input.value.toLowerCase().replace(/[^a-z]/g, "");
      if (answer !== "itsthesmallthings") {
        status.textContent = "Not quite—have another go ♡";
        return;
      }
      dayFiveSolved[role] = true;
      showSurprise();
    });
    if (dayFiveSolved[role]) queueMicrotask(() => { if (game.isConnected && dialog.open) showSurprise(); });
    return game;
  }
  function scoreWordGuess(guess, answer) {
    const result = Array(answer.length).fill("absent");
    const remaining = {};
    for (let i = 0; i < answer.length; i++) {
      if (guess[i] === answer[i]) result[i] = "correct";
      else remaining[answer[i]] = (remaining[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < answer.length; i++) {
      if (result[i] === "correct" || !remaining[guess[i]]) continue;
      result[i] = "present";
      remaining[guess[i]]--;
    }
    return result;
  }

  function makeDayElevenGame(entry) {
    const answer = "HINGE";
    const guesses = dayElevenGuesses[role];
    const game = node("section", "word-game");
    const puzzle = node("div", "word-game-puzzle");
    const grid = node("div", "word-game-grid");
    grid.setAttribute("aria-label", "Your guesses");
    grid.tabIndex = 0;
    const keyboard = node("div", "word-game-keyboard");
    keyboard.setAttribute("aria-label", "Word game keyboard");
    const keys = new Map();
    let currentGuess = "";
    let checking = false;
    const retry = node("button", "word-game-retry", "Try again");
    retry.type = "button"; retry.hidden = true;
    const status = node("p", "word-game-status");
    status.setAttribute("role", "status");
    const reveal = node("div", "word-game-reveal");
    puzzle.append(node("p", "word-game-instructions", "Guess the five-letter word in six tries. Green means the right letter in the right place; gold means it belongs elsewhere."), grid, keyboard, retry, status);
    game.append(puzzle, reveal);
    function draw() {
      grid.replaceChildren();
      for (let row = 0; row < 6; row++) {
        const line = node("div", "word-game-row");
        const submitted = row < guesses.length;
        const word = submitted ? guesses[row] : row === guesses.length ? currentGuess : "";
        const scores = submitted ? scoreWordGuess(word, answer) : [];
        for (let i = 0; i < 5; i++) {
          const cell = node("span", `word-game-cell${submitted ? ` ${scores[i]}` : ""}`, word[i] || "");
          if (submitted) cell.setAttribute("aria-label", `${word[i]}: ${scores[i] === "correct" ? "correct place" : scores[i] === "present" ? "in the word, different place" : "not used in this position"}`);
          line.append(cell);
        }
        grid.append(line);
      }
    }
    async function showSurprise() {
      puzzle.hidden = true;
      reveal.replaceChildren(node("p", "code-puzzle-success", "You got it! ♡"));
      const loading = node("p", "notice", "Loading your memories…");
      reveal.append(loading);
      try {
        const result = await client.from("calendar_media")
          .select("path,message,position,kind").eq("day", 11).order("position");
        if (result.error) throw result.error;
        if (!game.isConnected || !dialog.open) return;
        const slides = result.data;
        if (!slides.length && entry.media_path) slides.push({ path: entry.media_path, message: entry.message, kind: entry.type === "video" ? "video" : "image" });
        loading.remove();
        if (!slides.length) {
          reveal.append(node("p", "notice", "Your memories aren’t quite ready yet. Please try again later."));
          return;
        }
        const carousel = mixedCarousel(entry, slides);
        reveal.append(carousel.element);
        carousel.start();
      } catch {
        if (game.isConnected && dialog.open) loading.textContent = "The memories couldn’t be loaded. Please close and try again.";
      }
    }
    function updateKeyboard() {
      const rank = { absent: 1, present: 2, correct: 3 }, best = {};
      for (const guess of guesses) {
        scoreWordGuess(guess, answer).forEach((score, i) => {
          if (!best[guess[i]] || rank[score] > rank[best[guess[i]]]) best[guess[i]] = score;
        });
      }
      for (const [letter, button] of keys) {
        button.classList.remove("correct", "present", "absent");
        if (best[letter]) button.classList.add(best[letter]);
        button.setAttribute("aria-label", best[letter] ? `${letter}, ${best[letter]}` : letter);
      }
    }
    async function enterKey(key) {
      if (checking || guesses.length >= 6 || guesses.includes(answer)) return;
      if (key === "BACKSPACE") { currentGuess = currentGuess.slice(0, -1); status.textContent = ""; draw(); return; }
      if (key !== "ENTER") {
        if (/^[A-Z]$/.test(key) && currentGuess.length < 5) currentGuess += key;
        status.textContent = ""; draw(); return;
      }
      if (currentGuess.length !== 5) { status.textContent = "Enter five letters for your guess."; return; }
      const guess = currentGuess;
      if (guess !== answer) {
        checking = true;
        status.textContent = "Checking your word…";
        try {
          const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${guess.toLowerCase()}`, { signal: AbortSignal.timeout(8000) });
          if (response.status === 404) { status.textContent = "That word isn’t in the dictionary. Try another!"; return; }
          if (!response.ok) throw new Error("Dictionary unavailable");
        } catch {
          status.textContent = "Couldn’t check that word. Please try again when you’re connected.";
          return;
        } finally {
          checking = false;
        }
        if (!game.isConnected || !dialog.open) return;
      }
      guesses.push(guess);
      currentGuess = "";
      draw(); updateKeyboard();
      if (guess === answer) { showSurprise(); return; }
      if (guesses.length >= 6) {
        keyboard.hidden = true; retry.hidden = false;
        status.textContent = "Not quite this time — have another go!";
      } else status.textContent = `${6 - guesses.length} ${guesses.length === 5 ? "guess" : "guesses"} left.`;
    }
    for (const letters of ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]) {
      const row = node("div", "word-game-keyboard-row");
      const addKey = (key, text) => {
        const button = node("button", "word-game-key", text || key);
        button.type = "button";
        if (key === "BACKSPACE") button.setAttribute("aria-label", "Delete letter");
        button.addEventListener("click", () => enterKey(key));
        row.append(button);
        if (/^[A-Z]$/.test(key)) keys.set(key, button);
      };
      if (letters === "ZXCVBNM") addKey("ENTER", "Enter");
      for (const letter of letters) addKey(letter);
      if (letters === "ZXCVBNM") addKey("BACKSPACE", "⌫");
      keyboard.append(row);
    }
    puzzle.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Enter" && event.target.tagName === "BUTTON") return;
      const key = event.key.toUpperCase();
      if (/^[A-Z]$/.test(key) || key === "BACKSPACE" || key === "ENTER") {
        event.preventDefault(); enterKey(key);
      }
    });
    retry.addEventListener("click", () => {
      guesses.length = 0; currentGuess = ""; keyboard.hidden = false; retry.hidden = true;
      status.textContent = ""; draw(); updateKeyboard(); keys.get("Q").focus();
    });
    draw(); updateKeyboard();
    if (guesses.includes(answer)) queueMicrotask(() => { if (game.isConnected && dialog.open) showSurprise(); });
    else if (guesses.length >= 6) { keyboard.hidden = true; retry.hidden = false; status.textContent = "Not quite this time — have another go!"; }
    return game;
  }

  function makeDayTwelveGame(entry) {
    const game = node("section", "photo-guess");
    const panel = node("div", "photo-guess-panel");
    const status = node("p", "photo-guess-status");
    status.setAttribute("role", "status");
    const reveal = node("div", "photo-guess-reveal");
    game.append(panel, status, reveal);
    let slides = [], selected = null, loading = false, round = 0;
    const progress = dayTwelveProgress[role];

    function showRound() {
      selected = null;
      panel.replaceChildren(); status.textContent = "";
      if (progress.complete) {
        reveal.replaceChildren(node("p", "code-puzzle-success", "You found them both! ♡"), node("p", "modal-message", entry.message || ""));
        return;
      }
      const choices = slides.filter((slide) => Math.floor((slide.position - 1) / 4) === round);
      panel.append(node("p", "photo-guess-instructions", `Round ${round + 1} of 2 · Which background is the original? Tap an option to look at it.`));
      const options = node("div", "photo-guess-options");
      const viewer = node("div", "photo-guess-viewer");
      const photo = node("img", "photo-guess-image");
      photo.alt = "";
      const viewerStatus = node("p", "notice", "Choose a photo to take a look.");
      viewerStatus.setAttribute("role", "status");
      const choose = node("button", "action photo-guess-choose", round === 0 ? "Choose this & continue" : "Check both answers");
      choose.type = "button"; choose.disabled = true;
      const buttons = [];
      choices.forEach((choice, index) => {
        const label = String.fromCharCode(65 + index);
        const button = node("button", "photo-guess-option", `Photo ${label}`);
        button.type = "button";
        button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", async () => {
          selected = choice; choose.disabled = true;
          buttons.forEach((b) => { b.classList.remove("active"); b.setAttribute("aria-pressed", "false"); });
          button.classList.add("active"); button.setAttribute("aria-pressed", "true");
          status.textContent = ""; photo.removeAttribute("src"); photo.hidden = true;
          viewerStatus.textContent = "Loading photo…";
          try {
            const url = await signed(choice.path);
            if (!game.isConnected || !dialog.open || selected !== choice || !panel.contains(viewer)) return;
            photo.alt = `Photo ${label}`;
            photo.onload = () => {
              if (selected !== choice || !game.isConnected || !panel.contains(viewer)) return;
              photo.hidden = false; viewerStatus.textContent = ""; choose.disabled = false;
            };
            photo.onerror = () => { if (selected === choice) viewerStatus.textContent = "Couldn’t load this photo. Tap it to try again."; };
            photo.src = url;
          } catch {
            if (game.isConnected && selected === choice) viewerStatus.textContent = "Couldn’t load this photo. Tap it to try again.";
          }
        });
        options.append(button); buttons.push(button);
      });
      choose.addEventListener("click", () => {
        if (!selected) return;
        progress.choices[round] = selected.position;
        if (round === 0) { round = 1; showRound(); return; }
        const bothCorrect = progress.choices.every((position) => slides.some((slide) => slide.position === position && slide.is_original));
        if (!bothCorrect) { status.textContent = "Not quite! At least one choice isn’t the original. You can change either answer and try again. ♡"; return; }
        progress.complete = true; showRound();
      });
      photo.hidden = true;
      viewer.append(photo, viewerStatus);
      panel.append(options, viewer, choose);
      if (round === 1) {
        const back = node("button", "photo-guess-back", "Change first choice");
        back.type = "button";
        back.addEventListener("click", () => { round = 0; showRound(); });
        panel.append(back);
      }
    }
    return {
      element: game,
      async load() {
        if (loading) return;
        loading = true; status.textContent = "Getting your photos ready…";
        try {
          const result = await client.from("calendar_media")
            .select("position,path,is_original").eq("day", 12).eq("kind", "image").order("position");
          if (result.error) throw result.error;
          if (!game.isConnected || !dialog.open) return;
          slides = result.data.filter((item) => item.position >= 1 && item.position <= 8);
          const ready = [0, 1].every((round) => {
            const group = slides.filter((item) => Math.floor((item.position - 1) / 4) === round);
            return group.length === 4 && group.filter((item) => item.is_original).length === 1;
          });
          if (!ready) { status.textContent = "The photos aren’t quite ready yet. Please try again later."; return; }
          showRound();
        } catch {
          if (game.isConnected && dialog.open) status.textContent = "The photos couldn’t be loaded. Please close and try again.";
        } finally { loading = false; }
      },
    };
  }

  function makePhotoPuzzle(entry) {
    const puzzle = node("section", "photo-puzzle");
    const decoration = node("div", "photo-puzzle-decoration");
    decoration.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) {
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 48 48");
      const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
      shape.setAttribute("d", "M7 12h11c-2-4 0-7 3-7s5 3 3 7h11v10c4-2 7 0 7 3s-3 5-7 3v11H24c2-4 0-7-3-7s-5 3-3 7H7V28c4 2 7 0 7-3s-3-5-7-3z");
      icon.append(shape);
      decoration.append(icon);
    }
    const instructions = node("p", "photo-puzzle-instructions", "Tap two pieces to swap them and put the picture back together.");
    const board = node("div", "photo-puzzle-board");
    board.setAttribute("aria-label", "20-piece photo puzzle");
    const status = node("p", "photo-puzzle-status", "Getting your puzzle ready…");
    status.setAttribute("role", "status");
    const message = node("p", "modal-message photo-puzzle-message");
    message.hidden = true;
    const userRole = role;
    let order = Array.from({ length: 20 }, (_, i) => i);
    let selected = null;
    let solved = daySevenSolved[userRole];
    const buttons = [];
    function shuffle() {
      do {
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [order[i], order[j]] = [order[j], order[i]];
        }
      } while (order.every((piece, i) => piece === i));
    }
    function paint() {
      board.classList.toggle("is-solved", solved);
      buttons.forEach((button, slot) => {
        const piece = order[slot];
        const x = (piece % 4) * 100 / 3;
        const y = Math.floor(piece / 4) * 100 / 4;
        button.style.backgroundPosition = `${x}% ${y}%`;
        button.classList.toggle("selected", slot === selected);
        button.disabled = solved;
        button.setAttribute("aria-label", `Position ${slot + 1}, piece ${piece + 1}${slot === selected ? ", selected" : ""}`);
        button.setAttribute("aria-pressed", slot === selected ? "true" : "false");
      });
    }
    function choose(slot) {
      if (solved) return;
      if (selected === null) {
        selected = slot;
        status.textContent = "Now tap the piece you’d like to swap it with.";
      } else if (selected === slot) {
        selected = null;
        status.textContent = "Choose two pieces to swap.";
      } else {
        [order[selected], order[slot]] = [order[slot], order[selected]];
        selected = null;
        solved = order.every((piece, i) => piece === i);
        if (solved) {
          daySevenSolved[userRole] = true;
          status.textContent = "You did it! ♡";
          message.textContent = entry.message || "";
          message.hidden = !entry.message;
          render();
        } else status.textContent = "Lovely! Keep going ♡";
      }
      paint();
    }
    puzzle.append(decoration, instructions, status, board, message);
    async function prepare() {
      try {
        let path = entry.media_path;
        if (!path) {
          const result = await client.from("calendar_media").select("path").eq("day", 7).eq("kind", "image").order("position").limit(1);
          if (result.error) throw result.error;
          path = result.data?.[0]?.path;
        }
        if (!path) throw new Error("No image configured");
        const image = await loadPhoto(path);
        if (!puzzle.isConnected || !dialog.open) return;
        const ratio = image.naturalWidth / image.naturalHeight;
        if (Number.isFinite(ratio) && ratio > 0) board.style.setProperty("--puzzle-ratio", ratio);
        if (!solved) shuffle();
        for (let slot = 0; slot < 20; slot++) {
          const button = node("button", "photo-puzzle-piece");
          button.type = "button";
          button.style.backgroundImage = `url(${JSON.stringify(image.src)})`;
          button.addEventListener("click", () => choose(slot));
          buttons.push(button);
          board.append(button);
        }
        if (solved) {
          status.textContent = "You did it! ♡";
          message.textContent = entry.message || "";
          message.hidden = !entry.message;
        } else status.textContent = "Choose two pieces to swap.";
        paint();
      } catch {
        if (puzzle.isConnected && dialog.open) status.textContent = "The puzzle image couldn’t be loaded. Please close and try again.";
      }
    }
    return { element: puzzle, prepare };
  }
  function lockScratchPage() {
    scratchPageScroll = { x: window.scrollX, y: window.scrollY };
    document.body.style.setProperty("--scratch-scroll-top", `${-scratchPageScroll.y}px`);
    document.body.style.setProperty("--scratch-scroll-left", `${-scratchPageScroll.x}px`);
    document.documentElement.classList.add("scratch-dialog-open");
    document.body.classList.add("scratch-dialog-open");
  }
  function unlockScratchPage() {
    if (!scratchPageScroll) return;
    const { x, y } = scratchPageScroll;
    scratchPageScroll = null;
    document.documentElement.classList.remove("scratch-dialog-open");
    document.body.classList.remove("scratch-dialog-open");
    document.body.style.removeProperty("--scratch-scroll-top");
    document.body.style.removeProperty("--scratch-scroll-left");
    window.scrollTo(x, y);
  }
  function makeScratchCard(revealedContent, cardNumber, onReveal = () => {}, saved = dayTenScratched[role], height = 480) {
    const card = node("section", "scratch-card");
    card.setAttribute("aria-label", `Scratch card ${cardNumber}`);
    const surface = node("div", "scratch-card-surface");
    const contents = node("div", "scratch-card-contents");
    contents.append(revealedContent);
    const cover = node("canvas", "scratch-card-cover");
    cover.width = 720;
    cover.height = height;
    cover.setAttribute("aria-hidden", "true");
    const revealButton = node("button", "scratch-card-reveal", "Reveal card");
    revealButton.type = "button";
    revealButton.setAttribute("aria-label", `Reveal scratch card ${cardNumber}`);
    const status = node("p", "scratch-card-status", "Scratch to reveal, or use the reveal button.");
    status.setAttribute("role", "status");
    let revealed = saved.has(cardNumber);
    let scratching = false;
    let context = null;
    function reveal() {
      if (revealed && cover.hidden) return;
      const firstReveal = !revealed;
      revealed = true;
      saved.add(cardNumber);
      cover.hidden = true;
      revealButton.hidden = true;
      contents.removeAttribute("aria-hidden");
      status.textContent = "Revealed! ♡";
      onReveal(firstReveal);
    }
    function point(event) {
      const rect = cover.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * cover.width / rect.width,
        y: (event.clientY - rect.top) * cover.height / rect.height };
    }
    function scratch(event, beginning) {
      if (!context || revealed) return;
      const p = point(event);
      context.globalCompositeOperation = "destination-out";
      context.lineWidth = 68;
      context.lineCap = "round";
      context.lineJoin = "round";
      if (beginning) { context.beginPath(); context.moveTo(p.x, p.y); }
      context.lineTo(p.x, p.y);
      context.stroke();
    }
    function finishScratch() {
      if (!scratching || !context || revealed) return;
      scratching = false;
      const pixels = context.getImageData(0, 0, cover.width, cover.height).data;
      let transparent = 0, samples = 0;
      for (let i = 3; i < pixels.length; i += 64) {
        samples++;
        if (pixels[i] < 128) transparent++;
      }
      if (transparent / samples >= .35) reveal();
    }
    surface.append(contents, cover);
    card.append(surface, revealButton, status);
    if (revealed) {
      reveal();
      return card;
    }
    contents.setAttribute("aria-hidden", "true");
    context = cover.getContext("2d", { willReadFrequently: true });
    if (context) {
      const gradient = context.createLinearGradient(0, 0, cover.width, cover.height);
      gradient.addColorStop(0, "#c5a565");
      gradient.addColorStop(.5, "#f4dfaf");
      gradient.addColorStop(1, "#b99356");
      context.fillStyle = gradient;
      context.fillRect(0, 0, cover.width, cover.height);
      context.fillStyle = "#765230";
      context.textAlign = "center";
      context.font = "bold 42px Georgia, serif";
      context.fillText("✦  LUCKY SCRATCH  ✦", cover.width / 2, cover.height / 2 - 10);
      context.font = "28px Georgia, serif";
      context.fillText("scratch to reveal", cover.width / 2, cover.height / 2 + 42);
      cover.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        scratching = true;
        cover.setPointerCapture(event.pointerId);
        scratch(event, true);
      });
      cover.addEventListener("pointermove", (event) => { if (scratching) scratch(event, false); });
      cover.addEventListener("pointerup", finishScratch);
      cover.addEventListener("pointercancel", finishScratch);
      cover.addEventListener("touchmove", (event) => event.preventDefault(), { passive: false });
    } else {
      cover.hidden = true;
      status.textContent = "Use the reveal button to open this card.";
    }
    revealButton.addEventListener("click", reveal);
    return card;
  }
  function makeDayTenScratchCards(entry) {
    const cards = node("div", "scratch-cards");
    const image = node("img", "scratch-card-image");
    image.alt = entry.title || "A photo for you";
    const userRole = role;
    const imageMessage = node("p", "modal-message scratch-image-message");
    imageMessage.hidden = true;
    const first = makeScratchCard(image, 1, () => { imageMessage.hidden = !imageMessage.textContent; });
    first.append(imageMessage);
    const second = makeScratchCard(node("p", "scratch-card-note", entry.message || "Your prize is on its way ♡"), 2);
    cards.append(first, second);
    async function loadImage() {
      try {
        let path = entry.media_path;
        let photos = null;
        try {
          photos = await client.from("calendar_media")
            .select("path,message,position").eq("day", 10).eq("kind", "image").order("position");
        } catch { /* Keep the existing image available if the caption lookup fails. */ }
        if (photos && !photos.error) {
          if (!path) path = photos.data?.[0]?.path;
          const matchingPhoto = photos.data?.find((photo) => photo.path === path);
          imageMessage.textContent = matchingPhoto?.message || "";
          imageMessage.hidden = !dayTenScratched[userRole].has(1) || !imageMessage.textContent;
        }
        if (!path) throw new Error("No image configured");
        const url = await signed(path);
        if (cards.isConnected) image.src = url;
      } catch {
        if (cards.isConnected) image.alt = "The picture couldn’t be loaded. Please close and try again.";
      }
    }
    return { element: cards, loadImage };
  }
  function makeDaySeventeenScratchCards(entry) {
    const cards = node("div", "scratch-cards lucky-tickets");
    const saved = daySeventeenScratched[role];
    const finale = node("p", "lucky-tickets-finale", "plot twist... all three prizes for my lucky bunny");
    finale.hidden = true;
    const video = node("video", "lucky-ticket-video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.hidden = true;
    const videoStatus = node("p", "lucky-ticket-video-status", "Loading your video…");
    videoStatus.hidden = true;
    const caption = node("p", "modal-message lucky-ticket-caption", entry.message || "");
    caption.hidden = true;
    let playWhenReady = false;

    function updateFinale() {
      finale.hidden = saved.size < 3;
    }
    function prize(icon, title, message) {
      const result = node("div", "lucky-ticket-prize");
      result.append(node("span", "lucky-ticket-icon", icon), node("h3", "", title));
      if (message) result.append(node("p", "", message));
      return result;
    }
    function ticket(number, contents, onReveal = () => {}) {
      const wrapper = node("section", "lucky-ticket");
      const card = makeScratchCard(contents, number, (firstReveal) => {
        onReveal(firstReveal);
        updateFinale();
      }, saved, 300);
      card.querySelector(".scratch-card-status").hidden = true;
      card.querySelector(".scratch-card-reveal").hidden = true;
      wrapper.append(card);
      cards.append(wrapper);
      return card;
    }
    ticket(1, prize("🪙", "You’ve won $$!", "Please redeem from your adoring girlfriend ♡"));
    ticket(2, prize("💋", "You’ve won a kiss!", "Please redeem from your adoring girlfriend ♡"));
    const videoPrize = node("div", "lucky-ticket-video-prize");
    videoPrize.append(video, videoStatus);
    const videoCard = ticket(3, videoPrize, (firstReveal) => {
      video.closest(".scratch-card").classList.add("video-revealed");
      video.hidden = false;
      videoStatus.hidden = Boolean(video.src);
      caption.hidden = !caption.textContent;
      if (firstReveal) {
        if (video.src) video.play().catch(() => {});
        else playWhenReady = true;
      }
    });
    videoCard.append(caption);
    cards.append(finale);
    updateFinale();

    async function loadVideo() {
      try {
        let path = entry.type === "video" ? entry.media_path : null;
        if (!path) {
          const result = await client.from("calendar_media")
            .select("path").eq("day", 17).eq("kind", "video").order("position").limit(1);
          if (result.error) throw result.error;
          path = result.data?.[0]?.path;
        }
        if (!path) throw new Error("No video configured");
        const url = await signed(path);
        if (!cards.isConnected) return;
        video.src = url;
        videoStatus.hidden = true;
        if (playWhenReady && dialog.open) video.play().catch(() => {});
        playWhenReady = false;
      } catch {
        if (cards.isConnected) videoStatus.textContent = "The video couldn’t be loaded. Please close and try again.";
      }
    }
    video.addEventListener("error", () => {
      videoStatus.textContent = "The video couldn’t be played. Please close and try again.";
      videoStatus.hidden = false;
    });
    return { element: cards, loadVideo };
  }

  function makeSongSwap() {
    const section = node("section", "song-swap");
    const actual = node("div", "song-swap-response");
    const preview = node("div", "song-swap-response");
    const form = node("form", "song-swap-form");
    const linkLabel = node("label", "", "Spotify song link");
    const link = node("input");
    link.type = "text";
    link.inputMode = "url";
    link.placeholder = "https://open.spotify.com/track/…";
    link.required = true;
    link.autocomplete = "off";
    linkLabel.append(link);
    const messageLabel = node("label", "", "Why this song? (optional)");
    const message = node("textarea");
    message.rows = 3;
    message.maxLength = 500;
    message.placeholder = "let me know!!";
    messageLabel.append(message);
    const save = node("button", "action", role === "organiser" ? "Preview song" : "Share song");
    save.type = "submit";
    save.disabled = true;
    const status = node("p", "notice song-swap-status");
    status.setAttribute("role", "status");
    form.append(linkLabel, messageLabel, save, status);
    section.append(
      node("h3", "song-swap-heading", "Your turn: send me a song"),
      node("p", "song-swap-intro", "Pick a song for me! In Spotify, tap Share, copy the link and paste it below."),
    );
    if (role === "organiser") {
      section.append(node("p", "notice", "Organiser preview: songs you enter here are not saved."));
    }
    section.append(actual, form, preview);

    const renderSong = (container, choice, title) => {
      disposeSpotifyPlayers(container);
      container.replaceChildren();
      if (!choice) return;
      const slot = node("div", "spotify-player");
      container.append(node("h4", "song-swap-song-title", title), slot);
      if (choice.message) container.append(node("p", "song-swap-message", choice.message));
      showSpotifyPlayer(slot, choice.spotify_url, title, makeMusicAnimation());
    };

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const url = spotifyItemUrl(link.value);
      if (!url || !/^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]{22}$/.test(url)) {
        status.textContent = "Please paste a Spotify song link beginning open.spotify.com/track/.";
        return;
      }
      const choice = { spotify_url: url, message: message.value.trim() };
      if (role === "organiser") {
        renderSong(preview, choice, "Your test song");
        status.textContent = "Preview only — nothing has been saved.";
        return;
      }
      save.disabled = true;
      status.textContent = "Saving your song…";
      const result = await client.from("calendar_song_swaps").upsert({
        day: 9, submitted_by: user.id, ...choice, updated_at: new Date().toISOString(),
      }, { onConflict: "day" });
      if (!section.isConnected || !dialog.open) return;
      save.disabled = false;
      if (result.error) {
        status.textContent = "Couldn’t save your song. Please try again.";
        return;
      }
      renderSong(actual, choice, "Your song for Anna");
      save.textContent = "Update song";
      status.textContent = "Your song has been shared!";
    });

    return {
      element: section,
      async load() {
        const result = await client.from("calendar_song_swaps").select("spotify_url,message").eq("day", 9).maybeSingle();
        if (!section.isConnected || !dialog.open) return;
        if (result.error) {
          status.textContent = "Couldn’t load the song swap. Please close and try again.";
          if (role === "organiser") save.disabled = false;
          return;
        }
        if (result.data) {
          renderSong(actual, result.data, role === "organiser" ? "Christopher’s song" : "Your song for Anna");
          if (role === "partner") {
            link.value = result.data.spotify_url;
            message.value = result.data.message || "";
            save.textContent = "Update song";
          }
        } else if (role === "organiser") {
          actual.append(node("p", "notice", "Christopher hasn’t shared a song yet."));
        }
        save.disabled = false;
      },
    };
  }

  function makeRatingSummary(stars, feedback) {
    const summary = node("section", "advent-rating-summary");
    summary.append(node("p", "advent-rating-summary-label", "Your rating"));
    const row = node("div", "advent-rating-summary-stars");
    row.setAttribute("aria-label", `${stars} out of 5 stars`);
    for (let value = 1; value <= 5; value++) {
      const star = node("span", value <= stars ? "is-filled" : "", "★");
      star.setAttribute("aria-hidden", "true");
      row.append(star);
    }
    summary.append(row);
    if (feedback) summary.append(node("p", "advent-rating-summary-note", feedback));
    return summary;
  }

  function makeAdventRating(onSend, onContinue, ratings) {
    const form = node("form", "advent-rating");
    const history = node("details", "advent-rating-history");
    const historyTitle = node("summary", "", "Your previous ratings");
    const historyList = node("div", "advent-rating-history-list");
    history.append(historyTitle, historyList);
    function renderHistory() {
      historyList.replaceChildren();
      if (!ratings.length) {
        historyList.append(node("p", "", "No ratings yet."));
        return;
      }
      for (const rating of ratings) {
        const entry = makeRatingSummary(rating.stars, rating.feedback);
        const date = rating.createdAt && !Number.isNaN(Date.parse(rating.createdAt))
          ? new Date(rating.createdAt).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" })
          : "Date unavailable";
        entry.querySelector(".advent-rating-summary-label").textContent = date;
        historyList.append(entry);
      }
    }
    renderHistory();
    const stars = node("fieldset", "advent-stars");
    stars.setAttribute("aria-label", "Rate the calendar out of five stars");
    const actions = node("div", "advent-rating-actions");
    const submit = node("button", "action", "Send rating");
    submit.type = "submit";
    submit.disabled = true;
    const skip = node("button", "text-button", "Skip");
    skip.type = "button";
    const status = node("p", "advent-rating-status");
    status.setAttribute("role", "status");
    const feedbackLabel = node("label", "advent-feedback-label", "Leave a note to the creator (optional)");
    const feedback = node("textarea", "advent-feedback");
    feedback.rows = 3;
    feedback.maxLength = 1000;
    feedback.placeholder = "Tell me what you think…";
    feedbackLabel.append(feedback);
    let selected = 0;
    const labels = [];
    const inputs = [];
    for (let value = 1; value <= 5; value++) {
      const label = node("label", "advent-star");
      const input = node("input");
      input.type = "radio";
      input.name = "advent-rating";
      input.value = value;
      input.setAttribute("aria-label", `${value} out of 5 stars`);
      const star = node("span", "", "★");
      star.setAttribute("aria-hidden", "true");
      input.addEventListener("change", () => {
        selected = value;
        labels.forEach((item, index) => item.classList.toggle("filled", index < selected));
        submit.disabled = false;
        status.textContent = "";
      });
      label.append(input, star);
      stars.append(label);
      labels.push(label);
      inputs.push(input);
    }
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      skip.disabled = true;
      feedback.disabled = true;
      inputs.forEach((input) => { input.disabled = true; });
      status.textContent = "Sending your rating…";
      try {
        const saved = await onSend(selected, feedback.value.trim());
        ratings.unshift(saved);
        renderHistory();
        const message = node("p", "advent-rating-confirmation", feedback.value.trim()
          ? "Thank you! Your rating and note have been sent ♡"
          : "Thank you! Your rating has been sent ♡");
        const summary = makeRatingSummary(selected, feedback.value.trim());
        const next = node("button", "action", "Continue");
        next.type = "button";
        next.addEventListener("click", onContinue);
        form.replaceChildren(message, summary, history, next);
        next.focus();
      } catch {
        status.textContent = "Couldn’t send your rating. Try again or skip.";
        submit.disabled = false;
        skip.disabled = false;
        feedback.disabled = false;
        inputs.forEach((input) => { input.disabled = false; });
      }
    });
    skip.addEventListener("click", onContinue);
    actions.append(submit, skip);
    form.append(stars, feedbackLabel, actions, status, history);
    return form;
  }

  async function readAdventRating(path) {
    try {
      const result = await client.storage.from("calendar-media").download(path);
      if (result.error) return null;
      const { stars, feedback, submittedAt } = JSON.parse(await result.data.text());
      return Number.isInteger(stars) && stars >= 1 && stars <= 5
        ? { stars, feedback: typeof feedback === "string" ? feedback : "", submittedAt } : null;
    } catch {
      return null;
    }
  }

  async function loadAdventRatings(accountId) {
    try {
      const folder = `uploads/${accountId}/13`;
      const files = [];
      let offset = 0;
      while (true) {
        const listing = await client.storage.from("calendar-media").list(folder, {
          search: "advent-rating", limit: 100, offset, sortBy: { column: "created_at", order: "desc" },
        });
        if (listing.error) return [];
        files.push(...listing.data.filter((file) => /^advent-rating(?:-[\w-]+)?\.json$/.test(file.name)));
        if (listing.data.length < 100) break;
        offset += listing.data.length;
      }
      const ratings = await Promise.all(files.map(async (file) => {
        const rating = await readAdventRating(`${folder}/${file.name}`);
        return rating ? { ...rating, createdAt: rating.submittedAt || file.created_at } : null;
      }));
      return ratings.filter(Boolean).sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
    } catch {
      return [];
    }
  }

  async function showPartnerRating() {
    const display = $("partner-rating");
    const opener = opens.find((door) => door.day === 13) || opens[0];
    display.hidden = true;
    let ratings = opener ? await loadAdventRatings(opener.opened_by) : [];
    if (!ratings.length && !opener) {
      const folders = await client.storage.from("calendar-media").list("uploads");
      for (const folder of folders.data || []) {
        ratings = await loadAdventRatings(folder.name);
        if (ratings.length) break;
      }
    }
    if (role !== "organiser" || !ratings.length) return;
    display.textContent = `${CALENDAR_CONFIG.recipient}’s calendar ratings\n${ratings.map((rating) => {
      const date = rating.createdAt && !Number.isNaN(Date.parse(rating.createdAt))
        ? `${new Date(rating.createdAt).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" })}: ` : "";
      return `${date}${rating.stars}/5 stars${rating.feedback ? ` — ${rating.feedback}` : ""}`;
    }).join("\n")}`;
    display.hidden = false;
  }

  function askForAdventRating(accountId, remember, ratings) {
    return new Promise((resolve) => {
      const path = accountId ? `uploads/${accountId}/13/advent-rating-${crypto.randomUUID()}.json` : null;
      let submittedAt;
      const onClose = () => finish(false);
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        remember();
        resolve(proceed);
      }
      const form = makeAdventRating(async (stars, feedback) => {
        submittedAt ||= new Date().toISOString();
        if (accountId) {
          const data = new Blob([JSON.stringify({ stars, feedback, submittedAt })], { type: "application/json" });
          const result = await client.storage.from("calendar-media")
            .upload(path, data, { upsert: false });
          if (result.error) {
            const saved = await readAdventRating(path);
            if (!saved || saved.stars !== stars || saved.feedback !== feedback) throw result.error;
          }
        }
        return { stars, feedback, createdAt: submittedAt };
      }, () => finish(true), ratings);
      const title = node("h2", "modal-title", "Are you enjoying your advent calendar?");
      title.id = "dialog-title";
      title.tabIndex = -1;
      content.replaceChildren(title, form);
      dialog.addEventListener("close", onClose, { once: true });
      dialog.showModal();
      title.focus();
    });
  }

  async function loadDayThirteenRecipes() {
    try {
      const result = await client.storage.from("calendar-media").download("surprises/13/recook-meal.json");
      if (result.error) return null;
      const { recipes } = JSON.parse(await result.data.text());
      const appliances = ["pan", "oven"];
      if (!Array.isArray(recipes) || recipes.length !== appliances.length) return null;
      if (!recipes.every((recipe, index) => (
        recipe?.appliance === appliances[index]
        && Array.isArray(recipe.ingredients)
        && recipe.ingredients.some((ingredient) => ingredient?.used === true)
        && recipe.ingredients.every((ingredient) => typeof ingredient?.name === "string"
          && typeof ingredient.used === "boolean")
      ))) return null;
      return await Promise.all(recipes.map(async (recipe) => {
        let photoUrl;
        if (typeof recipe.photoPath === "string" && recipe.photoPath.startsWith("surprises/13/")) {
          try { photoUrl = await signed(recipe.photoPath); } catch { /* The ingredients still work. */ }
        }
        return {
          ...recipe,
          photoUrl,
          ingredients: recipe.ingredients.map((ingredient) => ({
            ...ingredient,
            emoji: typeof ingredient.emoji === "string" && ingredient.emoji ? ingredient.emoji : "🥄",
          })),
        };
      }));
    } catch {
      return null;
    }
  }

  function playDayThirteenMeal(recipes) {
    return new Promise((resolve) => {
      const onClose = () => finish(false);
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        resolve(proceed);
      }
      const title = node("h2", "modal-title", "Recook our meals");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const game = recookMeal.create({
        recipes,
        node,
        ingredientArt: {
          whole: "assets/recook-whole-ingredients.png",
          prepared: "assets/recook-prepared-ingredients.png",
          extra: "assets/recook-extra-ingredients.png",
        },
        isActive: () => dialog.open && game.isConnected,
        onComplete: () => finish(true),
      });
      content.replaceChildren(node("p", "modal-tag", "December 13"), title, game);
      content.scrollTop = 0;
      dialog.addEventListener("close", onClose, { once: true });
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayFourteenClimb() {
    return new Promise((resolve) => {
      const onClose = () => finish(false);
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        resolve(proceed);
      }
      const title = node("h2", "modal-title", "Climb together");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const game = climbingGame.create({ node, onComplete: () => finish(true) });
      content.replaceChildren(node("p", "modal-tag", "December 14"), title, game);
      content.scrollTop = 0;
      dialog.addEventListener("close", onClose, { once: true });
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayFifteenPiano() {
    return new Promise((resolve) => {
      const onClose = () => finish(false);
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        game.destroy();
        resolve(proceed);
      }
      const title = node("h2", "modal-title", "Remember the keys");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const game = pianoMemory.create({ node, onComplete: () => finish(true) });
      content.replaceChildren(node("p", "modal-tag", "December 15"), title, game.element);
      content.scrollTop = 0;
      dialog.addEventListener("close", onClose, { once: true });
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDaySixteenDelivery() {
    return new Promise((resolve) => {
      const title = node("h2", "modal-title", "Special delivery");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const frame = node("iframe", "delivery-game-frame");
      frame.title = "Special delivery game";
      frame.src = "delivery-game.html?embedded=1&v=20261215-4";
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        window.removeEventListener("message", onMessage);
        frame.remove();
        resolve(proceed);
      }
      const onClose = () => finish(false);
      function onMessage(event) {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === "delivery-height" && Number.isFinite(event.data.height)) {
          frame.style.height = `${Math.max(300, Math.min(event.data.height, 3000))}px`;
        }
        if (event.data?.type === "delivery-complete") finish(true);
      }
      window.addEventListener("message", onMessage);
      dialog.addEventListener("close", onClose, { once: true });
      content.replaceChildren(node("p", "modal-tag", "December 16"), title, frame);
      content.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayEighteenStocking(entry) {
    return new Promise((resolve) => {
      const title = node("h2", "modal-title", entry.title?.trim() || "The Other Stocking");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const frame = node("iframe", "button-stocking-frame");
      frame.title = "Button stocking puzzle";
      const desktop = window.innerWidth > 700 && window.innerHeight >= 650 ? "&desktop=1" : "";
      frame.src = `button-stocking-game.html?embedded=1&v=20261218-12${desktop}`;
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        window.removeEventListener("message", onMessage);
        frame.remove();
        resolve(proceed);
      }
      const onClose = () => finish(false);
      function onMessage(event) {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === "button-stocking-height" && Number.isFinite(event.data.height)) {
          frame.style.height = `${Math.max(300, Math.min(event.data.height, 3000))}px`;
        }
        if (event.data?.type === "button-stocking-complete") finish(true);
      }
      window.addEventListener("message", onMessage);
      dialog.addEventListener("close", onClose, { once: true });
      content.replaceChildren(node("p", "modal-tag", "December 18"), title, frame);
      content.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  async function showDayTwentyFive(entry) {
    const mediaResult = await client.from("calendar_media")
      .select("path,message,position").eq("day", 25).eq("kind", "image").order("position").limit(1);
    const surprise = mediaResult.data?.[0] || (entry.media_path ? { path: entry.media_path } : null);
    const uploads = await client.from("calendar_uploads")
      .select("path").eq("day", 25).order("created_at", { ascending: false }).limit(1);
    async function photoUrl(path) {
      if (!path) return null;
      const result = await client.storage.from("calendar-media").createSignedUrl(path, 3600);
      return result.data?.signedUrl || null;
    }
    const [surpriseUrl, ornamentUrl] = await Promise.all([
      photoUrl(surprise?.path),
      photoUrl(uploads.data?.[0]?.path),
    ]);
    const accountId = user.id;
    const canSave = role === "partner";
    const title = node("h2", "modal-title", entry.title?.trim() || "Our first Christmas");
    title.id = "dialog-title";
    title.tabIndex = -1;
    const frame = node("iframe", "table-game-frame village-game-frame");
    frame.title = "Christmas Day surprise";
    frame.setAttribute("scrolling", "no");
    frame.src = "christmas-day.html?v=20261225-1";
    function send(data) {
      if (frame.isConnected) frame.contentWindow.postMessage(data, location.origin === "null" ? "*" : location.origin);
    }
    frame.addEventListener("load", () => send({
      type: "christmas-data", surpriseUrl, ornamentUrl,
      joke: surprise?.message || "", message: entry.message || "", canSave,
    }));
    let saving = false;
    async function savePhoto(file) {
      if (saving) return;
      const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
      if (!canSave || !(file instanceof File) || !extensions[file.type] || file.size > 10 * 1024 * 1024) {
        send({ type: "christmas-upload-result", message: "Please choose a JPG, PNG, WebP or GIF smaller than 10 MB." });
        return;
      }
      saving = true;
      try {
        const path = `uploads/${accountId}/25/${crypto.randomUUID()}.${extensions[file.type]}`;
        const uploaded = await client.storage.from("calendar-media").upload(path, file, { contentType: file.type });
        if (uploaded.error) throw uploaded.error;
        const record = await client.from("calendar_uploads").insert({ day: 25, uploaded_by: accountId, path });
        if (record.error) throw new Error("Your photo uploaded but could not be saved to the calendar. Please try again.");
        const url = await photoUrl(path);
        send({ type: "christmas-upload-result", url, message: url ? "Your Christmas photo is saved ♡" : "Your photo is saved. Reopen this day to see it." });
      } catch (error) {
        send({ type: "christmas-upload-result", message: error.message || "Could not save the photo. Please try again." });
      } finally {
        saving = false;
      }
    }
    function onMessage(event) {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      if (event.data?.type === "christmas-height" && Number.isFinite(event.data.height)) {
        frame.style.height = `${Math.max(250, event.data.height + 2)}px`;
      }
      if (event.data?.type === "christmas-upload") savePhoto(event.data.file);
    }
    function onClose() {
      window.removeEventListener("message", onMessage);
    }
    window.addEventListener("message", onMessage);
    dialog.addEventListener("close", onClose, { once: true });
    content.replaceChildren(node("p", "modal-tag", "December 25"), title, frame);
    content.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    title.focus();
  }

  async function playDayTwentyFourVillage(entry) {
    const result = await client.from("calendar_media")
      .select("path,message,position").eq("day", 24).eq("kind", "image").order("position").limit(5);
    const photos = Array.from({ length: 5 }, () => ({ url: null, message: "" }));
    await Promise.all((result.data || []).map(async (item) => {
      if (item.position < 1 || item.position > 5) return;
      const response = await client.storage.from("calendar-media").createSignedUrl(item.path, 3600);
      photos[item.position - 1] = { url: response.data?.signedUrl || null, message: item.message || "" };
    }));
    return new Promise((resolve) => {
      const title = node("h2", "modal-title", entry.title?.trim() || "One more sleep");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const frame = node("iframe", "table-game-frame village-game-frame");
      frame.title = "Christmas village cable puzzle";
      frame.setAttribute("scrolling", "no");
      frame.src = "village-game.html?v=20261223-4";
      frame.addEventListener("load", () => {
        frame.contentWindow.postMessage({ type: "village-photos", photos, message: entry.message || "" }, location.origin === "null" ? "*" : location.origin);
      });
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        window.removeEventListener("message", onMessage);
        frame.remove();
        resolve(proceed);
      }
      const onClose = () => finish(false);
      function onMessage(event) {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === "village-height" && Number.isFinite(event.data.height)) {
          frame.style.height = `${Math.max(250, event.data.height + 2)}px`;
        }
        if (event.data?.type === "village-solved") content.scrollTop = 0;
      }
      window.addEventListener("message", onMessage);
      dialog.addEventListener("close", onClose, { once: true });
      content.replaceChildren(node("p", "modal-tag", "December 24"), title, frame);
      content.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayTwentyThreeTable(entry) {
    return new Promise((resolve) => {
      const title = node("h2", "modal-title", entry.title?.trim() || "Set the Christmas table");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const frame = node("iframe", "table-game-frame");
      frame.title = "Christmas table puzzle";
      frame.src = "table-game.html?embedded=1&v=20261222-1";
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        window.removeEventListener("message", onMessage);
        frame.remove();
        resolve(proceed);
      }
      const onClose = () => finish(false);
      function onMessage(event) {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === "table-game-height" && Number.isFinite(event.data.height)) {
          frame.style.height = `${Math.max(250, Math.min(event.data.height, 3000))}px`;
        }
        if (event.data?.type === "table-game-complete") finish(true);
      }
      window.addEventListener("message", onMessage);
      dialog.addEventListener("close", onClose, { once: true });
      content.replaceChildren(node("p", "modal-tag", "December 23"), title, frame);
      content.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayTwentyTwoRingToss(entry) {
    return new Promise((resolve) => {
      const title = node("h2", "modal-title", entry.title?.trim() || "Winter fair ring toss");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const frame = node("iframe", "ring-toss-game-frame");
      frame.title = "Winter fair ring toss game";
      frame.src = "ring-toss-game.html?embedded=1&v=20261221-1";
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        window.removeEventListener("message", onMessage);
        frame.remove();
        resolve(proceed);
      }
      const onClose = () => finish(false);
      function onMessage(event) {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === "ring-toss-height" && Number.isFinite(event.data.height)) {
          frame.style.height = `${Math.max(250, Math.min(event.data.height, 3000))}px`;
        }
        if (event.data?.type === "ring-toss-complete") finish(true);
      }
      window.addEventListener("message", onMessage);
      dialog.addEventListener("close", onClose, { once: true });
      content.replaceChildren(node("p", "modal-tag", "December 22"), title, frame);
      content.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayTwentyOneRadio(entry) {
    return new Promise((resolve) => {
      const title = node("h2", "modal-title", entry.title?.trim() || "Find our frequency");
      title.id = "dialog-title";
      title.tabIndex = -1;
      const frame = node("iframe", "radio-game-frame");
      frame.title = "Tune the radio game";
      frame.allow = "autoplay";
      frame.src = "radio-game.html?embedded=1&v=20261221-3";
      function finish(proceed) {
        dialog.removeEventListener("close", onClose);
        window.removeEventListener("message", onMessage);
        frame.remove();
        resolve(proceed);
      }
      const onClose = () => finish(false);
      function onMessage(event) {
        if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
        if (event.data?.type === "radio-height" && Number.isFinite(event.data.height)) {
          frame.style.height = `${Math.max(250, Math.min(event.data.height, 3000))}px`;
        }
        if (event.data?.type === "radio-complete") finish(true);
      }
      window.addEventListener("message", onMessage);
      dialog.addEventListener("close", onClose, { once: true });
      content.replaceChildren(node("p", "modal-tag", "December 21"), title, frame);
      content.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      title.focus();
    });
  }

  function playDayTwentyBaking(entry) {
    const title = node("h2", "modal-title", entry.title?.trim() || "A little baking challenge");
    title.id = "dialog-title";
    title.tabIndex = -1;
    const frame = node("iframe", "baking-game-frame");
    frame.title = "Baking challenge";
    frame.src = "baking-game.html?embedded=1&v=20261219-2";
    function onMessage(event) {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      if (event.data?.type === "baking-height" && Number.isFinite(event.data.height)) {
        frame.style.height = `${Math.max(250, Math.min(event.data.height, 3000))}px`;
      }
    }
    window.addEventListener("message", onMessage);
    dialog.addEventListener("close", () => window.removeEventListener("message", onMessage), { once: true });
    content.replaceChildren(node("p", "modal-tag", "December 20"), title, frame);
    content.scrollTop = 0;
    dialog.showModal();
    title.focus();
  }

  function openBirthdayCrossword() {
    if (doorOpening || dialog.open) return;
    if (role === "partner" && dayThirteenKeyStatus !== "key") return;
    content.dataset.requiresDayThirteenKey = String(role === "partner");
    sparkleDoor($("birthday-door"));
    const title = node("h2", "modal-title", "Happy 25th birthday baby bunny! 🐰");
    title.id = "dialog-title";
    const puzzle = birthdayCrossword.makePuzzle({
      node,
      state: birthdayProgress[role],
      async load() {
        const url = await signed("surprises/13/birthday-crossword.json");
        const response = await fetch(url);
        if (!response.ok) throw new Error("Could not load the birthday crossword");
        return response.json();
      },
      onSolved() {
        if (dialog.open) $("fireworks").classList.add("is-playing");
      },
    });
    content.replaceChildren(title, puzzle.element);
    dialog.showModal();
    puzzle.start();
  }

  async function openDay(day, entry, available) {
    content.replaceChildren();
    const requiresKey = day === 13 && role === "partner";
    const isLocked = () => requiresKey && dayThirteenKeyStatus !== "key";
    content.dataset.requiresDayThirteenKey = String(requiresKey && !isLocked());
    let videoToPlay = null;
    let songAudio = null;
    let spotifyPlayerSetup = null;
    let songSwapStart = null;
    let videoCarouselStart = null;
    if (isLocked()) {
      const waiting = node("section", "day-13-waiting");
      const title = node("h2", "modal-title", "Day 13 is locked 🔒");
      title.id = "dialog-title";
      const note = node("p", "modal-message", "I’ll send you the key when we’re on a call so we can open it together ♡");
      note.setAttribute("role", "status");
      const seeKey = node("button", "action", "Go to door 13");
      seeKey.type = "button";
      seeKey.hidden = true;
      seeKey.addEventListener("click", () => {
        dialog.close();
        $("calendar").querySelector('[data-day="13"]')?.focus();
      });
      waiting.append(title, note, seeKey);
      content.append(waiting);
      dialog.showModal();
      return;
    }
    if (day === 13 && role === "partner") entry = days.find((item) => item.day === 13);
    if (!entry || (role === "organiser" && previewDate && !available)) {
      content.append(
        node("p", "modal-tag", `December ${day}`),
        node("h2", "modal-title", "Not quite yet…"),
        node(
          "p",
          "modal-message",
          `This surprise will be ready on ${day} December.`,
        ),
      );
      content.querySelector("h2").id = "dialog-title";
      dialog.showModal();
      return;
    }
    const shouldRevealBirthday = day === 13 && !$("birthday-door");
    const hadOpenedDay = opens.some((x) => x.day === day);
    if (role === "organiser") {
      previewedDays.add(day);
      render();
    }
    if (role === "partner" && !hadOpenedDay) {
      const r = await client
        .from("calendar_opens")
        .insert({ day, opened_by: user.id });
      if (r.error) {
        showError(r.error);
        return;
      }
      await refresh();
    }
    const birthdayDoor = shouldRevealBirthday ? $("birthday-door") : null;
    if (birthdayDoor) {
      await birthdayCrossword.revealDoor(birthdayDoor, sparkleDoor);
      if (!birthdayDoor.isConnected) return;
    }
    if (isLocked()) return;
    let interludeShown = false;
    if (day === 13) {
      const preview = role === "organiser";
      const accountId = preview ? null : user.id;
      const alreadyAsked = preview && adventRatingSeen.has("organiser");
      if (isLocked()) return;
      if (!alreadyAsked) {
        const ratings = accountId ? await loadAdventRatings(accountId) : [];
        if (isLocked()) return;
        const proceed = await askForAdventRating(accountId, () => {
          if (preview) adventRatingSeen.add("organiser");
        }, ratings);
        if (!proceed) return;
        interludeShown = true;
      }
      const recipes = await loadDayThirteenRecipes();
      if (isLocked() || (interludeShown && !dialog.open)) return;
      if (recipes) {
        if (!await playDayThirteenMeal(recipes)) return;
        interludeShown = true;
      }
      if (interludeShown) content.replaceChildren();
    }
    if (day === 14) {
      if (!await playDayFourteenClimb()) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 15) {
      if (!await playDayFifteenPiano()) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 16) {
      if (!await playDaySixteenDelivery()) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 18) {
      if (!await playDayEighteenStocking(entry)) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 21) {
      if (!await playDayTwentyOneRadio(entry)) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 22) {
      if (!await playDayTwentyTwoRingToss(entry)) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 23) {
      if (!await playDayTwentyThreeTable(entry)) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 24) {
      if (!await playDayTwentyFourVillage(entry)) return;
      interludeShown = true;
      if (!dialog.open) return;
      content.replaceChildren();
    }
    if (day === 25) {
      await showDayTwentyFive(entry);
      return;
    }
    if (day === 20) {
      playDayTwentyBaking(entry);
      return;
    }
    if (day === 3) {
      content.append(node("p", "modal-tag", "December 3"), node("h2", "modal-title", "A little word search"));
      content.querySelector("h2").id = "dialog-title";
      content.append(makeWordSearch());
      dialog.showModal();
      return;
    }
    if (day === 5) {
      content.append(node("p", "modal-tag", "December 5"), node("h2", "modal-title", "Crack the code"));
      content.querySelector("h2").id = "dialog-title";
      content.append(makeCodeGame(entry));
      dialog.showModal();
      return;
    }
    if (day === 7) {
      content.append(node("p", "modal-tag", "December 7"), node("h2", "modal-title", entry.title || "A little puzzle"));
      content.querySelector("h2").id = "dialog-title";
      const puzzle = makePhotoPuzzle(entry);
      content.append(puzzle.element);
      dialog.showModal();
      puzzle.prepare();
      return;
    }
    if (day === 10) {
      content.append(node("p", "modal-tag", "December 10"), node("h2", "modal-title", entry.title || "A little surprise"));
      content.querySelector("h2").id = "dialog-title";
      const cards = makeDayTenScratchCards(entry);
      content.append(cards.element);
      lockScratchPage();
      try { dialog.showModal(); }
      catch (error) { unlockScratchPage(); throw error; }
      cards.loadImage();
      return;
    }
    if (day === 17) {
      content.append(node("p", "modal-tag", "December 17"), node("h2", "modal-title", entry.title || "Feeling lucky?"));
      content.querySelector("h2").id = "dialog-title";
      const cards = makeDaySeventeenScratchCards(entry);
      content.append(cards.element);
      lockScratchPage();
      try { dialog.showModal(); }
      catch (error) { unlockScratchPage(); throw error; }
      cards.loadVideo();
      return;
    }
    if (day === 11) {
      content.append(node("p", "modal-tag", "December 11"), node("h2", "modal-title", "Guess the word mou?"));
      content.querySelector("h2").id = "dialog-title";
      content.append(makeDayElevenGame(entry));
      dialog.showModal();
      content.querySelector(".word-game-grid").focus();
      return;
    }
    if (day === 12) {
      content.append(node("p", "modal-tag", "December 12"), node("h2", "modal-title", entry.title || "Can you spot the original?"));
      content.querySelector("h2").id = "dialog-title";
      const game = makeDayTwelveGame(entry);
      content.append(game.element);
      dialog.showModal();
      game.load();
      return;
    }
    content.append(
      node("p", "modal-tag", `December ${day}`),
      node("h2", "modal-title", entry.title),
    );
    content.querySelector("h2").id = "dialog-title";
    let hasPhotoSlides = false;
    if (entry.type === "image") {
      const slides = await getPhotoSlides(entry);
      if (slides.length) {
        content.append(await photoCarousel(entry, slides));
        hasPhotoSlides = true;
      }
    } else if (day === 2 && entry.type === "video") {
      const result = await client.from("calendar_media").select("path,message,position").eq("day", day).eq("kind", "video").order("position");
      const slides = !result.error && result.data.length ? result.data : entry.media_path ? [{ path: entry.media_path, message: entry.message }] : [];
      if (slides.length) {
        const carousel = await videoCarousel(entry, slides);
        content.append(carousel.element);
        videoCarouselStart = carousel.start;
        hasPhotoSlides = true;
      }
    } else if (entry.media_path) {
      try {
        const url = await signed(entry.media_path);
        let media;
        if (entry.type === "video") {
          media = node("video", "modal-media");
          media.loop = true;
          media.playsInline = true;
          media.preload = "auto";
          videoToPlay = media;
          const effectId = day === 13 ? "fireworks" : day === 2 ? "water-ripples" : null;
          if (effectId) {
            media.addEventListener("playing", () => $(effectId).classList.add("is-playing"));
            for (const event of ["pause", "ended"]) {
              media.addEventListener(event, () => $(effectId).classList.remove("is-playing"));
            }
          }
        }
        else if (entry.type === "song" || entry.type === "message")
          media = node("audio", "modal-media");
        else media = node("img", "modal-media");
        if (entry.type === "song" && media.tagName === "AUDIO") songAudio = media;
        media.src = url;
        if (media.tagName === "IMG") media.alt = entry.title;
        else media.controls = true;
        if (day === 8 && entry.type === "message" && media.tagName === "AUDIO") {
          content.append(makeVoiceTape(media));
        }
        content.append(media);
      } catch (e) {
        content.append(node("p", "notice", "The media could not be loaded."));
      }
    }
    if (!hasPhotoSlides) {
      content.append(node("p", "modal-message", entry.message));
    }
    let musicAnimation = null;
    if ((entry.type === "song" && songAudio) || spotifyItemUrl(entry.spotify_url)) {
      musicAnimation = makeMusicAnimation();
      if (songAudio) {
        songAudio.addEventListener("playing", () => musicAnimation.classList.add("is-playing"));
        for (const event of ["pause", "ended"]) {
          songAudio.addEventListener(event, () => musicAnimation.classList.remove("is-playing"));
        }
      }
    }
    if (entry.spotify_url) {
      try {
        const u = new URL(spotifyItemUrl(entry.spotify_url) || entry.spotify_url);
        if (u.protocol === "https:") {
          const spotifyUrl = spotifyItemUrl(entry.spotify_url);
          if (spotifyUrl) {
            const slot = node("div", "spotify-player");
            content.append(slot);
            spotifyPlayerSetup = () => showSpotifyPlayer(slot, spotifyUrl, entry.title, musicAnimation);
          }
          const a = node("a", "modal-link", "Open in Spotify");
          a.href = u.href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          content.append(a);
        }
      } catch {}
    }
    if (day === 9) {
      const songSwap = makeSongSwap();
      content.append(songSwap.element);
      songSwapStart = songSwap.load;
    }
    if (day === 4 && entry.type === "song") {
      const result = await client.storage.from("calendar-media").list("surprises/4", {
        limit: 100, sortBy: { column: "name", order: "asc" },
      });
      if (!result.error) {
        const screenshots = result.data
          .filter((file) => /\.(jpe?g|png|webp|gif)$/i.test(file.name))
          .slice(0, 2)
          .map((file) => ({ path: `surprises/4/${file.name}`, message: "" }));
        if (screenshots.length) {
          const wrapped = await photoCarousel(entry, screenshots);
          wrapped.classList.add("wrapped-carousel");
          wrapped.setAttribute("aria-label", "Spotify Wrapped screenshots");
          content.append(node("h3", "wrapped-heading", "A little look at my Wrapped"), wrapped);
        }
      }
    }
    const photoSection = node("section", "uploaded-photos");
    function addUploadedPhoto(photo) {
      if (!photoSection.querySelector("h3")) {
        photoSection.append(
          node("h3", "upload-heading", "Our photos"),
        );
      }
      photo.className = "modal-media";
      photo.alt = `Photo uploaded for day ${day}`;
      photoSection.append(photo);
    }
    if (day === 3) {
      content.append(photoSection);
      const result = await client
        .from("calendar_uploads")
        .select("*")
        .eq("day", day)
        .order("created_at", { ascending: false });
      if (result.error)
        content.append(
          node("p", "notice", "Could not load photos: " + result.error.message),
        );
      else if (result.data.length) {
        const photos = await Promise.all(
          result.data.map(async (upload) => {
            try {
              return await loadPhoto(upload.path);
            } catch {
              return null;
            }
          }),
        );
        const available = photos.filter(Boolean);
        for (const photo of available) addUploadedPhoto(photo);
      }
      if (role === "organiser") {
        for (const url of previewPhotos) {
          const photo = node("img");
          photo.src = url;
          addUploadedPhoto(photo);
        }
      }
    }
    if (day === 3) {
      const form = node("form", "file-field");
      form.append(
        node(
          "p",
          "modal-message",
          "When we have our hot chocolate together, let’s take a photo to remember it. We can upload it here afterwards.",
        ),
      );
      const input = node("input");
      input.type = "file";
      input.accept = "image/jpeg,image/png,image/webp,image/gif";
      input.hidden = true;
      const cameraInput = node("input");
      cameraInput.type = "file";
      cameraInput.accept = input.accept;
      cameraInput.setAttribute("capture", "environment");
      cameraInput.hidden = true;
      const choices = node("div", "photo-choices");
      const cameraButton = node("button", "camera-button", "Take a photo");
      cameraButton.type = "button";
      cameraButton.addEventListener("click", () => cameraInput.click());
      const chooseButton = node("button", "camera-button", "Choose a photo");
      chooseButton.type = "button";
      chooseButton.addEventListener("click", () => input.click());
      choices.append(cameraButton, chooseButton);
      const selectedPreview = node("img", "selected-photo");
      selectedPreview.alt = "Photo ready to save";
      selectedPreview.hidden = true;
      const button = node("button", "action", "Save photo");
      button.type = "submit";
      button.hidden = true;
      const msg = node("p", "notice");
      msg.setAttribute("role", "status");
      let selectedFile = null;
      let selectedUrl = null;
      function setSaving(saving) {
        button.disabled = saving;
        cameraButton.disabled = saving;
        chooseButton.disabled = saving;
      }
      function clearSelection() {
        if (selectedUrl) URL.revokeObjectURL(selectedUrl);
        selectedUrl = null;
        selectedFile = null;
        input.value = "";
        cameraInput.value = "";
        selectedPreview.removeAttribute("src");
        selectedPreview.hidden = true;
        button.hidden = true;
      }
      function selectPhoto(file) {
        if (!file) return;
        clearSelection();
        if (file.size > 10 * 1024 * 1024) {
          msg.textContent = "Please choose a photo smaller than 10 MB.";
          return;
        }
        if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
          msg.textContent = "Please use a JPG, PNG, WebP or GIF image.";
          return;
        }
        selectedFile = file;
        selectedUrl = URL.createObjectURL(file);
        selectedPreview.src = selectedUrl;
        selectedPreview.hidden = false;
        button.hidden = false;
        msg.textContent = "Your photo is ready to save.";
      }
      input.addEventListener("change", () => {
        selectPhoto(input.files[0]);
      });
      cameraInput.addEventListener("change", () => {
        selectPhoto(cameraInput.files[0]);
      });
      form.append(choices, input, cameraInput, selectedPreview, button, msg);
      dialog.addEventListener("close", clearSelection, { once: true });
      if (role === "organiser") {
        form.append(node("p", "notice", "Organiser preview: test photos stay on this device and are not saved to Christopher’s calendar."));
      }
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const file = selectedFile;
        if (!file) {
          msg.textContent = "Choose or take a photo first.";
          return;
        }
        if (file.size > 10 * 1024 * 1024) {
          msg.textContent = "Please choose a photo smaller than 10 MB.";
          return;
        }
        setSaving(true);
        msg.textContent = "Uploading…";
        const ext = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
          "image/gif": "gif",
        }[file.type];
        if (!ext) {
          msg.textContent = "Please use a JPG, PNG, WebP or GIF image.";
          setSaving(false);
          return;
        }
        if (role === "organiser") {
          const url = URL.createObjectURL(file);
          previewPhotos.push(url);
          const photo = node("img");
          photo.src = url;
          addUploadedPhoto(photo);
          msg.textContent = "Photo added to your preview only.";
          clearSelection();
          setSaving(false);
          return;
        }
        const path = `uploads/${user.id}/${day}/${crypto.randomUUID()}.${ext}`;
        const up = await client.storage
          .from("calendar-media")
          .upload(path, file, { contentType: file.type });
        if (up.error) {
          msg.textContent = up.error.message;
          setSaving(false);
          return;
        }
        const record = await client
          .from("calendar_uploads")
          .insert({ day, uploaded_by: user.id, path });
        if (record.error) {
          msg.textContent =
            "Photo uploaded, but it could not be recorded. Contact the organiser.";
          setSaving(false);
          return;
        }
        msg.textContent = "Photo uploaded!";
        clearSelection();
        setSaving(false);
        try {
          const photo = await loadPhoto(path);
          if (photoSection.isConnected) addUploadedPhoto(photo);
        } catch {
          msg.textContent = "Photo uploaded! Close and reopen the day to view it.";
        }
      });
      content.append(form);
    }
    if (isLocked() || (interludeShown && !dialog.open)) return;
    if (!dialog.open) dialog.showModal();
    if (interludeShown) {
      const title = $("dialog-title");
      title.tabIndex = -1;
      title.focus();
      content.scrollTop = 0;
    }
    if (videoCarouselStart) videoCarouselStart();
    if (spotifyPlayerSetup) spotifyPlayerSetup();
    if (songSwapStart) songSwapStart();
    if (videoToPlay) {
      try {
        await videoToPlay.play();
        if (!dialog.open || !content.contains(videoToPlay)) videoToPlay.pause();
      } catch (error) {
        if (!dialog.open || !content.contains(videoToPlay)) return;
        if (error.name === "NotAllowedError") {
          videoToPlay.muted = true;
          try {
            await videoToPlay.play();
            if (dialog.open && content.contains(videoToPlay)) {
              videoToPlay.after(node("p", "notice", "The video is muted for autoplay. Use the video controls to turn the sound on."));
            } else {
              videoToPlay.pause();
            }
          } catch {
            if (dialog.open && content.contains(videoToPlay)) {
              videoToPlay.after(node("p", "notice", "Tap play to start the video."));
            }
          }
        } else {
          videoToPlay.after(node("p", "notice", "The video could not play automatically. Try the video controls."));
        }
      }
    }
  }
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const selected = $("who").value;
    const email =
      selected === "partner"
        ? CALENDAR_CONFIG.partnerEmail
        : CALENDAR_CONFIG.organiserEmail;
    if (!email) {
      $("login-error").textContent =
        "Setup is not complete yet: add both account emails to config.js.";
      return;
    }
    const button = e.target.querySelector("button");
    button.disabled = true;
    $("login-error").textContent = "Signing in…";
    const result = await client.auth.signInWithPassword({
      email,
      password: $("password").value,
    });
    button.disabled = false;
    $("password").value = "";
    if (result.error) {
      $("login-error").textContent =
        "Could not sign in. Check your password and try again.";
      return;
    }
    await init(result.data.session);
  });
  $("logout").addEventListener("click", async () => {
    await client.auth.signOut();
    await init(null);
  });
  $("preview-date").addEventListener("change", (event) => {
    previewDate = event.target.value;
    render();
  });
  $("preview-real-date").addEventListener("click", () => {
    previewDate = "";
    $("preview-date").value = "";
    render();
  });
  $("preview-open-all").addEventListener("click", () => {
    if (role !== "organiser") return;
    const latestDate = days.reduce((latest, entry) => {
      previewedDays.add(entry.day);
      const unlockDate = londonDate(new Date(entry.unlock_at));
      return unlockDate > latest ? unlockDate : latest;
    }, "");
    if (latestDate && (!previewDate || previewDate < latestDate)) {
      previewDate = latestDate;
      $("preview-date").value = latestDate;
    }
    render();
  });
  $("preview-clear").addEventListener("click", () => {
    previewedDays.clear();
    dayFiveSolved.organiser = false;
    dayElevenGuesses.organiser.length = 0;
    dayTwelveProgress.organiser = { choices: [null, null], complete: false };
    birthdayProgress.organiser = {};
    adventRatingSeen.delete("organiser");
    daySevenSolved.organiser = false;
    dayTenScratched.organiser.clear();
    daySeventeenScratched.organiser.clear();
    clearPreviewPhotos();
    render();
  });
  $("toggle-day-13-key").addEventListener("click", async () => {
    if (role !== "organiser" || $("toggle-day-13-key").disabled) return;
    const account = user;
    const enabled = dayThirteenKeyStatus !== "key";
    dayThirteenKeyRevision++;
    changingDayThirteenKey = true;
    renderOrganiserKeyControl();
    let errorMessage = "";
    try {
      const result = await client.rpc("set_day_thirteen_key", { enabled });
      if (result.error) throw result.error;
      if (user !== account) return;
      dayThirteenKeyStatus = enabled ? "key" : "locked";
    } catch {
      errorMessage = "Couldn’t update the key. Please try again.";
    } finally {
      if (user === account) {
        changingDayThirteenKey = false;
        renderOrganiserKeyControl();
        if (errorMessage) $("day-13-key-status").textContent = errorMessage;
      }
    }
  });
  document
    .querySelector(".close")
    .addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    unlockScratchPage();
    $("music-notes").classList.remove("is-playing");
    $("voice-waves").classList.remove("is-playing");
    $("fireworks").classList.remove("is-playing");
    $("water-ripples").classList.remove("is-playing");
    content.querySelectorAll("video,audio").forEach((m) => m.pause());
    disposeSpotifyPlayers();
    content.querySelectorAll(".spotify-embed").forEach((player) => player.remove());
  });
  client.auth.getSession().then(({ data, error }) => {
    if (error) $("login-error").textContent = error.message;
    else init(data.session);
  });
})();
